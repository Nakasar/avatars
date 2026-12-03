import { AgentApi, Configuration, KnowledgeApi, ToolsApi, type AgentToolUio, type KnowledgeBaseUio } from '@breign/client';
import { breignConfig } from '../breign/oauth';
import type { AppSettings } from '../settings';

/**
 * Ressources de l'organisation que le village matérialise : les outils (la forge) et les bases
 * de connaissance (la bibliothèque), chacun relié aux agents qui s'en servent. Lecture seule.
 */

export interface ToolRes {
  kind: 'tool';
  id: string;
  name: string;
  /** Nature de l'outil : mcp, openapi… */
  type: string;
  description?: string;
  isSetup?: boolean;
  /** Agents qui ont cet outil. */
  agents: string[];
  raw?: AgentToolUio;
}

export interface KbRes {
  kind: 'kb';
  id: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
  /** Agents autorisés à la consulter. */
  agents: string[];
  raw?: KnowledgeBaseUio;
}

export type Resource = ToolRes | KbRes;

export interface OrgResources {
  tools: ToolRes[];
  kbs: KbRes[];
}

/** Teinte de l'établi selon la nature de l'outil. */
export function toolVariant(type: string) {
  const t = type.toLowerCase();
  return t.includes('mcp') ? 0 : t.includes('openapi') ? 1 : t.includes('native') || t.includes('builtin') ? 2 : 3;
}

export function toolTypeLabel(type: string) {
  const t = type.toLowerCase();
  if (t.includes('mcp')) return 'Serveur MCP';
  if (t.includes('openapi')) return 'API OpenAPI';
  return type || 'Outil';
}

/** Exécute `fn` sur chaque élément, `n` à la fois. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<Array<R | undefined>> {
  const out: Array<R | undefined> = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          out[i] = await fn(items[i]);
        } catch {
          out[i] = undefined;
        }
      }
    }),
  );
  return out;
}

/**
 * Outils et bases de connaissance de l'organisation. Les liens outil → agent ne sont donnés que
 * par la fiche complète de chaque agent (`GET /agents/{id}`), d'où un appel par agent.
 */
export async function loadResources(settings: AppSettings, orgId: string, agentIds: string[], agentKbs: Map<string, string[]>): Promise<OrgResources> {
  const config = new Configuration(breignConfig(settings));
  const [tools, kbs, details] = await Promise.all([
    new ToolsApi(config).searchTools(orgId, undefined, undefined, 100).catch((e) => {
      console.warn('[world] outils indisponibles', e);
      return [] as AgentToolUio[];
    }),
    new KnowledgeApi(config).getOrganizationKnowledgeBases(orgId).catch((e) => {
      console.warn('[world] bases de connaissance indisponibles', e);
      return [] as KnowledgeBaseUio[];
    }),
    pool(agentIds, 6, (id) => new AgentApi(config).getAgentById(id)),
  ]);
  const toolAgents = new Map<string, Set<string>>();
  details.forEach((a, i) => {
    if (!a) return;
    const id = agentIds[i];
    const ids = new Set((a.tools ?? []).map((t) => t.id));
    // Repli : identifiants d'outils cités dans la configuration des modules.
    const modules = JSON.stringify(a.modules ?? {});
    for (const t of tools) if (ids.has(t.id) || modules.includes(t.id)) (toolAgents.get(t.id) ?? toolAgents.set(t.id, new Set()).get(t.id)!).add(id);
    for (const kb of a.knowledgeBaseIds ?? []) agentKbs.set(id, [...new Set([...(agentKbs.get(id) ?? []), kb])]);
  });
  return {
    tools: tools
      .map((t) => ({ kind: 'tool' as const, id: t.id, name: t.name || 'Outil', type: t.type ?? '', description: t.description, isSetup: t.isSetup, agents: [...(toolAgents.get(t.id) ?? [])], raw: t }))
      .sort((a, b) => b.agents.length - a.agents.length || a.name.localeCompare(b.name, 'fr')),
    kbs: kbs
      .map((k) => {
        const agents = new Set(k.authorizedAgents ?? []);
        for (const [a, list] of agentKbs) if (list.includes(k.id)) agents.add(a);
        return { kind: 'kb' as const, id: k.id, name: k.name || 'Base de connaissance', createdAt: k.createdAt, updatedAt: k.updatedAt, agents: [...agents].filter((a) => agentIds.includes(a)), raw: k };
      })
      .sort((a, b) => b.agents.length - a.agents.length || a.name.localeCompare(b.name, 'fr')),
  };
}
