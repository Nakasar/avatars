import type {
  ConversationMessageApprovalUio,
  ConversationMessageQuestionnaireUio,
  HumanRequestSummaryUio,
  ToolCallResultRequestUio,
  ToolCallUio,
  ToolResultsUio,
  UserQuestionAnswerUio,
  UserQuestionUio,
} from '@breign/client';

/**
 * Ce que l'agent montre ou demande dans le chat, en plus de son texte : les outils qu'il appelle
 * l'un après l'autre, ses questions (`ask_user`, `Human_ask`) et ses demandes d'autorisation.
 * Tout est construit en DOM (textContent), jamais en HTML : ces textes viennent de l'agent.
 */

export interface Step {
  name: string;
  state: 'run' | 'ok' | 'error';
  /** Appelé par un autre outil (le programme d'un `code_mode`), pas par le modèle lui-même. */
  nested?: boolean;
}

/** Résultat d'une carte : ce qu'on poste à l'API. Lève une erreur lisible en cas d'échec. */
export type Submit<T> = (value: T) => Promise<void>;

const LABELS: Record<string, string> = {
  ask_user: 'Questions pour vous',
  mcp_tool_approval: 'Demande d’autorisation',
  bash_network_approval: 'Demande d’accès réseau',
  bash_command_approval: 'Demande pour lancer une commande',
  bash_python_approval: 'Demande pour lancer une commande',
  take_screenshot: 'Capture d’écran',
  search_knowledge_base: 'Recherche dans les connaissances',
  code_mode: 'Programme',
  Human_ask: 'Question à un humain',
};

/** Outils qui parlent à l'utilisateur plutôt qu'à un service : ils n'envoient personne à la forge. */
export function talksToUser(name: string) {
  return name === 'ask_user' || name === 'Human_ask' || name === 'take_screenshot' || isApproval(name);
}

/** Nom lisible d'un outil : `mcp__agenda__lire` → `agenda › lire`. */
export function toolLabel(name: string) {
  if (LABELS[name]) return LABELS[name];
  const parts = name.split('__').filter(Boolean);
  if (parts[0] === 'mcp' && parts.length >= 3) return `${parts[1]} › ${parts.slice(2).join(' ')}`;
  return parts.join(' › ') || name;
}

/** Étapes d'un message terminé, depuis ses `toolResults`. */
export function stepsFromResults(results: ToolResultsUio[] | undefined): Step[] {
  return (results ?? [])
    .filter((r) => r.tool?.tool || r.tool?.toolName)
    .map((r) => ({
      name: r.tool!.toolName || r.tool!.tool,
      state: r.status === 'error' || r.error ? 'error' : 'ok',
      nested: Boolean(r.tool!.callerTool),
    }));
}

/** Étapes d'une réponse en cours : les outils déjà appelés, puis celui en cours. */
export function liveSteps(tools: string[], current: string | undefined, done: boolean): Step[] {
  return tools.map((name, i) => ({ name, state: !done && current && i === tools.length - 1 ? 'run' : 'ok' }));
}

/** Liste des appels d'outils successifs, repliée une fois la réponse finie. */
export function stepsEl(steps: Step[], live: boolean): HTMLElement {
  const box = el('details', 'steps');
  (box as HTMLDetailsElement).open = live;
  const sum = el('summary');
  const errors = steps.filter((s) => s.state === 'error').length;
  const running = steps.find((s) => s.state === 'run');
  sum.textContent = running
    ? `⚙ ${toolLabel(running.name)}…`
    : `⚙ ${steps.length} appel${steps.length > 1 ? 's' : ''} d’outil${steps.length > 1 ? 's' : ''}${errors ? ` · ${errors} en erreur` : ''}`;
  box.append(sum);
  const ol = el('ol');
  for (const s of steps) {
    const li = el('li', `${s.state}${s.nested ? ' nested' : ''}`);
    const mark = el('span', 'mark');
    mark.textContent = s.state === 'run' ? '◌' : s.state === 'ok' ? '✓' : '✕';
    const name = el('span');
    name.textContent = toolLabel(s.name);
    name.title = s.name;
    li.append(mark, name);
    ol.append(li);
  }
  box.append(ol);
  return box;
}

// ------------------------------------------------------------ Questionnaire (ask_user)

/** Les questions d'un appel `ask_user` (1 à 4, chacune avec 2 à 4 options). */
export function questionsOf(call: ToolCallUio): UserQuestionUio[] {
  const qs = (call.arguments?.questions ?? []) as UserQuestionUio[];
  return Array.isArray(qs) ? qs.filter((q) => q && typeof q.question === 'string') : [];
}

/**
 * Formulaire de questions, comme dans le chat Breign : une option par ligne (titre et
 * description), « Autre » avec un texte libre, puis Envoyer ou Passer (`null`).
 */
export function questionnaireCard(questions: UserQuestionUio[], submit: Submit<UserQuestionAnswerUio[] | null>): HTMLElement {
  const form = el('form', 'card ask') as HTMLFormElement;
  title(form, 'Quelques questions');
  const groups = questions.map((q, i) => {
    const fs = el('fieldset', 'question');
    const lg = el('legend');
    if (q.header) {
      const h = el('span', 'tag');
      h.textContent = q.header;
      lg.append(h);
    }
    const qt = el('span', 'q');
    qt.textContent = q.question;
    lg.append(qt);
    fs.append(lg);
    if (q.multiSelect) fs.append(hint('Plusieurs choix possibles'));
    const type = q.multiSelect ? 'checkbox' : 'radio';
    const name = `q${i}-${Math.random().toString(36).slice(2, 7)}`;
    const inputs: HTMLInputElement[] = [];
    for (const o of q.options ?? []) {
      const { row, input } = choice(type, name, o.label, o.description);
      input.value = o.label;
      inputs.push(input);
      fs.append(row);
    }
    const other = otherRow(type, name);
    fs.append(other.row);
    return { q, fs, inputs, other };
  });
  for (const g of groups) form.append(g.fs);
  const err = el('p', 'card-error');
  err.hidden = true;
  const send = button('Envoyer', 'primary', 'submit');
  const skip = button('Passer', 'ghost');
  form.append(err, actions(send, skip));

  const read = (): UserQuestionAnswerUio[] | string => {
    const out: UserQuestionAnswerUio[] = [];
    for (const g of groups) {
      const selected = g.inputs.filter((i) => i.checked).map((i) => i.value);
      const text = g.other.input.checked ? g.other.text.value.trim() : '';
      if (g.other.input.checked && !text) return `Précisez votre réponse « Autre » : ${g.q.question}`;
      if (!selected.length && !text) return `Choisissez une réponse : ${g.q.question}`;
      out.push(text ? { selected, other: text } : { selected });
    }
    return out;
  };
  const run = async (value: UserQuestionAnswerUio[] | null) => {
    await settle(form, err, () => submit(value), value ? 'Réponses envoyées.' : 'Questions passées.');
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const r = read();
    if (typeof r === 'string') {
      err.textContent = r;
      err.hidden = false;
      return;
    }
    void run(r);
  });
  skip.addEventListener('click', () => void run(null));
  return form;
}

/** Questionnaire déjà clos, relu dans l'historique. */
export function questionnaireSummary(q: ConversationMessageQuestionnaireUio): HTMLElement {
  const box = el('div', 'card ask done');
  title(box, q.status === 'answered' ? 'Vos réponses' : q.status === 'skipped' ? 'Questions passées' : 'Questions restées sans réponse');
  q.questions.forEach((question, i) => {
    const p = el('p', 'recap');
    const qt = el('span', 'q');
    qt.textContent = question.question;
    p.append(qt);
    const a = q.answers?.[i];
    if (a) {
      const ans = el('span', 'a');
      ans.textContent = [...a.selected, ...(a.other ? [a.other] : [])].join(', ') || '—';
      p.append(ans);
    }
    box.append(p);
  });
  return box;
}

// ------------------------------------------------------------ Autorisations

/** Ce que l'on autorise, en clair : outil MCP, adresse réseau ou commande. */
function describeApproval(call: ToolCallUio, box: HTMLElement) {
  const a = (call.arguments ?? {}) as Record<string, any>;
  if (call.tool === 'mcp_tool_approval') {
    const p = el('p');
    p.append('L’agent veut utiliser ');
    const b = el('b');
    b.textContent = toolLabel(String(a.tool ?? 'un outil'));
    p.append(b);
    if (a.serverName || a.server) p.append(` (${a.serverName ?? a.server})`);
    p.append('.');
    box.append(p);
    const pv = a.preview as { agentName?: string; changes?: Array<{ field: string; before?: unknown; after?: unknown }>; warnings?: Record<string, boolean> } | null;
    if (pv?.changes?.length) {
      const ul = el('ul', 'changes');
      if (pv.agentName) box.append(hint(`Agent modifié : ${pv.agentName}`));
      for (const c of pv.changes) {
        const li = el('li');
        li.textContent = `${c.field} : ${c.before !== undefined ? `${short(c.before)} → ` : ''}${short(c.after)}`;
        ul.append(li);
      }
      box.append(ul);
    }
    const warn = Object.entries(pv?.warnings ?? {}).filter(([, v]) => v);
    if (warn.length) {
      const w = el('p', 'warn');
      const W: Record<string, string> = { deactivates: 'désactive l’agent', rewritesInstructions: 'réécrit ses instructions', changesEngine: 'change son modèle' };
      w.textContent = `⚠ Attention : ${warn.map(([k]) => W[k] ?? k).join(', ')}.`;
      box.append(w);
    }
    if (a.arguments && Object.keys(a.arguments).length) box.append(code('Paramètres', JSON.stringify(a.arguments, null, 2)));
  } else if (call.tool === 'bash_network_approval') {
    const p = el('p');
    p.textContent = `L’agent veut joindre cette adresse depuis son espace de travail :`;
    box.append(p, code('', `${a.method ? `${a.method} ` : ''}${a.url ?? a.urlPrefix ?? ''}`, true));
    if (a.urlPrefix) {
      const h = hint(`Autoriser donne accès à ${a.urlPrefix}`);
      h.classList.add('reach');
      box.append(h);
    }
  } else {
    const p = el('p');
    p.textContent = 'L’agent veut lancer cette commande dans son espace de travail :';
    box.append(p, code('', String(a.command ?? ''), true));
  }
}

function isApproval(tool: string) {
  return tool === 'mcp_tool_approval' || (tool.startsWith('bash_') && tool.endsWith('_approval'));
}

/** Carte d'un appel en attente : questions, autorisation, ou outil que ce client ne sait pas fournir. */
export function callCard(call: ToolCallUio, submit: Submit<ToolCallResultRequestUio>): HTMLElement {
  if (call.tool === 'ask_user') {
    return questionnaireCard(questionsOf(call), (answers) => submit(answers ? { status: 'completed', answers } : { status: 'refused' }));
  }
  if (isApproval(call.tool)) return approvalCard(call, submit);
  const box = el('div', 'card approve');
  title(box, toolLabel(call.tool));
  box.append(hint('L’agent attend le résultat d’un outil que le village ne sait pas fournir.'));
  const err = el('p', 'card-error');
  err.hidden = true;
  const no = button('Refuser', '');
  no.addEventListener('click', () => void settle(box, err, () => submit({ status: 'refused', output: 'Indisponible dans ce client.' }), 'Refusé.'));
  box.append(err, actions(no));
  return box;
}

function approvalCard(call: ToolCallUio, submit: Submit<ToolCallResultRequestUio>): HTMLElement {
  const box = el('div', 'card approve');
  title(box, toolLabel(call.tool));
  describeApproval(call, box);
  let width: 'prefix' | 'origin' = 'prefix';
  if (call.tool === 'bash_network_approval') {
    const { row, input } = choice('checkbox', 'width', 'Tout le domaine', 'Plutôt que la seule adresse ci-dessus');
    const a = (call.arguments ?? {}) as Record<string, string | undefined>;
    const origin = a.origin ?? (a.url ? safeOrigin(a.url) : undefined);
    input.addEventListener('change', () => {
      width = input.checked ? 'origin' : 'prefix';
      const reach = box.querySelector('.reach');
      if (reach) reach.textContent = `Autoriser donne accès à ${input.checked ? `tout ${origin ?? 'le domaine'}` : a.urlPrefix}`;
    });
    box.append(row);
  }
  const err = el('p', 'card-error');
  err.hidden = true;
  const once = button('Autoriser une fois', 'primary');
  const always = button('Toujours autoriser', '');
  always.title = 'Pour cet agent, dans toutes vos conversations, jusqu’à ce que vous le révoquiez';
  const no = button('Refuser', 'ghost');
  const extra = call.tool === 'bash_network_approval' ? () => ({ approvalWidth: width }) : () => ({});
  once.addEventListener('click', () => void settle(box, err, () => submit({ status: 'completed', approvalScope: 'once', ...extra() }), 'Autorisé pour cette fois.'));
  always.addEventListener('click', () => void settle(box, err, () => submit({ status: 'completed', approvalScope: 'agentUser', ...extra() }), 'Autorisé pour cet agent.'));
  no.addEventListener('click', () => void settle(box, err, () => submit({ status: 'refused' }), 'Refusé.'));
  box.append(err, actions(once, always, no));
  return box;
}

/** Décision déjà prise, relue dans l'historique. */
export function approvalSummary(a: ConversationMessageApprovalUio): HTMLElement {
  const p = el('p', `decision ${a.granted ? 'ok' : 'no'}`);
  const scope = a.scope === 'agentUser' ? ' (toujours, pour cet agent)' : a.scope === 'once' ? ' (une fois)' : '';
  p.textContent = `${a.granted ? '✓ Autorisé' : '✕ Refusé'}${scope} : ${toolLabel(a.tool)}${a.resource ? ` · ${a.resource}` : ''}`;
  if (a.approvedBy) p.title = `Par ${a.approvedBy}`;
  return p;
}

// ------------------------------------------------------------ Questions des tâches (Human_ask)

/** Question qu'un agent pose depuis une tâche : réponse libre ou parmi ses options, ou refus. */
export function humanRequestCard(r: HumanRequestSummaryUio, submit: Submit<{ answer: string } | { decline: true }>): HTMLElement {
  const form = el('form', 'card ask') as HTMLFormElement;
  title(form, 'Une question pour vous');
  if (r.requestedBy?.label) form.append(hint(`Depuis ${r.requestedBy.label}`));
  const q = el('p', 'q');
  q.textContent = r.question;
  form.append(q);
  const name = `hr-${r.callId}`;
  const inputs: HTMLInputElement[] = [];
  for (const o of r.options ?? []) {
    const { row, input } = choice('radio', name, o);
    input.value = o;
    inputs.push(input);
    form.append(row);
  }
  const other = otherRow('radio', name, !r.options?.length);
  form.append(other.row);
  const err = el('p', 'card-error');
  err.hidden = true;
  const send = button('Envoyer', 'primary', 'submit');
  const decline = button('Décliner', 'ghost');
  decline.title = 'L’agent continue avec sa meilleure hypothèse';
  form.append(err, actions(send, decline));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const free = !inputs.length || other.input.checked;
    const answer = free ? other.text.value.trim() : inputs.find((i) => i.checked)?.value ?? '';
    if (!answer) {
      err.textContent = 'Choisissez ou écrivez une réponse.';
      err.hidden = false;
      return;
    }
    void settle(form, err, () => submit({ answer }), 'Réponse envoyée : l’agent reprend sa tâche.');
  });
  decline.addEventListener('click', () => void settle(form, err, () => submit({ decline: true }), 'Question déclinée.'));
  return form;
}

// ------------------------------------------------------------ Petites briques

function el(tag: string, cls?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function title(box: HTMLElement, text: string) {
  const h = el('p', 'card-title');
  h.textContent = text;
  box.append(h);
}

function hint(text: string) {
  const p = el('p', 'hint');
  p.textContent = text;
  return p;
}

function safeOrigin(url: string) {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

function short(v: unknown) {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s && s.length > 80 ? `${s.slice(0, 79)}…` : s ?? '—';
}

function code(label: string, text: string, open = false): HTMLElement {
  const pre = el('pre');
  pre.textContent = text;
  if (open) return pre;
  const d = el('details', 'args');
  const s = el('summary');
  s.textContent = label;
  d.append(s, pre);
  return d;
}

function choice(type: string, name: string, label: string, description?: string) {
  const row = el('label', 'opt');
  const input = document.createElement('input');
  input.type = type;
  input.name = name;
  const txt = el('span', 'opt-text');
  const t = el('span', 'opt-label');
  t.textContent = label;
  txt.append(t);
  if (description) {
    const d = el('span', 'opt-desc');
    d.textContent = description;
    txt.append(d);
  }
  row.append(input, txt);
  return { row, input };
}

/** « Autre » : cocher l'option donne la main au texte, écrire coche l'option. */
function otherRow(type: string, name: string, only = false) {
  const { row, input } = choice(only ? 'hidden' : type, name, only ? '' : 'Autre');
  row.classList.add('other');
  const text = document.createElement('input');
  text.type = 'text';
  text.placeholder = only ? 'Votre réponse…' : 'Précisez…';
  text.maxLength = 2000;
  row.querySelector('.opt-text')!.append(text);
  if (only) input.checked = true;
  text.addEventListener('input', () => {
    if (text.value.trim()) input.checked = true;
  });
  input.addEventListener('change', () => input.checked && text.focus());
  return { row, input, text };
}

function button(text: string, cls: string, type: 'button' | 'submit' = 'button') {
  const b = el('button', `btn small ${cls}`) as HTMLButtonElement;
  b.type = type;
  b.textContent = text;
  return b;
}

function actions(...bs: HTMLButtonElement[]) {
  const d = el('div', 'card-actions');
  d.append(...bs);
  return d;
}

/** Envoie la réponse : la carte se fige et dit ce qui a été fait, ou montre l'erreur. */
async function settle(box: HTMLElement, err: HTMLElement, send: () => Promise<void>, done: string) {
  const fields = [...box.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')];
  fields.forEach((f) => (f.disabled = true));
  err.hidden = true;
  try {
    await send();
    box.classList.add('done');
    box.querySelector('.card-actions')?.remove();
    const p = el('p', 'card-done');
    p.textContent = done;
    box.append(p);
  } catch (e) {
    fields.forEach((f) => (f.disabled = false));
    err.textContent = e instanceof Error ? e.message : String(e);
    err.hidden = false;
  }
}
