/**
 * Assistant conversationnel : l'utilisateur parle de ce qu'il doit payer ou recevoir (certain, probable,
 * possible), l'IA pose les questions utiles puis modifie le budget avec des outils.
 *
 * - Les outils sont des fonctions pures sur l'état (applyTool) : l'IA travaille sur une copie ("draft"),
 *   l'appli ne valide qu'à la fin de l'échange, en une seule modification annulable.
 * - Les chiffres d'impact viennent du moteur de calcul, jamais de l'IA.
 * - Appel direct depuis l'appareil vers l'API Gemini (quota gratuit de Google) avec la clé de l'utilisateur,
 *   stockée hors sauvegarde.
 */
import { addMonths, monthDiff, monthLabel, todayDayKey, todayKey } from './dates';
import { eur, round2, uid } from './format';
import { HORIZON, certaintyOf, currentCapital, firstOpenMonth, forecastMonth, planMonth, project, salaryAt } from './engine';

const MAX_STEPS = 6;

export class AssistantError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* ---------- Outils proposés à l'IA ---------- */
const CERTAINTY = {
  type: 'string',
  enum: ['certain', 'probable', 'possible'],
  description: "certain = sûr ; probable = très vraisemblable (une dépense probable est comptée dans le budget, un revenu probable ne l'est pas) ; possible = incertain (ne compte pas dans le budget, suivi comme risque).",
};
const month = (d) => ({ type: 'string', description: `${d} Format AAAA-MM.` });

export const TOOLS = [
  {
    name: 'add_line',
    description: "Ajoute une dépense ou un revenu : une seule fois (once) ou chaque mois (monthly).",
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['expense', 'income'] },
        name: { type: 'string', description: 'Libellé court.' },
        amount: { type: 'number', description: 'Montant en euros, strictement positif.' },
        certainty: CERTAINTY,
        recurrence: { type: 'string', enum: ['once', 'monthly'] },
        month: month('Mois concerné quand recurrence=once.'),
        from: month('Premier mois quand recurrence=monthly (facultatif).'),
        until: month('Dernier mois quand recurrence=monthly (facultatif).'),
        day: { type: 'integer', description: 'Jour du mois de l\'échéance (facultatif).' },
      },
      required: ['kind', 'name', 'amount', 'certainty', 'recurrence'],
    },
  },
  {
    name: 'add_installment_purchase',
    description: "Ajoute un achat payé en plusieurs fois : le total est réparti en n mensualités à partir de first_month.",
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        total: { type: 'number', description: 'Total à payer (frais inclus), en euros.' },
        installments: { type: 'integer', description: 'Nombre de mensualités, entre 2 et 24.' },
        first_month: month('Mois de la première mensualité.'),
        certainty: CERTAINTY,
      },
      required: ['name', 'total', 'installments', 'first_month', 'certainty'],
    },
  },
  {
    name: 'withdraw_from_savings',
    description: "Retire un montant du capital épargné pour un achat (uniquement quand c'est décidé).",
    input_schema: {
      type: 'object',
      properties: { name: { type: 'string' }, amount: { type: 'number' }, month: month('Mois du retrait.') },
      required: ['name', 'amount', 'month'],
    },
  },
  {
    name: 'update_line',
    description: "Modifie une ligne existante (montant, certitude, libellé, mois). Utilise l'id exact de la liste fournie.",
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        amount: { type: 'number' },
        certainty: CERTAINTY,
        month: month('Nouveau mois pour une ligne ponctuelle.'),
        until: month('Nouveau dernier mois pour une ligne mensuelle.'),
      },
      required: ['id'],
    },
  },
  {
    name: 'remove_line',
    description: "Supprime une ligne qui n'aura finalement pas lieu. Utilise l'id exact de la liste fournie.",
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
];

/* ---------- Exécution des outils (pure : renvoie un nouvel état) ---------- */
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const certOf = (c) => (c === 'probable' || c === 'possible' ? c : 'certain');
const withCert = (c) => (c === 'certain' ? {} : { certainty: c });
const cleanName = (n, fallback = 'Sans nom') => String(n || '').trim().slice(0, 60) || fallback;
const cert = (c) => (c === 'certain' ? '' : ` (${c})`);

function pickMonth(state, v, fallback) {
  const open = firstOpenMonth(state);
  const m = MONTH_RE.test(v || '') ? v : fallback;
  return m < open ? open : m;
}
const thisMonth = (state, now) => pickMonth(state, null, todayKey(now));

export function applyTool(state, name, input = {}, now = new Date()) {
  const open = firstOpenMonth(state);
  const amount = Number(input.amount ?? input.total);
  const needAmount = ['add_line', 'add_installment_purchase', 'withdraw_from_savings'].includes(name);
  if (needAmount && !(Number.isFinite(amount) && amount > 0)) return { error: 'Montant invalide : il doit être un nombre positif.' };

  switch (name) {
    case 'add_line': {
      const income = input.kind === 'income';
      const monthly = input.recurrence === 'monthly';
      const c = certOf(input.certainty);
      const item = {
        id: uid(), name: cleanName(input.name), amount: round2(amount),
        cat: income ? 'revenu' : monthly ? 'fixe' : 'dette',
        rec: monthly ? 'mensuel' : 'ponctuel',
        day: Number.isInteger(input.day) && input.day >= 1 && input.day <= 31 ? input.day : null,
        ...withCert(c),
      };
      let months;
      if (monthly) {
        if (MONTH_RE.test(input.from || '')) item.from = pickMonth(state, input.from, open);
        if (MONTH_RE.test(input.until || '')) item.until = pickMonth(state, input.until, open);
        const first = item.from || open;
        months = [first, addMonths(first, 1)];
      } else {
        item.month = pickMonth(state, input.month, thisMonth(state, now));
        months = [item.month];
      }
      const when = monthly ? `chaque mois${item.from ? ` dès ${monthLabel(item.from)}` : ''}${item.until ? ` jusqu'en ${monthLabel(item.until)}` : ''}` : monthLabel(item.month);
      return { state: { ...state, items: [...state.items, item] }, months, change: `${income ? 'Revenu' : 'Dépense'} : ${item.name}, ${eur(item.amount)}, ${when}${cert(c)}` };
    }
    case 'add_installment_purchase': {
      const n = Math.min(24, Math.max(2, Math.round(Number(input.installments) || 0)));
      const first = pickMonth(state, input.first_month, thisMonth(state, now));
      const c = certOf(input.certainty);
      const base = cleanName(input.name, 'Achat');
      const per = round2(amount / n);
      const items = Array.from({ length: n }, (_, i) => ({
        id: uid(), name: `${base} (${i + 1}/${n})`, cat: 'dette', rec: 'ponctuel', month: addMonths(first, i), day: null,
        amount: i === n - 1 ? round2(amount - per * (n - 1)) : per, ...withCert(c),
      }));
      const months = [first, addMonths(first, 1), addMonths(first, n - 1)].filter((m, i, a) => a.indexOf(m) === i);
      return { state: { ...state, items: [...state.items, ...items] }, months, change: `${base} : ${n} × ${eur(per)} dès ${monthLabel(first)}${cert(c)}` };
    }
    case 'withdraw_from_savings': {
      const m = pickMonth(state, input.month, thisMonth(state, now));
      const w = { id: uid(), month: m, amount: round2(amount), name: cleanName(input.name, 'Achat') };
      return { state: { ...state, withdrawals: [...(state.withdrawals || []), w] }, months: [m], change: `${w.name} : ${eur(w.amount)} retirés de l'épargne en ${monthLabel(m)}` };
    }
    case 'update_line': {
      const it = state.items.find((x) => x.id === input.id);
      if (!it) return { error: `Aucune ligne avec l'id « ${input.id} ». Utilise un id de la liste.` };
      const next = { ...it };
      if (input.name) next.name = cleanName(input.name, it.name);
      if (input.amount != null) {
        if (!(Number(input.amount) > 0)) return { error: 'Montant invalide : il doit être un nombre positif.' };
        next.amount = round2(Number(input.amount));
      }
      if (input.certainty) { delete next.certainty; Object.assign(next, withCert(certOf(input.certainty))); }
      if (MONTH_RE.test(input.month || '') && it.rec === 'ponctuel') next.month = pickMonth(state, input.month, it.month);
      if (MONTH_RE.test(input.until || '') && it.rec === 'mensuel') next.until = pickMonth(state, input.until, open);
      const m = next.rec === 'ponctuel' ? next.month : next.from || open;
      return { state: { ...state, items: state.items.map((x) => (x.id === it.id ? next : x)) }, months: [m, it.month].filter(Boolean), change: `Modifié : ${next.name}, ${eur(next.amount)}${cert(certaintyOf(next))}` };
    }
    case 'remove_line': {
      const it = state.items.find((x) => x.id === input.id);
      if (!it) return { error: `Aucune ligne avec l'id « ${input.id} ». Utilise un id de la liste.` };
      const m = it.rec === 'ponctuel' ? it.month : it.from || open;
      return { state: { ...state, items: state.items.filter((x) => x.id !== it.id) }, months: [m], change: `Supprimé : ${it.name}` };
    }
    default:
      return { error: `Outil inconnu : ${name}.` };
  }
}

/* ---------- Impact chiffré (calculé par le moteur, renvoyé à l'IA) ---------- */
export function impactOf(before, after, months) {
  const keys = [...new Set(months)].filter((k) => k >= firstOpenMonth(after)).sort().slice(0, 4);
  const horizon = Math.max(2, monthDiff(after.settings.startMonth, HORIZON) + 1);
  return {
    mois: keys.map((key) => {
      const a = forecastMonth(before, key);
      const b = forecastMonth(after, key);
      const pb = planMonth(after, key);
      return {
        mois: monthLabel(key),
        reste_libre_avant: round2(a.free), reste_libre_apres: round2(b.free),
        epargne_du_mois_avant: round2(a.saved), epargne_du_mois_apres: round2(b.saved),
        reste_libre_pire_cas: pb.freeWorst, reste_libre_meilleur_cas: pb.freeBest,
      };
    }),
    capital_fin_2027_avant: round2(project(before, horizon).at(-1).capital),
    capital_fin_2027_apres: round2(project(after, horizon).at(-1).capital),
  };
}

/* ---------- Contexte envoyé à l'IA ---------- */
export function buildContext(state, now = new Date()) {
  const open = firstOpenMonth(state);
  const key = todayKey(now) < open ? open : todayKey(now);
  const plan = planMonth(state, key);
  const fc = forecastMonth(state, key);
  return {
    aujourdhui: todayDayKey(now),
    mois_courant: key,
    salaire_net: salaryAt(state, key),
    ce_mois: {
      revenus: round2(fc.income), engage: round2(fc.committed), reste_libre: round2(fc.free),
      virement_epargne: round2(fc.savingsLine), reste_libre_pire_cas: plan.freeWorst, reste_libre_meilleur_cas: plan.freeBest,
    },
    capital_actuel: currentCapital(state),
    cagnottes: (state.pots || []).map((p) => ({ nom: p.name, objectif: p.target })),
    retraits_epargne: (state.withdrawals || []).map((w) => ({ nom: w.name, mois: w.month, montant: w.amount })),
    lignes: state.items.map((i) => ({
      id: i.id, nom: i.name, montant: i.amount, type: i.cat, frequence: i.rec,
      ...(i.month ? { mois: i.month } : {}), ...(i.from ? { depuis: i.from } : {}), ...(i.until ? { jusqua: i.until } : {}),
      certitude: certaintyOf(i),
    })),
  };
}

export function systemPrompt(state, now = new Date()) {
  return `Tu es l'assistant d'une appli de budget personnelle sur iPhone. Tu parles français, tu tutoies, et tu réponds court : écran de téléphone, 3 à 5 phrases, sans markdown ni listes à puces.

Ton rôle : l'utilisateur te parle de ce qu'il doit ou pourrait payer ou recevoir. Tu comprends, tu poses les questions utiles, puis tu mets le budget à jour avec les outils.

Niveaux de certitude :
- certain : sûr. Compté dans le budget.
- probable : très vraisemblable. Une dépense probable est comptée dans le budget (prudence) ; un revenu probable ne l'est pas.
- possible : incertain. Ne compte pas dans le budget, mais le « pire cas » (dépenses possibles) et le « meilleur cas » (revenus incertains) sont calculés à part.

Règles :
- S'il manque une information essentielle (montant, mois, nombre de fois, niveau de certitude), pose une ou deux questions courtes, pas plus. Ne demande pas ce que tu peux raisonnablement déduire : dis plutôt ce que tu as supposé.
- Dès que tu as assez d'informations, appelle les outils sans demander de confirmation : l'utilisateur peut annuler d'un bouton.
- « En N fois » → add_installment_purchase. « Sur mon épargne » → withdraw_from_savings. Dépense ou revenu unique → add_line (once). Abonnement ou charge régulière → add_line (monthly).
- Mois relatifs : « en janvier » = le prochain janvier à partir d'aujourd'hui, jamais avant le mois courant.
- Si la situation se précise ou change (« finalement c'est sûr », « ça n'aura pas lieu ») : update_line ou remove_line avec l'id exact de la liste. N'invente jamais d'id.
- Après les outils, explique l'effet en t'appuyant UNIQUEMENT sur les chiffres renvoyés par les outils : ne refais pas tes propres calculs. Dis aussi ce qui reste incertain et ce que ça donne dans le pire cas.
- Tu n'es pas conseiller financier : tu donnes des chiffres et des options, pas des ordres. Si l'achat met le budget dans le rouge, dis-le franchement et propose une alternative (étaler, décaler, repasser en possible).
- Tu ne traites que le budget.

Données actuelles de l'appli (JSON) :
${JSON.stringify(buildContext(state, now))}`;
}

/* ---------- Appel API Gemini ---------- */
/** Modèle par défaut ; modifiable dans Réglages (les quotas gratuits dépendent du modèle, voir AI Studio). */
export const DEFAULT_MODEL = 'gemini-2.5-flash';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/** Les outils sont écrits au format neutre (input_schema) : conversion pour Gemini. */
export const geminiTools = () => [{ functionDeclarations: TOOLS.map(({ name, description, input_schema }) => ({ name, description, parameters: input_schema })) }];

/** Gemini met volontiers du markdown : l'écran du chat n'en affiche pas. */
export const plain = (t) => String(t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[*-]\s+/gm, '• ').trim();

async function callApi({ apiKey, model, system, contents, signal }) {
  let res;
  try {
    res = await fetch(`${API_BASE}/${encodeURIComponent(model || DEFAULT_MODEL)}:generateContent`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        tools: geminiTools(),
        generationConfig: { maxOutputTokens: 4096 },
      }),
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new AssistantError('network', "Impossible de joindre l'assistant. Vérifie ta connexion.");
  }
  if (!res.ok) {
    let detail = '';
    let raw = '';
    try { const j = await res.json(); detail = j?.error?.message || ''; raw = JSON.stringify(j?.error || {}); } catch (e) { /* corps illisible */ }
    if (/ACCESS_TOKEN_TYPE_UNSUPPORTED/.test(raw)) throw new AssistantError('auth-format', "Google refuse cette clé (problème signalé avec certaines clés « AQ. » récentes). Crée une nouvelle clé dans AI Studio, ou essaie un autre modèle Flash dans Réglages.");
    if (res.status === 401 || res.status === 403 || /api key/i.test(detail)) throw new AssistantError('auth', 'Clé refusée par Google. Vérifie-la dans Réglages.');
    if (res.status === 404) throw new AssistantError('model', 'Modèle introuvable. Change-le dans Réglages → Assistant IA.');
    if (res.status === 429) throw new AssistantError('rate', 'Quota gratuit atteint (par minute ou par jour). Réessaie un peu plus tard.');
    if (res.status >= 500) throw new AssistantError('busy', "L'assistant est momentanément indisponible. Réessaie.");
    throw new AssistantError('api', detail || `Erreur ${res.status}.`);
  }
  return res.json();
}

/**
 * Un échange complet : envoie le message, exécute les outils demandés (sur une copie de l'état),
 * renvoie la réponse finale et l'état modifié. Rien n'est appliqué à l'appli ici.
 * Les parts du modèle sont renvoyées telles quelles à l'appel suivant (Gemini exige de garder
 * les signatures de réflexion pendant un appel d'outil).
 */
export async function runAssistant({ apiKey, model, history, userText, state, now = new Date(), signal }) {
  let draft = state;
  const changes = [];
  const contents = [
    ...history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.apiText || m.text }] })),
    { role: 'user', parts: [{ text: userText }] },
  ];

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await callApi({ apiKey, model, system: systemPrompt(draft, now), contents, signal });
    const cand = res.candidates?.[0];
    if (!cand?.content?.parts?.length) {
      const blocked = res.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY';
      throw new AssistantError('empty', blocked ? 'Google a bloqué cette demande. Reformule autrement.' : "L'assistant n'a rien répondu. Réessaie.");
    }
    contents.push({ ...cand.content, role: 'model' });
    const calls = cand.content.parts.filter((p) => p.functionCall);
    if (!calls.length) {
      const text = cand.content.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('\n');
      return { text: plain(text) || "C'est fait.", state: draft, changes, changed: draft !== state };
    }
    const results = calls.map(({ functionCall: fc }) => {
      const r = applyTool(draft, fc.name, fc.args || {}, now);
      const base = { name: fc.name, ...(fc.id ? { id: fc.id } : {}) };
      if (r.error) return { functionResponse: { ...base, response: { error: r.error } } };
      const before = draft;
      draft = r.state;
      changes.push(r.change);
      return { functionResponse: { ...base, response: { ok: true, change: r.change, impact: impactOf(before, draft, r.months) } } };
    });
    contents.push({ role: 'user', parts: results });
  }
  return { text: "Je m'y perds un peu : peux-tu reformuler en une phrase ?", state: draft, changes, changed: draft !== state };
}
