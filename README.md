# dino-agents

[![CI](https://github.com/adhir2099/dino-agents/actions/workflows/ci.yml/badge.svg)](https://github.com/adhir2099/dino-agents/actions/workflows/ci.yml)
[![Live Sandbox](https://img.shields.io/badge/Live_Sandbox-GitHub_Pages-10b981?logo=githubpages&logoColor=white)](https://adhir2099.github.io/dino-agents/)
[![PixiJS v8](https://img.shields.io/badge/PixiJS-v8-e91e63.svg)](https://pixijs.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](LICENSE)

**Visual 2D AI Behavior-Tree, Utility-AI, Episodic Blackboard Memory & A\* Pathfinding Sandbox built with TypeScript and PixiJS v8.**

Watch autonomous pixel dinosaurs and a battle-bot forage, share spatial discoveries, dodge or neutralize storm anomalies, and recharge on solar pads—while inspecting every agent's **live Behavior Tree SVG graph**, **Utility AI curves**, and **Blackboard memory decay** in real time.

---

## Live Interactive Sandbox

Play directly in your browser (100% client-side, zero API key required):
**[https://adhir2099.github.io/dino-agents/](https://adhir2099.github.io/dino-agents/)**

### What You Can Do
- **Inspect Any Agent's Brain:** Click **Rex** (Berry Forager), **Tricera** (Habitat Guardian), **Raptor** (Recon Scout), or **Volt-Bot** (Scrap & Hazard Bot) to watch their 7-branch Behavior Tree light up node-by-node (`RUNNING`, `SUCCESS`, `FAILURE`).
- **God-Mode World Tools:**
  - **Drop Hazard:** Spawn a storm anomaly right next to Rex (watch it immediately trigger `Evade Hazard`) or near Tricera/Volt-Bot (watch them intercept and neutralize it!).
  - **Draw Walls:** Click or drag rock walls across active routes and watch 8-way **A\* pathfinding** recalculate around obstacles live.
  - **Berry / Scrap:** Seed resources and watch Raptor discover and **socially broadcast spatial memory pins** to teammates.
  - **Drain Energy (Test BT):** Drop any selected agent's energy to 18% in one click to watch the Behavior Tree snap into `Recharge Energy`.
  - **⏭ Step `+1 Tick`:** Pause the world and step through AI ticks frame-by-frame.
- **Hybrid AI Squad Commander:** Issue plain-English squad orders offline via the built-in tactical parser (*"Tricera and Volt-Bot clear hazards while Rex forages"*), or optionally connect a local **Ollama** or **BYOK** endpoint.

---

## Architecture

The headless AI core (`src/core/`) has **zero external runtime dependencies** and runs deterministically in Node.js, Vitest, Workers, or any game engine:

| Module | Responsibility |
| :--- | :--- |
| `src/core/bt.ts` | Generic typed Behavior Tree nodes (`SelectorNode`, `SequenceNode`, `ConditionNode`, `ActionNode`, `InverterNode`) + full trace snapshots |
| `src/core/pathfinding.ts` | 8-directional octile A\* pathfinder with diagonal corner-cutting prevention |
| `src/core/blackboard.ts` | Episodic spatial memory with TTL confidence decay, stale-belief pruning, and ally intel sharing |
| `src/core/utility.ts` | Nonlinear 0–100 Utility AI urgency curves (`Survive`, `Recharge`, `Cooperate`, `Work`, `Explore`) |
| `src/core/simulation.ts` | Deterministic Mulberry32-seeded `DinoWorld` multi-agent simulation |
| `src/render/` | 60fps **PixiJS v8** procedural pixel-art renderer, vision cones, A\* path trails, and thought bubbles |
| `src/ui/` | Left-to-right SVG Behavior Tree visualizer, God-Mode toolbar, and offline/LLM Tactical Commander |

---

## Using the Zero-Dep Core Library

```ts
import {
  SelectorNode,
  SequenceNode,
  ConditionNode,
  ActionNode,
  evaluateBehaviorTree,
  findPath,
  DinoWorld,
} from '@adhir2099/dino-agents';

const world = new DinoWorld(2099);
world.spawnItem('hazard', 9, 7);
world.step(0.05);

console.log(world.agents[0]?.activeBranch); // -> "Evade Hazard"
console.log(world.agents[0]?.btTrace);      // -> Full node-by-node status tree
```

---

## Local Development

Built strictly with **pnpm**, TypeScript, PixiJS v8, Vite, and Vitest:

```bash
pnpm install
pnpm run dev        # Launch 60fps PixiJS v8 sandbox
pnpm run typecheck  # Strict TypeScript check
pnpm test           # Run headless Vitest AI & pathfinding suite
pnpm run build      # Build zero-dep AI core (dist/) + Pages app (dist-demo/)
```

---

## License

Released under the [MIT License](LICENSE) by [adhir2099](https://github.com/adhir2099).
