# dino-agents

[![CI](https://github.com/adhir2099/dino-agents/actions/workflows/ci.yml/badge.svg)](https://github.com/adhir2099/dino-agents/actions/workflows/ci.yml)
[![Live Sandbox](https://img.shields.io/badge/Live_Sandbox-GitHub_Pages-10b981?logo=githubpages&logoColor=white)](https://adhir2099.github.io/dino-agents/)
[![PixiJS v8](https://img.shields.io/badge/PixiJS-v8-e91e63.svg)](https://pixijs.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](LICENSE)

**Visual 2D AI Behavior-Tree, Utility-AI, Episodic Blackboard Memory & A\* Pathfinding Sandbox built with TypeScript and PixiJS v8.**

Watch autonomous pixel dinosaurs and a battle-bot forage, share spatial discoveries, dodge or neutralize storm anomalies, and recharge on solar pads while inspecting each agent's live **Behavior Tree SVG graph**, **Utility AI scores**, and **Blackboard memory decay**.

## Live Interactive Sandbox

Play directly in your browser (client-side, no API key required):
**[https://adhir2099.github.io/dino-agents/](https://adhir2099.github.io/dino-agents/)**

### Features

- **Live Agent Inspector:** Select **Rex** (Berry Forager), **Tricera** (Habitat Guardian), **Raptor** (Recon Scout), or **Volt-Bot** (Scrap & Hazard Bot) to watch their 7-branch Behavior Tree update node-by-node (`RUNNING`, `SUCCESS`, `FAILURE`).
- **Interactive World Tools:**
  - **Drop Hazard:** Spawn a storm anomaly near Rex to trigger `Evade Hazard`, or near Tricera/Volt-Bot to watch them intercept and clear it.
  - **Draw Walls:** Paint obstacles across active routes and watch 8-way **A\*** pathfinding reroute live.
  - **Berry / Scrap:** Place resources and watch Raptor discover and share spatial memory pins with teammates.
  - **Drain Energy:** Drop an agent's energy to 18% to watch the Behavior Tree switch into `Recharge Energy`.
  - **Step `+1 Tick`:** Pause the simulation and step through AI ticks one frame at a time.
- **Tactical Squad Commander:** Issue plain-English squad directives offline with the built-in keyword parser (*"Tricera and Volt-Bot clear hazards while Rex forages"*), or optionally connect a local **Ollama** or OpenAI-compatible endpoint.

## Architecture

The web sandbox uses **PixiJS v8** for 2D rendering, while the simulation logic in `src/core/` is kept decoupled from PixiJS and the DOM (enforced via `tsconfig.core.json`) so it can run headlessly in Vitest or be copied into another TypeScript project:

| Module | Responsibility |
| :--- | :--- |
| `src/core/bt.ts` | Typed Behavior Tree nodes (`SelectorNode`, `SequenceNode`, `ConditionNode`, `ActionNode`, `InverterNode`) with trace snapshots |
| `src/core/pathfinding.ts` | 8-directional octile A\* pathfinder with diagonal corner-cutting prevention |
| `src/core/blackboard.ts` | Episodic spatial memory with TTL confidence decay, stale-belief pruning, and ally intel sharing |
| `src/core/utility.ts` | 0–100 Utility AI urgency curves (`Survive`, `Recharge`, `Cooperate`, `Work`, `Explore`) |
| `src/core/simulation.ts` | Deterministic Mulberry32-seeded `DinoWorld` multi-agent simulation |
| `src/render/` | PixiJS v8 procedural pixel-art renderer, vision cones, A\* path trails, and thought bubbles |
| `src/ui/` | SVG Behavior Tree visualizer, world toolbar, and offline/optional-LLM Tactical Commander |

### Running the Headless Simulation Locally

This repository is a standalone web application (not published on npm). You can import the headless simulation directly from `src/core` inside this repo:

```ts
import { DinoWorld } from './src/core';

const world = new DinoWorld(2099);
world.spawnItem('hazard', 9, 7);
world.step(0.05);

console.log(world.agents[0]?.activeBranch); // -> "Evade Hazard"
console.log(world.agents[0]?.btTrace);      // -> Full node-by-node status tree
```

## Local Development

Built with **pnpm**, TypeScript, PixiJS v8, Vite, and Vitest:

```bash
pnpm install
pnpm run dev        # Launch PixiJS v8 sandbox
pnpm run typecheck  # Typecheck full app + pure-ES2022 src/core/
pnpm test           # Run headless Vitest AI & pathfinding suite
pnpm run build      # Build static sandbox into dist-demo/
```

## License

Released under the [MIT License](LICENSE) by [adhir2099](https://github.com/adhir2099).
