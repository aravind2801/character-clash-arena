import {
  allocateTierTargets,
  classifyCharacters,
  selectBalancedRoster,
  STRENGTH_TIERS,
  TIER_DISTRIBUTION,
  type BalancedCandidate,
  type StrengthTier,
} from "./characterBalance";

export interface EngineCheck {
  id: string;
  name: string;
  description: string;
  passed: boolean;
  detail: string;
}

function check(
  id: string,
  name: string,
  description: string,
  run: () => string
): EngineCheck {
  try {
    const detail = run();
    return { id, name, description, passed: true, detail };
  } catch (error) {
    return {
      id,
      name,
      description,
      passed: false,
      detail: error instanceof Error ? error.message : "Check failed",
    };
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function makeCandidate(
  id: string,
  tier: StrengthTier,
  popularity = 100
): BalancedCandidate {
  return {
    id,
    name: `Candidate ${id}`,
    universe: "Engine Test Universe",
    extract: "",
    imageUrl: "https://example.com/candidate.png",
    sourcePopularity: popularity,
    fixedTier: tier,
    groupKey: `group-${id}`,
  };
}

/**
 * Server-side checks for the balanced selection engine. These mirror the
 * offline portion of verify-balance.ts so the Testing tab can show whether
 * the allocation, classification and selection rules are healthy without
 * exposing internal tiers in the game UI.
 */
export function runEngineChecks(): EngineCheck[] {
  const checks: EngineCheck[] = [];

  checks.push(
    check(
      "allocation-totals",
      "Quota allocation totals",
      "Requested roster sizes are always met exactly.",
      () => {
        const caps: Record<StrengthTier, number> = {
          average: 30,
          strong: 30,
          very_strong: 30,
          rare_elite: 30,
          legendary: 30,
        };

        for (const count of [5, 10, 20, 30]) {
          for (let i = 0; i < 500; i += 1) {
            const targets = allocateTierTargets(count, caps);
            const sum = STRENGTH_TIERS.reduce(
              (total, tier) => total + targets[tier],
              0
            );
            assert(sum === count, `count ${count} allocated ${sum}`);
          }
        }

        return "5, 10, 20 and 30-character quotas were filled exactly in 2,000 trials.";
      }
    )
  );

  checks.push(
    check(
      "allocation-ratios",
      "Target tier distribution",
      "Long-run tier shares match the configured distribution.",
      () => {
        const caps: Record<StrengthTier, number> = {
          average: 30,
          strong: 30,
          very_strong: 30,
          rare_elite: 30,
          legendary: 30,
        };
        const trials = 4000;

        for (const count of [10, 20, 30]) {
          const totals: Record<StrengthTier, number> = {
            average: 0,
            strong: 0,
            very_strong: 0,
            rare_elite: 0,
            legendary: 0,
          };

          for (let i = 0; i < trials; i += 1) {
            const targets = allocateTierTargets(count, caps);
            for (const tier of STRENGTH_TIERS) {
              totals[tier] += targets[tier];
            }
          }

          for (const tier of STRENGTH_TIERS) {
            const share = totals[tier] / trials / count;
            const expected = TIER_DISTRIBUTION[tier];
            assert(
              Math.abs(share - expected) < 0.03,
              `count ${count} share ${share.toFixed(3)} drifted from ${expected}`
            );
          }
        }

        return "Tier shares stayed within tolerance across 12,000 simulated rosters.";
      }
    )
  );

  checks.push(
    check(
      "missing-tier",
      "Missing tier redistribution",
      "Universes without a high-end tier still fill the full roster.",
      () => {
        const caps: Record<StrengthTier, number> = {
          average: 20,
          strong: 20,
          very_strong: 20,
          rare_elite: 20,
          legendary: 0,
        };
        const targets = allocateTierTargets(20, caps);
        assert(targets.legendary === 0, "empty tier received a quota");
        const sum = STRENGTH_TIERS.reduce(
          (total, tier) => total + targets[tier],
          0
        );
        assert(sum === 20, `redistributed total was ${sum}, expected 20`);
        return "Disabled tier received no quota and the count was preserved.";
      }
    )
  );

  checks.push(
    check(
      "classification",
      "Universe-aware classification",
      "Franchise strength signals are recognized and never invented.",
      () => {
        const universeCases: Array<[string, string, StrengthTier[]]> = [
          [
            "Naruto",
            "A shinobi who became Hokage and mastered Sage Mode.",
            ["rare_elite", "legendary"],
          ],
          [
            "Dragon Ball",
            "A Saiyan warrior who reached Super Saiyan.",
            ["rare_elite", "very_strong"],
          ],
          [
            "Demon Slayer",
            "A Hashira of the Demon Slayer Corps.",
            ["rare_elite", "very_strong"],
          ],
          [
            "Black Clover",
            "A captain of the Magic Knights and a devil host.",
            ["rare_elite", "legendary"],
          ],
          [
            "Slice of Life",
            "A shopkeeper in a quiet town.",
            ["average", "strong"],
          ],
        ];

        for (const [universe, description, allowed] of universeCases) {
          const pool: BalancedCandidate[] = [
            {
              id: "signal",
              name: "Signal Character",
              universe,
              extract: "",
              imageUrl: "https://example.com/signal.png",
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
          ];
          const [classified] = classifyCharacters(universe, pool);
          assert(
            allowed.includes(classified.tier as StrengthTier),
            `${universe} classified unexpectedly as ${classified.tier}`
          );
        }

        const plainPool: BalancedCandidate[] = Array.from(
          { length: 40 },
          (_, index) => ({
            id: `plain-${index}`,
            name: `Ordinary Character ${index}`,
            universe: "Slice of Life",
            extract: "",
            imageUrl: "https://example.com/plain.png",
            sourcePopularity: index,
          })
        );
        const classifiedPlain = classifyCharacters("Slice of Life", plainPool);
        assert(
          classifiedPlain.every(
            (candidate) => candidate.tier !== "legendary"
          ),
          "a universe without legendary signals received a legendary tier"
        );
        assert(
          new Set(classifiedPlain.map((candidate) => candidate.tier)).size >= 3,
          "ordinary universe did not receive a strength spread"
        );

        return "Franchise signals and generic fallbacks both behaved as expected.";
      }
    )
  );

  checks.push(
    check(
      "selection-uniqueness",
      "Roster count and uniqueness",
      "Selected rosters respect count, duplicate and group constraints.",
      () => {
        const pool: BalancedCandidate[] = STRENGTH_TIERS.flatMap((tier) =>
          Array.from({ length: 15 }, (_, index) =>
            makeCandidate(`${tier}-${index}`, tier, 1000 - index)
          )
        );

        for (const count of [5, 10, 20, 30]) {
          const roster = selectBalancedRoster(pool, count, {
            universeKey: `engine-count-${count}`,
          });
          assert(
            roster.length === count,
            `requested ${count}, received ${roster.length}`
          );
          assert(
            new Set(roster.map((candidate) => candidate.id)).size === count,
            `duplicate ids in ${count}-character roster`
          );
          assert(
            new Set(roster.map((candidate) => candidate.groupKey)).size === count,
            `duplicate groups in ${count}-character roster`
          );
        }

        return "5, 10, 20 and 30-character rosters were complete and unique.";
      }
    )
  );

  checks.push(
    check(
      "selection-freshness",
      "Consecutive roster freshness",
      "Repeated games in the same universe produce different lineups.",
      () => {
        const pool: BalancedCandidate[] = STRENGTH_TIERS.flatMap((tier) =>
          Array.from({ length: 15 }, (_, index) =>
            makeCandidate(`${tier}-${index}`, tier, 1000 - index)
          )
        );
        const keyOf = (roster: BalancedCandidate[]) =>
          roster
            .map((candidate) => candidate.id)
            .sort()
            .join("|");
        const first = selectBalancedRoster(pool, 10, {
          universeKey: "engine-freshness",
        });
        const second = selectBalancedRoster(pool, 10, {
          universeKey: "engine-freshness",
        });
        assert(
          keyOf(first) !== keyOf(second),
          "two consecutive games selected the same roster"
        );

        const counts: Record<string, number> = {};
        for (const candidate of selectBalancedRoster(pool, 20, {
          universeKey: "engine-exact-shape",
        })) {
          counts[candidate.tier ?? "average"] =
            (counts[candidate.tier ?? "average"] ?? 0) + 1;
        }
        assert(counts.average === 6, `average count was ${counts.average}`);
        assert(counts.strong === 6, `strong count was ${counts.strong}`);
        assert(
          counts.very_strong === 4,
          `very strong count was ${counts.very_strong}`
        );
        assert(
          counts.rare_elite === 3,
          `rare elite count was ${counts.rare_elite}`
        );
        assert(
          counts.legendary === 1,
          `legendary count was ${counts.legendary}`
        );

        return "Consecutive 10-character rosters differed and the 20-character shape matched.";
      }
    )
  );

  return checks;
}
