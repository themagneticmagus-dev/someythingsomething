import type { CombatEncounter, CombatResolutionPacket, PlayerState } from './gameTypes.ts';

export interface EncounterTiming {
  encounterId: string;
  introMs: number;
  clashStepMs: number;
  clashStepsCount: number;
  shatterHoldMs: number;
  cutInMs: number;
  hitStepMs: number;
  hitEventsCount: number;
  outroMs: number;
  totalMs: number;
}

export function selectFeaturedEncounters(
  encounters: CombatEncounter[],
  players: PlayerState[]
): CombatEncounter[] {
  if (encounters.length <= 2) return encounters;
  const humanIds = new Set(players.filter((p) => !p.isBot).map((p) => p.id));

  const humanEncounters = encounters.filter(
    (e) => humanIds.has(e.leftPlayerId) || humanIds.has(e.rightPlayerId)
  );

  if (humanEncounters.length > 0) {
    // Prioritize human clashes first, then one-sided strikes; cap at 4 for crisp pacing
    const sorted = [...humanEncounters].sort((a, b) => {
      if (a.kind === b.kind) return 0;
      return a.kind === 'clash' ? -1 : 1;
    });
    return sorted.slice(0, 4);
  }

  return encounters.slice(0, 2);
}

export function computeEncounterTiming(enc: CombatEncounter): EncounterTiming {
  const isClash = enc.kind === 'clash' && enc.clashSteps.length > 0;
  const clashStepsCount = isClash ? enc.clashSteps.length : 0;
  const hitEventsCount = Math.max(1, enc.hitEvents.length);

  const introMs = isClash ? 260 : 140;
  const clashStepMs = clashStepsCount > 7 ? 195 : 265;
  const shatterHoldMs = isClash ? 280 : 0;
  const cutInMs = 460;
  const hitStepMs = hitEventsCount > 5 ? 250 : 340;
  const outroMs = 420;

  const totalMs =
    introMs +
    clashStepsCount * clashStepMs +
    shatterHoldMs +
    cutInMs +
    hitEventsCount * hitStepMs +
    outroMs;

  return {
    encounterId: enc.id,
    introMs,
    clashStepMs,
    clashStepsCount,
    shatterHoldMs,
    cutInMs,
    hitStepMs,
    hitEventsCount,
    outroMs,
    totalMs,
  };
}

export function estimateResolutionPlaybackMs(
  resolution: CombatResolutionPacket,
  players: PlayerState[]
): number {
  const featured = selectFeaturedEncounters(resolution.encounters, players);
  if (featured.length === 0) return 1400;
  const totalCutscenesMs = featured.reduce(
    (sum, enc) => sum + computeEncounterTiming(enc).totalMs,
    0
  );
  return Math.min(18000, Math.max(2200, totalCutscenesMs + 450));
}
