import { describe, it, expect } from 'vitest';
import { defaultState } from './defaults';
import { cashNow, expenseTarget, planMonth, salaryAt, spendDetail, spendable } from './engine';
import { importPack } from './bankImport';
import { applyPlan, finishPlan, packProblem, removedBy, setWeekly, weekView } from './plan';

// Montants inventés.
const day = (d) => new Date(2026, 11, d, 12);
const exp = (id, amount, date, itemId = null) => ({ id, itemId, amount, note: '', date });
const plan = {
  at: '2026-12-21',
  cash: { bank: 111, aside: 222 },
  lines: [
    { id: 'maman', overrides: { '2027-01': 33, '2027-02': 0 } },
    { id: 'nordine', set: { month: '2027-04' }, keepIfPaid: true },
    { id: 'site-1', set: { month: '2027-01' }, unpaid: true },
    { id: 'perso', set: { amount: 130, from: '2026-12' }, overrides: { '2026-12': 40 } },
    { id: 'scooter', set: { amount: 999, name: 'Scooter', cat: 'projet', rec: 'ponctuel', month: '2027-01' } },
    { id: 'disparue', set: { amount: 5 } },
  ],
  weekly: { amount: 30, until: '2027-02-28' },
};

describe('plan collé', () => {
  it('change les lignes citées et garde les dépenses saisies', () => {
    const s = defaultState();
    s.expenses.push(exp('a', 10, '2026-12-20'), exp('b', 7, '2026-12-22'));
    s.paid['2026-12:site-1'] = { at: 'x', amount: 300 };
    const r = importPack(s, { plan }, day(22)).state;
    expect(r.expenses).toEqual(s.expenses);
    expect(cashNow(r, day(22))).toBe(326); // 333 moins la dépense du lendemain
    expect(planMonth(r, '2027-01').lines.find((l) => l.id === 'maman').amount).toBe(33);
    expect(planMonth(r, '2027-02').lines.find((l) => l.id === 'maman').amount).toBe(0);
    expect(planMonth(r, '2027-03').lines.find((l) => l.id === 'maman').amount).toBe(200);
    expect(planMonth(r, '2026-12').lines.some((l) => l.id === 'nordine')).toBe(false);
    expect(r.paid['2026-12:site-1']).toBeUndefined();
    expect(r.items.some((i) => i.id === 'disparue')).toBe(false);
    const d = spendDetail(r, day(22));
    expect(d.have + d.income - d.bills - d.projects).toBeCloseTo(spendable(r, day(22)).amount);
    // Coller deux fois ne change rien.
    expect(importPack(r, { plan }, day(22)).state).toEqual(r);
  });

  it('une dette déjà payée n\'est pas reportée, un projet supprimé est recréé', () => {
    const s = defaultState();
    s.paid['2026-12:nordine'] = { at: 'x', amount: 100 };
    s.items = s.items.filter((i) => i.id !== 'scooter');
    const r = applyPlan(s, plan, day(22));
    expect(r.items.find((i) => i.id === 'nordine').month).toBe('2026-12');
    expect(r.items.find((i) => i.id === 'scooter').amount).toBe(999);
  });

  it('un relevé importé après ne change pas les dépenses perso du plan', () => {
    const r = applyPlan(defaultState(), plan, day(22));
    const csv = 'Date;Libellé;Montant\n2026-12-20;CARTE SNACK;-80,00\n2026-12-28;CARTE LIBRAIRIE;-70,00\n';
    expect(importPack(r, { csv }, day(29)).state.items.find((i) => i.id === 'perso').amount).toBe(130);
  });
});

describe('plan corrigé, collé après le premier', () => {
  it('garde l\'argent réel qui a bougé depuis, et compte la prime', () => {
    const first = applyPlan(defaultState(), plan, day(21));
    first.expenses = [...first.expenses, exp('a', 10, '2026-12-21')];
    expect(cashNow(first, day(21))).toBe(323);
    const second = applyPlan(first, { ...plan, peak: { count: true, payKey: '2027-01' }, lines: [{ id: 'frais', set: { name: 'Frais', amount: 12, cat: 'projet', rec: 'ponctuel', month: '2027-01' } }] }, day(21));
    expect(cashNow(second, day(21))).toBe(323);
    expect(second.items.find((i) => i.id === 'frais').amount).toBe(12);
    expect(salaryAt(second, '2027-01')).toBeGreaterThan(salaryAt(first, '2027-01'));
    expect(salaryAt(second, '2027-03')).toBeGreaterThan(salaryAt(first, '2027-03')); // fin de mission calculée aussi sur la prime
  });
});

describe('lignes arrêtées par un plan', () => {
  const csv = 'Date;Libellé;Montant\n2026-12-20;CARTE NETFLIX.COM;-9,00\n';
  const stop = { at: '2026-12-21', stop: ['ugc', 'klarna', 'cooltra', 'Netflix'] };

  it('décembre garde l\'abonnement en cours, les mois suivants non, et le relevé ne le rajoute pas', () => {
    const s = defaultState();
    s.paid['2026-12:cooltra'] = { at: 'x', amount: 17 };
    const r = importPack(s, { csv, plan: stop }, day(21)).state;
    const has = (st, key, id) => planMonth(st, key).lines.some((l) => l.id === id || l.name === id);
    expect([has(r, '2026-12', 'ugc'), has(r, '2027-01', 'ugc')]).toEqual([true, false]);
    expect(has(r, '2026-12', 'klarna')).toBe(false);
    expect(has(r, '2026-12', 'cooltra')).toBe(true); // déjà payé : reste dans l'historique
    expect(r.items.some((i) => i.name === 'Netflix')).toBe(false);
    const again = importPack(r, { csv: `${csv}2026-12-22;CARTE NETFLIX.COM;-9,00\n` }, day(22)).state;
    expect(again.items.some((i) => i.name === 'Netflix')).toBe(false);
    expect(applyPlan(r, stop, day(21))).toEqual(r);
  });
});

describe('budget par semaine', () => {
  it('compte du lundi au dimanche, à partir du jour du plan, sans les cadeaux ni les charges', () => {
    const s = applyPlan(defaultState(), { ...plan, at: '2026-12-23' }, day(23));
    s.expenses = [exp('a', 50, '2026-12-22'), exp('b', 12, '2026-12-23'), exp('c', 5, '2026-12-24', 'perso'), exp('d', 40, '2026-12-24', 'cadeau-salma')];
    expect(weekView(s, day(24))).toEqual({ amount: 30, spent: 17, left: 13 });
    expect(weekView(s, day(28))).toEqual({ amount: 30, spent: 0, left: 30 }); // lundi suivant
    expect(weekView(s, new Date(2027, 2, 1))).toBe(null);
    expect(weekView(defaultState(), day(24))).toBe(null);
  });

  it('changer le montant change aussi les mois suivants', () => {
    const s = setWeekly(applyPlan(defaultState(), plan, day(22)), 60, day(22));
    expect(weekView(s, day(22)).amount).toBe(60);
    expect(planMonth(s, '2027-01').byCat.vie).toBe(260);
    expect(planMonth(s, '2026-12').byCat.vie).toBe(40);
  });
});

describe('plan complet, sur un téléphone qui a d\'autres lignes', () => {
  const full = {
    at: '2026-12-21', only: true, cash: { bank: 500, aside: 0 },
    lines: [
      { id: 'maman', set: { name: 'Maman', amount: 20, cat: 'fixe', rec: 'mensuel' } },
      { id: 'perso', set: { name: 'Perso', amount: 100, cat: 'vie', rec: 'mensuel', from: '2026-12' }, overrides: { '2026-12': 40 } },
      { id: 'moto', set: { name: 'Moto', amount: 300, cat: 'projet', rec: 'ponctuel', month: '2027-01' }, keepIfPaid: true },
    ],
  };
  const phone = () => {
    const s = defaultState();
    s.paid = { '2026-12:tel': { at: 'x', amount: 9 } };
    s.items = [
      { id: 'maman', name: 'Maman', amount: 77, cat: 'fixe', rec: 'mensuel' },
      { id: 'tel', name: 'Téléphone', amount: 9, cat: 'fixe', rec: 'mensuel' },
      { id: 'sorties', name: 'Sorties', amount: 150, cat: 'vie', rec: 'mensuel' },
      { id: 'abc', name: 'Ma moto', amount: 900, cat: 'projet', rec: 'ponctuel', month: '2027-01' },
      { id: 'def', name: 'Vieille dette', amount: 60, cat: 'dette', rec: 'ponctuel', month: '2026-12' },
    ];
    s.expenses = [exp('a', 12, '2026-12-20', 'sorties')];
    s.meta.lastItemId = 'sorties';
    return s;
  };

  it('ne compte plus que les lignes du plan, garde dépenses et paiements', () => {
    const s = phone();
    const r = applyPlan(s, full, day(21));
    expect(r.expenses).toEqual(s.expenses);
    expect(r.paid).toEqual(s.paid);
    expect(cashNow(r, day(21))).toBe(500);
    expect(planMonth(r, '2027-01').lines.map((l) => l.id).sort()).toEqual(['maman', 'moto']);
    expect(planMonth(r, '2027-01').byCat).toMatchObject({ fixe: 20, vie: 100, projet: 300 });
    const d = spendDetail(r, day(21));
    // Le mois le plus serré est décembre : il n'y reste que les 40 de dépenses perso.
    expect([d.until, d.bills, d.projects]).toEqual(['2026-12', 40, 0]);
    expect(d.have + d.income - d.bills - d.projects).toBeCloseTo(d.amount);
    expect(expenseTarget(r, '2026-12-21')).toBe('perso');
    expect(removedBy(s, full)).toEqual(['Téléphone', 'Sorties', 'Ma moto', 'Vieille dette']);
    expect(removedBy(r, full)).toEqual([]);
    expect(applyPlan(r, full, day(21))).toEqual(r);
  });
});

describe('plan complet collé dans une version trop ancienne', () => {
  const ids = ['maman', 'canal', 'pathe', 'scooter-frais'];
  const lines = [
    { id: 'maman', set: { name: 'Maman', amount: 20, cat: 'fixe', rec: 'mensuel' }, overrides: { '2027-02': 0 } },
    { id: 'canal', set: { name: 'Canal', amount: 5, cat: 'fixe', rec: 'mensuel' } },
    { id: 'pathe', set: { name: 'Pathé', amount: 6, cat: 'fixe', rec: 'mensuel', from: '2027-01' } },
    { id: 'scooter-frais', set: { name: 'Frais', amount: 30, cat: 'projet', rec: 'ponctuel', month: '2027-01' } },
  ];
  const phone = () => {
    const s = defaultState();
    s.paid = {};
    s.items = [
      { id: 'maman', name: 'Maman', amount: 9, cat: 'fixe', rec: 'mensuel' },
      { id: 'sorties', name: 'Sorties', amount: 150, cat: 'vie', rec: 'mensuel' },
    ];
    s.expenses = [exp('a', 12, '2026-12-20', 'sorties')];
    return s;
  };

  it('est terminé à l\'ouverture, une seule fois, avec le même résultat que dans la bonne version', () => {
    const half = applyPlan(phone(), { at: '2026-12-21', lines }, day(21)); // sans « only » : l'ancienne version l'ignorait
    const { state: r, removed } = finishPlan(half);
    expect(removed).toEqual(['Sorties']);
    expect(r.items.slice(0, 4).map((i) => i.id)).toEqual(ids);
    expect(r.expenses).toEqual(half.expenses);
    const good = applyPlan(phone(), { at: '2026-12-21', only: true, lines }, day(21));
    for (const k of ['2026-12', '2027-01', '2027-02']) expect(planMonth(r, k).expenses).toBe(planMonth(good, k).expenses);
    expect(finishPlan(r)).toBe(null);
    expect(finishPlan(phone())).toBe(null);
  });

  it('une ligne ajoutée après un plan bien appliqué n\'est pas retirée', () => {
    const good = { ...applyPlan(phone(), { at: '2026-12-21', only: true, lines }, day(21)), planRev: undefined };
    good.items = [...good.items, { id: 'z', name: 'Nouveau', amount: 3, cat: 'fixe', rec: 'mensuel' }];
    const r = finishPlan(good);
    expect(r.removed).toEqual([]);
    expect(r.state.items).toEqual(good.items);
  });

  it('refuse un plan plus ancien et un texte trop récent pour l\'appli', () => {
    const s = applyPlan(phone(), { at: '2026-12-21', rev: '2026-12-21T10:00', only: true, lines }, day(21));
    expect(packProblem(s, { plan: { at: '2026-12-21', lines } })).toBe('old');
    expect(packProblem(s, { plan: { at: '2026-12-21', rev: '2026-12-21T11:00', lines } })).toBe(null);
    expect(packProblem(s, { csv: 'x' })).toBe(null);
    expect(packProblem(s, { format: 99, plan: { at: '2026-12-21', lines } })).toBe('update');
  });
});

describe('argent de côté changé seul', () => {
  it('garde l\'argent du compte et les dépenses saisies depuis, une seule fois par plan', () => {
    const first = applyPlan(defaultState(), { at: '2026-12-21', rev: '2026-12-21T10:00', cash: { bank: 100, aside: 500 }, lines: [] }, day(21));
    const s = { ...first, expenses: [...first.expenses, exp('a', 10, '2026-12-22')] };
    const plan2 = { at: '2026-12-21', rev: '2026-12-22T10:00', cash: { bank: 100, aside: 500 }, aside: 300, lines: [] };
    const r = applyPlan(s, plan2, day(22));
    expect(r.cash.aside).toBe(300);
    expect(cashNow(r, day(22))).toBe(390); // 90 sur le compte, 300 de côté
    // Recollé après un changement à la main : rien ne bouge.
    const later = { ...r, cash: { ...r.cash, aside: 250, adjust: r.cash.adjust - 50 } };
    expect(applyPlan(later, plan2, day(22)).cash).toEqual(later.cash);
    // Collé sans le premier texte : même résultat.
    const base = defaultState();
    const alone = applyPlan({ ...base, expenses: [...base.expenses, exp('a', 10, '2026-12-22')] }, plan2, day(22));
    expect([alone.cash.aside, cashNow(alone, day(22))]).toEqual([300, 390]);
  });
});
