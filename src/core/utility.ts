import type { AgentState, UtilityScores } from './types';

function clampScore(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val)));
}

/**
 * Computes normalized 0-100 Utility AI response curves for an agent's competing drives.
 */
export function computeUtilityScores(
  agent: AgentState,
  nearestHazardDist: number | null,
  hasNearbyAllyToBrief: boolean,
): UtilityScores {
  // 1. Survive urgency spikes nonlinearly when an unhandled hazard is close
  let survive = 100 - agent.safety;
  if (nearestHazardDist !== null && !agent.canClearHazards) {
    if (nearestHazardDist < 3.6) {
      survive = Math.max(survive, 95 - nearestHazardDist * 10);
    } else if (nearestHazardDist < 5.5) {
      survive = Math.max(survive, 55);
    }
  }

  // 2. Recharge curve rises steeply once energy dips below 45%
  const deficit = Math.max(0, 100 - agent.energy);
  const recharge =
    agent.energy < 32
      ? 75 + (32 - agent.energy) * 0.8
      : Math.pow(deficit / 100, 1.8) * 80;

  // 3. Cooperate peaks when holding fresh hazard/resource intel near an uninformed teammate
  const cooperate =
    hasNearbyAllyToBrief && agent.shareCooldown <= 0 ? 74 : agent.memories.length > 0 ? 22 : 5;

  // 4. Work (deliver carried resource, neutralize hazard, or harvest known target)
  const hasKnownTarget = agent.memories.some(
    (m) =>
      m.kind === agent.preferredResource ||
      (agent.canClearHazards && m.kind === 'hazard'),
  );
  let work = agent.carrying ? 86 : hasKnownTarget ? 68 : 34;
  if (agent.directive === 'forage' || agent.directive === 'clear-hazards') {
    work = Math.max(work, 88);
  }

  // 5. Explore / patrol drive
  let explore = 30 + agent.curiosity * 0.45;
  if (agent.directive === 'patrol' || agent.directive === 'guard-camp') {
    explore = Math.max(explore, 82);
  }

  return {
    survive: clampScore(survive),
    recharge: clampScore(recharge),
    cooperate: clampScore(cooperate),
    work: clampScore(work),
    explore: clampScore(explore),
  };
}
