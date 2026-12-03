import type { BreignSettings } from './breign/BreignService';
import { clearSession, sessionBasePath, sessionClientId, type BreignAccount, type OAuthSettings } from './breign/oauth';
import type { Appearance } from './avatar/Character';
import { isOrbColor, type OrbColor } from './orb/colors';

export interface AppSettings extends BreignSettings, OAuthSettings {
  modelUrl: string;
  /** Apparence du bot : humain 3D ou orbe IA. */
  appearance: Appearance;
  /** Couleur de l'orbe. */
  orbColor: OrbColor;
  /** Compte obtenu par « Se connecter avec Breign » (absent pour une clé collée à la main). */
  account?: BreignAccount;
  /**
   * Mode réunion : les réponses de l'agent sont dites à voix haute (`on`) ou seulement
   * affichées (`off`). Les mots d'activation sont gérés par Breign (nom et surnoms de l'agent).
   */
  meetingVoice: 'on' | 'off';
}

const KEY = 'breign-avatar:settings';
/**
 * Version des réglages enregistrés. 2 : l'orbe devient l'apparence par défaut ; les réglages
 * plus anciens enregistraient « humain » sans que l'utilisateur l'ait choisi, on l'oublie.
 */
const VERSION = 2;

/**
 * Réglages : valeurs par défaut (variables VITE_*), puis celles enregistrées dans ce navigateur,
 * puis les paramètres d'URL (`?agent=…&app=…&lang=…&model=…&look=orb&color=violet&apiUrl=…&clientId=…&resource=…`),
 * qui l'emportent. La clé API et le secret OAuth ne sont jamais lus depuis l'URL, pour éviter qu'ils
 * ne fuient dans un lien partagé.
 */
/** URL de l'API par défaut : le relais `/breign-api` (proxy vers https://api.breign.eu). */
export const DEFAULT_API_URL: string = import.meta.env.VITE_BREIGN_API_URL || '/breign-api';

export function loadSettings(): AppSettings {
  const env = import.meta.env;
  const defaults: AppSettings = {
    basePath: DEFAULT_API_URL,
    apiKey: env.VITE_BREIGN_API_KEY || '',
    agentId: env.VITE_BREIGN_AGENT_ID || '',
    appId: env.VITE_BREIGN_APP_ID || '',
    lang: env.VITE_BREIGN_LANG || 'fr',
    modelUrl: env.VITE_AVATAR_MODEL_URL || '',
    // L'orbe par défaut ; l'humain 3D se choisit dans les réglages (ou VITE_AVATAR_APPEARANCE=human).
    appearance: env.VITE_AVATAR_APPEARANCE === 'human' ? 'human' : 'orb',
    orbColor: isOrbColor(env.VITE_AVATAR_ORB_COLOR) ? env.VITE_AVATAR_ORB_COLOR : 'blue',
    instanceId: env.VITE_BREIGN_INSTANCE_ID || '',
    meetingVoice: env.VITE_MEETING_VOICE === 'off' ? 'off' : 'on',
    // Organisation Breign : client OAuth saisi dans ⚙ ; les variables ne sont que des valeurs par
    // défaut. Pas de secret par défaut : une variable VITE_* serait publiée dans le bundle.
    oauthClientId: env.VITE_BREIGN_OAUTH_CLIENT_ID || '',
    oauthClientSecret: '',
    oauthResource: '',
  };
  let stored: Partial<AppSettings> = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    /* stockage indisponible */
  }
  if ((stored as { version?: number }).version !== VERSION) delete stored.appearance;
  const q = new URLSearchParams(location.search);
  const fromUrl: Partial<AppSettings> = {};
  if (q.get('agent')) fromUrl.agentId = q.get('agent')!;
  if (q.get('app')) fromUrl.appId = q.get('app')!;
  if (q.get('instance')) fromUrl.instanceId = q.get('instance')!;
  if (q.get('lang')) fromUrl.lang = q.get('lang')!;
  if (q.get('model')) fromUrl.modelUrl = q.get('model')!;
  if (q.get('look') === 'orb' || q.get('look') === 'human') fromUrl.appearance = q.get('look') as Appearance;
  if (isOrbColor(q.get('color'))) fromUrl.orbColor = q.get('color') as OrbColor;
  // Organisation partagée par lien (`?clientId=…&resource=…`) ; jamais le secret.
  if (q.get('apiUrl')) fromUrl.basePath = q.get('apiUrl')!.trim().replace(/\/$/, '');
  if (q.get('clientId')) fromUrl.oauthClientId = q.get('clientId')!.trim();
  if (q.get('resource')) fromUrl.oauthResource = q.get('resource')!.trim();
  if (q.get('meetingVoice') === 'on' || q.get('meetingVoice') === 'off') fromUrl.meetingVoice = q.get('meetingVoice') as 'on' | 'off';
  const clean = (o: Partial<AppSettings>) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));
  const merged = { ...defaults, ...clean(stored), ...clean(fromUrl) } as AppSettings;
  if (merged.appearance !== 'human') merged.appearance = 'orb';
  if (!isOrbColor(merged.orbColor)) merged.orbColor = 'blue';
  if (merged.meetingVoice !== 'off') merged.meetingVoice = 'on';
  delete (merged as { wakeWord?: string }).wakeWord; // ancien réglage : géré par Breign désormais
  return merged;
}

export function saveSettings(s: AppSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, version: VERSION }));
  } catch {
    /* stockage indisponible */
  }
}

/**
 * Lien partagé `?apiUrl=…&clientId=…&resource=…` : la configuration de l'organisation est enregistrée dans
 * ce navigateur (elle survit au retour de connexion), puis retirée de la barre d'adresse pour que
 * les réglages modifiés ensuite l'emportent. Une session ouverte avec un autre client est fermée.
 * Renvoie les réglages à jour.
 */
export function adoptSharedOrg(s: AppSettings): AppSettings {
  const q = new URLSearchParams(location.search);
  if (!q.has('clientId') && !q.has('resource') && !q.has('apiUrl')) return s;
  s = closeForeignSession(s);
  saveSettings(s);
  q.delete('clientId');
  q.delete('resource');
  q.delete('apiUrl');
  history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
  return s;
}

/**
 * Une session ouverte avec un autre client OAuth (autre organisation) ou une autre API ne vaut plus
 * pour ces réglages : elle est fermée. Renvoie les réglages, sans le compte de cette session.
 */
export function closeForeignSession(s: AppSettings): AppSettings {
  const client = sessionClientId();
  const base = sessionBasePath();
  const otherClient = client !== null && client !== (s.oauthClientId || 'breign-cli');
  const otherApi = base !== null && base !== s.basePath.replace(/\/$/, '');
  if (!otherClient && !otherApi) return s;
  clearSession();
  return s.account?.kind === 'oidc' ? { ...s, account: undefined } : s;
}
