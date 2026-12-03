import { Configuration, PromptsApi } from '@breign/client';
import { toolNames } from '../breign/BreignService';
import { breignConfig } from '../breign/oauth';
import type { AppSettings } from '../settings';

const TERMINAL = new Set(['completed', 'moderated', 'failed']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Suit en direct les outils qu'appellent les agents pendant leurs réponses.
 *
 * Breign ne pousse rien : pendant la génération, le statut d'un message
 * (`GET /conversations/{id}/messages/{messageId}/status`) donne l'outil en cours (`toolCall`) et
 * ceux déjà appelés (`toolsUsed`), une liste qui grandit. On la relit régulièrement et on ne
 * transmet que les nouveaux noms.
 *
 * Les réponses lancées depuis le village passent par la discussion (`feed`). Celles lancées
 * ailleurs (automatisation, autre appli) sont repérées par l'aperçu des conversations
 * (« réponse en cours ») : on prend alors le dernier message de l'agent et on suit son statut.
 */
export class ActivityTracker {
  private readonly seen = new Map<string, number>();
  private readonly watching = new Set<string>();
  private readonly prompts?: PromptsApi;
  /** Nouveaux outils appelés par un agent, dans l'ordre. */
  onTools?: (agentId: string, names: string[]) => void;
  /** Agent déjà suivi par la discussion du village : on ne le suit pas en double. */
  skip?: (agentId: string) => boolean;

  constructor(settings: AppSettings | null) {
    if (settings) this.prompts = new PromptsApi(new Configuration(breignConfig(settings)));
  }

  /** Liste cumulée des outils d'une réponse (`key` l'identifie) : ne transmet que les nouveaux. */
  feed(agentId: string, key: string, all: string[]) {
    const n = this.seen.get(key) ?? 0;
    if (all.length <= n) return;
    this.seen.set(key, all.length);
    if (this.seen.size > 200) this.seen.delete(this.seen.keys().next().value!);
    this.onTools?.(agentId, all.slice(n));
  }

  /** Suit la réponse en cours d'un agent dans une conversation, jusqu'à ce qu'elle se termine. */
  async watch(agentId: string, conversationId: string) {
    if (!this.prompts || this.watching.has(conversationId) || this.skip?.(agentId)) return;
    this.watching.add(conversationId);
    try {
      // Le message de l'agent n'existe pas toujours tout de suite après celui de l'utilisateur.
      let messageId: string | undefined;
      for (let i = 0; i < 4 && !messageId; i++) {
        const conv = await this.prompts.getConversationById(conversationId);
        const last = conv.messages[conv.messages.length - 1];
        if (last?.role === 'ASSISTANT') messageId = last.id;
        else await sleep(2000);
      }
      if (!messageId) return;
      const start = Date.now();
      while (Date.now() - start < 5 * 60_000) {
        if (this.skip?.(agentId)) return;
        const st = await this.prompts.getMessageStatus(conversationId, messageId);
        this.feed(agentId, messageId, toolNames(st));
        if (TERMINAL.has(st.status)) return;
        await sleep(1500);
      }
    } catch (e) {
      console.warn('[world] suivi des outils interrompu', e);
    } finally {
      this.watching.delete(conversationId);
    }
  }
}
