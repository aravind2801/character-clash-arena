import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  allowedPreviousOverlap,
  discoverWithMeta,
  selectRotationAwareRoster,
} from "./src/services/characterDiscovery";
import {
  STRENGTH_TIERS,
  type BalancedCandidate,
  type StrengthTier,
} from "./src/services/characterBalance";
import {
  getGameHistory,
  getRotationContext,
  recordCompletedGame,
  recordGeneratedRoster,
  resetRosterHistoryCacheForTests,
} from "./src/services/rosterHistory";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

function makeCandidate(
  id: string,
  tier: StrengthTier,
  popularity: number
): BalancedCandidate {
  return {
    id,
    name: `Hero ${id}`,
    universe: "Rotation Unit",
    extract: "",
    imageUrl: "https://example.com/character.png",
    sourcePopularity: popularity,
    fixedTier: tier,
    groupKey: `group-${id}`,
  };
}

function makePool(perTier: number): BalancedCandidate[] {
  return STRENGTH_TIERS.flatMap((tier, tierIndex) =>
    Array.from({ length: perTier }, (_, index) =>
      makeCandidate(
        `${tier}-${index}`,
        tier,
        1000 - tierIndex * 100 - index
      )
    )
  );
}

function sameIdSet(
  left: ReadonlyArray<string>,
  right: ReadonlyArray<string>
): boolean {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((value, index) => value === sortedRight[index]);
}

function testOverlapLimits(): void {
  assert(allowedPreviousOverlap(10) === 2, "x10 should allow 2 repeats");
  assert(allowedPreviousOverlap(5) === 1, "x5 should allow 1 repeat");
  assert(allowedPreviousOverlap(20) === 4, "x20 should allow 4 repeats");
  assert(allowedPreviousOverlap(30) === 6, "x30 should allow 6 repeats");
  assert(allowedPreviousOverlap(1) === 0, "x1 should allow 0 repeats");
  assert(allowedPreviousOverlap(9) === 1, "x9 should allow 1 repeat");
  console.log("PASS overlap limits: max 20% integer repeat allowance");
}

function testUnitRotation(): void {
  const pool = makePool(12); // 60 candidates across all tiers
  const previousIds = new Set<string>();
  const recentIds = new Set<string>();

  for (let game = 1; game <= 6; game += 1) {
    const selected = selectRotationAwareRoster(
      pool,
      10,
      { universeKey: "rotation-unit", skipRecentTracking: true },
      previousIds,
      recentIds,
      true
    );

    assert(selected.length === 10, `unit game ${game} returned ${selected.length}`);
    assert(
      new Set(selected.map((candidate) => candidate.id)).size === 10,
      `unit game ${game} returned duplicate ids`
    );
    assert(
      new Set(selected.map((candidate) => candidate.groupKey)).size === 10,
      `unit game ${game} returned duplicate groups`
    );

    const fresh = selected.filter(
      (candidate) => !previousIds.has(candidate.id)
    );
    const overlap = selected.length - fresh.length;

    if (game > 1) {
      assert(
        fresh.length >= Math.ceil(selected.length * 0.8),
        `unit game ${game} had only ${fresh.length}/${selected.length} new characters`
      );
      assert(overlap <= 2, `unit game ${game} overlapped ${overlap} characters`);
    }

    console.log(
      `PASS unit game ${game}: ${fresh.length} new, ${overlap} repeated`
    );

    previousIds.clear();
    for (const candidate of selected) previousIds.add(candidate.id);
    for (const candidate of selected) recentIds.add(candidate.id);
  }
}

function testTightUniverseRotation(): void {
  // 18 candidates total, requested 10: after game 1 there are exactly 8 new
  // candidates, so game 2 must take 8 new plus exactly 2 repeats (80% new).
  const pool = makePool(4).slice(0, 18);
  const first = selectRotationAwareRoster(
    pool,
    10,
    { universeKey: "rotation-tight", skipRecentTracking: true },
    new Set<string>(),
    new Set<string>(),
    true
  );
  assert(first.length === 10, `tight universe first game returned ${first.length}`);

  const previousIds = new Set(first.map((candidate) => candidate.id));
  const second = selectRotationAwareRoster(
    pool,
    10,
    { universeKey: "rotation-tight", skipRecentTracking: true },
    previousIds,
    previousIds,
    true
  );
  const fresh = second.filter((candidate) => !previousIds.has(candidate.id));
  const overlap = second.length - fresh.length;

  assert(second.length === 10, `tight universe second game returned ${second.length}`);
  assert(
    fresh.length === 8 && overlap === 2,
    `tight universe expected 8 new + 2 repeats, got ${fresh.length} + ${overlap}`
  );
  assert(
    fresh.length >= Math.ceil(second.length * 0.8),
    `tight universe second game had ${fresh.length}/${second.length} new characters`
  );
  assert(overlap <= 2, `tight universe second game overlapped ${overlap}`);

  // A universe with only 2 unseen characters must shorten rather than exceed
  // the 20% overlap cap.
  const tinyPool = makePool(3).slice(0, 12); // 12 candidates total
  const tinyFirstIds = tinyPool.slice(0, 10).map((candidate) => candidate.id);
  const tinySecond = selectRotationAwareRoster(
    tinyPool,
    10,
    { universeKey: "rotation-tiny", skipRecentTracking: true },
    new Set(tinyFirstIds),
    new Set(tinyFirstIds),
    true
  );
  const tinyFresh = tinySecond.filter(
    (candidate) => !tinyFirstIds.includes(candidate.id)
  );
  assert(
    tinySecond.length === 2 && tinyFresh.length === 2,
    `tiny universe expected a 2-character all-new shortfall, got ${tinySecond.length} (${tinyFresh.length} new)`
  );
  assert(
    tinyFresh.length * 5 >= tinySecond.length * 4,
    `tiny universe roster violated 80% rule: ${tinyFresh.length}/${tinySecond.length}`
  );

  console.log(
    `PASS tight universe: 18-char pool rotated ${fresh.length} new + ${overlap} repeats; ` +
      `12-char pool returned a ${tinySecond.length}-character all-new shortfall instead of repeating past the cap`
  );
}

async function testPersistentHistory(tempDir: string): Promise<void> {
  const originalFile = process.env.ROSTER_HISTORY_FILE;
  const file = path.join(tempDir, "persistence.json");
  process.env.ROSTER_HISTORY_FILE = file;
  resetRosterHistoryCacheForTests();

  try {
    const universe = "Rotation Persistence Test";
    let lastIds: string[] = [];

    for (let game = 1; game <= 5; game += 1) {
      const before = await getRotationContext(universe);
      if (game > 1) {
        assert(
          sameIdSet(before.previousCharacterIds, lastIds),
          `persistent game ${game} did not see previous game ids`
        );
      } else {
        assert(
          before.previousCharacterIds.length === 0,
          "fresh universe unexpectedly had previous ids"
        );
      }

      const ids = Array.from(
        { length: 10 },
        (_, index) => `persist-${game}-${index}`
      );
      const generated = await recordGeneratedRoster({
        universe,
        topic: universe,
        characterIds: ids,
        gameId: `game-${game}`,
      });
      const completed = await recordCompletedGame({
        universe,
        lineupId: generated.historyId,
        characterIds: ids,
        gameId: `game-${game}`,
      });
      assert(
        completed.entry.status === "completed",
        `game ${game} was not marked completed`
      );
      lastIds = ids;
    }

    await recordGeneratedRoster({
      universe: "Unrelated Universe",
      topic: "Unrelated Universe",
      characterIds: ["other-1", "other-2"],
    });

    // Simulate a server process restart: clear module cache and reload disk.
    resetRosterHistoryCacheForTests();

    const history = await getGameHistory(universe);
    assert(history.entries.length === 5, `expected 5 persisted games, found ${history.entries.length}`);
    assert(
      history.entries.every((entry) => entry.status === "completed"),
      "not all persisted games were completed"
    );
    const afterRestart = await getRotationContext(universe);
    assert(
      sameIdSet(afterRestart.previousCharacterIds, lastIds),
      "previous game lost after simulated restart"
    );
    const unrelated = await getRotationContext("Unrelated Universe");
    assert(
      unrelated.previousCharacterIds.includes("other-1"),
      "unrelated universe history was mixed up"
    );
    assert(
      !unrelated.previousCharacterIds.some((id) => id.startsWith("persist-")),
      "universes are not isolated"
    );

    const raw = JSON.parse(await readFile(file, "utf8")) as {
      universes: Record<string, unknown[]>;
    };
    assert(
      Array.isArray(raw.universes["rotation persistence test"]) &&
        raw.universes["rotation persistence test"].length === 5,
      "history file did not persist the expected entries"
    );
    console.log(
      "PASS persistence: 5 games survived restart, remained completed, and stayed isolated per universe"
    );

    // Browser-mirrored history fallback for read-only server storage.
    process.env.ROSTER_HISTORY_FILE = path.join(tempDir, "client-merge.json");
    resetRosterHistoryCacheForTests();
    const clientUniverse = "Naruto Client Test";
    const clientGames = Array.from({ length: 5 }, (_, index) => {
      const game = index + 1;
      const characterIds = Array.from(
        { length: 10 },
        (_, charIndex) => `client-${game}-${charIndex}`
      );
      return {
        historyId: `client-history-${game}`,
        universe: clientUniverse,
        characterIds,
        generatedAt: new Date(Date.UTC(2026, 0, game)).toISOString(),
        completed: game < 5,
        completedAt:
          game < 5
            ? new Date(Date.UTC(2026, 0, game, 1)).toISOString()
            : undefined,
      };
    });
    const payload = {
      version: 1,
      universes: { "naruto client test": clientGames },
    };
    const clientContext = await getRotationContext(
      clientUniverse,
      undefined,
      payload
    );
    assert(
      sameIdSet(
        clientContext.previousCharacterIds,
        clientGames[4].characterIds
      ),
      "client history did not provide the previous game"
    );
    assert(
      clientContext.recentCharacterIds.includes(
        clientGames[1].characterIds[0]
      ),
      "client history rotation window was not merged"
    );

    // New server records should dedupe against the matching client history id.
    const synced = await recordGeneratedRoster({
      universe: clientUniverse,
      topic: clientUniverse,
      characterIds: ["server-new-1", "server-new-2"],
    });
    assert(synced.historyId !== clientGames[0].historyId, "history id collision");
    const merged = await getRotationContext(clientUniverse, undefined, payload);
    assert(
      sameIdSet(merged.previousCharacterIds, ["server-new-1", "server-new-2"]),
      "new server game should become the latest previous game"
    );
    console.log(
      "PASS browser mirror: client history supplied previous game and merged cleanly with server history"
    );
  } finally {
    if (originalFile === undefined) {
      delete process.env.ROSTER_HISTORY_FILE;
    } else {
      process.env.ROSTER_HISTORY_FILE = originalFile;
    }
    resetRosterHistoryCacheForTests();
  }
}

async function testLiveRotation(
  tempDir: string,
  topic: string,
  requested: number
): Promise<void> {
  const originalFile = process.env.ROSTER_HISTORY_FILE;
  const file = path.join(tempDir, `live-${topic.toLowerCase().replace(/\W+/g, "-")}.json`);
  process.env.ROSTER_HISTORY_FILE = file;
  resetRosterHistoryCacheForTests();

  try {
    let previousIds = new Set<string>();
    let lastCharacters: Array<{ id: string; name: string }> = [];

    for (let game = 1; game <= 5; game += 1) {
      const result = await discoverWithMeta(topic, requested);
      const characters = result.characters;

      assert(
        characters.length === requested,
        `${topic} live game ${game} returned ${characters.length} of ${requested}`
      );
      assert(
        new Set(characters.map((character) => character.id)).size ===
          characters.length,
        `${topic} live game ${game} returned duplicate ids`
      );
      assert(
        characters.every(
          (character) =>
            Object.keys(character).every((key) =>
              ["id", "name", "universe", "extract", "imageUrl"].includes(key)
            ) && typeof character.id === "string" && character.id.length > 0
        ),
        `${topic} live game ${game} leaked internal fields`
      );

      const fresh = characters.filter(
        (character) => !previousIds.has(character.id)
      );
      const overlap = characters.length - fresh.length;

      if (game > 1) {
        assert(
          fresh.length >= Math.ceil(characters.length * 0.8),
          `${topic} live game ${game} had only ${fresh.length}/${characters.length} new characters`
        );
        assert(
          overlap <= Math.floor(characters.length * 0.2),
          `${topic} live game ${game} overlapped ${overlap} characters`
        );
      }

      console.log(
        `PASS ${topic} live game ${game}: ${fresh.length} new, ${overlap} repeated` +
          ` | ${characters.map((character) => character.name).join(", ")}`
      );

      previousIds = new Set(characters.map((character) => character.id));
      lastCharacters = characters;
    }

    const history = await getGameHistory(topic);
    assert(
      history.entries.length === 5,
      `${topic} expected 5 recorded games, found ${history.entries.length}`
    );

    // Preview/understanding calls must never read or write rotation history.
    const preview = await discoverWithMeta(topic, 4, {
      ignoreHistory: true,
      recordHistory: false,
    });
    assert(
      preview.characters.length > 0 && preview.meta.historyId === undefined,
      `${topic} preview unexpectedly recorded history`
    );
    assert(
      preview.meta.repeatedCharacterIds.length === 0 &&
        (await getGameHistory(topic)).entries.length === 5,
      `${topic} preview mutated stored rotation history`
    );

    // Simulate API restart and confirm persistent history still points at game 5.
    resetRosterHistoryCacheForTests();
    const context = await getRotationContext(topic);
    assert(
      sameIdSet(
        context.previousCharacterIds,
        lastCharacters.map((character) => character.id)
      ),
      `${topic} persisted previous game did not match game 5 after restart`
    );
    console.log(
      `PASS ${topic} live history: 5 games persisted, previews isolated, and history survived simulated restart`
    );
  } finally {
    if (originalFile === undefined) {
      delete process.env.ROSTER_HISTORY_FILE;
    } else {
      process.env.ROSTER_HISTORY_FILE = originalFile;
    }
    resetRosterHistoryCacheForTests();
  }
}

async function main(): Promise<void> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "cca-rotation-"));

  try {
    testOverlapLimits();
    testUnitRotation();
    testTightUniverseRotation();
    await testPersistentHistory(tempDir);
    await testLiveRotation(tempDir, "Naruto", 10);
    await testLiveRotation(tempDir, "Pokemon", 10);
    console.log("ALL ROTATION AND DUPLICATE-PREVENTION TESTS PASSED");
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
