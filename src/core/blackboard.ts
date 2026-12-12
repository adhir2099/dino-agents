import type { AgentState, MemoryEntry } from './types';

const MAX_MEMORIES = 14;

/**
 * Inserts or refreshes an episodic spatial memory on an agent's blackboard.
 */
export function rememberFact(
  memories: MemoryEntry[],
  fact: {
    kind: MemoryEntry['kind'];
    x: number;
    y: number;
    ttlSeconds?: number;
    source: 'vision' | 'shared';
    sharedBy?: string;
  },
): void {
  const ttl = fact.ttlSeconds ?? (fact.kind === 'hazard' ? 28 : 34);
  const existing = memories.find(
    (m) => m.kind === fact.kind && m.x === fact.x && m.y === fact.y,
  );

  if (existing) {
    existing.confidence = 1;
    existing.ageSeconds = 0;
    existing.ttlSeconds = ttl;
    if (fact.source === 'vision') {
      existing.source = 'vision';
      existing.sharedBy = undefined;
    }
    return;
  }

  memories.unshift({
    id: `${fact.kind}-${fact.x}-${fact.y}`,
    kind: fact.kind,
    x: fact.x,
    y: fact.y,
    confidence: fact.source === 'vision' ? 1 : 0.88,
    ageSeconds: 0,
    ttlSeconds: ttl,
    source: fact.source,
    sharedBy: fact.sharedBy,
  });

  if (memories.length > MAX_MEMORIES) {
    memories.length = MAX_MEMORIES;
  }
}

/**
 * Ages and decays agent spatial memories, pruning expired beliefs.
 */
export function decayMemories(memories: MemoryEntry[], dtSeconds: number): void {
  for (let i = memories.length - 1; i >= 0; i--) {
    const m = memories[i]!;
    m.ageSeconds += dtSeconds;
    m.confidence = Math.max(0, 1 - m.ageSeconds / m.ttlSeconds);
    if (m.ageSeconds >= m.ttlSeconds) {
      memories.splice(i, 1);
    }
  }
}

/**
 * Removes a stale memory when an agent inspects tile (x, y) and confirms the item is gone.
 */
export function forgetFactAt(
  memories: MemoryEntry[],
  kind: MemoryEntry['kind'],
  x: number,
  y: number,
): boolean {
  const idx = memories.findIndex((m) => m.kind === kind && m.x === x && m.y === y);
  if (idx >= 0) {
    memories.splice(idx, 1);
    return true;
  }
  return false;
}

/**
 * Shares high-confidence memories from sender to receiver when allies meet.
 * Returns the number of new facts transferred.
 */
export function shareIntel(sender: AgentState, receiver: AgentState): number {
  let shared = 0;
  for (const mem of sender.memories) {
    if (mem.confidence < 0.45) continue;
    const alreadyKnown = receiver.memories.some(
      (rm) => rm.kind === mem.kind && rm.x === mem.x && rm.y === mem.y,
    );
    if (!alreadyKnown) {
      rememberFact(receiver.memories, {
        kind: mem.kind,
        x: mem.x,
        y: mem.y,
        ttlSeconds: Math.max(12, mem.ttlSeconds - mem.ageSeconds),
        source: 'shared',
        sharedBy: sender.name,
      });
      shared++;
    }
  }
  return shared;
}
