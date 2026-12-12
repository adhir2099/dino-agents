import { describe, expect, it } from 'vitest';
import {
  ActionNode,
  ConditionNode,
  InverterNode,
  SelectorNode,
  SequenceNode,
  evaluateBehaviorTree,
  findPath,
} from '../core';

describe('Behavior Tree Engine & A* Pathfinding', () => {
  it('evaluates Selector, Sequence, Inverter, and records accurate node traces', () => {
    interface Ctx {
      danger: boolean;
      battery: number;
    }

    const tree = new SelectorNode<Ctx>('root', 'Root', [
      new SequenceNode<Ctx>('seq-danger', 'DangerSeq', [
        new ConditionNode<Ctx>('c-danger', 'IsDanger', (c) => c.danger),
        new ActionNode<Ctx>('a-flee', 'Flee', () => 'running'),
      ]),
      new SequenceNode<Ctx>('seq-work', 'WorkSeq', [
        new InverterNode<Ctx>(
          'inv-empty',
          'NotEmpty',
          new ConditionNode<Ctx>('c-empty', 'Empty', (c) => c.battery <= 0),
        ),
        new ActionNode<Ctx>('a-work', 'Work', () => 'success'),
      ]),
    ]);

    const res1 = evaluateBehaviorTree(tree, { danger: true, battery: 80 });
    expect(res1.status).toBe('running');
    expect(res1.trace.children[0]?.status).toBe('running');
    // Unvisited second branch stays 'idle'
    expect(res1.trace.children[1]?.status).toBe('idle');

    const res2 = evaluateBehaviorTree(tree, { danger: false, battery: 80 });
    expect(res2.status).toBe('success');
    expect(res2.trace.children[0]?.status).toBe('failure');
    expect(res2.trace.children[1]?.status).toBe('success');
  });

  it('finds shortest obstacle-avoiding paths without diagonal corner-cutting', () => {
    // 6x5 grid with a vertical wall blocking x=3 except at y=4
    const blocked = new Set(['3,0', '3,1', '3,2', '3,3']);
    const walkable = (x: number, y: number) => !blocked.has(`${x},${y}`);

    const path = findPath(6, 5, walkable, { x: 1, y: 1 }, { x: 5, y: 1 });
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ x: 5, y: 1 });
    for (const step of path) {
      expect(walkable(step.x, step.y)).toBe(true);
    }

    // Prevent squeezing diagonally between two touching diagonal walls (1,0) and (0,1)
    const diagWalls = new Set(['1,0', '0,1']);
    const tightWalk = (x: number, y: number) => !diagWalls.has(`${x},${y}`);
    const trapped = findPath(3, 3, tightWalk, { x: 0, y: 0 }, { x: 2, y: 2 });
    expect(trapped).toEqual([]);
  });
});
