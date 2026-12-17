import { describe, it, expect } from 'vitest';
import { defaultState } from './defaults';
import { planMonth, spendable, projectsView, whenCanBuy, nextPayday, cashPlan } from './engine';

// Le 17 décembre 2026, avec les vrais chiffres de Mohamed
const now = new Date(2026, 11, 17, 12);

describe('vrais chiffres de décembre 2026', () => {
  it('retrouve le plan de Mohamed mois par mois', () => {
    const s = defaultState();
    const dec = planMonth(s, '2026-12');
    expect(dec.income).toBe(2400);
    expect(dec.expenses).toBe(803); // 261 charges + 50 cadeau + 492 dettes
    expect(dec.saved).toBe(1597);
    expect(dec.free).toBe(1097);
    const jan = planMonth(s, '2027-01');
    expect(jan.income).toBe(2680);
    expect(jan.saved).toBe(-1006); // 356 charges (avec assurance et essence) + 150 perso + 3 140 scooter
    const feb = planMonth(s, '2027-02');
    expect(feb.saved).toBe(594); // la prime Q4 n'est pas comptée
  });

  it('591 € à dépenser jusqu\'au 10 janvier sans toucher au scooter', () => {
    const s = defaultState();
    const r = spendable(s, now);
    expect(r.amount).toBe(591);
    expect(r.days).toBe(24);
    expect(r.perDay).toBe(24);
    expect(r.protects).toBe(true);
    expect(nextPayday(s, now).getDate()).toBe(10);
  });

  it('une dépense saisie baisse le montant disponible', () => {
    const s = defaultState();
    s.expenses = [{ id: 'x', itemId: 'autre', amount: 41, note: '', date: '2026-12-17' }];
    expect(spendable(s, now).amount).toBe(550);
  });

  it('le scooter est financé à 51 % fin décembre et passe', () => {
    const s = defaultState();
    const v = projectsView(s, now);
    const scooter = v.find((p) => p.item.id === 'scooter');
    expect(scooter.funded).toBe(1597);
    expect(Math.round(scooter.pct * 100)).toBe(51);
    expect(scooter.ok).toBe(true);
    expect(v.find((p) => p.item.id === 'formation').ok).toBe(null);
  });

  it('un achat de 120 € passe tout de suite, un de 800 € attend février', () => {
    const s = defaultState();
    const a = whenCanBuy(s, 120, now);
    expect(a.now).toBe(true);
    expect(a.leftAfter).toBe(471);
    const b = whenCanBuy(s, 800, now);
    expect(b.now).toBe(false);
    expect(b.key).toBe('2027-02');
  });

  it('la trésorerie cumulée est cohérente', () => {
    const s = defaultState();
    expect(cashPlan(s, '2026-12', '2027-02').map((x) => x.cum)).toEqual([1597, 591, 1185]);
  });
});
