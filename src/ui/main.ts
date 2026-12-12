import './styles.css';
import {
  type AgentRoleDirective,
  type AgentSpecies,
  DinoWorld,
  VERSION,
} from '../core';
import { type CanvasTool, HabitatRenderer } from '../render/habitat-renderer';
import { renderBehaviorTreeSvg } from './bt-svg';
import {
  TACTICAL_PRESETS,
  parseOfflineNaturalCommand,
  queryLlmCommander,
} from './commander';

type InspectorTab = 'bt' | 'memory' | 'commander';

const SPECIES_EMOJI: Record<AgentSpecies, string> = {
  rex: '🦖',
  tricera: '🦕',
  raptor: '🦎',
  voltbot: '🤖',
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const world = new DinoWorld(2099);

let paused = false;
let speedMultiplier = 1;
let activeTab: InspectorTab = 'bt';
let useLiveLlm = false;
let llmEndpoint = 'http://localhost:11434/v1/chat/completions';
let llmModel = 'llama3.2';
let llmApiKey = '';
let commanderFeedback = 'Ready — works 100% offline or with optional Ollama / OpenAI endpoint.';

const renderer = new HabitatRenderer(world, {
  onSelectAgent: () => {
    refreshInspectorShell();
    refreshDynamicTelemetry();
  },
  onWorldMutated: () => {
    refreshDynamicTelemetry();
  },
});

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app container');
}

function renderAppShell(): void {
  root!.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-icon" aria-hidden="true">🦖</div>
          <div>
            <h1>
              dino-agents
              <span class="pill">v${escapeHtml(VERSION)} · PixiJS v8</span>
            </h1>
            <p class="tagline">Visual 2D AI Behavior-Tree, Utility-AI, Blackboard Memory &amp; A* Pathfinding Sandbox</p>
          </div>
        </div>

        <div class="scoreboard">
          <span class="score-chip" id="stat-berries">🍓 0 Berries</span>
          <span class="score-chip" id="stat-scrap">⚙️ 0 Scrap</span>
          <span class="score-chip" id="stat-hazards">🛡️ 0 Cleared</span>
          <span class="score-chip" id="stat-shares">📡 0 Syncs</span>
          <a
            class="btn"
            href="https://github.com/adhir2099/dino-agents"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub ↗
          </a>
        </div>
      </header>

      <main class="layout">
        <!-- Left: Habitat Canvas & God-Mode Controls -->
        <section class="panel">
          <div class="toolbar">
            <div class="tool-group" id="tool-buttons">
              <button type="button" class="btn is-active" data-tool="inspect">🔍 Inspect</button>
              <button type="button" class="btn btn-danger" data-tool="hazard">⚡ Drop Hazard</button>
              <button type="button" class="btn" data-tool="berry">🍓 Berry</button>
              <button type="button" class="btn" data-tool="scrap">⚙️ Scrap</button>
              <button type="button" class="btn" data-tool="wall">🧱 Wall</button>
            </div>

            <div class="tool-group">
              <button type="button" class="btn" id="btn-pause">⏸ Pause</button>
              <button type="button" class="btn" id="btn-step" title="Advance 1 AI tick">⏭ +1 Tick</button>
              <button type="button" class="btn is-active" data-speed="1">1×</button>
              <button type="button" class="btn" data-speed="2">2×</button>
              <button type="button" class="btn" data-speed="4">4×</button>
              <button type="button" class="btn" id="btn-reset">↺ Reset</button>
            </div>
          </div>

          <div class="canvas-host" id="canvas-host"></div>

          <div class="overlay-bar">
            <div class="overlay-checks">
              <label><input type="checkbox" data-overlay="vision" checked /> Vision Cones</label>
              <label><input type="checkbox" data-overlay="paths" checked /> A* Paths</label>
              <label><input type="checkbox" data-overlay="memories" checked /> Memory Pins</label>
              <label><input type="checkbox" data-overlay="thoughts" checked /> Thought Bubbles</label>
            </div>
            <span id="tick-readout" style="font-family: var(--font-mono)">Tick 0</span>
          </div>

          <div class="roster" id="roster"></div>
        </section>

        <!-- Right: Live Brain Inspector -->
        <aside class="panel">
          <div class="inspector-head">
            <div class="agent-banner">
              <div class="agent-name" id="insp-name">🦖 Rex</div>
              <button type="button" class="btn btn-danger" id="btn-drain">⚡ Drain Energy (Test BT)</button>
            </div>
            <div class="thought-callout" id="insp-thought">Ready</div>
            <div class="directive-row">
              <span class="agent-role" id="insp-role">Role Directive:</span>
              <select class="directive-select" id="insp-directive">
                <option value="auto">Auto (Behavior Tree + Utility)</option>
                <option value="forage">Forage &amp; Gather Cargo</option>
                <option value="clear-hazards">Hunt &amp; Clear Hazards</option>
                <option value="guard-camp">Guard Camp Perimeter</option>
                <option value="patrol">Wide Recon Patrol</option>
              </select>
            </div>
          </div>

          <div class="tabs">
            <button type="button" class="tab-btn is-active" data-tab="bt">Behavior Tree</button>
            <button type="button" class="tab-btn" data-tab="memory">Memory &amp; Log</button>
            <button type="button" class="tab-btn" data-tab="commander">AI Commander</button>
          </div>

          <div class="inspector-body" id="inspector-body"></div>
        </aside>
      </main>
    </div>
  `;
}

function refreshInspectorShell(): void {
  const selected =
    world.agents.find((a) => a.id === renderer.selectedAgentId) ?? world.agents[0]!;

  const nameEl = document.getElementById('insp-name');
  if (nameEl) {
    nameEl.textContent = `${SPECIES_EMOJI[selected.species]} ${selected.name} — ${selected.roleTitle}`;
  }

  const dirSelect = document.getElementById('insp-directive') as HTMLSelectElement | null;
  if (dirSelect) {
    dirSelect.value = selected.directive;
  }

  document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.tab === activeTab);
  });

  const body = document.getElementById('inspector-body');
  if (!body) return;

  if (activeTab === 'bt') {
    body.innerHTML = `
      <div class="section-label">
        <span>Live Behavior Tree Evaluation</span>
        <span class="bt-legend">
          <span><i class="dot" style="background:#22d3ee"></i>Run</span>
          <span><i class="dot" style="background:#10b981"></i>Ok</span>
          <span><i class="dot" style="background:#f43f5e"></i>Fail</span>
        </span>
      </div>
      <div class="bt-canvas" id="bt-svg-slot"></div>

      <div class="section-label"><span>Utility AI Drive Curves (0–100)</span></div>
      <div class="utility-grid" id="utility-slot"></div>
    `;
  } else if (activeTab === 'memory') {
    body.innerHTML = `
      <div class="section-label">
        <span>Episodic Spatial Blackboard</span>
        <span id="mem-count">0 pins</span>
      </div>
      <div class="mem-list" id="mem-slot"></div>

      <div class="section-label"><span>Habitat Multi-Agent Feed</span></div>
      <div class="event-list" id="event-slot"></div>
    `;
  } else {
    const presetHtml = TACTICAL_PRESETS.map(
      (p) => `
        <button type="button" class="preset-card" data-preset="${escapeHtml(p.id)}">
          <strong>${escapeHtml(p.label)}</strong>
          <span>${escapeHtml(p.description)}</span>
        </button>
      `,
    ).join('');

    body.innerHTML = `
      <div class="section-label"><span>1-Click Squad Formations</span></div>
      <div class="preset-stack" id="commander-presets">${presetHtml}</div>

      <div class="section-label"><span>Natural-Language Tactical Order</span></div>
      <div class="cmd-form">
        <input
          type="text"
          class="cmd-input"
          id="cmd-input"
          value="Tricera and Volt-Bot clear hazards while Rex forages"
          placeholder="e.g. Have Volt-Bot clear hazards while Rex gathers berries"
        />
        <button type="button" class="btn is-active" id="btn-send-cmd">Execute Tactical Order →</button>
        <div class="cmd-status" id="cmd-status">${escapeHtml(commanderFeedback)}</div>
      </div>

      <div class="llm-box">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="chk-live-llm" ${useLiveLlm ? 'checked' : ''} />
          <strong>Optional: Route via Live LLM (Local Ollama or BYOK API)</strong>
        </label>
        <div id="llm-fields" style="display:${useLiveLlm ? 'grid' : 'none'};gap:6px">
          <input type="text" class="cmd-input" id="llm-url" value="${escapeHtml(llmEndpoint)}" placeholder="http://localhost:11434/v1/chat/completions" />
          <input type="text" class="cmd-input" id="llm-model" value="${escapeHtml(llmModel)}" placeholder="Model (e.g. llama3.2 or gpt-4o-mini)" />
          <input type="password" class="cmd-input" id="llm-key" value="${escapeHtml(llmApiKey)}" placeholder="API Key (leave blank for local Ollama)" />
        </div>
      </div>
    `;

    wireCommanderTabEvents();
  }
}

function wireCommanderTabEvents(): void {
  document.getElementById('commander-presets')?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-preset]');
    if (!btn) return;
    const preset = TACTICAL_PRESETS.find((p) => p.id === btn.dataset.preset);
    if (!preset) return;
    world.applyCommanderOrders(preset.orders);
    commanderFeedback = `Applied formation: ${preset.label}`;
    const status = document.getElementById('cmd-status');
    if (status) status.textContent = commanderFeedback;
    refreshDynamicTelemetry();
  });

  const chk = document.getElementById('chk-live-llm') as HTMLInputElement | null;
  const fields = document.getElementById('llm-fields');
  chk?.addEventListener('change', () => {
    useLiveLlm = chk.checked;
    if (fields) fields.style.display = useLiveLlm ? 'grid' : 'none';
  });

  document.getElementById('llm-url')?.addEventListener('input', (e) => {
    llmEndpoint = (e.target as HTMLInputElement).value;
  });
  document.getElementById('llm-model')?.addEventListener('input', (e) => {
    llmModel = (e.target as HTMLInputElement).value;
  });
  document.getElementById('llm-key')?.addEventListener('input', (e) => {
    llmApiKey = (e.target as HTMLInputElement).value;
  });

  document.getElementById('btn-send-cmd')?.addEventListener('click', async () => {
    const inputEl = document.getElementById('cmd-input') as HTMLInputElement | null;
    const statusEl = document.getElementById('cmd-status');
    const text = inputEl?.value.trim() ?? '';
    if (!text) return;

    if (useLiveLlm) {
      if (statusEl) statusEl.textContent = 'Querying live LLM planner…';
      try {
        const orders = await queryLlmCommander(text, {
          endpointUrl: llmEndpoint,
          apiKey: llmApiKey,
          model: llmModel,
        });
        if (orders.length > 0) {
          world.applyCommanderOrders(orders);
          commanderFeedback = `LLM issued ${orders.length} directive(s).`;
        } else {
          commanderFeedback = 'LLM returned 0 matching directives.';
        }
      } catch (err) {
        const fallback = parseOfflineNaturalCommand(text);
        if (fallback.length > 0) {
          world.applyCommanderOrders(fallback);
          commanderFeedback = `LLM unreachable (${(err as Error).message}) — applied ${fallback.length} order(s) via offline parser.`;
        } else {
          commanderFeedback = `LLM error: ${(err as Error).message}`;
        }
      }
    } else {
      const orders = parseOfflineNaturalCommand(text);
      if (orders.length > 0) {
        world.applyCommanderOrders(orders);
        commanderFeedback = `Offline tactical parser issued ${orders.length} order(s).`;
      } else {
        commanderFeedback = 'Try naming an action like "clear hazards", "forage", "guard camp", or "patrol".';
      }
    }

    if (statusEl) statusEl.textContent = commanderFeedback;
    refreshDynamicTelemetry();
  });
}

function refreshDynamicTelemetry(): void {
  // Top scoreboard
  const bEl = document.getElementById('stat-berries');
  const sEl = document.getElementById('stat-scrap');
  const hEl = document.getElementById('stat-hazards');
  const iEl = document.getElementById('stat-shares');
  const tEl = document.getElementById('tick-readout');

  if (bEl) bEl.textContent = `🍓 ${world.stats.berriesDelivered} Berries`;
  if (sEl) sEl.textContent = `⚙️ ${world.stats.scrapDelivered} Scrap`;
  if (hEl) hEl.textContent = `🛡️ ${world.stats.hazardsNeutralized} Cleared`;
  if (iEl) iEl.textContent = `📡 ${world.stats.intelShares} Syncs`;
  if (tEl) tEl.textContent = `Tick ${world.stats.tick} · ${world.stats.elapsedSeconds.toFixed(1)}s`;

  // Squad roster cards
  const rosterEl = document.getElementById('roster');
  if (rosterEl) {
    rosterEl.innerHTML = world.agents
      .map((a) => {
        const sel = a.id === renderer.selectedAgentId ? ' is-selected' : '';
        const eColor = a.energy < 32 ? '#f43f5e' : a.energy < 58 ? '#f59e0b' : '#10b981';
        return `
          <button type="button" class="roster-card${sel}" data-select-agent="${escapeHtml(a.id)}">
            <div class="roster-top">
              <span>${SPECIES_EMOJI[a.species]} ${escapeHtml(a.name)}</span>
              <span style="font-family:var(--font-mono);font-size:0.7rem;color:${eColor}">${Math.round(a.energy)}%</span>
            </div>
            <div class="roster-branch">${escapeHtml(a.activeBranch)}</div>
            <div class="mini-bar">
              <div class="mini-bar-fill" style="width:${Math.round(a.energy)}%;background:${eColor}"></div>
            </div>
          </button>
        `;
      })
      .join('');
  }

  const selected =
    world.agents.find((a) => a.id === renderer.selectedAgentId) ?? world.agents[0]!;

  const thoughtEl = document.getElementById('insp-thought');
  if (thoughtEl) {
    thoughtEl.textContent = `${selected.thought}  [Energy ${Math.round(selected.energy)}% · Cargo: ${selected.carrying ?? 'none'}]`;
  }

  const dirSelect = document.getElementById('insp-directive') as HTMLSelectElement | null;
  if (dirSelect && document.activeElement !== dirSelect) {
    dirSelect.value = selected.directive;
  }

  if (activeTab === 'bt') {
    const svgSlot = document.getElementById('bt-svg-slot');
    if (svgSlot) {
      svgSlot.innerHTML = renderBehaviorTreeSvg(selected.btTrace);
    }

    const utilSlot = document.getElementById('utility-slot');
    if (utilSlot) {
      const rows: Array<[string, number, string]> = [
        ['Survive', selected.utility.survive, '#f43f5e'],
        ['Recharge', selected.utility.recharge, '#f59e0b'],
        ['Cooperate', selected.utility.cooperate, '#38bdf8'],
        ['Work', selected.utility.work, '#10b981'],
        ['Explore', selected.utility.explore, '#a855f7'],
      ];
      utilSlot.innerHTML = rows
        .map(
          ([label, val, color]) => `
            <div class="util-row">
              <span>${label}</span>
              <div class="util-track"><div class="util-fill" style="width:${val}%;background:${color}"></div></div>
              <span style="text-align:right">${val}</span>
            </div>
          `,
        )
        .join('');
    }
  } else if (activeTab === 'memory') {
    const memCount = document.getElementById('mem-count');
    if (memCount) memCount.textContent = `${selected.memories.length} active beliefs`;

    const memSlot = document.getElementById('mem-slot');
    if (memSlot) {
      memSlot.innerHTML =
        selected.memories.length === 0
          ? `<div class="mem-item" style="color:var(--text-dim)">No spatial pins remembered yet — scouting…</div>`
          : selected.memories
              .map((m) => {
                const icon = m.kind === 'hazard' ? '⚡' : m.kind === 'berry' ? '🍓' : '⚙️';
                const via = m.source === 'shared' ? `via ${m.sharedBy ?? 'ally'}` : 'direct vision';
                return `
                  <div class="mem-item">
                    <span>${icon} ${m.kind} @ (${m.x}, ${m.y})</span>
                    <span style="color:var(--text-muted)">${via} · ${Math.round(m.confidence * 100)}%</span>
                  </div>
                `;
              })
              .join('');
    }

    const eventSlot = document.getElementById('event-slot');
    if (eventSlot) {
      eventSlot.innerHTML = world.events
        .slice(0, 14)
        .map(
          (ev) => `
            <div class="event-item tone-${ev.tone}">
              <span>[${ev.tick}] ${escapeHtml(ev.message)}</span>
            </div>
          `,
        )
        .join('');
    }
  }
}

function wireGlobalEvents(): void {
  document.getElementById('tool-buttons')?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tool]');
    if (!btn) return;
    const tool = btn.dataset.tool as CanvasTool;
    renderer.activeTool = tool;
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.tool === tool);
    });
  });

  const pauseBtn = document.getElementById('btn-pause');
  pauseBtn?.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.textContent = paused ? '▶ Play' : '⏸ Pause';
    pauseBtn.classList.toggle('is-active', paused);
  });

  document.getElementById('btn-step')?.addEventListener('click', () => {
    paused = true;
    if (pauseBtn) {
      pauseBtn.textContent = '▶ Play';
      pauseBtn.classList.add('is-active');
    }
    world.step(0.08);
    renderer.renderFrame(0.08);
    refreshDynamicTelemetry();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      speedMultiplier = Number(btn.dataset.speed ?? '1');
      document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
    });
  });

  document.getElementById('btn-reset')?.addEventListener('click', () => {
    world.reset();
    renderer.syncAfterReset();
    refreshInspectorShell();
    refreshDynamicTelemetry();
  });

  document.querySelectorAll<HTMLInputElement>('input[data-overlay]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const key = chk.dataset.overlay as keyof typeof renderer.overlays;
      renderer.overlays[key] = chk.checked;
    });
  });

  document.getElementById('roster')?.addEventListener('click', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-select-agent]');
    if (!card) return;
    const id = card.dataset.selectAgent;
    if (!id) return;
    renderer.selectedAgentId = id;
    refreshInspectorShell();
    refreshDynamicTelemetry();
  });

  document.getElementById('btn-drain')?.addEventListener('click', () => {
    world.drainAgentEnergy(renderer.selectedAgentId);
    world.step(0.05);
    refreshDynamicTelemetry();
  });

  document.getElementById('insp-directive')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value as AgentRoleDirective;
    world.setAgentDirective(renderer.selectedAgentId, val);
    refreshDynamicTelemetry();
  });

  document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = (btn.dataset.tab as InspectorTab) ?? 'bt';
      refreshInspectorShell();
      refreshDynamicTelemetry();
    });
  });
}

async function bootstrap(): Promise<void> {
  renderAppShell();
  const host = document.getElementById('canvas-host');
  if (!host) throw new Error('Missing #canvas-host');

  await renderer.mount(host);
  wireGlobalEvents();
  refreshInspectorShell();
  refreshDynamicTelemetry();

  let uiRefreshTimer = 0;

  renderer.app.ticker.add((ticker) => {
    const rawDt = Math.min(0.05, ticker.deltaMS / 1000);
    if (!paused) {
      const steps = speedMultiplier;
      for (let i = 0; i < steps; i++) {
        world.step(rawDt);
      }
    }
    renderer.renderFrame(rawDt);

    uiRefreshTimer += rawDt;
    if (uiRefreshTimer >= 0.14) {
      uiRefreshTimer = 0;
      refreshDynamicTelemetry();
    }
  });
}

void bootstrap();
