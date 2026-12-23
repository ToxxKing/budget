import { describe, it, expect } from 'vitest';
import { migrate } from './defaults';
import { legacyState as defaultState } from './testFixture';
import {
  planMonth, standardMonth, project, reachDate, buildClosing, currentCapital, firstOpenMonth,
  weekEnvelope, goalPlan, forecastMonth, canClose,
} from './engine';

// Les tests de logique gardent l'ancien calendrier (départ en novembre, dettes en novembre).
const s0 = () => {
  const s = defaultState();
  s.settings.startMonth = '2026-11';
  s.items.forEach((i) => { if (i.cat === 'dette') i.month = '2026-11'; });
  return s;
};

describe('budget prévu', () => {
  it('novembre 2026 avec dettes', () => {
    const m = planMonth(s0(), '2026-11');
    expect(m.expenses).toBe(1157);
    expect(m.byCat.dette).toBe(501);
    expect(m.saved).toBe(843);
  });
  it('mois standard', () => {
    const m = standardMonth(s0());
    expect(m.expenses).toBe(656);
    expect(m.saved).toBe(1344);
  });
});

describe('projection et paliers', () => {
  it('atteint 3 000, 5 000 puis 10 000 €', () => {
    const s = s0();
    expect(project(s, 3).map((x) => x.capital)).toEqual([1743, 3387, 5031]);
    expect(reachDate(s, 3000).key).toBe('2026-12');
    expect(reachDate(s, 5000).key).toBe('2027-01');
    expect(reachDate(s, 10000).key).toBe('2027-05');
  });
  it('les intérêts accélèrent la projection', () => {
    const s = s0();
    s.accounts[0].rate = 1.7;
    const p = project(s, 14);
    expect(p[13].capital).toBeGreaterThan(project(s0(), 14)[13].capital);
    expect(p[0].interest).toBeCloseTo(900 * 0.017 / 12, 2);
  });
  it('une simulation repousse la date', () => {
    expect(reachDate(s0(), 10000, { sorties: 600, charge: 0 }).key > '2027-05').toBe(true);
  });
});

describe('clôture et report', () => {
  it('une enveloppe sous-consommée en mode report alimente le mois suivant sans être comptée épargnée', () => {
    const s = s0();
    s.items.find((i) => i.id === 'sorties').rollover = 'next';
    s.expenses.push({ id: 'e1', itemId: 'sorties', amount: 100, date: '2026-11-10', note: '' });
    s.expenses.push({ id: 'e2', itemId: 'courses', amount: 100, date: '2026-11-11', note: '' });
    s.expenses.push({ id: 'e3', itemId: 'shopping', amount: 130, date: '2026-11-12', note: '' });
    const snap = buildClosing(s, '2026-11');
    expect(snap.carry.sorties).toBe(50);
    // 2000 − (276 + 501) − 330 dépensé − 50 mis de côté
    expect(snap.saved).toBe(843);
    s.months['2026-11'] = snap;
    const dec = planMonth(s, '2026-12');
    expect(dec.envelopes.find((e) => e.item.id === 'sorties').budget).toBe(200);
    expect(firstOpenMonth(s)).toBe('2026-12');
    expect(currentCapital(s)).toBe(1743);
  });
  it('dépenser moins augmente l\'épargne réelle', () => {
    const s = s0();
    s.expenses.push({ id: 'e1', itemId: 'sorties', amount: 50, date: '2026-11-10', note: '' });
    const snap = buildClosing(s, '2026-11');
    // enveloppes réelles : 50 au lieu de 380
    expect(snap.saved).toBe(2000 - 777 - 50);
  });
  it('on ne clôture que le premier mois ouvert déjà commencé', () => {
    const s = s0();
    expect(canClose(s, '2026-11', new Date(2026, 10, 18))).toBe(false); // mois pas fini
    expect(canClose(s, '2026-11', new Date(2026, 11, 1))).toBe(true);
    expect(canClose(s, '2026-12', new Date(2026, 10, 18))).toBe(false);
  });
});

describe('prévision du mois en cours', () => {
  it('un dépassement d\'enveloppe réduit le reste à vivre', () => {
    const s = s0();
    s.expenses.push({ id: 'e1', itemId: 'sorties', amount: 200, date: '2026-11-10', note: '' });
    expect(forecastMonth(s, '2026-11').saved).toBe(793);
  });
});

describe('enveloppe hebdo', () => {
  it('calcule le budget de la semaine au prorata des jours', () => {
    const s = s0();
    const w = weekEnvelope(s, s.items.find((i) => i.id === 'sorties'), new Date(2026, 10, 18));
    expect(w.startDay).toBe(16);
    expect(w.endDay).toBe(22);
    expect(w.weekBudget).toBe(35);
  });
});

describe('objectif inversé', () => {
  it('2 000 € pour juillet 2027', () => {
    const g = goalPlan(s0(), { target: 2000, deadline: '2027-07' });
    expect(g.months).toBe(9);
    expect(g.perMonth).toBeCloseTo(222.22, 2);
    expect(g.feasible).toBe(true);
  });
});

describe('migration', () => {
  it('importe une sauvegarde v1 de l\'artifact', () => {
    const v1 = {
      version: 1, settings: { salary: 2000, startSavings: 900, startMonth: '2026-11' },
      items: [{ id: 'sorties', name: 'Sorties', amount: 150, cat: 'vie', rec: 'mensuel' }],
      expenses: [{ id: 'x', envId: 'sorties', amount: 12, date: '2026-11-18T10:00:00.000Z', note: '' }],
      paid: {}, pots: [{ id: 'p', name: 'Voyage', pct: 30 }],
    };
    const s = migrate(v1);
    expect(s.version).toBe(5);
    expect(s.items.find((i) => i.cat === 'epargne')).toBeTruthy();
    expect(s.accounts[0].balance).toBe(900);
    expect(s.expenses[0].itemId).toBe('sorties');
    expect(s.expenses[0].date).toBe('2026-11-18');
  });
});

import { streakDays } from './engine';
describe('série', () => {
  it('compte les jours sous le budget proratisé', () => {
    const s = s0();
    const now = new Date(2026, 10, 18);
    expect(streakDays(s, now)).toBe(18);
    // 380 € d'enveloppes sur 30 jours ≈ 12,67 €/jour. 250 € le 10 → au-dessus jusqu'au jour 19.
    s.expenses.push({ id: 'x', itemId: 'sorties', amount: 250, date: '2026-11-10', note: '' });
    expect(streakDays(s, now)).toBe(0);
    expect(streakDays(s, new Date(2026, 10, 25))).toBe(6);
  });
});


import { applyScenario, scenarioStats, simulatePurchase, salaryAt } from './engine';
describe('épargne en ligne de budget', () => {
  it('sépare reste libre et épargne', () => {
    const s = s0();
    const dec = planMonth(s, '2026-12');
    expect(dec.savingsLine).toBe(1000);
    expect(dec.saved).toBe(2000 + 300 - 656);
    expect(dec.free).toBe(2000 + 300 - 656 - 1000);
    const nov = planMonth(s, '2026-11');
    expect(nov.savingsLine).toBe(0); // la ligne démarre en décembre
  });
  it('une ligne avec date de fin s\'arrête', () => {
    const s = s0();
    s.items.push({ id: 'k', name: 'Klarna 3x', amount: 40, cat: 'fixe', rec: 'mensuel', from: '2026-12', until: '2027-02' });
    expect(planMonth(s, '2027-02').byCat.fixe).toBe(316);
    expect(planMonth(s, '2027-03').byCat.fixe).toBe(276);
  });
});

describe('scénarios', () => {
  it('augmentation à partir d\'un mois', () => {
    const s = s0();
    const s2 = applyScenario(s, { salary: 2300, salaryFrom: '2027-03' });
    expect(salaryAt(s2, '2027-02')).toBe(2000);
    expect(salaryAt(s2, '2027-03')).toBe(2300);
    expect(salaryAt(s, '2027-03')).toBe(2000); // l'état réel ne bouge pas
  });
  it('couper des abonnements avance la date des 10 000 €', () => {
    const s = s0();
    const base = scenarioStats(s, null);
    const cut = scenarioStats(s, { removed: ['canal', 'ugc'] });
    expect(cut.saved - base.saved).toBe(41);
    expect(cut.end).toBeGreaterThan(base.end);
  });
});

describe('je peux me l\'acheter', () => {
  const now = new Date(2026, 11, 5);
  it('petit achat comptant : ça rentre', () => {
    const r = simulatePurchase(s0(), { price: 200, mode: 'now' }, now);
    expect(r.verdict).toBe('ok');
    expect(r.freeAfter).toBe(r.freeBefore - 200);
  });
  it('gros achat comptant : rogne l\'épargne', () => {
    const r = simulatePurchase(s0(), { price: 900, mode: 'now' }, now);
    expect(r.verdict).toBe('warn');
  });
  it('sur l\'épargne : le budget du mois ne bouge pas', () => {
    const r = simulatePurchase(s0(), { price: 600, mode: 'savings' }, now);
    expect(r.freeAfter).toBe(r.freeBefore);
    expect(r.endAfter).toBeCloseTo(r.endBefore - 600, 0);
  });
  it('en 4 fois', () => {
    const r = simulatePurchase(s0(), { price: 1200, mode: 'split', n: 4 }, now);
    expect(r.per).toBe(300);
    expect(r.verdict).toBe('ok');
  });
});

describe('migration v2 → v3 (données déjà sur l\'iPhone)', () => {
  it('ajoute un virement épargne sans toucher au reste', () => {
    const v2 = s0();
    v2.version = 2;
    v2.paid = { '2026-11:hadrien': { at: 'x', amount: 300 } };
    v2.items = v2.items.filter((i) => i.cat !== 'epargne');
    delete v2.scenarios; delete v2.settings.salaryChanges;
    v2.expenses.push({ id: 'e', itemId: 'sorties', amount: 12, date: '2026-11-20', note: 'Kebab' });
    const s = migrate(v2);
    const line = s.items.find((i) => i.cat === 'epargne');
    expect(line.amount).toBe(1000);
    expect(line.from).toBe('2026-12');
    expect(s.expenses).toHaveLength(1);
    expect(s.scenarios).toEqual([]);
    // v4 : novembre est oublié, tout passe en décembre
    expect(s.version).toBe(5);
    expect(s.settings.startMonth).toBe('2026-12');
    expect(s.items.find((i) => i.id === 'hadrien').month).toBe('2026-12');
    expect(s.paid).toEqual({});
    const dec = planMonth(s, '2026-12');
    expect(dec.byCat.dette).toBe(501);
    expect(dec.income).toBe(2300);
  });
});


describe('départ en décembre', () => {
  it('décembre porte la paie, les dettes et le premier virement', () => {
    const s = defaultState();
    const dec = planMonth(s, '2026-12');
    expect(dec.income).toBe(2300);
    expect(dec.expenses).toBe(1157);
    expect(dec.savingsLine).toBe(1000);
    expect(dec.free).toBe(143);
    expect(project(s, 1)[0].capital).toBe(900 + 1143);
  });
});

describe('horizon des projections', () => {
  it('avance avec la date du jour', async () => {
    const { horizonKey, horizonLabel } = await import('./engine');
    expect(horizonKey(new Date(2026, 11, 17))).toBe('2027-12');
    expect(horizonKey(new Date(2027, 5, 1))).toBe('2028-12');
    expect(horizonLabel(new Date(2027, 5, 1))).toBe('Fin 2028');
  });
});
