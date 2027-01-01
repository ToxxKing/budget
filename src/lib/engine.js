/**
 * Moteur de calcul : fonctions pures, sans React, testées avec Vitest.
 *
 * Vocabulaire
 *  - prévu (plan)   : ce que le budget annonce pour un mois.
 *  - réel (actual)  : ce qui a été dépensé / coché pour ce mois.
 *  - clôture        : photo figée du mois (state.months[key]) qui sert de vérité pour l'historique,
 *                     le capital réel et les reports d'enveloppes.
 *  - épargné (saved): revenu + report entrant positif − dépenses − report sortant positif.
 *                     Un report positif est de l'argent gardé de côté pour le mois suivant, donc pas épargné.
 */
import { addMonths, dayKeyOf, daysInMonth, monthDiff, monthKeyOf, todayKey, daysBetween } from './dates';
import { round2 } from './format';

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const emptyCats = () => ({ fixe: 0, vie: 0, shopping: 0, dette: 0, projet: 0, autre: 0 });

export const isEnvelope = (it) => it?.cat === 'vie' || it?.cat === 'shopping';
export const isSavings = (it) => it?.cat === 'epargne';
/** Une ligne mensuelle peut avoir un mois de début (from) et de fin (until), inclus. */
/** Une ligne « maybe » (à vérifier, bonus incertain) est affichée mais jamais comptée. */
export const itemApplies = (it, key, includePonctuel = true) =>
  !it.maybe && it.rec === 'mensuel'
    ? (!it.from || key >= it.from) && (!it.until || key <= it.until)
    : !it.maybe && includePonctuel && it.rec === 'ponctuel' && it.month === key;

/** Montant d'une ligne pour un mois : une ligne mensuelle peut avoir une exception (overrides) sur un mois précis. */
export const amountAt = (it, key) => (it.rec === 'mensuel' && it.overrides?.[key] != null ? it.overrides[key] : it.amount);

/** Salaire du mois : salaire de base, remplacé par le dernier changement dont la date est passée. */
export function salaryAt(state, key) {
  let s = state.settings.salary;
  const ch = [...(state.settings.salaryChanges || [])].sort((a, b) => a.from.localeCompare(b.from));
  for (const c of ch) if (c.from <= key) s = c.amount;
  return s;
}
export const paidKey = (key, id) => `${key}:${id}`;

export function carryIn(state, key, itemId) {
  return state.months?.[addMonths(key, -1)]?.carry?.[itemId] ?? 0;
}

/* ---------- Prévu ---------- */
export function planMonth(state, key, { includePonctuel = true, withCarry = true, sim = null } = {}) {
  const byCat = emptyCats();
  let income = salaryAt(state, key);
  const lines = [];
  const envelopes = [];
  const incomes = [];
  const savingsLines = [];
  let savingsLine = 0;
  let carryPos = 0;

  for (const raw of state.items) {
    if (!itemApplies(raw, key, includePonctuel)) continue;
    // Le mois type (sans ponctuel) ignore aussi les exceptions d'un mois.
    const monthAmount = includePonctuel ? amountAt(raw, key) : raw.amount;
    const it = monthAmount === raw.amount ? raw : { ...raw, amount: monthAmount };
    if (it.cat === 'revenu') { income += it.amount; incomes.push(it); continue; }
    if (it.cat === 'epargne') { savingsLine += it.amount; savingsLines.push(it); continue; }
    let amount = it.amount;
    if (isEnvelope(it)) {
      const c = withCarry ? carryIn(state, key, it.id) : 0;
      amount = Math.max(0, it.amount + c);
      carryPos += Math.max(0, c);
      envelopes.push({ item: it, budget: amount, carry: c });
    } else {
      lines.push(it);
    }
    byCat[it.cat] += amount;
  }
  if (sim) {
    byCat.vie += sim.sorties || 0;
    byCat.fixe += sim.charge || 0;
    income += sim.income || 0;
  }
  const expenses = sum(byCat);
  const saved = income + carryPos - expenses;
  // free = reste libre après avoir mis de côté la ligne d'épargne ; saved = tout ce qui part au capital.
  return { key, income, byCat, expenses, lines, envelopes, incomes, savingsLines, savingsLine, carryIn: carryPos, saved, free: saved - savingsLine };
}

/** Mois type : uniquement le récurrent, sans report. */
export const standardMonth = (state) => planMonth(state, addMonths(state.settings.startMonth, 1), { includePonctuel: false, withCarry: false });

/* ---------- Modification d'une ligne ---------- */
/** Montant à montrer pour une ligne : celui du mois (payé, sinon prévu) ou le montant habituel. */
export function shownAmount(state, it, key, scope) {
  if (it.rec === 'mensuel' && scope !== 'month') return it.amount;
  const k = it.rec === 'ponctuel' ? it.month : key;
  return state.paid[paidKey(k, it.id)]?.amount ?? amountAt(it, k);
}

/**
 * Enregistre une ligne modifiée (data = tous ses champs, dont amount).
 *  - scope 'month' : le montant ne change que pour le mois key, les autres mois gardent le montant habituel.
 *  - scope 'all'   : le montant habituel change ; un mois qui a déjà son propre montant le garde.
 * Si la ligne est déjà cochée, le montant payé suit, sans perdre la coche ni le lien avec le relevé bancaire.
 */
export function editItem(state, id, data, { key = null, scope = 'all' } = {}) {
  const raw = state.items.find((x) => x.id === id);
  if (!raw) return state;
  const monthly = raw.rec === 'mensuel' && data.rec === 'mensuel';
  const onMonth = monthly && scope === 'month' && !!key;
  const changed = data.amount !== shownAmount(state, raw, key, onMonth ? 'month' : 'all');
  const overrides = { ...(monthly ? raw.overrides : null) };
  if (onMonth && changed) {
    if (data.amount === raw.amount) delete overrides[key]; else overrides[key] = data.amount;
  }
  const item = { id, ...data, amount: onMonth || !changed ? raw.amount : data.amount };
  if (Object.keys(overrides).length) item.overrides = overrides;

  let paid = state.paid;
  const pk = paidKey(raw.rec === 'ponctuel' ? raw.month : key, id);
  const p = paid[pk];
  if (p && changed && (onMonth || raw.rec === 'ponctuel' || p.amount === raw.amount)) paid = { ...paid, [pk]: { ...p, amount: data.amount } };
  return { ...state, items: state.items.map((x) => (x.id === id ? item : x)), paid };
}

/* ---------- Réel ---------- */
export function expensesOf(state, key, itemId) {
  return state.expenses.filter((e) => e.date.slice(0, 7) === key && (itemId === undefined || e.itemId === itemId));
}

export function actualMonth(state, key) {
  const byCat = emptyCats();
  let income = salaryAt(state, key);
  const ids = new Map(state.items.map((i) => [i.id, i]));
  for (const e of expensesOf(state, key)) {
    const it = ids.get(e.itemId);
    const cat = it && it.cat !== 'revenu' && it.cat !== 'epargne' ? it.cat : 'autre';
    byCat[cat] += e.amount;
  }
  for (const it of state.items) {
    if (!itemApplies(it, key) || isEnvelope(it) || isSavings(it)) continue;
    const p = state.paid[paidKey(key, it.id)];
    if (!p) continue;
    if (it.cat === 'revenu') income += p.amount;
    else byCat[it.cat] += p.amount;
  }
  return { key, income, byCat, spent: sum(byCat) };
}

/**
 * Dépenses d'une enveloppe : { spent } pris sur son budget, { living } pris sur l'argent du compte gardé pour vivre
 * jusqu'à la paie (avant settings.liveUntil, le mois de cette paie). Le budget du mois commence alors avec la paie.
 */
function envelopeSpent(state, key, itemId) {
  const { liveUntil } = state.settings;
  const apart = !!state.cash && liveUntil?.slice(0, 7) === key;
  let spent = 0; let living = 0;
  for (const e of expensesOf(state, key, itemId)) { if (apart && e.date < liveUntil) living += e.amount; else spent += e.amount; }
  return { spent, living };
}

/**
 * Prévision du mois en cours, corrigée par le réel :
 * lignes payées au montant réel, non payées au montant prévu,
 * enveloppes au maximum entre budget et dépensé, hors-budget en plus.
 * Les revenus annexes sont comptés comme prévus.
 */
export function forecastMonth(state, key) {
  const snap = state.months[key];
  if (snap) return { income: snap.income, spent: snap.spent, saved: snap.saved, free: snap.saved - (snap.savingsLine || 0), savingsLine: snap.savingsLine || 0, committed: snap.spent, closed: true };
  const plan = planMonth(state, key);
  const act = actualMonth(state, key);
  let committed = 0;
  for (const l of plan.lines) {
    const p = state.paid[paidKey(key, l.id)];
    committed += p ? p.amount : l.amount;
  }
  for (const env of plan.envelopes) {
    const { spent, living } = envelopeSpent(state, key, env.item.id);
    committed += living + Math.max(env.budget, spent);
  }
  committed += act.byCat.autre;
  const income = plan.income;
  const saved = income + plan.carryIn - committed;
  return { income, spent: act.spent, committed, saved, free: saved - plan.savingsLine, savingsLine: plan.savingsLine, closed: false, plan, act };
}

/* ---------- Clôture ---------- */
export function firstOpenMonth(state) {
  let k = state.settings.startMonth;
  let guard = 0;
  while (state.months[k] && guard++ < 600) k = addMonths(k, 1);
  return k;
}
export function lastClosedMonth(state) {
  const open = firstOpenMonth(state);
  return open === state.settings.startMonth ? null : addMonths(open, -1);
}
/** Un mois se clôture seulement une fois terminé : avant, les dépenses suivantes ne compteraient plus. */
export const canClose = (state, key, now = new Date()) => key === firstOpenMonth(state) && key < todayKey(now);

/**
 * Rouvre le mois en cours s'il a été clôturé trop tôt (possible jusqu'à la v4.10) : ses dépenses comptent à nouveau.
 * Ce que la clôture avait compté comme payé reste payé. Les opérations d'un relevé importé pendant ce temps
 * n'avaient pas été ajoutées : elles redeviennent importables.
 */
export function reopenCurrentMonth(state, now = new Date()) {
  const key = todayKey(now);
  const early = Object.keys(state.months || {}).filter((k) => k >= key);
  if (!early.length) return state;
  const months = { ...state.months };
  const paid = { ...state.paid };
  for (const k of early) {
    for (const id of months[k].assumed || []) {
      const it = state.items.find((i) => i.id === id);
      if (it && !paid[paidKey(k, id)]) paid[paidKey(k, id)] = { at: months[k].closedAt, amount: amountAt(it, k) };
    }
    delete months[k];
  }
  const lostImport = state.imported?.length > 0 && !state.expenses.some((e) => e.bankId);
  return { ...state, months, paid, imported: [], ...(lostImport ? { autoDaily: null } : {}) };
}

export function buildClosing(state, key, { assumeUnpaid = true } = {}) {
  const plan = planMonth(state, key);
  const act = actualMonth(state, key);
  const byCat = { ...act.byCat };
  const assumed = [];
  if (assumeUnpaid) {
    for (const l of plan.lines) {
      if (!state.paid[paidKey(key, l.id)]) { byCat[l.cat] += l.amount; assumed.push(l.id); }
    }
  }
  const missingIncomes = plan.incomes.filter((i) => !state.paid[paidKey(key, i.id)]).map((i) => i.id);
  // Lignes non réglées gardées pour le mois suivant (voir lateLines).
  const late = [...(assumeUnpaid ? [] : plan.lines.filter((l) => !state.paid[paidKey(key, l.id)]).map((l) => l.id)), ...missingIncomes];
  const carry = {};
  const envelopes = [];
  let carryOut = 0;
  for (const env of plan.envelopes) {
    const spent = round2(expensesOf(state, key, env.item.id).reduce((a, e) => a + e.amount, 0));
    const unspent = round2(env.budget - spent);
    if (env.item.rollover === 'next') { carry[env.item.id] = unspent; carryOut += Math.max(0, unspent); }
    envelopes.push({ id: env.item.id, budget: env.budget, spent, unspent, rollover: env.item.rollover || 'save' });
  }
  const spent = round2(sum(byCat));
  const saved = round2(act.income + plan.carryIn - spent - carryOut);
  return {
    closedAt: new Date().toISOString(),
    income: act.income,
    byCat,
    spent,
    recorded: round2(expensesOf(state, key).reduce((a, e) => a + e.amount, 0)),
    saved,
    carry,
    carryOut: round2(carryOut),
    envelopes,
    assumed,
    late,
    missingIncomes,
    savingsLine: plan.savingsLine,
    planned: { income: plan.income, byCat: plan.byCat, expenses: plan.expenses, saved: round2(plan.saved) },
  };
}

/* ---------- Ce qui n'a pas été réglé les mois d'avant ---------- */
/**
 * Lignes des mois passés jamais cochées : charges, dettes et projets à payer, revenus à recevoir.
 * Elles restent rattachées à leur mois (paidKey(key, id)) : les cocher règle ce mois-là, rien n'est compté deux fois.
 */
export function lateLines(state, cur) {
  const out = [];
  for (let k = state.settings.startMonth, guard = 0; k < cur && guard < 600; k = addMonths(k, 1), guard++) {
    const snap = state.months[k];
    for (const it of state.items) {
      if (isEnvelope(it) || isSavings(it) || !itemApplies(it, k) || (snap && !snap.late?.includes(it.id))) continue;
      const amount = amountAt(it, k);
      if (amount > 0 && !state.paid[paidKey(k, it.id)]) out.push({ it: { ...it, amount }, key: k });
    }
  }
  return out;
}

/** Épargné d'un mois clôturé, corrigé par les lignes en attente réglées depuis et les dépenses ajoutées ou modifiées depuis. */
function snapSaved(state, key) {
  const snap = state.months[key];
  let v = snap.saved;
  if (snap.recorded != null) v += snap.recorded - expensesOf(state, key).reduce((a, e) => a + e.amount, 0);
  for (const id of snap.late || []) {
    const it = state.items.find((i) => i.id === id);
    const p = state.paid[paidKey(key, id)];
    if (it && p) v += it.cat === 'revenu' ? p.amount : -p.amount;
  }
  return v;
}

/* ---------- Comptes & projection ---------- */
export function shares(accounts) {
  const total = accounts.reduce((a, x) => a + (Number(x.share) || 0), 0);
  return accounts.map((x, i) => (total > 0 ? (Number(x.share) || 0) / total : i === 0 ? 1 : 0));
}
const startBalances = (state) => state.accounts.map((a) => Number(a.balance) || 0);

/** Une ligne par mois depuis le mois de départ. Mois clôturés = réel, autres = prévu (+ simulation). */
export function project(state, months, sim = null) {
  const accts = state.accounts;
  const sh = shares(accts);
  let bal = startBalances(state);
  const out = [];
  for (let i = 0; i < months; i++) {
    const key = addMonths(state.settings.startMonth, i);
    const snap = state.months[key];
    const saved = snap ? snapSaved(state, key) : planMonth(state, key, { sim }).saved;
    const out_ = (state.withdrawals || []).filter((w) => w.month === key).reduce((acc, w) => acc + w.amount, 0);
    const interest = bal.map((b, j) => (b > 0 ? b * ((Number(accts[j].rate) || 0) / 100 / 12) : 0));
    bal = bal.map((b, j) => b + interest[j] + (saved - out_) * sh[j]);
    out.push({ key, capital: round2(bal.reduce((a, b) => a + b, 0)), saved, interest: round2(interest.reduce((a, b) => a + b, 0)), closed: !!snap, balances: bal.map(round2) });
  }
  return out;
}

/** Soldes réels après le dernier mois clôturé. */
export function currentBalances(state) {
  const n = monthDiff(state.settings.startMonth, firstOpenMonth(state));
  if (n <= 0) return startBalances(state);
  return project(state, n)[n - 1].balances;
}
export const currentCapital = (state) => round2(currentBalances(state).reduce((a, b) => a + b, 0));

export function reachDate(state, target, sim = null) {
  if (currentCapital(state) >= target) return { reached: true, key: null };
  const p = project(state, 360, sim);
  const hit = p.find((x) => x.capital >= target);
  return { reached: false, key: hit ? hit.key : null };
}

/* ---------- Cagnottes & objectif inversé ---------- */
export function potValue(state, pot) {
  let v = Number(pot.initial) || 0;
  for (const snap of Object.values(state.months)) v += (snap.saved * (pot.pct || 0)) / 100;
  return Math.max(0, round2(v));
}
export const potMonthly = (state, pot) => round2((standardMonth(state).saved * (pot.pct || 0)) / 100);

export function goalPlan(state, { target, deadline, have = 0 }) {
  const from = firstOpenMonth(state);
  const months = Math.max(1, monthDiff(from, deadline) + 1);
  const need = Math.max(0, target - have);
  const perMonth = round2(need / months);
  const capacity = standardMonth(state).saved;
  return { months, perMonth, share: capacity > 0 ? perMonth / capacity : Infinity, feasible: perMonth <= capacity, capacity, from };
}

/**
 * Ligne « vie courante » mensuelle qui paie une dépense saisie à cette date, ou null.
 * L'appli ne demande plus d'enveloppe : sans ce rattachement, la dépense s'ajouterait à l'argent déjà prévu pour elle.
 */
export function expenseTarget(state, date) {
  const list = state.items.filter((i) => i.cat === 'vie' && i.rec === 'mensuel' && itemApplies(i, date.slice(0, 7)));
  return (list.find((i) => i.id === state.meta?.lastItemId) || list[0])?.id ?? null;
}

/* ---------- Enveloppes hebdo ---------- */
export function weekEnvelope(state, item, now = new Date()) {
  const key = monthKeyOf(now);
  const carry = carryIn(state, key, item.id);
  const B = Math.max(0, amountAt(item, key) + carry);
  const D = daysInMonth(key);
  const dom = now.getDate();
  const dow = (now.getDay() + 6) % 7; // lundi = 0
  const startDay = Math.max(1, dom - dow);
  const endDay = Math.min(D, dom + (6 - dow));
  const list = expensesOf(state, key, item.id);
  const day = (e) => Number(e.date.slice(8, 10));
  const spentBefore = list.filter((e) => day(e) < startDay).reduce((a, e) => a + e.amount, 0);
  const spentWeek = list.filter((e) => day(e) >= startDay && day(e) <= endDay).reduce((a, e) => a + e.amount, 0);
  const spentMonth = list.reduce((a, e) => a + e.amount, 0);
  const weekBudget = (B * (endDay - startDay + 1)) / D;
  const report = item.rollover === 'next' ? (B * (startDay - 1)) / D - spentBefore : 0;
  return {
    monthBudget: B, carry, weekBudget: round2(weekBudget), report: round2(report),
    spentWeek: round2(spentWeek), spentMonth: round2(spentMonth), remaining: round2(weekBudget + report - spentWeek), startDay, endDay,
  };
}

/* ---------- Échéances ---------- */
export function dueInfo(item, key, now = new Date()) {
  if (!item.day) return null;
  const [y, m] = key.split('-').map(Number);
  const d = Math.min(item.day, daysInMonth(key));
  const due = new Date(y, m - 1, d);
  return { day: d, date: due, inDays: daysBetween(now, due) };
}

/* ---------- Série « dans les clous » ---------- */
/**
 * Nombre de jours consécutifs (jusqu'à aujourd'hui) où les dépenses cumulées des enveloppes
 * depuis le début du mois restent sous le budget proratisé à ce jour.
 */
export function streakDays(state, now = new Date()) {
  const envs = state.items.filter(isEnvelope);
  if (!envs.length) return 0;
  const startKey = state.settings.startMonth;
  let d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let n = 0;
  const cache = new Map();
  const monthData = (key) => {
    if (!cache.has(key)) {
      const budget = envs.reduce((a, it) => a + Math.max(0, amountAt(it, key) + carryIn(state, key, it.id)), 0);
      const byDay = new Array(32).fill(0);
      for (const e of state.expenses) if (e.date.slice(0, 7) === key && envs.some((it) => it.id === e.itemId)) byDay[Number(e.date.slice(8, 10))] += e.amount;
      cache.set(key, { budget, byDay, D: daysInMonth(key) });
    }
    return cache.get(key);
  };
  for (let guard = 0; guard < 800; guard++) {
    const key = monthKeyOf(d);
    if (key < startKey) break;
    const { budget, byDay, D } = monthData(key);
    const day = d.getDate();
    let cum = 0;
    for (let i = 1; i <= day; i++) cum += byDay[i];
    if (cum > (budget * day) / D + 0.005) break;
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}


/* ---------- Scénarios ---------- */
/**
 * Un scénario modifie une copie de l'état, jamais l'état réel :
 * { salary, salaryFrom, amounts: { itemId: montant }, removed: [itemId], extra: [ligne], withdrawals: [{ month, amount }] }
 */
export function applyScenario(state, sc) {
  if (!sc) return state;
  const removed = new Set(sc.removed || []);
  const amounts = sc.amounts || {};
  const items = state.items
    .filter((i) => !removed.has(i.id))
    .map((i) => (amounts[i.id] != null ? { ...i, amount: amounts[i.id] } : i));
  (sc.extra || []).forEach((x, n) => items.push({ id: x.id || `extra-${n}`, rec: 'mensuel', ...x }));
  const settings = { ...state.settings, salaryChanges: [...(state.settings.salaryChanges || [])] };
  if (sc.salary != null && sc.salary !== salaryAt(state, sc.salaryFrom || firstOpenMonth(state))) {
    settings.salaryChanges.push({ from: sc.salaryFrom || firstOpenMonth(state), amount: sc.salary });
  }
  return { ...state, items, settings, withdrawals: [...(state.withdrawals || []), ...(sc.withdrawals || [])] };
}

/** Horizon des projections : décembre de l'année prochaine. Il avance tout seul avec la date du jour. */
export const horizonKey = (now = new Date()) => `${now.getFullYear() + 1}-12`;
export const horizonLabel = (now = new Date()) => `Fin ${now.getFullYear() + 1}`;

/** Chiffres clés d'un scénario (ou du budget réel si sc est nul). */
export function scenarioStats(state, sc, horizon = horizonKey()) {
  const s2 = applyScenario(state, sc);
  const open = firstOpenMonth(s2);
  const froms = [addMonths(open, 1), sc?.salaryFrom, ...(sc?.extra || []).map((x) => x.from)].filter(Boolean);
  const ref = froms.sort().at(-1);
  const std = planMonth(s2, ref, { includePonctuel: false, withCarry: false });
  const months = Math.max(2, monthDiff(s2.settings.startMonth, horizon) + 1);
  const series = project(s2, months);
  const r = reachDate(s2, 10000);
  return {
    ref, saved: std.saved, free: std.free, savingsLine: std.savingsLine, expenses: std.expenses, income: std.income,
    rate: std.income > 0 ? std.saved / std.income : 0,
    reach10k: r.reached ? 'atteint' : r.key, end: series[series.length - 1].capital, series,
  };
}

/* ---------- « Je peux me l'acheter ? » ---------- */
const PALIER_VALUES = [3000, 5000, 10000];

/**
 * mode : 'now' (payé sur le budget de ce mois), 'savings' (pris sur le capital), 'split' (en n fois, à partir de ce mois).
 */
export function purchaseScenario(state, { price, mode, n = 3, name = 'Achat' }, now = new Date()) {
  const key = todayKey(now) < firstOpenMonth(state) ? firstOpenMonth(state) : todayKey(now);
  if (mode === 'savings') return { withdrawals: [{ month: key, amount: price, name }] };
  const parts = mode === 'split' ? Math.max(2, n) : 1;
  const per = round2(price / parts);
  return {
    extra: Array.from({ length: parts }, (_, i) => ({
      id: `achat-${i}`, name: parts > 1 ? `${name} (${i + 1}/${parts})` : name, amount: per, cat: 'dette', rec: 'ponctuel', month: addMonths(key, i),
    })),
  };
}

export function simulatePurchase(state, { price, mode, n = 3, name }, now = new Date()) {
  const horizon = horizonKey(now);
  const key = todayKey(now) < firstOpenMonth(state) ? firstOpenMonth(state) : todayKey(now);
  const sc = purchaseScenario(state, { price, mode, n, name }, now);
  const after = applyScenario(state, sc);
  const fcB = forecastMonth(state, key);
  const fcA = forecastMonth(after, key);
  const capNow = currentCapital(state);
  const months = Math.max(2, monthDiff(state.settings.startMonth, horizon) + 1);
  const endB = project(state, months).at(-1).capital;
  const endA = project(after, months).at(-1).capital;
  const delayOf = (v) => {
    const b = reachDate(state, v); const a = reachDate(after, v);
    if (b.reached) return { v, before: 'atteint', after: a.reached ? 'atteint' : a.key, delay: 0 };
    return { v, before: b.key, after: a.key, delay: b.key && a.key ? monthDiff(b.key, a.key) : null };
  };
  const paliers = PALIER_VALUES.map(delayOf);
  const next = paliers.find((p) => p.before !== 'atteint') || paliers.at(-1);
  const per = mode === 'split' ? round2(price / Math.max(2, n)) : price;

  let verdict; let title; let detail;
  if (mode === 'savings') {
    if (price > capNow) { verdict = 'bad'; title = 'Pas assez d\'épargne'; detail = `Ton capital actuel (${Math.round(capNow)} €) ne couvre pas cet achat.`; }
    else if ((next.delay ?? 99) <= 1) { verdict = 'ok'; title = 'Oui, sans souci'; detail = 'Ton budget du mois ne bouge pas, et tes objectifs reculent d\'un mois au plus.'; }
    else if ((next.delay ?? 99) <= 3) { verdict = 'warn'; title = 'Oui, mais ça se sent'; detail = `Ton prochain palier recule de ${next.delay} mois.`; }
    else { verdict = 'bad'; title = 'Ça coûte cher à ton épargne'; detail = next.after ? `Ton prochain palier recule de ${next.delay} mois.` : 'Ton prochain palier devient hors de portée.'; }
  } else {
    const freeA = fcA.free; const savedA = fcA.saved;
    if (freeA >= 0) { verdict = 'ok'; title = 'Oui, ça rentre'; detail = mode === 'split' ? `${Math.round(per)} €/mois rentrent dans ton reste libre.` : 'Ça rentre dans ton reste libre de ce mois, ton épargne ne bouge pas.'; }
    else if (savedA >= 0) { verdict = 'warn'; title = 'Oui, mais en rognant l\'épargne'; detail = `Ton virement épargne de ce mois baisse de ${Math.round(-freeA)} €.`; }
    else { verdict = 'bad'; title = 'Ce mois-ci, ça ne passe pas'; detail = `Il manquerait ${Math.round(-savedA)} € : il faudrait puiser dans ton capital.`; }
  }
  return {
    key, verdict, title, detail, per, scenario: sc,
    freeBefore: fcB.free, freeAfter: fcA.free, savedBefore: fcB.saved, savedAfter: fcA.saved,
    capitalNow: capNow, capitalAfter: mode === 'savings' ? capNow - price : capNow,
    endBefore: endB, endAfter: endA, paliers, next,
  };
}


/* ---------- Trésorerie : « combien je peux dépenser sans toucher à mes projets ? » ---------- */
export const isProject = (it) => it?.cat === 'projet';

/** Mois de référence : le mois en cours, ou le premier mois encore ouvert s'il est plus tard. */
export function currentKey(state, now = new Date()) {
  const open = firstOpenMonth(state);
  const t = todayKey(now);
  return t < open ? open : t;
}

/** La paie du mois est-elle déjà tombée ? */
const paydayPassed = (state, key, now) => {
  const t = todayKey(now);
  return key < t || (key === t && now.getDate() >= Math.min(state.settings.payDay || 10, daysInMonth(key)));
};

/** Mouvements déjà faits d'un mois : paie tombée et revenus reçus, moins ce qui est payé ou dépensé. */
function doneMonth(state, key, now) {
  if (state.months[key]) {
    // Un report d'enveloppe est toujours sur le compte : on le rajoute, sans recompter celui du mois d'avant.
    return snapSaved(state, key) + (state.months[key].carryOut || 0) - (state.months[addMonths(key, -1)]?.carryOut || 0);
  }
  const act = actualMonth(state, key);
  return act.income - act.spent - (paydayPassed(state, key, now) ? 0 : salaryAt(state, key));
}

/** Argent que tu as aujourd'hui d'après l'appli, avant recalage sur le vrai solde. */
function computedCash(state, now) {
  const cur = currentKey(state, now);
  let total = 0;
  for (let k = state.settings.startMonth, guard = 0; k <= cur && guard < 600; k = addMonths(k, 1), guard++) total += doneMonth(state, k, now);
  return total;
}

/** Argent que tu as aujourd'hui (compte + mis de côté). */
export const cashNow = (state, now = new Date()) => round2(computedCash(state, now) + (state.cash?.adjust || 0));

/** Dépenses marquées « en liquide » : elles ne passent pas par le compte. */
const paidInCash = (state) => state.expenses.reduce((a, e) => a + (e.cash ? e.amount : 0), 0);

/** Argent liquide à dépenser : le dernier montant donné, moins les dépenses en liquide notées depuis. */
export const walletNow = (state) => round2((state.cash?.walletIn ?? paidInCash(state)) - paidInCash(state));

/** Fixe l'argent liquide. walletIn compte aussi les dépenses en liquide déjà notées : les modifier ou les supprimer suffit ensuite. */
export const withWallet = (state, wallet) => ({ ...state, cash: { ...state.cash, walletIn: round2(wallet + paidInCash(state)) } });

/** Solde du compte en banque : tout l'argent, sans le liquide ni l'argent de côté. */
export const bankNow = (state, now = new Date()) => round2(cashNow(state, now) - (state.cash?.aside || 0) - walletNow(state));

/**
 * Argent du compte et argent liquide gardés pour vivre jusqu'à la paie du settings.liveUntil : ils ne sont promis à rien d'autre.
 * null quand la règle ne s'applique pas (pas de solde saisi, ou paie déjà tombée).
 */
export function livingMoney(state, now = new Date()) {
  const { liveUntil } = state.settings;
  return state.cash && liveUntil && dayKeyOf(now) < liveUntil ? round2(cashNow(state, now) - state.cash.aside) : null;
}

/**
 * Recale l'appli sur l'argent réel : bank = solde du compte, aside = argent gardé ailleurs pour les projets,
 * wallet = argent liquide à dépenser (sans valeur, il ne change pas).
 * On garde l'écart avec le calcul (adjust) : les dépenses et les échéances cochées ensuite continuent de compter.
 */
export function setCash(state, { bank, aside, at, wallet = walletNow(state) }, now = new Date()) {
  return withWallet({ ...state, cash: { bank, aside, at, adjust: round2(bank + aside + wallet - computedCash(state, now)) } }, wallet);
}

/** Argent de côté proposé par défaut : le dernier saisi, sinon les virements d'épargne cochés. */
export const asideGuess = (state) => state.cash?.aside ?? round2(state.items.filter(isSavings).reduce((a, it) => a + Object.entries(state.paid).filter(([k]) => k.endsWith(`:${it.id}`)).reduce((b, [, p]) => b + p.amount, 0), 0));

/** Ce qui reste des mois suivis avant cur, une fois réglé ce qui est en attente, plus le recalage sur l'argent réel. */
export function leftoverBefore(state, cur) {
  let total = state.cash?.adjust || 0;
  for (let k = state.settings.startMonth, guard = 0; k < cur && guard < 600; k = addMonths(k, 1), guard++) {
    const snap = state.months[k];
    if (snap) { total += snapSaved(state, k); continue; }
    const act = actualMonth(state, k);
    total += act.income + planMonth(state, k).carryIn - act.spent;
  }
  for (const { it } of lateLines(state, cur)) total += it.cat === 'revenu' ? it.amount : -it.amount;
  return round2(total);
}

/**
 * Argent gardé chaque mois de cur à until (inclus), cumulé, en partant de ce qui reste des mois d'avant s'il y a des projets.
 * Mois en cours : prévu corrigé par le réel (forecastMonth). Mois suivants : prévu.
 * extra = { [mois]: montant } dépenses hypothétiques en plus. living = argent gardé pour vivre, compté comme dépensé.
 */
export function cashPlan(state, cur, until, extra = {}, { free = false, living = 0 } = {}) {
  const out = [];
  // Sans projet (free), le reste d'un mois part en épargne : on ne le propose pas à dépenser.
  let cum = free ? 0 : leftoverBefore(state, cur) - Math.max(0, living || 0);
  for (let k = cur, guard = 0; k <= until && guard < 120; k = addMonths(k, 1), guard++) {
    const m = k === cur ? forecastMonth(state, k) : planMonth(state, k);
    const saved = (free ? m.free : m.saved) - (extra[k] || 0);
    cum += saved;
    out.push({ key: k, saved: round2(saved), cum: round2(cum) });
  }
  return out;
}

const lastProjectMonth = (state, cur) => state.items
  .filter((it) => isProject(it) && !it.maybe && it.rec === 'ponctuel' && it.month >= cur)
  .reduce((m, it) => (m == null || it.month > m ? it.month : m), lateLines(state, cur).some((x) => isProject(x.it)) ? cur : null);

/** Prochain jour de paie (settings.payDay, 10 par défaut) strictement après aujourd'hui. */
export function nextPayday(state, now = new Date()) {
  const pd = state.settings.payDay || 10;
  const d = new Date(now.getFullYear(), now.getMonth(), Math.min(pd, daysInMonth(monthKeyOf(now))));
  if (d <= new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
    const nk = addMonths(monthKeyOf(now), 1);
    const [y, m] = nk.split('-').map(Number);
    return new Date(y, m - 1, Math.min(pd, daysInMonth(nk)));
  }
  return d;
}

/**
 * Ce que tu peux dépenser sans mettre en danger tes projets prévus.
 * S'il reste des projets à payer : le point le plus bas de ta trésorerie cumulée d'ici au dernier projet.
 * Sinon : le reste libre du mois (après le virement épargne).
 */
export function spendable(state, now = new Date(), extra = {}) {
  const cur = currentKey(state, now);
  const last = lastProjectMonth(state, cur);
  const pay = nextPayday(state, now);
  const days = Math.max(1, daysBetween(now, pay));
  // Sans projet à protéger, on garde l'habitude d'épargne : on raisonne sur le reste libre.
  const until = [cur, last, ...Object.keys(extra)].filter(Boolean).sort().at(-1);
  const plan = cashPlan(state, cur, until, extra, { free: !last, living: livingMoney(state, now) });
  const low = plan.reduce((a, x) => (x.cum < a.cum ? x : a), plan[0]);
  const amount = round2(low.cum);
  return { amount, perDay: Math.max(0, Math.floor(amount / days)), payday: pay, days, low, protects: !!last };
}

/**
 * Le détail de spendable() : ce que tu as, ce qui rentre, ce qui sort, jusqu'au mois le plus serré.
 * have + income - living - bills - projects = amount (quand il y a des projets à protéger).
 */
export function spendDetail(state, now = new Date()) {
  const cur = currentKey(state, now);
  const { low, amount } = spendable(state, now);
  const have = cashNow(state, now);
  let income = 0; let bills = 0; let projects = 0;
  const add = (it) => { if (it.cat === 'revenu') income += it.amount; else if (isProject(it)) projects += it.amount; else bills += it.amount; };
  lateLines(state, cur).forEach((x) => add(x.it));
  const plan = planMonth(state, cur);
  if (!paydayPassed(state, cur, now)) income += salaryAt(state, cur);
  [...plan.lines, ...plan.incomes].filter((it) => !state.paid[paidKey(cur, it.id)]).forEach(add);
  for (const env of plan.envelopes) {
    bills += Math.max(0, env.budget - envelopeSpent(state, cur, env.item.id).spent);
  }
  for (let k = addMonths(cur, 1); k <= low.key; k = addMonths(k, 1)) {
    const m = planMonth(state, k);
    income += m.income + m.carryIn;
    projects += m.byCat.projet;
    bills += m.expenses - m.byCat.projet;
  }
  return { have, income: round2(income), bills: round2(bills), projects: round2(projects), living: Math.max(0, livingMoney(state, now) || 0), amount, until: low.key };
}

/** Projets (lignes « projet ») avec ce qui sera déjà de côté avant leur mois, et s'ils passent. */
export function projectsView(state, now = new Date()) {
  const cur = currentKey(state, now);
  // Un projet pas encore payé alors que son mois est passé reste à payer maintenant.
  const lateIds = new Set(lateLines(state, cur).map((x) => x.it.id));
  const list = state.items.filter((it) => isProject(it) && it.rec === 'ponctuel' && (it.month >= cur || lateIds.has(it.id))).sort((a, b) => a.month.localeCompare(b.month));
  const last = list.filter((p) => !p.maybe).reduce((m, p) => (p.month > m ? p.month : m), cur);
  const plan = cashPlan(state, cur, last, {}, { living: livingMoney(state, now) });
  const cumAt = (k) => plan.find((x) => x.key === k)?.cum ?? 0;
  let usedBefore = 0; // projets déjà « servis » avant celui-ci, pour ne pas compter deux fois le même argent
  return list.map((p) => {
    const month = p.month < cur ? cur : p.month;
    const before = month === cur ? cumAt(cur) + p.amount : cumAt(addMonths(month, -1));
    const funded = p.maybe ? 0 : Math.max(0, Math.min(p.amount, round2(before - usedBefore)));
    const minUntil = plan.filter((x) => x.key <= month).reduce((a, x) => Math.min(a, x.cum), Infinity);
    const ok = p.maybe ? null : minUntil >= 0;
    if (!p.maybe && month === cur) usedBefore += p.amount;
    return { item: p, funded: round2(funded), pct: p.amount > 0 ? funded / p.amount : 1, ok, missing: ok === false ? round2(-minUntil) : 0, before: round2(before) };
  });
}

/**
 * « Je peux me l'acheter ? » version trésorerie : premier mois (à partir de maintenant) où l'achat
 * ne fait jamais passer la trésorerie cumulée sous zéro avant le dernier projet.
 */
export function whenCanBuy(state, price, now = new Date(), maxMonths = 18) {
  const cur = currentKey(state, now);
  const base = spendable(state, now);
  for (let i = 0; i <= maxMonths; i++) {
    const k = addMonths(cur, i);
    const s = spendable(state, now, { [k]: price });
    if (s.amount >= 0) return { key: k, now: i === 0, leftAfter: s.amount, before: base.amount, perDayAfter: s.perDay, perDayBefore: base.perDay };
  }
  return { key: null, now: false, leftAfter: null, before: base.amount };
}
