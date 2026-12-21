import {
  AgentApi,
  Configuration,
  KnowledgeApi,
  ProjectsApi,
  ScheduledTasksApi,
  TicketsApi,
  ToolsApi,
  type AgentAtWorkUio,
  type AgentToolUio,
  type ArtifactLibraryItemUio,
  type AutomationSummaryUio,
  type KnowledgeBaseUio,
  type ProjectSummaryUio,
} from '@breign/client';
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

/** Automatisation (tâche planifiée ou déclenchée) d'un agent : un panneau de la mairie. */
export interface AutomationRes {
  kind: 'automation';
  id: string;
  name: string;
  agents: string[];
  raw: AutomationSummaryUio;
}

/** Fichiers produits dans un projet : une pile de caisses de l'entrepôt. */
export interface StockRes {
  kind: 'stock';
  /** Identifiant du projet. */
  id: string;
  name: string;
  agents: string[];
  items: ArtifactLibraryItemUio[];
}

/** Projet (espace de travail Breign) : un tableau de l'espace de travail. */
export interface ProjectRes {
  kind: 'project';
  id: string;
  name: string;
  agents: string[];
  /** Agents en train de travailler sur un ticket du projet. */
  working: AgentAtWorkUio[];
  raw: ProjectSummaryUio;
}

export type Resource = ToolRes | KbRes | AutomationRes | StockRes | ProjectRes;

export interface OrgResources {
  tools: ToolRes[];
  kbs: KbRes[];
  automations: AutomationRes[];
  stocks: StockRes[];
  projects: ProjectRes[];
}

export const NO_RESOURCES: OrgResources = { tools: [], kbs: [], automations: [], stocks: [], projects: [] };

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
  const [base, more] = await Promise.all([loadToolsAndKbs(settings, orgId, agentIds, agentKbs), loadWork(settings, orgId, agentIds)]);
  return { ...base, ...more };
}

function warn<T>(what: string, fallback: T) {
  return (e: unknown) => {
    console.warn(`[world] ${what} indisponible(s)`, e);
    return fallback;
  };
}

/**
 * Le travail de l'organisation : automatisations (mairie), fichiers produits dans les projets
 * (entrepôt), projets et agents à l'œuvre (espace de travail).
 */
async function loadWork(settings: AppSettings, orgId: string, agentIds: string[]): Promise<Pick<OrgResources, 'automations' | 'stocks' | 'projects'>> {
  const config = new Configuration(breignConfig(settings));
  const tickets = new TicketsApi(config);
  const [autos, artifacts, projects, atWork] = await Promise.all([
    new ScheduledTasksApi(config).listOrganizationAutomations(orgId, undefined, undefined, undefined, undefined, 100).then((l) => l.items ?? []).catch(warn('automatisations', [] as AutomationSummaryUio[])),
    tickets.listOrganizationArtifacts(orgId, undefined, undefined, 1, 100).catch(warn('artefacts', [] as ArtifactLibraryItemUio[])),
    new ProjectsApi(config).listProjects(orgId).catch(warn('projets', [] as ProjectSummaryUio[])),
    tickets.getAgentsAtWork(orgId, 50).catch(warn('agents au travail', [] as AgentAtWorkUio[])),
  ]);
  const known = (ids: Iterable<string | null | undefined>) => [...new Set([...ids].filter((a): a is string => Boolean(a) && agentIds.includes(a!)))];
  const stocks = new Map<string, StockRes>();
  for (const a of artifacts) {
    const pid = a.project?.id ?? a.projectId;
    if (!pid) continue; // artefact hors projet : aucun rayon de l'entrepôt ne lui correspond
    const st = stocks.get(pid) ?? stocks.set(pid, { kind: 'stock', id: pid, name: a.project?.name || 'Projet', agents: [], items: [] }).get(pid)!;
    st.items.push(a);
    if (String(a.addedBy?.type) === 'agent' && a.addedBy.id && !st.agents.includes(a.addedBy.id)) st.agents.push(a.addedBy.id);
  }
  return {
    automations: autos
      .map((a) => ({ kind: 'automation' as const, id: a.id, name: a.name || a.message.slice(0, 40) || 'Automatisation', agents: known([a.agentId]), raw: a }))
      .sort((a, b) => Number(b.raw.status === 'active') - Number(a.raw.status === 'active') || a.name.localeCompare(b.name, 'fr')),
    stocks: [...stocks.values()].map((s) => ({ ...s, agents: known(s.agents) })).sort((a, b) => b.items.length - a.items.length),
    projects: projects
      .filter((p) => !p.archivedAt)
      .map((p) => {
        const working = atWork.filter((w) => w.project?.id === p.id);
        const members = (p.members ?? []).filter((m) => String(m.type) === 'agent').map((m) => m.id);
        return { kind: 'project' as const, id: p.id, name: p.personal ? `${p.name} (perso)` : p.name, agents: known([...working.map((w) => w.agentId), ...members]), working, raw: p };
      })
      .sort((a, b) => b.working.length - a.working.length || (b.raw.counts?.open ?? 0) - (a.raw.counts?.open ?? 0)),
  };
}

async function loadToolsAndKbs(settings: AppSettings, orgId: string, agentIds: string[], agentKbs: Map<string, string[]>): Promise<Pick<OrgResources, 'tools' | 'kbs'>> {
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
