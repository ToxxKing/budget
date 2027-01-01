/**
 * Plan de budget préparé hors de l'appli et budget de la semaine.
 *
 * plan = {
 *   at: 'AAAA-MM-JJ',                 jour où les montants ont été donnés
 *   cash: { bank, aside, wallet },    argent réel ce jour-là (wallet = liquide à dépenser)
 *   aside: 300,                       nouvel argent de côté, sans toucher à celui du compte (une fois par rev)
 *   wallet: 20,                       nouvel argent liquide, sans toucher au compte (une fois par rev)
 *   lines: [{ id, set, overrides, unpaid, keepIfPaid }],
 *   rev: 'AAAA-MM-JJTHH:MM',          version du plan : un plan plus ancien ne remplace pas un plus récent
 *   only: true,                       lines est tout le budget : le reste s'arrête et ne compte plus
 *   stop: ['ugc', 'Netflix'],         lignes à arrêter après le mois de at, citées par id ou par nom
 *   peak: { count, payKey },          prime PEAK : comptée ou non, et avec quelle paie
 *   weekly: { amount, until },        budget perso par semaine, jusqu'au jour until
 * }
 */
import { addMonths, dayKeyOf, monthKeyOf } from './dates';
import { expensesOf, isEnvelope, itemApplies, livingMoney, paidKey, setCash, walletNow, withWallet } from './engine';
import { round2 } from './format';
import { mergePays } from './paie';

/** Une ligne payée au moins une fois, ou avec des dépenses, garde son histoire. */
const paidOnce = (state, id) => Object.keys(state.paid).some((k) => k.endsWith(`:${id}`));
const usedIn = (state) => (it) => paidOnce(state, it.id) || state.expenses.some((e) => e.itemId === it.id);

/** Ce qui n'est pas encore payé d'une ligne mensuelle au mois key ne compte plus : son montant devient ce qui est déjà dépensé. */
const settleMonth = (state, it, key) => {
  if (it.rec !== 'mensuel' || !itemApplies(it, key) || state.paid[paidKey(key, it.id)]) return it;
  const spent = isEnvelope(it) ? expensesOf(state, key, it.id).reduce((a, e) => a + e.amount, 0) : 0;
  return { ...it, overrides: { ...it.overrides, [key]: round2(spent) } };
};

/**
 * Plan complet (only) : les lignes du plan remplacent tout le budget, quelles que soient celles du téléphone.
 * Les dépenses et les lignes déjà payées restent, sans rien ajouter à payer. Un plan complet déjà collé peut l'être à nouveau.
 */
function replaceLines(state, lines, key) {
  const used = usedIn(state);
  const past = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => k <= key));
  const listed = lines.map((l) => {
    const old = state.items.find((i) => i.id === l.id);
    if (old && old.rec === 'ponctuel' && l.keepIfPaid && paidOnce(state, l.id)) return old;
    const item = { id: l.id, ...l.set };
    if (old?.rec === 'mensuel' && item.rec === 'mensuel' && itemApplies(old, key)) {
      if (old.from) item.from = old.from < (item.from || old.from) ? old.from : item.from ?? old.from; else delete item.from;
    }
    const settled = settleMonth(state, { ...item, overrides: past(old?.overrides) }, key);
    const overrides = { ...settled.overrides, ...l.overrides };
    if (Object.keys(overrides).length) return { ...item, overrides };
    return item;
  });
  const ids = new Set(lines.map((l) => l.id));
  const removed = [];
  const rest = state.items.filter((i) => !ids.has(i.id)).flatMap((it) => {
    const active = it.rec === 'mensuel' ? !(it.until <= key) : !state.paid[paidKey(it.month, it.id)] && it.amount > 0;
    if (active) removed.push(it.name);
    if (!used(it)) return [];
    if (it.rec === 'mensuel') return [it.until < key ? it : settleMonth(state, { ...it, until: key }, key)];
    if (paidOnce(state, it.id)) return [it];
    const month = it.month < key ? it.month : key;
    return [{ ...it, month, amount: isEnvelope(it) ? round2(expensesOf(state, month, it.id).reduce((a, e) => a + e.amount, 0)) : 0 }];
  });
  // Les lignes du plan d'abord : une nouvelle dépense va dans la « vie courante » du plan.
  return { ...state, items: [...listed, ...rest], meta: { ...state.meta, lastItemId: null }, seenSubs: [...new Set([...(state.seenSubs || []), ...removed])] };
}

/** Format de texte que cette version de l'appli sait lire. Un texte plus récent demande de mettre l'appli à jour. */
export const PACK_FORMAT = 5;

/** Version d'un plan. Le premier plan complet n'en portait pas. */
const revOf = (plan) => plan.rev ?? (plan.only ? `${plan.at}T06:58` : '');

/** Pourquoi un texte ne peut pas être appliqué : 'update' (appli trop ancienne), 'old' (plan plus ancien que l'actuel), ou null. */
export function packProblem(state, pack) {
  if (pack.format > PACK_FORMAT) return 'update';
  return pack.plan && state.planRev && revOf(pack.plan) < state.planRev ? 'old' : null;
}

// Lignes du premier plan complet : la version 4.15 l'acceptait, mais sans retirer les lignes qui n'en font pas partie.
const FULL_PLAN = ['maman', 'coiffeur', 'canal', 'bouygues', 'pathe', 'assurance-scooter', 'essence', 'perso', 'nordine', 'scooter', 'scooter-frais', 'formation', 'scooter-2', 'site-1', 'site-2', 'virement-epargne'];

/**
 * Termine un plan complet collé dans la version 4.15 : { state, removed }, ou null s'il n'y a rien à faire.
 * « pathe » n'existe que dans ce plan. Si les lignes du plan sont déjà les premières, il a été appliqué en entier.
 */
export function finishPlan(state) {
  if (!state.planAt || state.planRev || !['pathe', 'scooter-frais'].every((id) => state.items.some((i) => i.id === id))) return null;
  const lines = FULL_PLAN.map((id) => state.items.find((i) => i.id === id)).filter(Boolean).map(({ id, overrides, ...set }) => ({ id, set, overrides, keepIfPaid: true }));
  const plan = { at: state.planAt, only: true, lines };
  const planRev = revOf(plan);
  if (lines.every((l, i) => state.items[i].id === l.id)) return { state: { ...state, planRev }, removed: [] };
  return { state: { ...replaceLines(state, lines, plan.at.slice(0, 7)), planRev }, removed: removedBy(state, plan) };
}

/** Noms des lignes qu'un plan complet va retirer du budget, pour les montrer à l'utilisateur. */
export function removedBy(state, plan) {
  if (!plan?.only) return [];
  const key = plan.at.slice(0, 7);
  const ids = new Set(plan.lines.map((l) => l.id));
  const names = new Set(plan.lines.map((l) => l.set?.name));
  return [...new Set(state.items.filter((i) => !ids.has(i.id) && !names.has(i.name))
    .filter((i) => (i.rec === 'mensuel' ? !(i.until <= key) : !state.paid[paidKey(i.month, i.id)] && i.amount > 0)).map((i) => i.name))];
}

/**
 * Arrête des lignes : une charge déjà en cours s'arrête à la fin du mois key, une ligne payée ou utilisée garde son histoire,
 * le reste est supprimé. Un relevé importé plus tard ne propose plus ces abonnements.
 */
function stopLines(state, names, key) {
  const used = usedIn(state);
  const items = state.items.flatMap((it) => {
    if (!names.includes(it.id) && !names.includes(it.name)) return [it];
    if (it.rec === 'mensuel' && (used(it) || itemApplies(it, key))) return [{ ...it, until: key }];
    return used(it) ? [it] : [];
  });
  return { ...state, items, seenSubs: [...new Set([...(state.seenSubs || []), ...names])] };
}

/** Modifie les lignes du budget citées par le plan, ajoute celles qui manquent. Les dépenses saisies ne sont jamais touchées. */
export function applyPlan(state, plan, now = new Date()) {
  let items = [...state.items];
  let paid = { ...state.paid };
  for (const l of plan.only ? [] : plan.lines || []) {
    const old = items.find((i) => i.id === l.id);
    const isPaid = Object.keys(paid).some((k) => k.endsWith(`:${l.id}`));
    if (l.keepIfPaid && isPaid) continue;
    if (!old && !l.set?.cat) continue; // ligne supprimée par l'utilisateur, et le plan ne sait pas la recréer
    const item = { ...old, id: l.id, ...l.set };
    if (l.overrides) item.overrides = { ...old?.overrides, ...l.overrides };
    items = old ? items.map((i) => (i.id === l.id ? item : i)) : [...items, item];
    if (l.unpaid) paid = Object.fromEntries(Object.entries(paid).filter(([k]) => !k.endsWith(`:${l.id}`)));
  }
  // autoDaily non nul : le prochain relevé ne recalculera pas les dépenses perso fixées par le plan.
  let next = { ...state, items, paid, planAt: plan.at, autoDaily: state.autoDaily ?? 0 };
  if (revOf(plan)) next.planRev = revOf(plan);
  if (plan.only) {
    for (const l of plan.lines.filter((x) => x.unpaid)) next.paid = Object.fromEntries(Object.entries(next.paid).filter(([k]) => !k.endsWith(`:${l.id}`)));
    next = replaceLines(next, plan.lines, plan.at.slice(0, 7));
  }
  if (plan.stop) next = stopLines(next, plan.stop, plan.at.slice(0, 7));
  if (plan.weekly) next.weekly = { from: plan.at, ...plan.weekly };
  if (plan.peak && next.settings.mission?.peak) {
    const mission = { ...next.settings.mission, peak: { ...next.settings.mission.peak, ...plan.peak } };
    next.settings = { ...next.settings, mission, salaryChanges: mergePays(next.settings.salaryChanges, mission) };
  }
  // Plan corrigé, collé par-dessus un plan du même jour : l'argent réel a déjà été donné et suit les dépenses depuis.
  if (plan.cash && !(state.planAt >= plan.at)) {
    // Dépenses saisies pour un jour d'après : elles ne sont pas encore dans l'argent donné.
    const since = state.expenses.filter((e) => e.date > plan.at && !e.cash).reduce((a, e) => a + e.amount, 0);
    next = setCash(next, { bank: round2(plan.cash.bank - since), aside: plan.cash.aside, wallet: plan.cash.wallet, at: plan.at }, now);
  }
  // Argent de côté ou liquide qui change : le compte garde les dépenses saisies depuis.
  if (next.cash && revOf(plan) > (state.planRev || '')) {
    const aside = Number.isFinite(plan.aside) ? plan.aside : next.cash.aside;
    const wallet = Number.isFinite(plan.wallet) ? plan.wallet : walletNow(next);
    const adjust = round2(next.cash.adjust + aside - next.cash.aside + wallet - walletNow(next));
    next = withWallet({ ...next, cash: { ...next.cash, aside, adjust } }, wallet);
  }
  return next;
}

/** Budget de la semaine en cours (lundi à dimanche) : { amount, spent, left }, ou null s'il n'y en a pas. */
export function weekView(state, now = new Date()) {
  const w = state.weekly;
  const today = dayKeyOf(now);
  const { liveUntil } = state.settings;
  // Jusqu'à la paie, c'est l'argent du compte qui compte : le budget par semaine reprend avec elle.
  if (!w?.amount || (w.until && today > w.until) || livingMoney(state, now) != null) return null;
  const monday = dayKeyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
  const from = [monday, w.from, state.cash ? liveUntil : null].filter(Boolean).sort().at(-1);
  const cats = new Map(state.items.map((i) => [i.id, i.cat]));
  const spent = state.expenses
    .filter((e) => e.date >= from && e.date <= today && (!e.itemId || cats.get(e.itemId) === 'vie'))
    .reduce((a, e) => a + e.amount, 0);
  return { amount: w.amount, spent: round2(spent), left: round2(w.amount - spent) };
}

/** Change le budget de la semaine : la ligne « vie courante » suit, à partir du mois en cours. */
export function setWeekly(state, amount, now = new Date()) {
  const key = monthKeyOf(now);
  const line = state.items.find((i) => i.cat === 'vie' && i.rec === 'mensuel' && (itemApplies(i, key) || itemApplies(i, addMonths(key, 1))));
  const monthly = Math.round((amount * 52) / 12 / 10) * 10;
  const items = state.items.map((i) => {
    if (i.id !== line?.id) return i;
    const { overrides, ...rest } = i;
    const past = Object.fromEntries(Object.entries(overrides || {}).filter(([k]) => k <= key));
    return { ...rest, amount: monthly, ...(Object.keys(past).length ? { overrides: past } : {}) };
  });
  return { ...state, items, weekly: { ...state.weekly, amount } };
}
