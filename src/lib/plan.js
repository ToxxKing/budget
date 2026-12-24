/**
 * Plan de budget préparé hors de l'appli et budget de la semaine.
 *
 * plan = {
 *   at: 'AAAA-MM-JJ',                 jour où les montants ont été donnés
 *   cash: { bank, aside },            argent réel ce jour-là
 *   lines: [{ id, set, overrides, unpaid, keepIfPaid }],
 *   stop: ['ugc', 'Netflix'],         lignes à arrêter après le mois de at, citées par id ou par nom
 *   peak: { count, payKey },          prime PEAK : comptée ou non, et avec quelle paie
 *   weekly: { amount, until },        budget perso par semaine, jusqu'au jour until
 * }
 */
import { addMonths, dayKeyOf, monthKeyOf } from './dates';
import { itemApplies, setCash } from './engine';
import { round2 } from './format';
import { mergePays } from './paie';

/**
 * Arrête des lignes : une charge déjà en cours s'arrête à la fin du mois key, une ligne payée ou utilisée garde son histoire,
 * le reste est supprimé. Un relevé importé plus tard ne propose plus ces abonnements.
 */
function stopLines(state, names, key) {
  const used = (it) => Object.keys(state.paid).some((k) => k.endsWith(`:${it.id}`)) || state.expenses.some((e) => e.itemId === it.id);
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
  for (const l of plan.lines || []) {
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
  if (plan.stop) next = stopLines(next, plan.stop, plan.at.slice(0, 7));
  if (plan.weekly) next.weekly = { from: plan.at, ...plan.weekly };
  if (plan.peak && next.settings.mission?.peak) {
    const mission = { ...next.settings.mission, peak: { ...next.settings.mission.peak, ...plan.peak } };
    next.settings = { ...next.settings, mission, salaryChanges: mergePays(next.settings.salaryChanges, mission) };
  }
  // Plan corrigé, collé par-dessus un plan du même jour : l'argent réel a déjà été donné et suit les dépenses depuis.
  if (plan.cash && !(state.planAt >= plan.at)) {
    // Dépenses saisies pour un jour d'après : elles ne sont pas encore dans l'argent donné.
    const since = state.expenses.filter((e) => e.date > plan.at).reduce((a, e) => a + e.amount, 0);
    next = setCash(next, { bank: round2(plan.cash.bank - since), aside: plan.cash.aside, at: plan.at }, now);
  }
  return next;
}

/** Budget de la semaine en cours (lundi à dimanche) : { amount, spent, left }, ou null s'il n'y en a pas. */
export function weekView(state, now = new Date()) {
  const w = state.weekly;
  const today = dayKeyOf(now);
  if (!w?.amount || (w.until && today > w.until)) return null;
  const monday = dayKeyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
  const from = w.from > monday ? w.from : monday;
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
