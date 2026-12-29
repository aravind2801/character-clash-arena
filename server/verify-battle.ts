import assert from "node:assert/strict";
import { simulateBattle, type BattleCharacter } from "./src/services/battleService";
import { buildCombatProfile } from "./src/services/powerProfile";
import {
  calculatePokemonTeamBattle,
  pokemonTestTeam1,
  pokemonTestTeam2,
} from "./src/services/pokemonPeakBattle";
import {
  buildAnimeCombatProfile,
  findCanonicalAnimeProfile,
  isAnimeUniverse,
} from "./src/services/animeProfiles";
import {
  animeTestTeam1,
  animeTestTeam2,
  calculateCharacterPower,
  evaluateAnimeBattle,
  explainAnimeBattle,
  type Character as AnimeCharacter,
} from "./src/services/peakStrengthBattle";

let passed = 0;

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

function fighter(
  name: string,
  strength: number,
  powers: string[]
): BattleCharacter {
  return { name, universe: "Test", combat: { strength, powers } };
}

test("battle uses strength instead of character names", () => {
  const weakNamedStrong = simulateBattle(
    [fighter("Weakling", 140, ["Reality Warping"])],
    [fighter("Super God Emperor", 70, ["Flight"])]
  );
  const strongNamedWeak = simulateBattle(
    [fighter("Super God Emperor", 140, ["Reality Warping"])],
    [fighter("Weakling", 70, ["Flight"])]
  );

  assert.equal(weakNamedStrong.winner, "team1");
  assert.equal(strongNamedWeak.winner, "team1");
});

test("battle totals both teams' strength", () => {
  const result = simulateBattle(
    [fighter("A", 70, []), fighter("B", 70, [])],
    [fighter("C", 95, [])]
  );

  assert.equal(result.winner, "team1");
});

test("unique powers break even strength totals", () => {
  const result = simulateBattle(
    [fighter("A", 100, ["Chakra Control", "Sage Mode"])],
    [fighter("B", 100, [])]
  );

  assert.equal(result.winner, "team1");
});

test("identical strength and powers produce a tie", () => {
  const result = simulateBattle(
    [fighter("A", 100, ["Fire Type"])],
    [fighter("Z", 100, ["Fire Type"])]
  );

  assert.equal(result.winner, "tie");
});

test("power text is extracted into strength and named powers", () => {
  const plain = buildCombatProfile({ tier: "strong", text: "" });
  const powered = buildCombatProfile({
    tier: "strong",
    text: "A shinobi who uses chakra, sage mode and a sharingan in battle.",
  });

  assert.ok(powered.strength > plain.strength);
  assert.ok(powered.powers.includes("Chakra Control"));
  assert.ok(powered.powers.includes("Sage Mode"));
  assert.ok(powered.powers.includes("Sharingan"));
});

test("Pokemon profiles use base stats, types and legendary status", () => {
  const rare = buildCombatProfile({
    baseStatTotal: 600,
    types: ["dragon", "flying"],
  });
  const legendary = buildCombatProfile({
    baseStatTotal: 680,
    types: ["psychic"],
    isLegendary: true,
  });

  assert.equal(rare.strength, 120);
  assert.deepEqual(rare.powers, ["Dragon Type", "Flying Type"]);
  assert.equal(legendary.strength, 136);
  assert.ok(legendary.powers.includes("Psychic Type"));
  assert.ok(legendary.powers.includes("Legendary Power"));
});

test("stronger Pokemon base stats win the clash", () => {
  const result = simulateBattle(
    [
      {
        name: "Weak Pokemon",
        combat: buildCombatProfile({ baseStatTotal: 350, types: ["normal"] }),
      },
    ],
    [
      {
        name: "Strong Pokemon",
        combat: buildCombatProfile({ baseStatTotal: 680, types: ["dragon"] }),
      },
    ]
  );

  assert.equal(result.winner, "team2");
});

test("empty teams still lose by default", () => {
  const result = simulateBattle([], [fighter("A", 60, [])]);
  assert.equal(result.winner, "team2");
});

test("100% peak Pokemon battle values Primal Kyogre and Mega Diancie correctly", () => {
  const result = calculatePokemonTeamBattle(pokemonTestTeam1, pokemonTestTeam2);

  assert.equal(result.winner, "Team 1");
  assert.ok(result.team1Score > result.team2Score * 5);
  assert.equal(result.mvp.peakForm, "Primal Kyogre");
  assert.equal(result.mvp.peakBaseStatTotal, 770);
  assert.ok(
    result.appliedBonuses.some(
      (bonus) => bonus.team === "Team 1" && bonus.name === "Weather Offense"
    )
  );
  assert.ok(
    result.appliedBonuses.some(
      (bonus) => bonus.team === "Team 1" && bonus.name === "Weather Speed"
    )
  );
});

test("peak-form Pokemon battle engine drives simulateBattle", () => {
  const toCombat = (member: (typeof pokemonTestTeam1)[number]) =>
    buildCombatProfile({
      baseStatTotal: member.pokemon.peakBaseStatTotal,
      types: member.pokemon.types,
      abilities: member.pokemon.abilities,
      peakSpeed: member.pokemon.peakSpeed,
      peakOffense: member.pokemon.peakOffense,
      peakFormName: member.peakForm,
    });

  const result = simulateBattle(
    pokemonTestTeam1.map((member) => ({
      name: member.name,
      combat: toCombat(member),
    })),
    pokemonTestTeam2.map((member) => ({
      name: member.name,
      combat: toCombat(member),
    }))
  );

  assert.equal(result.winner, "team1");
  assert.ok(result.explanation.includes("Primal Kyogre"));
  assert.ok(/Primordial Sea|Swift Swim/.test(result.explanation));
  const withoutTeamLabels = result.explanation.replace(/Team [12]/g, "Team");
  assert.ok(!/\d/.test(withoutTeamLabels), "explanation must stay qualitative");
});

test("Pokemon with weather and type synergy can beat a larger team", () => {
  const result = simulateBattle(
    [
      {
        name: "Kyogre",
        combat: buildCombatProfile({
          baseStatTotal: 770,
          types: ["water"],
          abilities: ["primordial-sea"],
          peakSpeed: 90,
          peakOffense: 180,
        }),
      },
      {
        name: "Poliwrath",
        combat: buildCombatProfile({
          baseStatTotal: 510,
          types: ["water", "fighting"],
          abilities: ["swift-swim"],
          peakSpeed: 70,
          peakOffense: 95,
        }),
      },
    ],
    [
      {
        name: "Suicune",
        combat: buildCombatProfile({
          baseStatTotal: 580,
          types: ["water"],
          abilities: ["pressure"],
          peakSpeed: 85,
          peakOffense: 90,
        }),
      },
      {
        name: "Iron Crown",
        combat: buildCombatProfile({
          baseStatTotal: 590,
          types: ["steel", "psychic"],
          abilities: ["quark-drive"],
          peakSpeed: 98,
          peakOffense: 122,
        }),
      },
      {
        name: "Baxcalibur",
        combat: buildCombatProfile({
          baseStatTotal: 600,
          types: ["dragon", "ice"],
          abilities: ["thermal-exchange"],
          peakSpeed: 87,
          peakOffense: 145,
        }),
      },
    ]
  );

  assert.equal(result.winner, "team1");
});

function animeBattleCharacter(name: string): BattleCharacter {
  const profile = findCanonicalAnimeProfile(name);
  assert.ok(profile, `${name} must have a canonical anime profile`);
  return {
    name,
    universe: profile.universe,
    combat: buildAnimeCombatProfile({
      name,
      universe: profile.universe,
    }),
  };
}

test("anime canonical profiles expose peak forms, combat styles and signature moves", () => {
  const guyProfile = findCanonicalAnimeProfile("Might Guy");
  assert.ok(guyProfile);
  assert.equal(guyProfile.peakForm, "Eighth Gate of Death");
  assert.ok(guyProfile.styles.includes("Eight Inner Gates"));
  assert.ok(guyProfile.styles.includes("Taijutsu Master"));
  assert.equal(guyProfile.signatureMove, "Night Guy");

  const guy = buildAnimeCombatProfile({ name: "Might Guy", universe: "Naruto" });
  assert.ok(guy.anime);
  assert.equal(guy.anime?.peakForm, "Eighth Gate of Death");
  assert.equal(guy.anime?.shortForm, "Eighth Gate");
  assert.ok(guy.powers.includes("Eight Inner Gates"));
  assert.ok(guy.powers.includes("Taijutsu Master"));
  assert.ok(guy.powers.includes("Night Guy"));

  const lee = buildAnimeCombatProfile({ name: "Rock Lee", universe: "Naruto" });
  assert.equal(lee.anime?.peakForm, "Seventh Gate of Wonder");
  assert.ok(lee.powers.includes("Eight Inner Gates"));
  assert.ok(lee.powers.includes("Taijutsu Master"));

  const sakura = buildAnimeCombatProfile({
    name: "Sakura Haruno",
    universe: "Naruto",
  });
  assert.ok(sakura.powers.includes("Hundred Healings"));
  assert.ok(sakura.powers.includes("Medical Ninjutsu"));

  const boruto = buildAnimeCombatProfile({
    name: "Boruto Uzumaki",
    universe: "Naruto",
  });
  assert.equal(boruto.anime?.peakForm, "Two Blue Vortex (Karma)");
  assert.ok((boruto.powers?.length ?? 0) > 0);
});

test("anime fallback profiles detect taijutsu styles and never return empty powers", () => {
  const fallback = buildAnimeCombatProfile({
    name: "Taijutsu Prodigy",
    universe: "Naruto",
    tier: "very_strong",
    text: "A taijutsu master who opens the Eight Inner Gates and uses Night Guy.",
  });
  assert.ok(fallback.anime);
  assert.equal(fallback.anime?.peakForm, "Eighth Gate of Death");
  assert.ok(fallback.anime?.styles.includes("Eight Inner Gates"));
  assert.ok(fallback.anime?.styles.includes("Taijutsu Master"));
  assert.ok((fallback.powers?.length ?? 0) > 0);
  assert.ok(!fallback.powers?.some((power) => /no signature/i.test(power)));

  const unknown = buildAnimeCombatProfile({
    name: "Mystery Brawler",
    universe: "Naruto",
    tier: "strong",
    text: "A hand-to-hand martial artist.",
  });
  assert.ok((unknown.anime?.styles.length ?? 0) > 0);
  assert.ok((unknown.powers?.length ?? 0) > 0);
});

test("anime universes are detected including franchise variants", () => {
  assert.equal(isAnimeUniverse("Naruto"), true);
  assert.equal(isAnimeUniverse("Naruto Shippuden"), true);
  assert.equal(isAnimeUniverse("Dragon Ball Super"), true);
  assert.equal(isAnimeUniverse("Marvel"), false);
});

test("100% peak anime battle: Might Guy's Team 1 wins easily with MVP Night Guy", () => {
  const result = simulateBattle(
    animeTestTeam1.map((member) => animeBattleCharacter(member.name)),
    animeTestTeam2.map((member) => animeBattleCharacter(member.name))
  );

  assert.equal(result.winner, "team1");
  assert.equal(result.engine, "anime-peak");
  assert.equal(result.mode, "peak");
  assert.equal(result.closeMatch, false);
  assert.ok(result.winChance >= 65, `expected a clear win, got ${result.winChance}`);
  assert.equal(result.mvp?.name, "Might Guy");
  assert.equal(result.mvp?.peakForm, "Eighth Gate of Death");
  assert.equal(result.mvp?.signatureMove, "Night Guy");
  assert.ok(
    result.explanation.includes(
      "Team 1 wins largely due to Might Guy (Eighth Gate) overwhelming Gaara's defenses with Night Guy"
    )
  );
  assert.ok(!/no signature powers/i.test(result.explanation));
  assert.ok(!/\d/.test(result.explanation.replace(/Team [12]/g, "Team")));
  assert.ok(result.breakdown);
  assert.ok((result.breakdown?.team1.rawPower ?? 0) >= (result.breakdown?.team2.rawPower ?? 0));
  assert.ok((result.breakdown?.team1.synergyBonus ?? 99) <= 15);
  assert.ok((result.breakdown?.team2.synergyBonus ?? 99) <= 15);
  assert.ok(result.scoreShare && result.scoreShare.team1 > result.scoreShare.team2);
});

test("anime individual power keeps Peak Tier at least 80% and total synergy at most 15%", () => {
  for (const member of [...animeTestTeam1, ...animeTestTeam2]) {
    const power = calculateCharacterPower(member);
    assert.ok(power.basePower > 0);
    assert.ok(power.statBonus <= power.basePower * 0.2 + 1e-9);
    assert.ok(power.statBonus >= 0);
  }

  const stackedTeam: AnimeCharacter[] = [
    {
      name: "Speed Ace",
      peakForm: "Peak Speed",
      peakTier: 10,
      role: "Striker",
      elements: [],
      styles: ["Eight Inner Gates"],
      speedStat: 100,
      iqStat: 60,
      signatureMove: "Blitz",
    },
    {
      name: "Healer",
      peakForm: "Medic Peak",
      peakTier: 5,
      role: "Healer",
      elements: ["Earth"],
      styles: ["Medical Ninjutsu"],
      speedStat: 50,
      iqStat: 60,
      signatureMove: "Mend",
    },
    {
      name: "Strategist",
      peakForm: "Plan Peak",
      peakTier: 5,
      role: "Strategist",
      elements: ["Shadow"],
      styles: ["Tactical Genius"],
      speedStat: 50,
      iqStat: 99,
      signatureMove: "Plan",
    },
    {
      name: "Hax One",
      peakForm: "Curse Peak",
      peakTier: 5,
      role: "Hax",
      elements: ["Curse"],
      styles: ["Curse"],
      speedStat: 50,
      iqStat: 60,
      signatureMove: "Curse",
    },
    {
      name: "Hax Two",
      peakForm: "Void Peak",
      peakTier: 5,
      role: "Hax",
      elements: ["Void", "Fire"],
      styles: ["Reality Warping"],
      speedStat: 50,
      iqStat: 60,
      signatureMove: "Warp",
    },
  ];
  const weakTeam: AnimeCharacter[] = [
    {
      name: "Rookie",
      peakForm: "Rookie Peak",
      peakTier: 3,
      role: "Striker",
      elements: [],
      styles: [],
      speedStat: 30,
      iqStat: 30,
      signatureMove: "Punch",
    },
  ];
  const stacked = evaluateAnimeBattle(stackedTeam, weakTeam);
  assert.ok(stacked.breakdown.team1.synergyBonus <= 15);
  assert.ok(
    stacked.appliedBonuses
      .filter((bonus) => bonus.team === "Team 1")
      .reduce((total, bonus) => total + bonus.multiplier, 0) <=
      0.15 + 1e-9
  );
});

test("anime combat style tags cannot outweigh a higher Peak Tier", () => {
  const higherTier: AnimeCharacter = {
    name: "Higher Tier",
    peakForm: "Focused Form",
    peakTier: 8.5,
    role: "Striker",
    elements: [],
    styles: [],
    speedStat: 100,
    iqStat: 100,
    signatureMove: "Clean Strike",
  };
  const tagStacked: AnimeCharacter = {
    name: "Tag Stacked",
    peakForm: "Tailed Beast Elemental Form",
    peakTier: 7.5,
    role: "Healer",
    elements: ["Fire", "Water", "Wind"],
    styles: ["Tailed Beast", "Elemental Control", "Medical Ninjutsu", "Curse"],
    speedStat: 100,
    iqStat: 100,
    signatureMove: "Tailed Beast Bomb",
  };

  const duel = evaluateAnimeBattle([higherTier], [tagStacked]);
  assert.equal(duel.winner, "Team 1");
  assert.ok(duel.breakdown.team2.synergyBonus <= 15);
});

test("anime battle flags near-equal teams as a close match and fixture is not close", () => {
  const base: AnimeCharacter = {
    name: "Fighter A",
    peakForm: "Form A",
    peakTier: 8,
    role: "Striker",
    elements: [],
    styles: [],
    speedStat: 80,
    iqStat: 80,
    signatureMove: "Strike",
  };
  const close = evaluateAnimeBattle(
    [base],
    [{ ...base, name: "Fighter B", speedStat: 79 }]
  );
  assert.equal(close.closeMatch, true);

  const fixture = evaluateAnimeBattle(animeTestTeam1, animeTestTeam2);
  assert.equal(fixture.closeMatch, false);
});

test("anime form mode toggle re-simulates with Base form stats and labels", () => {
  const peak = simulateBattle(
    animeTestTeam1.map((member) => animeBattleCharacter(member.name)),
    animeTestTeam2.map((member) => animeBattleCharacter(member.name))
  );
  const base = simulateBattle(
    animeTestTeam1.map((member) => animeBattleCharacter(member.name)),
    animeTestTeam2.map((member) => animeBattleCharacter(member.name)),
    { mode: "base" }
  );

  assert.equal(base.mode, "base");
  assert.equal(base.engine, "anime-peak");
  assert.notEqual(base.winChance, peak.winChance);
  assert.equal(base.mvp?.peakForm, "Base Might Guy");
  assert.ok(base.explanation.includes("Might Guy"));
  assert.ok(!base.explanation.includes("Eighth Gate of Death"));
});

test("anime explanation names the MVP and signature move without numeric stats", () => {
  const evaluation = evaluateAnimeBattle(animeTestTeam1, animeTestTeam2);
  const explanation = explainAnimeBattle(evaluation);
  assert.ok(explanation.includes(evaluation.mvp.name));
  assert.ok(explanation.includes(evaluation.mvp.signatureMove));
  assert.ok(explanation.includes("Night Guy"));
  assert.ok(!/\d/.test(explanation.replace(/Team [12]/g, "Team")));
  assert.ok(!/no signature powers/i.test(explanation));
});

console.log(`\nALL ${passed} BATTLE TESTS PASSED`);
