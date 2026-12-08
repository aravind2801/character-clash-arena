/**
 * Battle Simulation Service
 *
 * Determines the winner between two teams using canonical character
 * information and a deterministic name-based tiebreaker. The same two
 * lineups always produce the same result.
 */

export interface BattleCharacter {
  name?: string;
  universe?: string;
  extract?: string;
}

export interface BattleOutcome {
  winner: "team1" | "team2" | "tie";
  explanation: string;
  teamAnalysis: string[];
}

function searchableText(character: BattleCharacter): string {
  return `${character.name ?? ""} ${character.extract ?? ""}`.toLowerCase();
}

function countMatches(team: BattleCharacter[], pattern: RegExp): number {
  return team.filter((character) => pattern.test(searchableText(character)))
    .length;
}

function analyzeTeam(team: BattleCharacter[]): string {
  if (team.length === 0) {
    return "An empty team.";
  }

  const heroCount = countMatches(
    team,
    /hero|protagonist|main character|ally|good guys/
  );
  const villainCount = countMatches(
    team,
    /villain|antagonist|main villain|bad guys/
  );
  const majorRoleCount = countMatches(
    team,
    /legend|prince|princess|king|queen|champion|hero of/
  );

  const alignment =
    heroCount > villainCount
      ? "heroic"
      : villainCount > heroCount
        ? "villainous"
        : "balanced";

  const anchor =
    majorRoleCount >= 2
      ? "anchored by multiple major figures"
      : majorRoleCount === 1
        ? "anchored by a major figure"
        : "built around its core roster";

  const universes = new Set(
    team.map((character) => character.universe || "unknown")
  ).size;
  const universeNote =
    universes > 1 ? ` drawn from ${universes} different universes` : "";

  return `A ${alignment} lineup ${anchor}${universeNote}.`;
}

function scoreTeam(team: BattleCharacter[]): number {
  const heroCount = countMatches(
    team,
    /hero|protagonist|main character|ally|good guys/
  );
  const villainCount = countMatches(
    team,
    /villain|antagonist|main villain|bad guys/
  );
  const majorRoleCount = countMatches(
    team,
    /legend|prince|princess|king|queen|champion|hero of/
  );

  return heroCount * 2 + villainCount + majorRoleCount * 3 + team.length;
}

function hashString(value: string): number {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

function lineupHash(team: BattleCharacter[]): number {
  return team.reduce(
    (total, character) => total + (hashString(character.name ?? "") % 97),
    0
  );
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

/**
 * Simulates a battle between two teams and returns a qualitative result.
 * No numeric power values are exposed to the client.
 */
export function simulateBattle(
  team1: BattleCharacter[],
  team2: BattleCharacter[]
): BattleOutcome {
  const safeTeam1 = Array.isArray(team1) ? team1 : [];
  const safeTeam2 = Array.isArray(team2) ? team2 : [];

  if (safeTeam1.length === 0 && safeTeam2.length === 0) {
    return {
      winner: "tie",
      explanation: "Both teams are empty. No battle can occur.",
      teamAnalysis: ["Team 1: Empty", "Team 2: Empty"],
    };
  }

  if (safeTeam1.length === 0) {
    return {
      winner: "team2",
      explanation: `Team 2 wins by default as Team 1 has no characters. ${analyzeTeam(
        safeTeam2
      )}`,
      teamAnalysis: ["Team 1: Empty", analyzeTeam(safeTeam2)],
    };
  }

  if (safeTeam2.length === 0) {
    return {
      winner: "team1",
      explanation: `Team 1 wins by default as Team 2 has no characters. ${analyzeTeam(
        safeTeam1
      )}`,
      teamAnalysis: [analyzeTeam(safeTeam1), "Team 2: Empty"],
    };
  }

  const analysis1 = analyzeTeam(safeTeam1);
  const analysis2 = analyzeTeam(safeTeam2);
  const score1 = scoreTeam(safeTeam1);
  const score2 = scoreTeam(safeTeam2);

  let winner: BattleOutcome["winner"] = "tie";

  if (score1 > score2) {
    winner = "team1";
  } else if (score2 > score1) {
    winner = "team2";
  } else {
    const hash1 = lineupHash(safeTeam1);
    const hash2 = lineupHash(safeTeam2);

    if (hash1 > hash2) {
      winner = "team1";
    } else if (hash2 > hash1) {
      winner = "team2";
    } else if (safeTeam1.length !== safeTeam2.length) {
      winner = safeTeam1.length > safeTeam2.length ? "team1" : "team2";
    }
  }

  const explanation =
    winner === "tie"
      ? `The battle ends in a tie. Neither lineup can break through. Team 1 fields ${lowerFirst(
          analysis1
        )} Team 2 counters with ${lowerFirst(analysis2)}`
      : winner === "team1"
        ? `Team 1 emerges victorious. Team 1 fields ${lowerFirst(
            analysis1
          )} Team 2 counters with ${lowerFirst(analysis2)}`
        : `Team 2 emerges victorious. Team 2 fields ${lowerFirst(
            analysis2
          )} Team 1 counters with ${lowerFirst(analysis1)}`;

  return {
    winner,
    explanation,
    teamAnalysis: [analysis1, analysis2],
  };
}
