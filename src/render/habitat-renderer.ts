import { Application, Container, FederatedPointerEvent, Graphics, Text } from 'pixi.js';
import {
  type AgentState,
  DinoWorld,
  GRID_HEIGHT,
  GRID_WIDTH,
} from '../core';
import { drawAgentPixelSprite } from './pixel-art';

export const TILE_SIZE = 38;

export type CanvasTool = 'inspect' | 'hazard' | 'berry' | 'scrap' | 'wall';

export interface DebugOverlayFlags {
  vision: boolean;
  paths: boolean;
  memories: boolean;
  thoughts: boolean;
}

interface AgentVisual {
  root: Container;
  ring: Graphics;
  body: Graphics;
  cargo: Graphics;
  energyBg: Graphics;
  energyFill: Graphics;
  bubble: Container;
  bubbleBg: Graphics;
  bubbleText: Text;
  lastThought: string;
}

export class HabitatRenderer {
  public readonly app: Application;
  private readonly world: DinoWorld;
  private readonly stageRoot = new Container();
  private readonly tileLayer = new Graphics();
  private readonly overlayUnderLayer = new Graphics();
  private readonly itemLayer = new Graphics();
  private readonly agentLayer = new Container();
  private readonly overlayTopLayer = new Graphics();
  private readonly hoverLayer = new Graphics();

  private readonly agentVisuals = new Map<string, AgentVisual>();
  private hoverTile: { x: number; y: number } | null = null;
  private isDraggingWall = false;
  private animClock = 0;

  public activeTool: CanvasTool = 'inspect';
  public selectedAgentId = 'rex';
  public overlays: DebugOverlayFlags = {
    vision: true,
    paths: true,
    memories: true,
    thoughts: true,
  };

  private readonly onSelectAgent: (agentId: string) => void;
  private readonly onWorldMutated: () => void;

  constructor(
    world: DinoWorld,
    callbacks: {
      onSelectAgent: (agentId: string) => void;
      onWorldMutated: () => void;
    },
  ) {
    this.app = new Application();
    this.world = world;
    this.onSelectAgent = callbacks.onSelectAgent;
    this.onWorldMutated = callbacks.onWorldMutated;
  }

  public async mount(host: HTMLElement): Promise<void> {
    const logicalWidth = GRID_WIDTH * TILE_SIZE;
    const logicalHeight = GRID_HEIGHT * TILE_SIZE;

    await this.app.init({
      width: logicalWidth,
      height: logicalHeight,
      backgroundColor: 0x070d18,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    const canvas = this.app.canvas;
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    canvas.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(canvas);

    this.stageRoot.addChild(
      this.tileLayer,
      this.overlayUnderLayer,
      this.itemLayer,
      this.agentLayer,
      this.overlayTopLayer,
      this.hoverLayer,
    );
    this.app.stage.addChild(this.stageRoot);

    this.stageRoot.eventMode = 'static';
    this.stageRoot.hitArea = this.app.screen;

    this.stageRoot.on('pointermove', (e: FederatedPointerEvent) => {
      const pos = e.getLocalPosition(this.stageRoot);
      const tx = Math.floor(pos.x / TILE_SIZE);
      const ty = Math.floor(pos.y / TILE_SIZE);
      if (tx >= 0 && ty >= 0 && tx < GRID_WIDTH && ty < GRID_HEIGHT) {
        this.hoverTile = { x: tx, y: ty };
        if (this.isDraggingWall && this.activeTool === 'wall') {
          if (this.world.getTile(tx, ty) === 'grass') {
            this.world.toggleWall(tx, ty);
            this.redrawStaticTiles();
            this.onWorldMutated();
          }
        }
      } else {
        this.hoverTile = null;
      }
    });

    this.stageRoot.on('pointerleave', () => {
      this.hoverTile = null;
      this.isDraggingWall = false;
    });

    this.stageRoot.on('pointerup', () => {
      this.isDraggingWall = false;
    });

    this.stageRoot.on('pointerdown', (e: FederatedPointerEvent) => {
      const pos = e.getLocalPosition(this.stageRoot);
      this.handlePointerDown(pos.x, pos.y);
    });

    this.syncAgentVisuals();
    this.redrawStaticTiles();
  }

  public syncAfterReset(): void {
    this.syncAgentVisuals();
    this.redrawStaticTiles();
  }

  private handlePointerDown(px: number, py: number): void {
    const gx = px / TILE_SIZE;
    const gy = py / TILE_SIZE;
    const tx = Math.floor(gx);
    const ty = Math.floor(gy);
    if (tx < 0 || ty < 0 || tx >= GRID_WIDTH || ty >= GRID_HEIGHT) return;

    if (this.activeTool === 'inspect') {
      let closest: AgentState | null = null;
      let bestDist = 1.35;
      for (const a of this.world.agents) {
        const d = Math.hypot(a.x - gx, a.y - gy);
        if (d < bestDist) {
          bestDist = d;
          closest = a;
        }
      }
      if (closest) {
        this.selectedAgentId = closest.id;
        this.onSelectAgent(closest.id);
      }
      return;
    }

    if (this.activeTool === 'wall') {
      this.isDraggingWall = true;
      if (this.world.toggleWall(tx, ty)) {
        this.redrawStaticTiles();
        this.onWorldMutated();
      }
      return;
    }

    if (
      this.activeTool === 'hazard' ||
      this.activeTool === 'berry' ||
      this.activeTool === 'scrap'
    ) {
      if (this.world.spawnItem(this.activeTool, tx, ty)) {
        this.onWorldMutated();
      }
    }
  }

  private syncAgentVisuals(): void {
    for (const vis of this.agentVisuals.values()) {
      vis.root.destroy({ children: true });
    }
    this.agentVisuals.clear();

    for (const agent of this.world.agents) {
      const root = new Container();
      const ring = new Graphics();
      const body = new Graphics();
      drawAgentPixelSprite(body, agent.species, 2.35);

      const cargo = new Graphics();
      const energyBg = new Graphics();
      energyBg.roundRect(-13, 16, 26, 4, 2).fill({ color: 0x020617, alpha: 0.85 });
      const energyFill = new Graphics();

      const bubble = new Container();
      bubble.y = -25;
      const bubbleBg = new Graphics();
      const bubbleText = new Text({
        text: '',
        style: {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: 9.5,
          fill: 0xe2e8f0,
        },
      });
      bubbleText.anchor.set(0.5, 0.5);
      bubble.addChild(bubbleBg, bubbleText);

      root.addChild(ring, body, cargo, energyBg, energyFill, bubble);
      this.agentLayer.addChild(root);

      this.agentVisuals.set(agent.id, {
        root,
        ring,
        body,
        cargo,
        energyBg,
        energyFill,
        bubble,
        bubbleBg,
        bubbleText,
        lastThought: '',
      });
    }
  }

  public redrawStaticTiles(): void {
    const g = this.tileLayer;
    g.clear();

    for (let y = 0; y < GRID_HEIGHT; y++) {
      for (let x = 0; x < GRID_WIDTH; x++) {
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        const tile = this.world.getTile(x, y);
        const checker = (x + y) % 2 === 0;

        if (tile === 'grass') {
          g.rect(px, py, TILE_SIZE, TILE_SIZE).fill(checker ? 0x0d1b1e : 0x0f2024);
          if ((x * 7 + y * 13) % 5 === 0) {
            g.rect(px + 9, py + 11, 2, 5).fill({ color: 0x10b981, alpha: 0.22 });
            g.rect(px + 13, py + 13, 2, 3).fill({ color: 0x10b981, alpha: 0.18 });
          }
        } else if (tile === 'water') {
          g.rect(px, py, TILE_SIZE, TILE_SIZE).fill(checker ? 0x0c2d48 : 0x0e3554);
          g.rect(px + 6, py + 12, 12, 2).fill({ color: 0x38bdf8, alpha: 0.35 });
          g.rect(px + 16, py + 24, 14, 2).fill({ color: 0x7dd3fc, alpha: 0.25 });
        } else if (tile === 'wall') {
          g.rect(px, py, TILE_SIZE, TILE_SIZE).fill(0x1e293b);
          g.roundRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 5)
            .fill(0x334155)
            .stroke({ width: 1.5, color: 0x475569 });
          g.rect(px + 7, py + 7, 10, 4).fill({ color: 0x64748b, alpha: 0.45 });
        } else if (tile === 'camp') {
          g.rect(px, py, TILE_SIZE, TILE_SIZE).fill(0x1f1916);
          g.roundRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 6)
            .fill({ color: 0x78350f, alpha: 0.55 })
            .stroke({ width: 1.5, color: 0xf59e0b, alpha: 0.65 });
        } else if (tile === 'pad') {
          g.rect(px, py, TILE_SIZE, TILE_SIZE).fill(0x0b192c);
          g.roundRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8, 6)
            .fill({ color: 0x083344, alpha: 0.85 })
            .stroke({ width: 1.5, color: 0x22d3ee, alpha: 0.8 });
          g.circle(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 6).stroke({
            width: 1.5,
            color: 0x67e8f9,
            alpha: 0.7,
          });
        }

        // Subtle grid hairline
        g.rect(px, py, TILE_SIZE, TILE_SIZE).stroke({
          width: 0.5,
          color: 0x94a3b8,
          alpha: 0.06,
        });
      }
    }
  }

  public renderFrame(dtSeconds: number): void {
    this.animClock += dtSeconds;

    this.drawUnderOverlays();
    this.drawItems();
    this.updateAgentSprites();
    this.drawTopOverlays();
    this.drawHoverCursor();
  }

  private drawUnderOverlays(): void {
    const g = this.overlayUnderLayer;
    g.clear();

    // Campfire warm glow across the two center camp tiles
    const campPulse = 0.2 + Math.sin(this.animClock * 5) * 0.05;
    const cx = 11 * TILE_SIZE;
    const cy = 7.5 * TILE_SIZE;
    g.circle(cx, cy, 42).fill({ color: 0xf97316, alpha: campPulse });
    // Flame pixels
    g.circle(cx, cy, 8).fill(0xf97316);
    g.circle(cx, cy - 2, 4.5).fill(0xfacc15);

    // Vision cones & A* paths
    for (const agent of this.world.agents) {
      const isSelected = agent.id === this.selectedAgentId;
      const ax = agent.x * TILE_SIZE;
      const ay = agent.y * TILE_SIZE;

      if (this.overlays.vision) {
        g.circle(ax, ay, agent.visionRadius * TILE_SIZE)
          .fill({
            color: agent.color,
            alpha: isSelected ? 0.08 : 0.025,
          })
          .stroke({
            width: isSelected ? 1.4 : 0.8,
            color: agent.color,
            alpha: isSelected ? 0.42 : 0.14,
          });
      }

      if (this.overlays.paths && agent.path.length > 0) {
        g.moveTo(ax, ay);
        for (const wp of agent.path) {
          g.lineTo((wp.x + 0.5) * TILE_SIZE, (wp.y + 0.5) * TILE_SIZE);
        }
        g.stroke({
          width: isSelected ? 2.2 : 1.3,
          color: agent.color,
          alpha: isSelected ? 0.78 : 0.32,
        });

        const end = agent.path[agent.path.length - 1]!;
        g.circle((end.x + 0.5) * TILE_SIZE, (end.y + 0.5) * TILE_SIZE, isSelected ? 4.5 : 3).fill({
          color: agent.color,
          alpha: isSelected ? 0.9 : 0.45,
        });
      }
    }
  }

  private drawItems(): void {
    const g = this.itemLayer;
    g.clear();

    for (const item of this.world.items) {
      const cx = (item.x + 0.5) * TILE_SIZE;
      const cy = (item.y + 0.5) * TILE_SIZE;

      if (item.kind === 'berry') {
        g.circle(cx, cy + 2, 9).fill({ color: 0x15803d, alpha: 0.7 });
        g.circle(cx - 3.5, cy + 1, 4).fill(0xf43f5e);
        g.circle(cx + 3.5, cy + 1.5, 3.8).fill(0xe11d48);
        g.circle(cx, cy - 3, 3.8).fill(0xfb7185);
      } else if (item.kind === 'scrap') {
        g.roundRect(cx - 7, cy - 6, 14, 12, 3)
          .fill(0x38bdf8)
          .stroke({ width: 1.5, color: 0xe0f2fe });
        g.circle(cx, cy, 3).fill(0x0f172a);
      } else if (item.kind === 'hazard') {
        const pulse = 11 + Math.sin(this.animClock * 7) * 2.5;
        g.circle(cx, cy, pulse + 5).fill({ color: 0xf43f5e, alpha: 0.2 });
        g.circle(cx, cy, pulse).stroke({ width: 2, color: 0xf43f5e, alpha: 0.9 });
        g.poly([
          cx - 2,
          cy - 8,
          cx + 4,
          cy - 1,
          cx,
          cy - 1,
          cx + 3,
          cy + 8,
          cx - 4,
          cy + 1,
          cx,
          cy + 1,
        ]).fill(0xfda4af);
      }
    }
  }

  private updateAgentSprites(): void {
    for (const agent of this.world.agents) {
      const vis = this.agentVisuals.get(agent.id);
      if (!vis) continue;

      const isSelected = agent.id === this.selectedAgentId;
      const bob = Math.abs(Math.sin(agent.walkPhase)) * 2.2;

      vis.root.x = agent.x * TILE_SIZE;
      vis.root.y = agent.y * TILE_SIZE;
      vis.body.y = -bob;
      vis.body.scale.x = agent.facing;

      // Selection halo
      vis.ring.clear();
      if (isSelected) {
        const pulse = 17 + Math.sin(this.animClock * 5) * 1.5;
        vis.ring.circle(0, 1, pulse).stroke({ width: 2, color: 0x22d3ee, alpha: 0.95 });
      }

      // Carried cargo badge
      vis.cargo.clear();
      if (agent.carrying === 'berry') {
        vis.cargo.circle(10, -8 - bob, 4.2).fill(0xf43f5e).stroke({ width: 1, color: 0xffffff });
      } else if (agent.carrying === 'scrap') {
        vis.cargo.roundRect(6, -12 - bob, 8, 8, 2).fill(0x38bdf8).stroke({ width: 1, color: 0xffffff });
      }

      // Energy bar
      vis.energyFill.clear();
      const pct = Math.max(0.05, agent.energy / 100);
      const barColor = agent.energy < 32 ? 0xf43f5e : agent.energy < 58 ? 0xf59e0b : 0x10b981;
      vis.energyFill.roundRect(-12, 16.5, 24 * pct, 3, 1.5).fill(barColor);

      // Floating thought bubble
      vis.bubble.visible = this.overlays.thoughts && (isSelected || agent.activeBranch !== 'Scout & Patrol');
      if (vis.bubble.visible && vis.lastThought !== agent.thought) {
        vis.lastThought = agent.thought;
        const shortText =
          agent.thought.length > 28 ? `${agent.thought.slice(0, 27)}…` : agent.thought;
        vis.bubbleText.text = shortText;
        const w = vis.bubbleText.width + 12;
        const h = 17;
        vis.bubbleBg.clear();
        vis.bubbleBg
          .roundRect(-w / 2, -h / 2, w, h, 5)
          .fill({ color: 0x060b16, alpha: 0.88 })
          .stroke({
            width: 1,
            color: isSelected ? 0x22d3ee : agent.color,
            alpha: isSelected ? 0.9 : 0.5,
          });
      }
    }
  }

  private drawTopOverlays(): void {
    const g = this.overlayTopLayer;
    g.clear();
    if (!this.overlays.memories) return;

    const selected = this.world.agents.find((a) => a.id === this.selectedAgentId);
    if (!selected) return;

    for (const mem of selected.memories) {
      const cx = (mem.x + 0.5) * TILE_SIZE;
      const cy = (mem.y + 0.5) * TILE_SIZE;
      const color =
        mem.kind === 'hazard' ? 0xf43f5e : mem.kind === 'berry' ? 0x10b981 : 0x38bdf8;
      g.roundRect(cx - 13, cy - 13, 26, 26, 5).stroke({
        width: 1.5,
        color,
        alpha: Math.max(0.25, mem.confidence * 0.85),
      });
    }
  }

  private drawHoverCursor(): void {
    const g = this.hoverLayer;
    g.clear();
    if (!this.hoverTile || this.activeTool === 'inspect') return;

    const color =
      this.activeTool === 'hazard'
        ? 0xf43f5e
        : this.activeTool === 'berry'
          ? 0x10b981
          : this.activeTool === 'scrap'
            ? 0x38bdf8
            : 0x94a3b8;

    g.roundRect(
      this.hoverTile.x * TILE_SIZE + 2,
      this.hoverTile.y * TILE_SIZE + 2,
      TILE_SIZE - 4,
      TILE_SIZE - 4,
      5,
    ).stroke({ width: 2, color, alpha: 0.85 });
  }
}
