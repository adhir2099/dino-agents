import type { AgentRoleDirective, CommanderOrder } from '../core';

export interface TacticalPreset {
  id: string;
  label: string;
  description: string;
  orders: CommanderOrder[];
}

export const TACTICAL_PRESETS: TacticalPreset[] = [
  {
    id: 'balanced-auto',
    label: '⚖️ Autonomous Squad',
    description: 'Restore full Utility + Behavior Tree autonomy across all 4 agents.',
    orders: [
      { agentId: 'rex', directive: 'auto', reason: 'Autonomous berry foraging' },
      { agentId: 'tricera', directive: 'auto', reason: 'Autonomous guardian patrol' },
      { agentId: 'raptor', directive: 'auto', reason: 'Wide-area scouting & intel sync' },
      { agentId: 'voltbot', directive: 'auto', reason: 'Scrap salvage & hazard clearance' },
    ],
  },
  {
    id: 'storm-lockdown',
    label: '🛡️ Storm Lockdown',
    description: 'Tricera & Volt-Bot hunt hazards while Rex & Raptor defend the campfire.',
    orders: [
      { agentId: 'tricera', directive: 'clear-hazards', reason: 'Sweep storm anomalies' },
      { agentId: 'voltbot', directive: 'clear-hazards', reason: 'Discharge electrical rifts' },
      { agentId: 'rex', directive: 'guard-camp', reason: 'Hold campfire perimeter' },
      { agentId: 'raptor', directive: 'guard-camp', reason: 'Close-range camp recon' },
    ],
  },
  {
    id: 'harvest-blitz',
    label: '🍓 Harvest Blitz',
    description: 'Order every dino to gather resources while Raptor scouts new clusters.',
    orders: [
      { agentId: 'rex', directive: 'forage', reason: 'Max berry gathering' },
      { agentId: 'tricera', directive: 'forage', reason: 'Assist resource haul' },
      { agentId: 'voltbot', directive: 'forage', reason: 'Prioritize scrap collection' },
      { agentId: 'raptor', directive: 'patrol', reason: 'Map resource locations' },
    ],
  },
];

const AGENT_ALIASES: ReadonlyArray<{ id: string; pattern: RegExp }> = [
  { id: 'rex', pattern: /\brex\b|\bt-?rex\b/i },
  { id: 'tricera', pattern: /\btricera(?:tops)?\b/i },
  { id: 'raptor', pattern: /\braptor\b|\bscout\b/i },
  { id: 'voltbot', pattern: /\bvolt(?:-?bot)?\b|\bbot\b|\brobot\b/i },
];

function inferDirectiveFromClause(clause: string): AgentRoleDirective | null {
  if (/\b(?:clear(?:s|ing)?|hazards?|storms?|anomal(?:y|ies)|neutraliz(?:e|es|ing)|zap(?:s|ping)?|stomp(?:s|ing)?)\b/i.test(clause)) {
    return 'clear-hazards';
  }
  if (/\b(?:guard(?:s|ing)?|defend(?:s|ing)?|protect(?:s|ing)?|camp|perimeter|stay(?:s|ing)?)\b/i.test(clause)) {
    return 'guard-camp';
  }
  if (/\b(?:forag(?:e|es|ing)|gather(?:s|ing)?|harvest(?:s|ing)?|berr(?:y|ies)|scrap|collect(?:s|ing)?|food)\b/i.test(clause)) {
    return 'forage';
  }
  if (/\b(?:patrol(?:s|ling)?|scout(?:s|ing)?|explor(?:e|es|ing)|roam(?:s|ing)?|recon)\b/i.test(clause)) {
    return 'patrol';
  }
  if (/\b(?:auto|autonomous|reset|normal|default)\b/i.test(clause)) {
    return 'auto';
  }
  return null;
}

/**
 * Offline natural-language tactical command parser (zero API key required).
 * Splits compound commands (e.g. "Tricera clear hazards while Rex forages") into structured orders.
 */
export function parseOfflineNaturalCommand(prompt: string): CommanderOrder[] {
  const primaryChunks = prompt
    .split(/[,;]+|\b(?:while|whereas|meanwhile|then)\b/i)
    .map((c) => c.trim())
    .filter(Boolean);

  // Split "A does X and B does Y" only when both sides carry their own action verb,
  // preserving shared subjects like "Tricera and Volt-Bot clear hazards".
  const clauses: string[] = [];
  for (const chunk of primaryChunks) {
    const andParts = chunk.split(/\band\b/i).map((p) => p.trim()).filter(Boolean);
    if (
      andParts.length > 1 &&
      andParts.every((p) => inferDirectiveFromClause(p) !== null)
    ) {
      clauses.push(...andParts);
    } else {
      clauses.push(chunk);
    }
  }

  const orders: CommanderOrder[] = [];

  for (const clause of clauses) {
    const directive = inferDirectiveFromClause(clause);
    if (!directive) continue;

    const matchedAgents = AGENT_ALIASES.filter((a) => a.pattern.test(clause)).map((a) => a.id);
    const targets =
      matchedAgents.length > 0
        ? matchedAgents
        : /\b(?:all|everyone|everybody|squad|team)\b/i.test(clause)
          ? ['rex', 'tricera', 'raptor', 'voltbot']
          : [];

    for (const agentId of targets) {
      orders.push({
        agentId,
        directive,
        reason: `NL order: "${clause.slice(0, 48)}"`,
      });
    }
  }

  // Fallback: if user gave a general directive without naming a unit, apply across squad
  if (orders.length === 0) {
    const globalDir = inferDirectiveFromClause(prompt);
    if (globalDir) {
      for (const id of ['rex', 'tricera', 'raptor', 'voltbot']) {
        orders.push({
          agentId: id,
          directive: globalDir,
          reason: `Squad order: "${prompt.slice(0, 48)}"`,
        });
      }
    }
  }

  return orders;
}

export interface LlmEndpointConfig {
  endpointUrl: string;
  apiKey: string;
  model: string;
}

const VALID_AGENTS = new Set(['rex', 'tricera', 'raptor', 'voltbot']);
const VALID_DIRECTIVES = new Set<AgentRoleDirective>([
  'auto',
  'forage',
  'patrol',
  'guard-camp',
  'clear-hazards',
]);

/**
 * Optional BYOK / Local Ollama LLM planner returning strict validated CommanderOrders.
 */
export async function queryLlmCommander(
  userCommand: string,
  config: LlmEndpointConfig,
): Promise<CommanderOrder[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const systemPrompt = [
    'You are the AI Tactical Commander for a 2D habitat with 4 agents: "rex" (forager), "tricera" (guardian), "raptor" (scout), "voltbot" (scrap & hazard bot).',
    'Allowed directives: "auto", "forage", "patrol", "guard-camp", "clear-hazards".',
    'Respond ONLY with raw JSON matching: {"orders":[{"agentId":"rex","directive":"forage","reason":"short reason"}]}',
  ].join(' ');

  const res = await fetch(config.endpointUrl.trim(), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model.trim() || 'gpt-4o-mini',
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userCommand },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`LLM endpoint returned HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content ?? '';
  const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('LLM response did not contain JSON orders');
  }

  const parsed = JSON.parse(jsonMatch[0]) as { orders?: unknown[] };
  const validated: CommanderOrder[] = [];

  for (const item of parsed.orders ?? []) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const agentId = String(rec.agentId ?? '').toLowerCase();
    const directive = String(rec.directive ?? '') as AgentRoleDirective;
    if (VALID_AGENTS.has(agentId) && VALID_DIRECTIVES.has(directive)) {
      validated.push({
        agentId,
        directive,
        reason: typeof rec.reason === 'string' ? rec.reason.slice(0, 60) : 'LLM Commander',
      });
    }
  }

  return validated;
}
