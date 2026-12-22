import { describe, it, expect } from 'vitest';
import { defaultState, migrate } from './defaults';
import { editItem, expenseTarget, forecastMonth, planMonth, salaryAt, shownAmount, standardMonth } from './engine';
import { mergePays, setSalaryAt } from './paie';

const line = (s, id) => s.items.find((i) => i.id === id);
const edit = (s, id, patch, opt) => { const { id: _, overrides, ...data } = line(s, id); return editItem(s, id, { ...data, ...patch }, opt); };

describe('modifier une ligne depuis un mois', () => {
  it('« seulement ce mois » laisse les autres mois intacts', () => {
    const s = edit(defaultState(), 'canal', { amount: 30 }, { key: '2027-01', scope: 'month' });
    expect(planMonth(s, '2027-01').lines.find((l) => l.id === 'canal').amount).toBe(30);
    expect(planMonth(s, '2027-02').lines.find((l) => l.id === 'canal').amount).toBe(16);
    expect(standardMonth(s).byCat.fixe).toBe(standardMonth(defaultState()).byCat.fixe);
  });

  it('une ligne déjà payée garde sa coche et son lien bancaire, au nouveau montant', () => {
    const base = defaultState();
    base.paid['2026-12:maman'] = { at: 'x', amount: 250, bankId: 'b1' };
    expect(shownAmount(base, line(base, 'maman'), '2026-12', 'month')).toBe(250);
    const s = edit(base, 'maman', { amount: 260 }, { key: '2026-12', scope: 'month' });
    expect(s.paid['2026-12:maman']).toEqual({ at: 'x', amount: 260, bankId: 'b1' });
    expect(line(s, 'maman').amount).toBe(200);
    expect(forecastMonth(s, '2026-12').committed - forecastMonth(base, '2026-12').committed).toBeCloseTo(10);
  });

  it('« tous les mois » garde le montant propre à un mois', () => {
    const s = edit(defaultState(), 'maman', { amount: 220 }, { key: '2026-12', scope: 'all' });
    expect(line(s, 'maman').amount).toBe(220);
    expect(s.paid['2026-12:maman'].amount).toBe(250);
  });

  it('changer seulement le nom ne touche à aucun montant', () => {
    const base = defaultState();
    const s = edit(base, 'maman', { name: 'Maman', amount: 250 }, { key: '2026-12', scope: 'month' });
    expect(line(s, 'maman')).toEqual({ ...line(base, 'maman'), name: 'Maman' });
    expect(s.paid).toEqual(base.paid);
  });

  it('remettre le montant habituel supprime l\'exception, passer en ponctuel aussi', () => {
    const s = edit(defaultState(), 'canal', { amount: 30 }, { key: '2027-01', scope: 'month' });
    expect(line(edit(s, 'canal', { amount: 16 }, { key: '2027-01', scope: 'month' }), 'canal').overrides).toBeUndefined();
    expect(line(edit(s, 'canal', { rec: 'ponctuel', month: '2027-01' }, { key: '2027-01' }), 'canal').overrides).toBeUndefined();
  });

  it('une dette ponctuelle payée suit le nouveau montant', () => {
    const s = edit(defaultState(), 'hadrien', { amount: 280 }, { key: '2026-12' });
    expect(line(s, 'hadrien').amount).toBe(280);
    expect(s.paid['2026-12:hadrien'].amount).toBe(280);
  });

  it('les données et les exceptions traversent une mise à jour ou une restauration', () => {
    const s = edit(defaultState(), 'canal', { amount: 30 }, { key: '2027-01', scope: 'month' });
    expect(migrate(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('paie saisie depuis Dépenses', () => {
  it('la paie du mois change vraiment, et une paie saisie survit aux changements de nuits', () => {
    const base = defaultState();
    const { settings } = base;
    for (const st of [settings, { ...settings, mission: null, salaryChanges: [] }]) {
      expect(salaryAt({ ...base, settings: setSalaryAt(st, '2026-12', 2150) }, '2026-12')).toBe(2150);
    }
    expect(salaryAt({ ...base, settings: setSalaryAt(settings, '2026-12', 2150) }, '2027-01')).toBe(salaryAt(base, '2027-01'));
    const s = setSalaryAt(settings, '2027-03', 1800);
    const after = mergePays(s.salaryChanges, settings.mission);
    expect(after.filter((c) => c.from === '2027-03')).toEqual([{ from: '2027-03', amount: 1800, manual: true }]);
    expect(after.filter((c) => c.from < '2027-03')).toEqual(settings.salaryChanges.filter((c) => c.from < '2027-03'));
  });
});

describe('dépense saisie sans choisir d\'enveloppe', () => {
  it('utilise l\'argent prévu en vie courante quand il existe ce mois-là', () => {
    const s = defaultState();
    expect(expenseTarget(s, '2026-12-22')).toBe(null);
    expect(expenseTarget(s, '2027-01-05')).toBe('perso');
    const spend = (amount) => ({ ...s, expenses: [...s.expenses, { id: 'x', itemId: expenseTarget(s, '2027-01-05'), amount, note: '', date: '2027-01-05' }] });
    const free = (st) => forecastMonth(st, '2027-01').saved;
    expect(free(spend(100))).toBe(free(s)); // dans les 150 € prévus
    expect(free(spend(170))).toBe(free(s) - 20); // seul le dépassement compte
  });
});
