import type { ChatSessionSummaryUio, HumanRequestSummaryUio, ToolCallResultRequestUio, ToolCallUio } from '@breign/client';
import type { AgentInfo, Villager } from './entities';
import type { AgentAtWorkUio, ArtifactLibraryItemUio, AutomationSummaryUio, InboxItemUio, ProjectSummaryUio } from '@breign/client';
import type { OrgResources } from './resources';

/**
 * Mode démo : quelques villageois fictifs, pour visiter le village sans compte Breign.
 * Leurs répliques sont écrites ici et le disent ; aucun appel à Breign.
 */
export const DEMO_AGENTS: AgentInfo[] = [
  { id: 'demo-mira', name: 'Mira', role: 'Boulangère du village (démo)' },
  { id: 'demo-bastien', name: 'Bastien', role: 'Jardinier (démo)' },
  { id: 'demo-lou', name: 'Lou', role: 'Pêcheuse à ses heures (démo)' },
  { id: 'demo-octave', name: 'Octave', role: 'Archiviste (démo)' },
  { id: 'demo-ines', name: 'Inès', role: 'Marchande (démo)' },
  { id: 'demo-tao', name: 'Tao', role: 'Facteur (démo)' },
];

/** Fils fictifs : une conversation principale et un autre fil, pour montrer le sélecteur. */
export function demoSessions(v: Villager): ChatSessionSummaryUio[] {
  const now = Date.now();
  return [
    {
      id: `${v.agent.id}:main`, agentId: v.agent.id, title: 'Conversation principale', createdAt: new Date(now - 864e5 * 9).toISOString(),
      lastMessageAt: new Date(now - 36e5 * 3).toISOString(), unreadCount: 0, isGenerating: false, isMain: true, pendingHumanRequests: 0,
      lastMessagePreview: { role: 'ASSISTANT', content: `Bonjour, je suis ${v.agent.name} (villageois de démonstration). Connectez-vous à Breign pour retrouver ici vos vraies conversations avec vos agents.` },
    },
    {
      id: `${v.agent.id}:hebdo`, agentId: v.agent.id, title: 'Point hebdo', createdAt: new Date(now - 864e5 * 4).toISOString(),
      lastMessageAt: new Date(now - 864e5 * 2).toISOString(), unreadCount: 0, isGenerating: false, isMain: false, pendingHumanRequests: 0,
      lastMessagePreview: { role: 'ASSISTANT', content: 'Un autre fil de discussion (démo) : chaque fil garde son propre historique.' },
    },
  ];
}

const LINES = [
  'Je ne suis qu’un villageois de démonstration : connectez-vous à Breign pour parler aux vrais agents de votre organisation.',
  'Belle journée, vous ne trouvez pas ? On entend les oiseaux jusqu’à la place.',
  'En mode démo, je n’ai que quelques phrases toutes faites. Les agents de votre organisation, eux, vous répondront vraiment.',
  'Vous avez vu l’étang au sud-est ? On y pêche de drôles de poissons.',
];

/** Combien de fois on a écrit à chaque villageois : la démo montre une carte différente à chaque fois. */
const asked = new Map<string, number>();

/**
 * Réponse fictive : quelques appels d'outils l'un après l'autre, puis, au premier message un
 * questionnaire (`ask_user`), au deuxième une demande d'autorisation, comme le ferait un agent.
 */
export async function demoReply(
  v: Villager,
  _text: string,
  update: (t: string) => void,
  onTools?: (all: string[]) => void,
  ask?: (call: ToolCallUio) => Promise<ToolCallResultRequestUio>,
) {
  const n = asked.get(v.agent.id) ?? 0;
  asked.set(v.agent.id, n + 1);
  const i = (v.agent.id.length + Math.floor(Math.random() * LINES.length)) % LINES.length;
  let line = LINES[i];
  // Quelques appels d'outils fictifs, l'un après l'autre, pour montrer le suivi en direct.
  const calls = [
    ...DEMO_RESOURCES.tools.filter((t) => t.agents.includes(v.agent.id)).map((t) => `mcp__${t.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '_')}__lire`),
    ...(DEMO_RESOURCES.kbs.some((k) => k.agents.includes(v.agent.id)) ? ['search_knowledge_base'] : []),
  ].slice(0, 3);
  const used: string[] = [];
  for (const c of calls) {
    used.push(c);
    onTools?.([...used]);
    await sleep(900);
  }
  if (ask && n === 0) {
    used.push('ask_user');
    onTools?.([...used]);
    const r = await ask(DEMO_QUESTIONS(v));
    const a = r.answers?.[0];
    line = r.status === 'refused' || !a
      ? 'Pas de souci, je choisis pour vous : on commence par le plus simple. (démo)'
      : `Entendu : « ${[...a.selected, ...(a.other ? [a.other] : [])].join(', ')} ». Je m’y mets ! (démo)`;
  } else if (ask && n === 1) {
    used.push('mcp_tool_approval');
    onTools?.([...used]);
    const r = await ask(DEMO_APPROVAL(v));
    if (r.status === 'completed') {
      used.push('mcp__agenda_du_village__ajouter_evenement');
      onTools?.([...used]);
      await sleep(900);
      line = `C’est noté dans l’agenda du village${r.approvalScope === 'agentUser' ? ', et je ne vous redemanderai plus' : ''}. (démo)`;
    } else line = 'Très bien, je n’ajoute rien à l’agenda. (démo)';
  }
  await sleep(600);
  for (let k = 1; k <= line.length; k += 3) {
    update(line.slice(0, k));
    await sleep(18);
  }
  update(line);
}

const DEMO_QUESTIONS = (v: Villager): ToolCallUio => ({
  callId: `demo-ask-${v.agent.id}-${Date.now()}`,
  tool: 'ask_user',
  status: 'pending',
  arguments: {
    questions: [
      {
        header: 'Suite',
        question: 'Que voulez-vous faire ensuite ?',
        multiSelect: false,
        options: [
          { label: 'Préparer la fête', description: 'Je liste ce qu’il reste à faire pour la Saint-Jean.' },
          { label: 'Faire le point', description: 'Un résumé de la semaine au village.' },
          { label: 'Rien pour l’instant', description: 'On en reparle plus tard.' },
        ],
      },
    ],
  },
});

const DEMO_APPROVAL = (v: Villager): ToolCallUio => ({
  callId: `demo-approve-${v.agent.id}-${Date.now()}`,
  tool: 'mcp_tool_approval',
  status: 'pending',
  arguments: {
    server: 'demo-tool-agenda',
    serverName: 'Agenda du village',
    tool: 'ajouter_evenement',
    arguments: { titre: 'Marché de nuit', date: '2026-12-12', lieu: 'Place du village' },
  },
});

/** Une question posée depuis une tâche (Octave, sur l'affiche de la fête). */
export function demoHumanRequests(v: Villager): HumanRequestSummaryUio[] {
  if (v.agent.id !== 'demo-octave' || answeredDemo) return [];
  return [
    {
      callId: 'demo-hr-affiche',
      agentId: v.agent.id,
      humanConversationId: `${v.agent.id}:main`,
      taskConversationId: 'demo-task',
      taskMessageId: 'demo-task-msg',
      question: 'Préférez-vous une affiche bleue ou rouge pour la fête ?',
      options: ['Bleue', 'Rouge'],
      requestedBy: { label: 'FETE-3 · Dessiner l’affiche' },
    },
  ];
}
let answeredDemo = false;
export function answerDemoHumanRequest() {
  answeredDemo = true;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Outils et bases de connaissance fictifs, pour montrer la forge et la bibliothèque. */
export const DEMO_RESOURCES: OrgResources = {
  tools: [
    { kind: 'tool', id: 'demo-tool-agenda', name: 'Agenda du village', type: 'mcp', description: 'Calendrier partagé (démo) : rendez-vous, marchés, fêtes.', isSetup: true, agents: ['demo-mira', 'demo-tao', 'demo-ines'] },
    { kind: 'tool', id: 'demo-tool-meteo', name: 'Météo', type: 'openapi', description: 'Prévisions du jour (démo).', isSetup: true, agents: ['demo-bastien', 'demo-lou'] },
    { kind: 'tool', id: 'demo-tool-courrier', name: 'Courrier', type: 'mcp', description: 'Envoi et suivi des lettres (démo).', isSetup: false, agents: ['demo-tao'] },
    { kind: 'tool', id: 'demo-tool-caisse', name: 'Caisse du marché', type: 'openapi', description: 'Ventes et stocks des étals (démo).', isSetup: true, agents: ['demo-ines', 'demo-mira'] },
    { kind: 'tool', id: 'demo-tool-registre', name: 'Registre', type: 'mcp', description: 'Archives de la mairie (démo).', isSetup: true, agents: ['demo-octave'] },
    { kind: 'tool', id: 'demo-tool-carte', name: 'Carte des environs', type: 'native', description: 'Chemins et lieux-dits (démo).', isSetup: true, agents: [] },
  ],
  kbs: [
    { kind: 'kb', id: 'demo-kb-recettes', name: 'Recettes de la boulangerie', createdAt: '2026-10-02T09:00:00Z', agents: ['demo-mira'] },
    { kind: 'kb', id: 'demo-kb-potager', name: 'Almanach du potager', createdAt: '2026-09-12T09:00:00Z', agents: ['demo-bastien', 'demo-ines'] },
    { kind: 'kb', id: 'demo-kb-archives', name: 'Archives du village', createdAt: '2026-06-20T09:00:00Z', agents: ['demo-octave', 'demo-tao', 'demo-lou'] },
  ],
  automations: [
    demoAuto('demo-auto-pain', 'Fournée du matin', 'demo-mira', 'Mira', 'active', { freq: 'daily', time: '06:00' }, 'success'),
    demoAuto('demo-auto-tournee', 'Tournée du courrier', 'demo-tao', 'Tao', 'active', { freq: 'weekly', time: '09:30', days: [1, 3, 5] }, 'success'),
    demoAuto('demo-auto-arrosage', 'Arrosage du potager', 'demo-bastien', 'Bastien', 'paused', { freq: 'daily', time: '19:00' }, 'error'),
    demoAuto('demo-auto-inventaire', 'Inventaire du marché', 'demo-ines', 'Inès', 'active', { cron: '0 18 * * 6' }, undefined),
  ],
  stocks: [
    {
      kind: 'stock', id: 'demo-proj-fete', name: 'Fête du village', agents: ['demo-octave', 'demo-ines'],
      items: [demoFile('Affiche.png', 'image/png', 'demo-octave', 'FETE-3'), demoFile('Budget.xlsx', 'application/vnd.ms-excel', 'demo-ines', 'FETE-5'), demoFile('Programme.md', 'text/markdown', 'demo-octave', 'FETE-1')],
    },
    { kind: 'stock', id: 'demo-proj-pont', name: 'Réfection du pont', agents: ['demo-bastien'], items: [demoFile('Devis.pdf', 'application/pdf', 'demo-bastien', 'PONT-2')] },
  ],
  projects: [
    demoProject('demo-proj-fete', 'FETE', 'Fête du village', 'Organiser la fête de la Saint-Jean (démo).', { backlog: 3, todo: 2, doing: 2, review: 1, done: 5 }, ['demo-octave', 'demo-ines', 'demo-mira'], [
      { agentId: 'demo-octave', ticket: { id: 't1', key: 'FETE-3', title: 'Dessiner l’affiche', status: 'doing' }, state: 'working' },
      { agentId: 'demo-ines', ticket: { id: 't2', key: 'FETE-5', title: 'Chiffrer le buffet', status: 'review' }, state: 'waiting' },
    ]),
    demoProject('demo-proj-pont', 'PONT', 'Réfection du pont', 'Remplacer les planches du pont de l’étang (démo).', { backlog: 1, todo: 1, doing: 0, review: 0, done: 2 }, ['demo-bastien', 'demo-lou'], []),
  ],
};

function demoAuto(id: string, name: string, agentId: string, agentName: string, status: string, schedule: object, last?: string): OrgResources['automations'][number] {
  const now = Date.now();
  const raw = {
    id, name, message: `${name} (démo)`, agentId, agentName, mode: 'recurring', status, trigger: 'schedule', schedule, timezone: 'Europe/Paris',
    nextRunAt: status === 'active' ? new Date(now + 36e5 * 7) : null, callbackUrl: null,
    lastRun: last ? { id: `${id}-run`, status: last, triggeredAt: new Date(now - 36e5 * 5), finishedAt: new Date(now - 36e5 * 5 + 42e3) } : null, days: [],
  } as unknown as AutomationSummaryUio;
  return { kind: 'automation', id, name, agents: [agentId], raw };
}

function demoFile(name: string, mimeType: string, agentId: string, key: string): ArtifactLibraryItemUio {
  return {
    id: `demo-file-${name}`, ticketId: key, name, mimeType, size: 20000 + name.length * 3000, source: 'upload', status: 'ready', addedBy: { type: 'agent', id: agentId },
    createdAt: new Date(Date.now() - 864e5 * name.length).toISOString(), projectId: '', ticket: { id: key, key, title: '', status: 'doing' }, project: { id: '', key: '', name: '', color: null, personal: false },
  } as unknown as ArtifactLibraryItemUio;
}

function demoProject(id: string, key: string, name: string, description: string, c: Record<string, number>, agents: string[], working: unknown[]): OrgResources['projects'][number] {
  const open = c.backlog + c.todo + c.doing + c.review;
  const raw = {
    id, key, name, description, personal: false, archivedAt: null, color: null, counts: { ...c, open, blocked: 0 },
    members: agents.map((a) => ({ type: 'agent', id: a, role: 'member' })), attention: { questions: 1, proposals: 0, reviews: 1, goAheads: 0, approvals: 0 },
    updatedAt: new Date().toISOString(),
  } as unknown as ProjectSummaryUio;
  return { kind: 'project', id, name, agents, working: working as AgentAtWorkUio[], raw };
}

/** Courrier fictif de la boîte aux lettres. */
export const DEMO_INBOX = [
  { id: 'demo-in-1', kind: 'question', status: 'open', requestedBy: { type: 'agent', id: 'demo-octave' }, project: { id: 'demo-proj-fete', key: 'FETE', name: 'Fête du village' }, ticket: { id: 't1', key: 'FETE-3', title: 'Dessiner l’affiche' }, summary: 'Préférez-vous une affiche bleue ou rouge ? (démo)', createdAt: new Date(Date.now() - 36e5).toISOString() },
  { id: 'demo-in-2', kind: 'review', status: 'open', requestedBy: { type: 'agent', id: 'demo-ines' }, project: { id: 'demo-proj-fete', key: 'FETE', name: 'Fête du village' }, ticket: { id: 't2', key: 'FETE-5', title: 'Chiffrer le buffet' }, summary: 'Le devis du buffet est prêt à relire (démo).', createdAt: new Date(Date.now() - 36e5 * 20).toISOString() },
] as unknown as InboxItemUio[];

export const DEMO_FILES: Record<string, Array<{ name: string; ext: string; size: number; status: string }>> = {
  'demo-kb-recettes': [
    { name: 'Pain de campagne', ext: 'md', size: 4200, status: 'INDEXED' },
    { name: 'Brioche du dimanche', ext: 'pdf', size: 182000, status: 'INDEXED' },
  ],
  'demo-kb-potager': [
    { name: 'Calendrier des semis', ext: 'xlsx', size: 38000, status: 'INDEXED' },
    { name: 'Rotation des cultures', ext: 'md', size: 6100, status: 'INDEXED' },
    { name: 'Nuisibles et remèdes', ext: 'pdf', size: 950000, status: 'PROCESSING' },
  ],
  'demo-kb-archives': [{ name: 'Chronique du village', ext: 'docx', size: 72000, status: 'INDEXED' }],
};
