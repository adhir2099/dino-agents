import { describe, expect, it } from 'vitest';
import { DinoWorld } from '../core';
import { renderBehaviorTreeSvg } from '../ui/bt-svg';
import { parseOfflineNaturalCommand } from '../ui/commander';

describe('SVG Behavior Tree Renderer & Tactical NL Commander', () => {
  it('renders a valid SVG trace diagram for an active agent', () => {
    const world = new DinoWorld(101);
    world.step(0.05);
    const svg = renderBehaviorTreeSvg(world.agents[0]!.btTrace);

    expect(svg).toContain('<svg');
    expect(svg).toContain('Agent Brain');
    expect(svg).toContain('Evade Hazard');
  });

  it('parses compound offline natural-language commands into per-agent directives', () => {
    const orders = parseOfflineNaturalCommand(
      'Tricera and Volt-Bot clear hazards while Rex forages, Raptor guard camp',
    );

    expect(orders).toEqual([
      expect.objectContaining({ agentId: 'tricera', directive: 'clear-hazards' }),
      expect.objectContaining({ agentId: 'voltbot', directive: 'clear-hazards' }),
      expect.objectContaining({ agentId: 'rex', directive: 'forage' }),
      expect.objectContaining({ agentId: 'raptor', directive: 'guard-camp' }),
    ]);
  });
});
