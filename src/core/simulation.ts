import { decayMemories, forgetFactAt, rememberFact, shareIntel } from './blackboard';
import {
  ActionNode,
  type BtNode,
  ConditionNode,
  SelectorNode,
  SequenceNode,
  evaluateBehaviorTree,
} from './bt';
import { findPath } from './pathfinding';
import type {
  AgentRoleDirective,
  AgentState,
  CommanderOrder,
  EntityItemKind,
  GridPoint,
  TileKind,
  WorldEvent,
  WorldItem,
  WorldStats,
} from './types';
import { computeUtilityScores } from './utility';

export const GRID_WIDTH = 22;
export const GRID_HEIGHT = 15;
export const VERSION = '1.0.0';

interface BtAgentContext {
  world: DinoWorld;
  agent: AgentState;
  dt: number;
  nearestHazard: WorldItem | null;
  nearestHazardDist: number | null;
  allyToBrief: AgentState | null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function buildAgentBehaviorTree(): BtNode<BtAgentContext> {
  return new SelectorNode<BtAgentContext>('root', 'Agent Brain (Selector)', [
    new SequenceNode<BtAgentContext>('seq-evade', 'Evade Hazard', [
      new ConditionNode<BtAgentContext>('cond-danger', 'Hazard Danger?', ({ agent, nearestHazardDist }) => {
        if (agent.canClearHazards && agent.energy >= 28 && agent.directive !== 'forage') {
          return false;
        }
        return nearestHazardDist !== null && nearestHazardDist < 3.4;
      }),
      new ActionNode<BtAgentContext>('act-flee', 'Flee to Safe Tile', (ctx) =>
        ctx.world.executeFleeAction(ctx.agent, ctx.nearestHazard, ctx.dt),
      ),
    ]),

    new SequenceNode<BtAgentContext>('seq-recharge', 'Recharge Energy', [
      new ConditionNode<BtAgentContext>(
        'cond-low-energy',
        'Needs Charge?',
        ({ agent }) => agent.energy < 32 || agent.isRecharging,
      ),
      new ActionNode<BtAgentContext>('act-recharge', 'Dock at Pad / Camp', (ctx) =>
        ctx.world.executeRechargeAction(ctx.agent, ctx.dt),
      ),
    ]),

    new SequenceNode<BtAgentContext>('seq-share', 'Share Intel', [
      new ConditionNode<BtAgentContext>(
        'cond-ally-brief',
        'Ally Needs Intel?',
        ({ agent, allyToBrief }) => allyToBrief !== null && agent.shareCooldown <= 0,
      ),
      new ActionNode<BtAgentContext>('act-broadcast', 'Sync Memory Map', (ctx) =>
        ctx.world.executeShareAction(ctx.agent, ctx.allyToBrief),
      ),
    ]),

    new SequenceNode<BtAgentContext>('seq-clear-hazard', 'Neutralize Hazard', [
      new ConditionNode<BtAgentContext>('cond-can-clear', 'Clearable Hazard?', ({ agent }) => {
        if (agent.directive === 'forage' || agent.directive === 'guard-camp') return false;
        if (!agent.canClearHazards && agent.directive !== 'clear-hazards') return false;
        return agent.memories.some((m) => m.kind === 'hazard');
      }),
      new ActionNode<BtAgentContext>('act-clear', 'Stomp / Zap Hazard', (ctx) =>
        ctx.world.executeClearHazardAction(ctx.agent, ctx.dt),
      ),
    ]),

    new SequenceNode<BtAgentContext>('seq-deliver', 'Deliver Cargo', [
      new ConditionNode<BtAgentContext>(
        'cond-carrying',
        'Carrying Cargo?',
        ({ agent }) => agent.carrying !== null,
      ),
      new ActionNode<BtAgentContext>('act-deliver', 'Deposit at Campfire', (ctx) =>
        ctx.world.executeDeliverAction(ctx.agent, ctx.dt),
      ),
    ]),

    new SequenceNode<BtAgentContext>('seq-harvest', 'Harvest Resource', [
      new ConditionNode<BtAgentContext>('cond-resource', 'Known Resource?', ({ agent }) => {
        if (agent.directive === 'patrol' || agent.directive === 'guard-camp') return false;
        return agent.memories.some((m) => m.kind === 'berry' || m.kind === 'scrap');
      }),
      new ActionNode<BtAgentContext>('act-harvest', 'Navigate & Gather', (ctx) =>
        ctx.world.executeHarvestAction(ctx.agent, ctx.dt),
      ),
    ]),

    new ActionNode<BtAgentContext>('act-patrol', 'Scout & Patrol', (ctx) =>
      ctx.world.executePatrolAction(ctx.agent, ctx.dt),
    ),
  ]);
}

export class DinoWorld {
  public readonly width = GRID_WIDTH;
  public readonly height = GRID_HEIGHT;
  public tiles: TileKind[][] = [];
  public items: WorldItem[] = [];
  public agents: AgentState[] = [];
  public events: WorldEvent[] = [];
  public stats: WorldStats = {
    tick: 0,
    elapsedSeconds: 0,
    berriesDelivered: 0,
    scrapDelivered: 0,
    hazardsNeutralized: 0,
    intelShares: 0,
  };

  private readonly rng: () => number;
  private readonly tree: BtNode<BtAgentContext>;
  private nextItemId = 1;
  private nextEventId = 1;
  private respawnTimer = 0;

  public readonly campTiles: GridPoint[] = [
    { x: 10, y: 7 },
    { x: 11, y: 7 },
  ];

  public readonly padTiles: GridPoint[] = [
    { x: 3, y: 3 },
    { x: 18, y: 11 },
  ];

  constructor(seed = 2099) {
    this.rng = mulberry32(seed);
    this.tree = buildAgentBehaviorTree();
    this.reset();
  }

  public reset(): void {
    this.tiles = Array.from({ length: this.height }, () =>
      Array.from({ length: this.width }, () => 'grass' as TileKind),
    );
    this.items = [];
    this.events = [];
    this.nextItemId = 1;
    this.nextEventId = 1;
    this.respawnTimer = 0;
    this.stats = {
      tick: 0,
      elapsedSeconds: 0,
      berriesDelivered: 0,
      scrapDelivered: 0,
      hazardsNeutralized: 0,
      intelShares: 0,
    };

    // Sculpt pond
    for (const [wx, wy] of [
      [5, 9],
      [6, 9],
      [5, 10],
      [6, 10],
      [7, 10],
    ] as const) {
      this.setTile(wx, wy, 'water');
    }

    // Sculpt rock ridges (creating interesting A* chokepoints)
    for (const [rx, ry] of [
      [8, 3],
      [8, 4],
      [8, 5],
      [14, 4],
      [15, 4],
      [14, 9],
      [14, 10],
      [14, 11],
    ] as const) {
      this.setTile(rx, ry, 'wall');
    }

    for (const c of this.campTiles) this.setTile(c.x, c.y, 'camp');
    for (const p of this.padTiles) this.setTile(p.x, p.y, 'pad');

    const dummyTrace = {
      id: 'root',
      label: 'Agent Brain (Selector)',
      kind: 'selector' as const,
      status: 'idle' as const,
      children: [],
    };

    this.agents = [
      {
        id: 'rex',
        name: 'Rex',
        species: 'rex',
        roleTitle: 'Berry Forager',
        color: 0x22c55e,
        x: 9.5,
        y: 7.5,
        facing: 1,
        walkPhase: 0,
        energy: 86,
        safety: 100,
        curiosity: 65,
        carrying: null,
        deliveries: 0,
        hazardsCleared: 0,
        thought: '🦖 Ready to forage berries!',
        activeBranch: 'Scout & Patrol',
        directive: 'auto',
        visionRadius: 5.4,
        speed: 3.1,
        canClearHazards: false,
        preferredResource: 'berry',
        path: [],
        target: null,
        memories: [],
        utility: { survive: 0, recharge: 10, cooperate: 5, work: 40, explore: 60 },
        btTrace: dummyTrace,
        shareCooldown: 0,
        isRecharging: false,
      },
      {
        id: 'tricera',
        name: 'Tricera',
        species: 'tricera',
        roleTitle: 'Habitat Guardian',
        color: 0xf59e0b,
        x: 12.5,
        y: 6.5,
        facing: 1,
        walkPhase: 1.2,
        energy: 92,
        safety: 100,
        curiosity: 55,
        carrying: null,
        deliveries: 0,
        hazardsCleared: 0,
        thought: '🦕 Patrolling habitat perimeter',
        activeBranch: 'Scout & Patrol',
        directive: 'auto',
        visionRadius: 5.2,
        speed: 2.7,
        canClearHazards: true,
        preferredResource: 'berry',
        path: [],
        target: null,
        memories: [],
        utility: { survive: 0, recharge: 8, cooperate: 5, work: 45, explore: 55 },
        btTrace: dummyTrace,
        shareCooldown: 0,
        isRecharging: false,
      },
      {
        id: 'raptor',
        name: 'Raptor',
        species: 'raptor',
        roleTitle: 'Recon Scout',
        color: 0x38bdf8,
        x: 9.5,
        y: 5.5,
        facing: -1,
        walkPhase: 2.4,
        energy: 78,
        safety: 100,
        curiosity: 92,
        carrying: null,
        deliveries: 0,
        hazardsCleared: 0,
        thought: '🦎 Scanning sector for intel',
        activeBranch: 'Scout & Patrol',
        directive: 'auto',
        visionRadius: 6.8,
        speed: 3.9,
        canClearHazards: false,
        preferredResource: 'berry',
        path: [],
        target: null,
        memories: [],
        utility: { survive: 0, recharge: 14, cooperate: 20, work: 35, explore: 75 },
        btTrace: dummyTrace,
        shareCooldown: 0,
        isRecharging: false,
      },
      {
        id: 'voltbot',
        name: 'Volt-Bot',
        species: 'voltbot',
        roleTitle: 'Scrap & Hazard Bot',
        color: 0xa855f7,
        x: 12.5,
        y: 8.5,
        facing: 1,
        walkPhase: 0.7,
        energy: 74,
        safety: 100,
        curiosity: 70,
        carrying: null,
        deliveries: 0,
        hazardsCleared: 0,
        thought: '🤖 Calibrating sensors & A* grid',
        activeBranch: 'Scout & Patrol',
        directive: 'auto',
        visionRadius: 5.8,
        speed: 3.3,
        canClearHazards: true,
        preferredResource: 'scrap',
        path: [],
        target: null,
        memories: [],
        utility: { survive: 0, recharge: 18, cooperate: 10, work: 50, explore: 62 },
        btTrace: dummyTrace,
        shareCooldown: 0,
        isRecharging: false,
      },
    ];

    // Seed initial berries, scrap, and one anomaly hazard so action starts immediately
    const initialSpawns: Array<[EntityItemKind, number, number]> = [
      ['berry', 2, 6],
      ['berry', 4, 12],
      ['berry', 16, 2],
      ['berry', 19, 6],
      ['berry', 11, 13],
      ['scrap', 5, 2],
      ['scrap', 17, 8],
      ['scrap', 19, 13],
      ['hazard', 13, 3],
    ];
    for (const [kind, ix, iy] of initialSpawns) {
      this.spawnItem(kind, ix, iy, true);
    }

    this.logEvent('info', 'Habitat online — click any dino or bot to inspect its live Behavior Tree.');
    // Prime initial traces
    this.step(0.05);
  }

  public getTile(x: number, y: number): TileKind {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 'wall';
    return this.tiles[y]?.[x] ?? 'wall';
  }

  public setTile(x: number, y: number, kind: TileKind): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const row = this.tiles[y];
    if (row) row[x] = kind;
  }

  public isWalkable = (x: number, y: number): boolean => {
    const t = this.getTile(x, y);
    return t !== 'wall' && t !== 'water';
  };

  public spawnItem(kind: EntityItemKind, tx: number, ty: number, silent = false): WorldItem | null {
    const x = Math.floor(tx);
    const y = Math.floor(ty);
    if (!this.isWalkable(x, y)) return null;
    const tile = this.getTile(x, y);
    if (tile === 'camp' || tile === 'pad') return null;

    // Replace existing item on same tile
    const existingIdx = this.items.findIndex((it) => it.x === x && it.y === y);
    if (existingIdx >= 0) this.items.splice(existingIdx, 1);

    const item: WorldItem = {
      id: `item-${this.nextItemId++}`,
      kind,
      x,
      y,
      integrity: kind === 'hazard' ? 100 : 1,
    };
    this.items.push(item);

    if (!silent) {
      const label =
        kind === 'hazard' ? '⚡ Storm Anomaly' : kind === 'berry' ? '🍓 Berry Bush' : '⚙️ Alloy Scrap';
      this.logEvent(kind === 'hazard' ? 'warn' : 'info', `Spawned ${label} at (${x}, ${y}).`);
    }
    return item;
  }

  public toggleWall(tx: number, ty: number): boolean {
    const x = Math.floor(tx);
    const y = Math.floor(ty);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const cur = this.getTile(x, y);
    if (cur === 'camp' || cur === 'pad' || cur === 'water') return false;

    // Avoid trapping an agent directly inside a wall
    if (
      cur === 'grass' &&
      this.agents.some((a) => Math.floor(a.x) === x && Math.floor(a.y) === y)
    ) {
      return false;
    }

    const next: TileKind = cur === 'wall' ? 'grass' : 'wall';
    this.setTile(x, y, next);

    if (next === 'wall') {
      this.items = this.items.filter((it) => !(it.x === x && it.y === y));
    }

    // Invalidate active paths so A* recalculates cleanly around new obstacle
    for (const agent of this.agents) {
      agent.path = [];
    }
    return true;
  }

  public setAgentDirective(agentId: string, directive: AgentRoleDirective, reason?: string): void {
    const agent = this.agents.find((a) => a.id === agentId);
    if (!agent) return;
    agent.directive = directive;
    agent.path = [];
    agent.target = null;
    this.logEvent(
      'directive',
      reason
        ? `Directive → ${agent.name}: [${directive.toUpperCase()}] (${reason})`
        : `Directive → ${agent.name} switched to [${directive.toUpperCase()}].`,
      agent,
    );
  }

  public applyCommanderOrders(orders: CommanderOrder[]): void {
    for (const order of orders) {
      this.setAgentDirective(order.agentId, order.directive, order.reason);
    }
  }

  public drainAgentEnergy(agentId: string): void {
    const agent = this.agents.find((a) => a.id === agentId);
    if (!agent) return;
    agent.energy = 18;
    agent.path = [];
    this.logEvent('warn', `${agent.name}'s energy dropped to 18% — triggering Recharge branch!`, agent);
  }

  public step(dtSeconds: number): void {
    const dt = Math.min(0.1, Math.max(0.001, dtSeconds));
    this.stats.tick++;
    this.stats.elapsedSeconds += dt;

    // Gentle ecosystem respawn so habitat stays lively
    this.respawnTimer += dt;
    if (this.respawnTimer >= 4.5) {
      this.respawnTimer = 0;
      this.maintainEcosystem();
    }

    for (const agent of this.agents) {
      // 1. Passive metabolism & memory decay
      agent.energy = Math.max(5, agent.energy - dt * 1.35);
      if (agent.shareCooldown > 0) agent.shareCooldown = Math.max(0, agent.shareCooldown - dt);
      decayMemories(agent.memories, dt);

      // 2. Visual perception pass
      let nearestHazard: WorldItem | null = null;
      let nearestHazardDist: number | null = null;

      for (const item of this.items) {
        const d = dist(agent.x, agent.y, item.x + 0.5, item.y + 0.5);
        if (d <= agent.visionRadius) {
          rememberFact(agent.memories, {
            kind: item.kind,
            x: item.x,
            y: item.y,
            source: 'vision',
          });
          if (item.kind === 'hazard') {
            if (nearestHazardDist === null || d < nearestHazardDist) {
              nearestHazardDist = d;
              nearestHazard = item;
            }
          }
        }
      }

      // Prune stale memories for tiles currently inside vision that no longer hold that item
      for (let i = agent.memories.length - 1; i >= 0; i--) {
        const mem = agent.memories[i]!;
        if (dist(agent.x, agent.y, mem.x + 0.5, mem.y + 0.5) <= Math.min(2.4, agent.visionRadius)) {
          const stillThere = this.items.some(
            (it) => it.kind === mem.kind && it.x === mem.x && it.y === mem.y,
          );
          if (!stillThere) {
            agent.memories.splice(i, 1);
          }
        }
      }

      // Update safety meter from hazard proximity
      if (nearestHazardDist !== null && nearestHazardDist < 3.8) {
        agent.safety = Math.max(15, 100 - (3.8 - nearestHazardDist) * 24);
      } else {
        agent.safety = Math.min(100, agent.safety + dt * 18);
      }

      // Check if nearby ally lacks one of our high-confidence memories
      const allyToBrief = this.findUninformedNearbyAlly(agent);

      // 3. Compute Utility AI curves
      agent.utility = computeUtilityScores(agent, nearestHazardDist, allyToBrief !== null);

      // 4. Tick Behavior Tree & capture trace snapshot
      const { trace } = evaluateBehaviorTree(this.tree, {
        world: this,
        agent,
        dt,
        nearestHazard,
        nearestHazardDist,
        allyToBrief,
      });
      agent.btTrace = trace;
    }
  }

  private findUninformedNearbyAlly(agent: AgentState): AgentState | null {
    if (agent.memories.length === 0) return null;
    for (const other of this.agents) {
      if (other.id === agent.id) continue;
      if (dist(agent.x, agent.y, other.x, other.y) > 2.8) continue;

      const hasNewFact = agent.memories.some(
        (m) =>
          m.confidence >= 0.55 &&
          !other.memories.some((om) => om.kind === m.kind && om.x === m.x && om.y === m.y),
      );
      if (hasNewFact) return other;
    }
    return null;
  }

  public executeFleeAction(
    agent: AgentState,
    hazard: WorldItem | null,
    dt: number,
  ): 'running' | 'failure' {
    if (!hazard) return 'failure';
    agent.activeBranch = 'Evade Hazard';
    agent.thought = '⚠️ Anomaly close! Evading!';

    // Pick safest walkable tile away from hazard
    const vx = agent.x - (hazard.x + 0.5);
    const vy = agent.y - (hazard.y + 0.5);
    const len = Math.hypot(vx, vy) || 1;
    const goalX = Math.max(1, Math.min(this.width - 2, Math.round(agent.x + (vx / len) * 4)));
    const goalY = Math.max(1, Math.min(this.height - 2, Math.round(agent.y + (vy / len) * 4)));

    const safeGoal = this.findClosestWalkableTile(goalX, goalY) ?? this.campTiles[0]!;
    this.navigateTowards(agent, safeGoal, dt, 1.25);
    return 'running';
  }

  public executeRechargeAction(agent: AgentState, dt: number): 'running' | 'success' {
    agent.isRecharging = true;
    agent.activeBranch = 'Recharge Energy';
    const stations = agent.species === 'voltbot' ? this.padTiles : [...this.padTiles, ...this.campTiles];

    let best = stations[0]!;
    let bestDist = Infinity;
    for (const st of stations) {
      const d = dist(agent.x, agent.y, st.x + 0.5, st.y + 0.5);
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }

    if (bestDist <= 0.85) {
      agent.energy = Math.min(100, agent.energy + dt * 36);
      agent.thought =
        agent.species === 'voltbot' ? '⚡ Rapid-charging on solar pad' : '🔥 Resting & recharging';
      if (agent.energy >= 95) {
        agent.isRecharging = false;
        this.logEvent('action', `${agent.name} recharged to ${Math.round(agent.energy)}%.`, agent);
        return 'success';
      }
      return 'running';
    }

    agent.thought = '🔋 Low energy → heading to pad';
    this.navigateTowards(agent, best, dt, 1.0);
    return 'running';
  }

  public executeShareAction(
    agent: AgentState,
    ally: AgentState | null,
  ): 'success' | 'failure' {
    if (!ally) return 'failure';
    const count = shareIntel(agent, ally);
    if (count === 0) return 'failure';

    agent.shareCooldown = 6.5;
    agent.activeBranch = 'Share Intel';
    agent.thought = `📡 Synced ${count} map pin${count > 1 ? 's' : ''} with ${ally.name}`;
    this.stats.intelShares += count;
    this.logEvent(
      'social',
      `${agent.name} shared ${count} spatial memory pin${count > 1 ? 's' : ''} with ${ally.name}.`,
      agent,
    );
    return 'success';
  }

  public executeClearHazardAction(
    agent: AgentState,
    dt: number,
  ): 'running' | 'success' | 'failure' {
    const hazardMem = this.pickClosestMemory(agent, ['hazard']);
    if (!hazardMem) return 'failure';

    agent.activeBranch = 'Neutralize Hazard';
    const goal = { x: hazardMem.x, y: hazardMem.y };
    const d = dist(agent.x, agent.y, goal.x + 0.5, goal.y + 0.5);

    if (d <= 0.95) {
      const liveHazard = this.items.find(
        (it) => it.kind === 'hazard' && it.x === goal.x && it.y === goal.y,
      );
      if (!liveHazard) {
        forgetFactAt(agent.memories, 'hazard', goal.x, goal.y);
        return 'failure';
      }

      liveHazard.integrity -= dt * 55;
      agent.thought =
        agent.species === 'voltbot'
          ? `⚡ Discharging anomaly (${Math.max(0, Math.round(liveHazard.integrity))}%)`
          : `🛡️ Stomping storm rift (${Math.max(0, Math.round(liveHazard.integrity))}%)`;

      if (liveHazard.integrity <= 0) {
        this.items = this.items.filter((it) => it.id !== liveHazard.id);
        forgetFactAt(agent.memories, 'hazard', goal.x, goal.y);
        agent.hazardsCleared++;
        this.stats.hazardsNeutralized++;
        this.logEvent('action', `${agent.name} neutralized the hazard at (${goal.x}, ${goal.y})!`, agent);
        return 'success';
      }
      return 'running';
    }

    agent.thought = `🛡️ Intercepting hazard at (${goal.x}, ${goal.y})`;
    this.navigateTowards(agent, goal, dt, 1.08);
    return 'running';
  }

  public executeDeliverAction(agent: AgentState, dt: number): 'running' | 'success' {
    agent.activeBranch = 'Deliver Cargo';
    const camp =
      dist(agent.x, agent.y, this.campTiles[0]!.x + 0.5, this.campTiles[0]!.y + 0.5) <=
      dist(agent.x, agent.y, this.campTiles[1]!.x + 0.5, this.campTiles[1]!.y + 0.5)
        ? this.campTiles[0]!
        : this.campTiles[1]!;

    const d = dist(agent.x, agent.y, camp.x + 0.5, camp.y + 0.5);
    if (d <= 0.9) {
      const cargo = agent.carrying;
      agent.carrying = null;
      agent.deliveries++;
      agent.energy = Math.min(100, agent.energy + 12);
      if (cargo === 'berry') {
        this.stats.berriesDelivered++;
        this.logEvent('action', `${agent.name} delivered 🍓 Berry to campfire!`, agent);
      } else if (cargo === 'scrap') {
        this.stats.scrapDelivered++;
        this.logEvent('action', `${agent.name} delivered ⚙️ Alloy Scrap to campfire!`, agent);
      }
      agent.thought = '🏕️ Cargo delivered!';
      return 'success';
    }

    agent.thought =
      agent.carrying === 'berry' ? '🍓 Carrying berry to camp' : '⚙️ Hauling scrap to camp';
    this.navigateTowards(agent, camp, dt, 0.96);
    return 'running';
  }

  public executeHarvestAction(
    agent: AgentState,
    dt: number,
  ): 'running' | 'success' | 'failure' {
    // Prefer agent's favorite resource first, fallback to any known resource
    const mem =
      this.pickClosestMemory(agent, [agent.preferredResource]) ??
      this.pickClosestMemory(agent, ['berry', 'scrap']);
    if (!mem) return 'failure';

    agent.activeBranch = 'Harvest Resource';
    const goal = { x: mem.x, y: mem.y };
    const d = dist(agent.x, agent.y, goal.x + 0.5, goal.y + 0.5);

    if (d <= 0.8) {
      const idx = this.items.findIndex(
        (it) => it.kind === mem.kind && it.x === goal.x && it.y === goal.y,
      );
      forgetFactAt(agent.memories, mem.kind, goal.x, goal.y);

      if (idx < 0) {
        agent.thought = '🤔 Resource already taken!';
        return 'failure';
      }

      const item = this.items.splice(idx, 1)[0]!;
      if (item.kind === 'berry' || item.kind === 'scrap') {
        agent.carrying = item.kind;
        agent.curiosity = Math.min(100, agent.curiosity + 8);
        agent.thought = item.kind === 'berry' ? '🍓 Picked fresh berries!' : '⚙️ Salvaged scrap!';
        return 'success';
      }
      return 'failure';
    }

    agent.thought =
      mem.kind === 'berry'
        ? `🍓 Moving to berries (${goal.x}, ${goal.y})`
        : `⚙️ Moving to scrap (${goal.x}, ${goal.y})`;
    this.navigateTowards(agent, goal, dt, 1.0);
    return 'running';
  }

  public executePatrolAction(agent: AgentState, dt: number): 'running' {
    agent.activeBranch =
      agent.directive === 'guard-camp' ? 'Guard Camp Perimeter' : 'Scout & Patrol';

    const needsNewWaypoint =
      !agent.target ||
      agent.path.length === 0 ||
      dist(agent.x, agent.y, agent.target.x + 0.5, agent.target.y + 0.5) < 0.75;

    if (needsNewWaypoint) {
      if (agent.directive === 'guard-camp') {
        const angle = this.rng() * Math.PI * 2;
        const gx = Math.round(10.5 + Math.cos(angle) * 3.2);
        const gy = Math.round(7.0 + Math.sin(angle) * 2.8);
        agent.target = this.findClosestWalkableTile(gx, gy) ?? { x: 9, y: 7 };
      } else {
        agent.target = this.randomWalkableTile();
      }
      agent.path = findPath(
        this.width,
        this.height,
        this.isWalkable,
        { x: Math.floor(agent.x), y: Math.floor(agent.y) },
        agent.target,
      );
    }

    agent.thought =
      agent.directive === 'guard-camp'
        ? '🛡️ Guarding camp perimeter'
        : '🧭 Exploring unknown tiles';

    if (agent.target) {
      this.navigateTowards(agent, agent.target, dt, 0.9);
    }
    return 'running';
  }

  private pickClosestMemory(
    agent: AgentState,
    kinds: ReadonlyArray<'berry' | 'scrap' | 'hazard'>,
  ) {
    let best = null;
    let bestScore = Infinity;
    for (const m of agent.memories) {
      if (!kinds.includes(m.kind)) continue;
      const d = dist(agent.x, agent.y, m.x + 0.5, m.y + 0.5);
      const weighted = d / Math.max(0.25, m.confidence);
      if (weighted < bestScore) {
        bestScore = weighted;
        best = m;
      }
    }
    return best;
  }

  private navigateTowards(
    agent: AgentState,
    goal: GridPoint,
    dt: number,
    speedMultiplier: number,
  ): void {
    const needRepath =
      !agent.target ||
      agent.target.x !== goal.x ||
      agent.target.y !== goal.y ||
      agent.path.length === 0;

    if (needRepath) {
      agent.target = { x: goal.x, y: goal.y };
      agent.path = findPath(
        this.width,
        this.height,
        this.isWalkable,
        { x: Math.floor(agent.x), y: Math.floor(agent.y) },
        goal,
      );
    }

    const nextTile = agent.path[0] ?? goal;
    const wx = nextTile.x + 0.5;
    const wy = nextTile.y + 0.5;
    const dx = wx - agent.x;
    const dy = wy - agent.y;
    const d = Math.hypot(dx, dy);

    if (Math.abs(dx) > 0.04) {
      agent.facing = dx >= 0 ? 1 : -1;
    }

    const stepDist = agent.speed * speedMultiplier * dt;
    agent.walkPhase += stepDist * 3.4;

    if (d <= stepDist || d < 0.12) {
      agent.x = wx;
      agent.y = wy;
      if (agent.path.length > 0) {
        agent.path.shift();
      }
    } else {
      agent.x += (dx / d) * stepDist;
      agent.y += (dy / d) * stepDist;
    }
  }

  private findClosestWalkableTile(tx: number, ty: number): GridPoint | null {
    for (let r = 0; r <= 5; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = tx + dx;
          const y = ty + dy;
          if (x >= 0 && y >= 0 && x < this.width && y < this.height && this.isWalkable(x, y)) {
            return { x, y };
          }
        }
      }
    }
    return null;
  }

  private randomWalkableTile(): GridPoint {
    for (let tries = 0; tries < 40; tries++) {
      const x = Math.floor(this.rng() * this.width);
      const y = Math.floor(this.rng() * this.height);
      const t = this.getTile(x, y);
      if (t === 'grass') return { x, y };
    }
    return { x: 9, y: 7 };
  }

  private maintainEcosystem(): void {
    const berries = this.items.filter((i) => i.kind === 'berry').length;
    const scraps = this.items.filter((i) => i.kind === 'scrap').length;
    const hazards = this.items.filter((i) => i.kind === 'hazard').length;

    if (berries < 4) {
      const pos = this.randomWalkableTile();
      this.spawnItem('berry', pos.x, pos.y, true);
    }
    if (scraps < 3) {
      const pos = this.randomWalkableTile();
      this.spawnItem('scrap', pos.x, pos.y, true);
    }
    if (hazards === 0 && this.rng() < 0.35) {
      const pos = this.randomWalkableTile();
      if (dist(pos.x, pos.y, 10.5, 7) > 4.2) {
        this.spawnItem('hazard', pos.x, pos.y, false);
      }
    }
  }

  private logEvent(
    tone: WorldEvent['tone'],
    message: string,
    agent?: AgentState,
  ): void {
    this.events.unshift({
      id: this.nextEventId++,
      tick: this.stats.tick,
      agentId: agent?.id,
      agentName: agent?.name,
      tone,
      message,
    });
    if (this.events.length > 40) {
      this.events.length = 40;
    }
  }
}
