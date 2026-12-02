import type { AgentInfo, Villager } from './entities';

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
