export type NodeStatus = 'idle' | 'running' | 'success' | 'failure';

export type NodeKind = 'selector' | 'sequence' | 'condition' | 'action' | 'decorator';

export interface BtTraceNode {
  id: string;
  label: string;
  kind: NodeKind;
  status: NodeStatus;
  children: BtTraceNode[];
}

export interface GridPoint {
  x: number;
  y: number;
}

export type TileKind = 'grass' | 'wall' | 'water' | 'camp' | 'pad';

export type EntityItemKind = 'berry' | 'scrap' | 'hazard';

export interface WorldItem {
  id: string;
  kind: EntityItemKind;
  x: number;
  y: number;
  /** Remaining durability/work needed (used when guardians clear hazards). */
  integrity: number;
}

export type AgentSpecies = 'rex' | 'tricera' | 'raptor' | 'voltbot';

export type AgentRoleDirective =
  | 'auto'
  | 'forage'
  | 'patrol'
  | 'guard-camp'
  | 'clear-hazards';

export interface MemoryEntry {
  id: string;
  kind: 'berry' | 'scrap' | 'hazard';
  x: number;
  y: number;
  confidence: number;
  ageSeconds: number;
  ttlSeconds: number;
  source: 'vision' | 'shared';
  sharedBy?: string;
}

export interface UtilityScores {
  survive: number;
  recharge: number;
  cooperate: number;
  work: number;
  explore: number;
}

export interface AgentState {
  id: string;
  name: string;
  species: AgentSpecies;
  roleTitle: string;
  color: number;
  /** Continuous tile coordinates (e.g. 10.5 is center of tile 10). */
  x: number;
  y: number;
  facing: 1 | -1;
  walkPhase: number;
  energy: number;
  safety: number;
  curiosity: number;
  carrying: 'berry' | 'scrap' | null;
  deliveries: number;
  hazardsCleared: number;
  thought: string;
  activeBranch: string;
  directive: AgentRoleDirective;
  visionRadius: number;
  speed: number;
  canClearHazards: boolean;
  preferredResource: 'berry' | 'scrap';
  path: GridPoint[];
  target: GridPoint | null;
  memories: MemoryEntry[];
  utility: UtilityScores;
  btTrace: BtTraceNode;
  shareCooldown: number;
  isRecharging: boolean;
}

export interface WorldEvent {
  id: number;
  tick: number;
  agentId?: string;
  agentName?: string;
  tone: 'info' | 'action' | 'warn' | 'social' | 'directive';
  message: string;
}

export interface WorldStats {
  tick: number;
  elapsedSeconds: number;
  berriesDelivered: number;
  scrapDelivered: number;
  hazardsNeutralized: number;
  intelShares: number;
}

export interface CommanderOrder {
  agentId: string;
  directive: AgentRoleDirective;
  reason?: string;
}
