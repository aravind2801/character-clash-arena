import {
  allocateTierTargets,
  classifyCharacters,
  resetRecentSelections,
  selectBalancedRoster,
  STRENGTH_TIERS,
  TIER_DISTRIBUTION,
  type BalancedCandidate,
  type StrengthTier,
} from "./src/services/characterBalance";
import { discover } from "./src/services/characterDiscovery";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

function makeCandidate(
  id: string,
  tier: StrengthTier,
  popularity = 100
): BalancedCandidate {
  return {
    id,
    name: `Hero ${id}`,
    universe: "Test Universe",
    extract: "",
    imageUrl: "https://example.com/a.png",
    sourcePopularity: popularity,
    fixedTier: tier,
    groupKey: `group-${id}`,
  };
}

function testAllocation(): void {
  const caps: Record<StrengthTier, number> = {
    average: 30,
    strong: 30,
    very_strong: 30,
    rare_elite: 30,
    legendary: 30,
  };

  for (const count of [5, 10, 20, 30]) {
    const totals: Record<StrengthTier, number> = {
      average: 0,
      strong: 0,
      very_strong: 0,
      rare_elite: 0,
      legendary: 0,
    };
    const trials = 4000;

    for (let i = 0; i < trials; i += 1) {
      const targets = allocateTierTargets(count, caps);
      const sum = STRENGTH_TIERS.reduce((total, tier) => total + targets[tier], 0);
      assert(sum === count, `allocation for ${count} produced ${sum}`);

      for (const tier of STRENGTH_TIERS) {
        totals[tier] += targets[tier];
      }
    }

    for (const tier of STRENGTH_TIERS) {
      const averageShare = totals[tier] / trials / count;
      const expected = TIER_DISTRIBUTION[tier];
      assert(
        Math.abs(averageShare - expected) < 0.03,
        `${tier} share for count ${count} was ${averageShare.toFixed(3)}, expected ~${expected}`
      );
    }

    const first = allocateTierTargets(count, caps);
    assert(
      first.legendary <= Math.ceil(count * 0.05 + 0.5),
      "legendary quota too high"
    );
  }

  // A universe without legendary candidates has its share redistributed.
  const noLegendaryCaps: Record<StrengthTier, number> = {
    average: 20,
    strong: 20,
    very_strong: 20,
    rare_elite: 20,
    legendary: 0,
  };
  const redistributed = allocateTierTargets(20, noLegendaryCaps);
  assert(redistributed.legendary === 0, "empty legendary tier received quota");
  assert(
    STRENGTH_TIERS.reduce((sum, tier) => sum + redistributed[tier], 0) === 20,
    "redistribution did not preserve count"
  );
}

function testClassification(): void {
  const plainPool: BalancedCandidate[] = Array.from({ length: 40 }, (_, index) => ({
    id: `plain-${index}`,
    name: `Ordinary Character ${index}`,
    universe: "Slice of Life",
    extract: "",
    imageUrl: "https://example.com/plain.png",
    sourcePopularity: index,
  }));
  const classifiedPlain = classifyCharacters("Slice of Life", plainPool);
  assert(
    classifiedPlain.every((candidate) => candidate.tier !== "legendary"),
    "universe without legendary signals received a legendary character"
  );
  assert(
    new Set(classifiedPlain.map((candidate) => candidate.tier)).size >= 3,
    "plain universe did not receive a strength spread"
  );

  const universeCases: Array<[string, string, StrengthTier[]]> = [
    ["Naruto", "A shinobi who became Hokage and mastered Sage Mode.", ["rare_elite", "legendary"]],
    ["Dragon Ball", "A Saiyan warrior who reached Super Saiyan.", ["rare_elite", "very_strong"]],
    ["Demon Slayer", "A Hashira of the Demon Slayer Corps.", ["rare_elite", "very_strong"]],
    ["Black Clover", "A captain of the Magic Knights and a devil host.", ["rare_elite", "legendary"]],
    ["Marvel", "A legendary cosmic deity from another dimension.", ["legendary"]],
  ];

  for (const [universe, description, allowed] of universeCases) {
    const [classified] = classifyCharacters(universe, [
      {
        id: "test-1",
        name: "Test Character",
        universe,
        extract: "",
        imageUrl: "https://example.com/test.png",
        sourcePopularity: 10,
        classificationText: description,
      },
      ...Array.from({ length: 15 }, (_, index) => ({
        id: `filler-${index}`,
        name: `Filler ${index}`,
        universe,
        extract: "",
        imageUrl: "https://example.com/filler.png",
        sourcePopularity: index,
      })),
    ]);
    assert(
      allowed.includes(classified.tier as StrengthTier),
      `${universe} classified as ${classified.tier}, expected ${allowed.join("/")}`
    );
  }
}

function testSelection(): void {
  resetRecentSelections();

  const pool: BalancedCandidate[] = STRENGTH_TIERS.flatMap((tier) =>
    Array.from({ length: 15 }, (_, index) =>
      makeCandidate(`${tier}-${index}`, tier, 1000 - index)
    )
  );

  const twenty = selectBalancedRoster(pool, 20, { universeKey: "test-20" });
  assert(twenty.length === 20, "selection did not respect requested count");
  assert(new Set(twenty.map((candidate) => candidate.id)).size === 20, "duplicate ids selected");
  assert(
    new Set(twenty.map((candidate) => candidate.groupKey)).size === 20,
    "duplicate groups selected"
  );
  const counts: Record<string, number> = {};
  for (const candidate of twenty) {
    counts[candidate.tier!] = (counts[candidate.tier!] ?? 0) + 1;
  }
  assert(counts.average === 6, `average count was ${counts.average}`);
  assert(counts.strong === 6, `strong count was ${counts.strong}`);
  assert(counts.very_strong === 4, `very_strong count was ${counts.very_strong}`);
  assert(counts.rare_elite === 3, `rare_elite count was ${counts.rare_elite}`);
  assert(counts.legendary === 1, `legendary count was ${counts.legendary}`);

  const first = selectBalancedRoster(pool, 10, { universeKey: "test-random" });
  const second = selectBalancedRoster(pool, 10, { universeKey: "test-random" });
  const keyOf = (selection: BalancedCandidate[]) =>
    selection.map((candidate) => candidate.id).sort().join("|");
  assert(keyOf(first) !== keyOf(second), "consecutive games repeated the same roster");
  assert(
    first.filter((candidate) => second.some((other) => other.id === candidate.id)).length < 10,
    "consecutive games were not varied"
  );
}

function publicShapeOk(characters: Awaited<ReturnType<typeof discover>>): boolean {
  const allowed = new Set(["id", "name", "universe", "extract", "imageUrl"]);
  return characters.every(
    (character) =>
      Object.keys(character).every((key) => allowed.has(key)) &&
      typeof character.id === "string" &&
      character.id.length > 0 &&
      typeof character.name === "string" &&
      character.name.trim().length > 0 &&
      /^https:\/\//i.test(character.imageUrl)
  );
}

async function testLive(): Promise<void> {
  resetRecentSelections();
  const topics = ["Pokemon", "Naruto", "Dragon Ball", "Demon Slayer", "Black Clover"];
  const counts = [5, 10, 20];

  for (const topic of topics) {
    for (const count of counts) {
      const started = Date.now();
      const characters = await discover(topic, count);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);

      assert(characters.length === count, `${topic} x${count} returned ${characters.length}`);
      assert(publicShapeOk(characters), `${topic} x${count} leaked internal fields or bad shape`);
      assert(
        new Set(characters.map((character) => character.id)).size === count,
        `${topic} x${count} returned duplicate ids`
      );
      assert(
        new Set(characters.map((character) => character.name.trim().toLowerCase())).size === count,
        `${topic} x${count} returned duplicate names`
      );

      console.log(
        `PASS ${topic} x${count} (${seconds}s): ${characters
          .map((character) => character.name)
          .join(" | ")}`
      );
    }
  }

  // Repeat the same topic/count and verify the lineup changes between games.
  const firstNaruto = await discover("Naruto", 10);
  const secondNaruto = await discover("Naruto", 10);
  const namesOf = (characters: Awaited<ReturnType<typeof discover>>) =>
    characters.map((character) => character.name).sort().join("|");
  assert(namesOf(firstNaruto) !== namesOf(secondNaruto), "Naruto rosters repeated");
  console.log("PASS randomization: consecutive Naruto rosters differ");
}

async function main(): Promise<void> {
  testAllocation();
  testClassification();
  testSelection();
  console.log("PASS offline allocation, classification and selection tests");

  await testLive();
  console.log("ALL BALANCE TESTS PASSED");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
