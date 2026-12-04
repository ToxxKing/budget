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
import { addMonths, daysInMonth, monthDiff, monthKeyOf, todayKey, daysBetween } from './dates';
import { round2 } from './format';

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const emptyCats = () => ({ fixe: 0, vie: 0, shopping: 0, dette: 0, autre: 0 });

export const isEnvelope = (it) => it?.cat === 'vie' || it?.cat === 'shopping';
export const isSavings = (it) => it?.cat === 'epargne';
/** Une ligne mensuelle peut avoir un mois de début (from) et de fin (until), inclus. */
export const itemApplies = (it, key, includePonctuel = true) =>
  it.rec === 'mensuel'
    ? (!it.from || key >= it.from) && (!it.until || key <= it.until)
    : includePonctuel && it.rec === 'ponctuel' && it.month === key;

/* ---------- Certitude ---------- */
export const CERTAINTIES = ['certain', 'probable', 'possible'];
export const certaintyOf = (it) => it?.certainty || 'certain';
/**
 * Une ligne compte dans le budget selon sa certitude :
 *  - certain  : toujours ;
 *  - probable : une dépense compte (prudence), un revenu ne compte pas ;
 *  - possible : ne compte jamais (suivie à part dans plan.pending).
 * Une ligne cochée « payée » / « reçue » est arrivée : elle compte. L'épargne est toujours certaine.
 */
export function itemCounts(state, it, key) {
  const c = certaintyOf(it);
  if (c === 'certain' || it.cat === 'epargne') return true;
  if (state.paid?.[paidKey(key, it.id)]) return true;
  return c === 'probable' && it.cat !== 'revenu';
}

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
  const pending = { expenses: 0, incomes: 0, items: [] };

  for (const it of state.items) {
    if (!itemApplies(it, key, includePonctuel)) continue;
    if (!itemCounts(state, it, key)) {
      pending.items.push(it);
      if (it.cat === 'revenu') pending.incomes += it.amount; else pending.expenses += it.amount;
      continue;
    }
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
  const free = saved - savingsLine;
  pending.expenses = round2(pending.expenses);
  pending.incomes = round2(pending.incomes);
  // free = reste libre après avoir mis de côté la ligne d'épargne ; saved = tout ce qui part au capital.
  // freeWorst : si toutes les dépenses « possibles » arrivent ; freeBest : si tous les revenus incertains arrivent.
  return { key, income, byCat, expenses, lines, envelopes, incomes, savingsLines, savingsLine, carryIn: carryPos, saved, free, pending, freeWorst: round2(free - pending.expenses), freeBest: round2(free + pending.incomes) };
}

/** Mois type : uniquement le récurrent, sans report. */
export const standardMonth = (state) => planMonth(state, addMonths(state.settings.startMonth, 1), { includePonctuel: false, withCarry: false });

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
    const spent = expensesOf(state, key, env.item.id).reduce((a, e) => a + e.amount, 0);
    committed += Math.max(env.budget, spent);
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
export const canClose = (state, key, now = new Date()) => key === firstOpenMonth(state) && key <= todayKey(now);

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
    saved,
    carry,
    carryOut: round2(carryOut),
    envelopes,
    assumed,
    missingIncomes,
    savingsLine: plan.savingsLine,
    planned: { income: plan.income, byCat: plan.byCat, expenses: plan.expenses, saved: round2(plan.saved) },
  };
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
    const saved = snap ? snap.saved : planMonth(state, key, { sim }).saved;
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

/* ---------- Enveloppes hebdo ---------- */
export function weekEnvelope(state, item, now = new Date()) {
  const key = monthKeyOf(now);
  const carry = carryIn(state, key, item.id);
  const B = Math.max(0, item.amount + carry);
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
      const budget = envs.reduce((a, it) => a + Math.max(0, it.amount + carryIn(state, key, it.id)), 0);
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

export const HORIZON = '2027-12';

/** Chiffres clés d'un scénario (ou du budget réel si sc est nul). */
export function scenarioStats(state, sc, horizon = HORIZON) {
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
  const key = todayKey(now) < firstOpenMonth(state) ? firstOpenMonth(state) : todayKey(now);
  const sc = purchaseScenario(state, { price, mode, n, name }, now);
  const after = applyScenario(state, sc);
  const fcB = forecastMonth(state, key);
  const fcA = forecastMonth(after, key);
  const capNow = currentCapital(state);
  const months = Math.max(2, monthDiff(state.settings.startMonth, HORIZON) + 1);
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
