import type { ChatSessionSummaryUio } from '@breign/client';
import type { AgentInfo, Villager } from './entities';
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

export async function demoReply(v: Villager, _text: string, update: (t: string) => void) {
  const i = (v.agent.id.length + Math.floor(Math.random() * LINES.length)) % LINES.length;
  const line = LINES[i];
  await sleep(600);
  for (let k = 1; k <= line.length; k += 3) {
    update(line.slice(0, k));
    await sleep(18);
  }
  update(line);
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
};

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
