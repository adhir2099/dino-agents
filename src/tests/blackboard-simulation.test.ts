import { describe, expect, it } from 'vitest';
import {
  DinoWorld,
  decayMemories,
  forgetFactAt,
  rememberFact,
  shareIntel,
  type MemoryEntry,
} from '../core';

describe('Blackboard Memory & Multi-Agent Habitat Simulation', () => {
  it('stores, decays, prunes, and socially shares spatial memories', () => {
    const memories: MemoryEntry[] = [];
    rememberFact(memories, { kind: 'berry', x: 4, y: 7, ttlSeconds: 10, source: 'vision' });
    expect(memories).toHaveLength(1);
    expect(memories[0]?.confidence).toBe(1);

    decayMemories(memories, 5);
    expect(memories[0]?.confidence).toBeCloseTo(0.5, 2);

    const world = new DinoWorld(42);
    const raptor = world.agents.find((a) => a.id === 'raptor')!;
    const rex = world.agents.find((a) => a.id === 'rex')!;
    raptor.memories = [];
    rex.memories = [];

    rememberFact(raptor.memories, { kind: 'berry', x: 2, y: 2, source: 'vision' });
    const count = shareIntel(raptor, rex);
    expect(count).toBe(1);
    expect(rex.memories[0]?.source).toBe('shared');
    expect(rex.memories[0]?.sharedBy).toBe('Raptor');

    expect(forgetFactAt(rex.memories, 'berry', 2, 2)).toBe(true);
    expect(rex.memories).toHaveLength(0);
  });

  it('triggers Evade Hazard on foragers and Neutralize Hazard on guardians', () => {
    const world = new DinoWorld(2099);
    const rex = world.agents.find((a) => a.id === 'rex')!;
    const tricera = world.agents.find((a) => a.id === 'tricera')!;

    // Drop a hazard right next to Rex (forager) -> must evade
    world.spawnItem('hazard', Math.floor(rex.x) - 1, Math.floor(rex.y));
    world.step(0.05);
    expect(rex.activeBranch).toBe('Evade Hazard');

    // Drop a hazard next to Tricera (guardian) -> must intercept & neutralize it
    const hx = Math.floor(tricera.x) + 1;
    const hy = Math.floor(tricera.y);
    world.spawnItem('hazard', hx, hy);
    for (let i = 0; i < 60; i++) {
      world.step(0.06);
    }
    expect(world.stats.hazardsNeutralized).toBeGreaterThanOrEqual(1);
  });

  it('switches to Recharge Energy when drained and recovers on solar pad', () => {
    const world = new DinoWorld(2099);
    const bot = world.agents.find((a) => a.id === 'voltbot')!;

    world.drainAgentEnergy('voltbot');
    world.step(0.05);
    expect(bot.activeBranch).toBe('Recharge Energy');

    // Simulate enough ticks to navigate to pad and charge up
    for (let i = 0; i < 160; i++) {
      world.step(0.06);
    }
    expect(bot.energy).toBeGreaterThan(50);
  });
});
