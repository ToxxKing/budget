import { describe, it, expect } from 'vitest';
import { defaultState } from './defaults';
import { planMonth, spendable, projectsView, whenCanBuy, nextPayday, cashPlan } from './engine';

// Le 17 décembre 2026, avec les vrais chiffres de Mohamed
const now = new Date(2026, 11, 17, 12);
const planOnly = () => ({ ...defaultState(), expenses: [], paid: {} });

describe('plan de décembre 2026', () => {
  it('retrouve le plan mois par mois (2 300 € de scooter en janvier, 840 € en février)', () => {
    const s = planOnly();
    const dec = planMonth(s, '2026-12');
    expect(dec.income).toBe(2397); // paie de novembre arrondie (2 096,60) + site 300
    expect(dec.expenses).toBe(803); // 261 charges + 50 cadeau + 492 dettes
    expect(dec.saved).toBe(1594);
    expect(planMonth(s, '2027-01').saved).toBe(-227); // 2 319 de paie calculée + 300 du site − 546 − 2 300
    expect(planMonth(s, '2027-02').saved).toBe(-145); // 1 241 (2 nuits + fin de mission + congés) − 546 − 840, sans la prime Q4
  });

  it('sans aucune dépense, 1 222 € à dépenser jusqu\'au 10 janvier', () => {
    const r = spendable(planOnly(), now);
    expect(r.amount).toBe(1222);
    expect(r.days).toBe(24);
    expect(r.protects).toBe(true);
    expect(nextPayday(planOnly(), now).getDate()).toBe(10);
  });

  it('la trésorerie cumulée est cohérente', () => {
    expect(cashPlan(planOnly(), '2026-12', '2027-02').map((x) => x.cum)).toEqual([1594, 1367, 1222]);
  });

  it('un achat de 120 € passe tout de suite, un de 1 300 € ne passe pas (plus de paie après février)', () => {
    const s = planOnly();
    const a = whenCanBuy(s, 120, now);
    expect(a.now).toBe(true);
    expect(a.leftAfter).toBe(1102);
    const b = whenCanBuy(s, 1300, now);
    expect(b.now).toBe(false);
    expect(b.key).toBe(null);
  });
});

describe('comptes réels au 17 décembre 2026', () => {
  it('avec le relevé BoursoBank, il reste 773 € jusqu\'au 10 janvier, soit 32 € par jour', () => {
    const s = defaultState();
    const r = spendable(s, now);
    expect(r.amount).toBe(773.21);
    expect(r.perDay).toBe(32);
  });

  it('les dépenses du relevé font 448,80 €', () => {
    const s = defaultState();
    expect(Math.round(s.expenses.reduce((a, e) => a + e.amount, 0) * 100) / 100).toBe(448.8);
  });

  it('le scooter passe, financé à 50 % avant janvier', () => {
    const v = projectsView(defaultState(), now);
    const scooter = v.find((p) => p.item.id === 'scooter');
    expect(scooter.ok).toBe(true);
    expect(Math.round(scooter.pct * 100)).toBe(50);
    expect(v.find((p) => p.item.id === 'formation').ok).toBe(null);
  });
});
