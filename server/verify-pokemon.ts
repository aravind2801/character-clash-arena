import {
  discoverFromPokemonDetailed,
  type PokemonDiscoveryDetails,
} from "./src/services/characterDiscovery";
import type { StrengthTier } from "./src/services/characterBalance";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

function tierCounts(details: PokemonDiscoveryDetails): Record<StrengthTier, number> {
  const counts: Record<StrengthTier, number> = {
    average: 0,
    strong: 0,
    very_strong: 0,
    rare_elite: 0,
    legendary: 0,
  };

  for (const candidate of details.selected) {
    const tier = (candidate.fixedTier ?? "average") as StrengthTier;
    counts[tier] += 1;
  }

  return counts;
}

function generationOf(candidate: {
  traits?: string[];
}): string {
  const trait = (candidate.traits ?? []).find((value) =>
    value.startsWith("generation:")
  );
  return trait ? trait.slice("generation:".length) : "unknown";
}

async function main(): Promise<void> {
  const trials = 12;
  const combinations = new Set<string>();
  const legendaryNames = new Set<string>();
  const legendaryGenerations = new Set<string>();
  let basicTotal = 0;
  let multiLegendaryRuns = 0;

  for (let trial = 0; trial < trials; trial += 1) {
    const details = await discoverFromPokemonDetailed("Pokemon", 10);
    const selected = details.selected;

    assert(
      details.characters.length === 10 && selected.length === 10,
      `trial ${trial + 1} returned ${selected.length} of 10`
    );
    assert(
      new Set(selected.map((candidate) => candidate.id)).size === 10,
      `trial ${trial + 1} returned duplicate ids`
    );
    assert(
      new Set(selected.map((candidate) => candidate.name.trim().toLowerCase()))
        .size === 10,
      `trial ${trial + 1} returned duplicate names`
    );
    assert(
      new Set(selected.map((candidate) => candidate.groupKey)).size === 10,
      `trial ${trial + 1} returned duplicate evolutionary families`
    );

    const allowedFields = new Set([
      "id",
      "name",
      "universe",
      "extract",
      "imageUrl",
      "combat",
    ]);
    for (const character of details.characters) {
      assert(
        Object.keys(character).every((key) => allowedFields.has(key)),
        `trial ${trial + 1} leaked internal fields in the public roster`
      );
    }

    const counts = tierCounts(details);
    basicTotal += counts.average;

    assert(
      counts.average <= 1,
      `trial ${trial + 1} included ${counts.average} weak basic picks`
    );
    assert(
      counts.strong === 2,
      `trial ${trial + 1} had ${counts.strong} medium evolved picks, expected 2`
    );
    assert(
      counts.very_strong === 3,
      `trial ${trial + 1} had ${counts.very_strong} strong picks, expected 3`
    );
    assert(
      counts.rare_elite === 2,
      `trial ${trial + 1} had ${counts.rare_elite} rare/epic picks, expected 2`
    );
    assert(
      counts.legendary >= 2 && counts.legendary <= 3,
      `trial ${trial + 1} had ${counts.legendary} legendary/mythical picks, expected 2-3`
    );
    assert(
      counts.very_strong + counts.rare_elite === 5,
      `trial ${trial + 1} lacked strong non-legendary picks`
    );

    if (counts.legendary >= 2) {
      multiLegendaryRuns += 1;
    }

    const legendaryCandidates = selected.filter(
      (candidate) => candidate.fixedTier === "legendary"
    );
    for (const candidate of legendaryCandidates) {
      legendaryNames.add(candidate.name);
      legendaryGenerations.add(generationOf(candidate));
    }

    const combinationKey = selected
      .map((candidate) => candidate.id)
      .sort()
      .join("|");
    assert(
      !combinations.has(combinationKey),
      `trial ${trial + 1} repeated a previous selection`
    );
    combinations.add(combinationKey);

    console.log(
      `PASS Pokemon x10 run ${trial + 1}: ` +
        `basic ${counts.average}, medium ${counts.strong}, strong ${counts.very_strong}, ` +
        `rare/epic ${counts.rare_elite}, legendary/mythical ${counts.legendary} | ` +
        selected
          .map((candidate) => `${candidate.name} (${candidate.fixedTier})`)
          .join(", ")
    );
  }

  assert(
    multiLegendaryRuns === trials,
    `only ${multiLegendaryRuns} of ${trials} runs contained multiple legendary picks`
  );
  assert(
    legendaryGenerations.size >= 3,
    `legendary picks only came from ${legendaryGenerations.size} generations`
  );
  assert(
    legendaryNames.size >= 6,
    `only ${legendaryNames.size} different legendary/mythical Pokemon appeared across ${trials} runs`
  );
  assert(
    basicTotal / trials <= 0.75,
    `weak basic Pokemon were not rare enough (average ${(basicTotal / trials).toFixed(2)} per run)`
  );

  // Other roster sizes should still respect the requested count and cap basics.
  for (const count of [5, 20, 30]) {
    const details = await discoverFromPokemonDetailed("Pokemon", count);
    const counts = tierCounts(details);
    assert(
      details.characters.length === count,
      `Pokemon x${count} returned ${details.characters.length}`
    );
    assert(
      new Set(details.selected.map((candidate) => candidate.groupKey)).size === count,
      `Pokemon x${count} returned duplicate families`
    );
    assert(
      counts.average <= 1,
      `Pokemon x${count} exceeded the basic cap`
    );
    assert(
      counts.legendary >= (count >= 20 ? 2 : 1),
      `Pokemon x${count} only included ${counts.legendary} legendary/mythical picks`
    );
    console.log(
      `PASS Pokemon x${count}: basic ${counts.average}, medium ${counts.strong}, ` +
        `strong ${counts.very_strong}, rare/epic ${counts.rare_elite}, ` +
        `legendary/mythical ${counts.legendary}`
    );
  }

  console.log(
    `PASS diversity: ${trials} unique rosters, ${legendaryNames.size} different legendary/mythical names across ${legendaryGenerations.size} generations`
  );
  console.log(
    `PASS weak basics rare: ${basicTotal}/${trials} runs included a basic pick, never more than 1`
  );
  console.log("ALL POKEMON SELECTION TESTS PASSED");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
