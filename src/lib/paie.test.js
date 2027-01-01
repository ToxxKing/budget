import { describe, it, expect } from 'vitest';
import { extendMission, monthDays, monthPay, missionPays, salaryChangesFrom, PAY_RULES } from './paie';
import { defaultState, LAST_NIGHT, migrate, realMission } from './defaults';

// La mission d'origine, finie le 2 janvier au matin. La prolongation est testée à part.
const mission = { ...realMission(), end: '2027-01-02', flexEnd: '2027-01-12' };
const withPeak = (payKey = '2027-01') => ({ ...mission, peak: { brut: 500, payKey, count: true } });

describe('paie d\'intérim', () => {
  it('les règles retrouvent le bulletin de novembre (14 nuits, 3 dimanches)', () => {
    const brut = 14 * (PAY_RULES.perNight + PAY_RULES.assiduite) + 3 * PAY_RULES.sundayExtra;
    expect(Math.abs(brut - 2667.14)).toBeLessThan(1);
    expect(Math.round(2667.14 * PAY_RULES.netRatio)).toBe(2096);
  });

  it('la nuit fériée : 3h10 au taux de base, 6h15 avec nuit et repos compensateur, + assiduité', () => {
    const calc = (19 / 6) * 13.5 + 6.25 * 13.5 * 1.3 + 9.3;
    expect(Math.abs(calc - PAY_RULES.holidayNight)).toBeLessThan(0.1);
  });

  it('décembre : 16 nuits du 4 au 28, dont le 25 (férié) et 4 dimanches', () => {
    const p = monthPay(mission, '2026-12');
    expect(p.nights).toBe(16);
    expect(p.sundays).toBe(4);
    expect(p.holidays).toBe(1);
    expect(p.brut).toBe(3112.12); // 15 × 165,19 + 161,75 + 4 × 118,13
    expect(Math.round(p.net)).toBe(2446); // dans la fourchette 2 380 – 2 480
  });

  it('janvier : seulement la nuit du 1er au 2 (fériée), la mission finit le 2 au matin', () => {
    const p = monthPay(mission, '2027-01');
    expect(p.nights).toBe(1);
    expect(p.brut).toBe(161.75);
  });

  it('dimanche : +100 % si le samedi du même week-end est travaillé, sinon +50 %', () => {
    const full = monthPay(mission, '2026-12');
    expect(full.sundaysAlone).toBe(0);
    const noSat = monthPay({ ...mission, off: ['2026-12-05'] }, '2026-12'); // samedi 5 retiré, dimanche 6 gardé
    expect([noSat.sundays, noSat.sundaysAlone]).toEqual([4, 1]);
    expect(full.brut - noSat.brut).toBeCloseTo(165.19 + 118.13 / 2, 1);
    // Samedi et dimanche retirés : pas de majoration du tout. Vendredi retiré : rien ne change pour le dimanche.
    expect(monthPay({ ...mission, off: ['2026-12-05', '2026-12-06'] }, '2026-12').sundaysAlone).toBe(0);
    expect(monthPay({ ...mission, off: ['2026-12-04'] }, '2026-12').sundaysAlone).toBe(0);
    // Un samedi ajouté à la main compte comme travaillé.
    const sun = { ...mission, days: [0] };
    expect(monthPay(sun, '2026-12').sundaysAlone).toBe(4);
    expect(monthPay({ ...sun, extra: ['2026-12-05'] }, '2026-12').sundaysAlone).toBe(3);
  });

  it('dimanche 1er du mois : le samedi est dans le mois d\'avant', () => {
    const m = { start: '2026-10-30', end: '2026-11-10', days: [6, 0], off: [], extra: [] };
    expect(monthPay(m, '2026-11').sundaysAlone).toBe(0);
    expect(monthPay({ ...m, off: ['2026-10-31'] }, '2026-11').sundaysAlone).toBe(1);
  });

  it('retirer une nuit ou en ajouter une hors des jours habituels', () => {
    expect(monthPay({ ...mission, off: ['2026-12-25'] }, '2026-12').nights).toBe(15);
    const d = monthDays({ ...mission, extra: ['2026-12-17'] }, '2026-12').find((x) => x.date === '2026-12-17');
    expect(d.worked).toBe(true);
  });

  it('février : IFM et congés payés sur tout le brut de la mission', () => {
    const last = missionPays(mission)[2];
    const total = 2667.14 + 3112.12 + 161.75;
    expect(last.ifm).toBeCloseTo(total * 0.1, 1);
    expect(last.iccp).toBeCloseTo((total + last.ifm) * 0.1, 1);
    expect(Math.round(last.net)).toBe(1108);
  });

  it('la prime PEAK comptée : +393 € net en janvier et elle entre dans l\'IFM et les congés payés', () => {
    const pays = missionPays(withPeak());
    expect(Math.round(pays[1].net)).toBe(2839);
    expect(Math.round(pays[2].net)).toBe(1190);
    const feb = missionPays(withPeak('2027-02'));
    expect(Math.round(feb[1].net)).toBe(2446);
    expect(Math.round(feb[2].net)).toBe(1583);
  });

  it('la prime PEAK non comptée est affichée mais pas dans le net', () => {
    const p = missionPays(mission)[1];
    expect(p.peak).toEqual({ brut: 500, net: 393, count: false });
    expect(Math.round(p.net)).toBe(2446);
  });

  it('le prélèvement à la source se retire du net prévu', () => {
    const p = monthPay({ ...mission, rules: { pas: 2 } }, '2026-12');
    expect(Math.round(p.net)).toBe(Math.round(3112.12 * 0.786 * 0.98));
  });

  it('le vrai bulletin de décembre remplace l\'estimation', () => {
    const m = { ...mission, actual: { ...mission.actual, '2026-12': { brut: 3080, net: 2421.5 } } };
    expect(missionPays(m)[1].net).toBe(2421.5);
  });

  it('donne les paies prévues pour le budget, puis zéro après la mission', () => {
    const ch = salaryChangesFrom(mission);
    expect(ch).toEqual([{ from: '2026-12', amount: 2097 }, { from: '2027-01', amount: 2446 }, { from: '2027-02', amount: 1108 }, { from: '2027-03', amount: 0 }]);
  });
});

describe('mission prolongée jusqu\'au 14 février', () => {
  const longer = extendMission(withPeak(), '2027-02-14');

  it('janvier : 19 nuits dont 5 dimanches, février : 8 nuits dont 2 dimanches, celle du 14 comprise', () => {
    const jan = monthPay(longer, '2027-01');
    expect([jan.nights, jan.sundays, jan.sundaysAlone, jan.holidays]).toEqual([19, 5, 0, 1]);
    expect(jan.brut).toBe(3725.82); // 18 × 165,19 + 161,75 + 5 × 118,13
    const feb = monthPay(longer, '2027-02');
    expect([feb.nights, feb.sundays, feb.sundaysAlone]).toEqual([8, 2, 0]);
    expect(feb.brut).toBe(1557.78); // 8 × 165,19 + 2 × 118,13
    expect(monthDays(longer, '2027-02').filter((d) => d.worked).at(-1).date).toBe('2027-02-14');
  });

  it('la paie de février est classique, le solde de tout compte passe en mars', () => {
    const pays = missionPays(longer);
    expect(pays.map((p) => [p.payKey, p.last])).toEqual([['2026-12', false], ['2027-01', false], ['2027-02', false], ['2027-03', true]]);
    expect(pays[2].ifm + pays[2].iccp).toBe(0);
    const total = 2667.14 + 3112.12 + 500 + 3725.82 + 1557.78;
    expect(pays[3].ifm).toBeCloseTo(total * 0.1, 1);
    expect(pays[3].iccp).toBeCloseTo((total + pays[3].ifm) * 0.1, 1);
    expect(salaryChangesFrom(longer).map((c) => c.amount)).toEqual([2097, 2839, 2928, 3133, 0]);
  });

  it('sur l\'iPhone : garde les nuits retirées, la prime, le bulletin et les paies saisies à la main', () => {
    const old = defaultState();
    old.version = 5;
    old.settings.mission = { ...withPeak(), off: ['2026-12-12', '2027-01-02'], extra: ['2026-12-17', '2027-01-03', '2027-01-06'], rules: { pas: 1 } };
    old.settings.salaryChanges = [...salaryChangesFrom(old.settings.mission), { from: '2027-05', amount: 1500, manual: true }];
    const s = migrate(old);
    const m = s.settings.mission;
    expect([m.end, m.flexEnd]).toEqual(['2027-02-28', '2027-02-28']);
    expect(m.off).toEqual(['2026-12-12']); // le 2 janvier était retiré parce que la mission finissait
    expect(m.extra).toEqual(['2026-12-17', '2027-01-06']); // le 3 janvier est maintenant prévu
    expect([m.peak, m.rules, m.actual]).toEqual([old.settings.mission.peak, { pas: 1 }, old.settings.mission.actual]);
    expect(s.settings.salaryChanges.find((c) => c.from === '2027-05').amount).toBe(1500);
    expect(s.settings.salaryChanges.find((c) => c.from === '2027-03').amount).toBeGreaterThan(3000);
    expect([s.items, s.expenses, s.paid]).toEqual([old.items, old.expenses, old.paid]);
    expect(migrate(s)).toEqual(s);
  });

  it('encore prolongée au 28 février : 15 nuits dont 3 dimanches, celle du 28 s\'ajoute à la main', () => {
    const old = { ...defaultState(), version: 7 };
    old.settings = { ...old.settings, mission: { ...longer, off: ['2027-02-06'] } };
    old.settings.salaryChanges = salaryChangesFrom(old.settings.mission);
    const s = migrate(old);
    const m = s.settings.mission;
    expect(m.off).toEqual(['2027-02-06']);
    const full = { ...m, off: [] };
    const feb = monthPay(full, '2027-02');
    expect([feb.nights, feb.sundays, feb.sundaysAlone]).toEqual([15, 3, 0]);
    expect(salaryChangesFrom(full).map((c) => c.amount)).toEqual([2097, 2839, 2928, 4345, 0]);
    expect(s.settings.salaryChanges.slice(0, 3)).toEqual(old.settings.salaryChanges.slice(0, 3));
    const with28 = { ...full, extra: ['2027-02-28'] };
    expect([monthPay(with28, '2027-02').nights, monthPay(with28, '2027-02').sundays]).toEqual([16, 4]);
    expect(salaryChangesFrom(with28).map((c) => c.amount)).toEqual([2097, 2839, 2928, 4615, 0]);
    expect(migrate(s)).toEqual(s);
  });

  it('la nuit du 2 janvier retirée à la main redevient travaillée, même si l\'ancienne fin était le 3', () => {
    const old = { ...defaultState(), version: 5 };
    old.settings = { ...old.settings, mission: { ...mission, end: '2027-01-03', off: ['2027-01-02'] } };
    expect(monthPay(migrate(old).settings.mission, '2027-01').nights).toBe(19);
  });

  it('ne touche pas à une autre mission, ni à une mission déjà plus longue', () => {
    const other = { ...defaultState(), version: 5 };
    other.settings = { ...other.settings, mission: { ...mission, start: '2027-03-01', end: '2027-04-01' } };
    expect(migrate(other).settings.mission.end).toBe('2027-04-01');
    const far = { ...mission, end: '2027-03-01' };
    expect(extendMission(far, LAST_NIGHT)).toBe(far);
  });
});
