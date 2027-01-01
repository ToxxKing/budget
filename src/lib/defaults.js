import { dayKeyOf } from './dates';
import { standardMonth } from './engine';
import { extendMission, mergePays, salaryChangesFrom } from './paie';

export const SCHEMA_VERSION = 8;

/**
 * Taux réglementé par défaut du Livret A et du LDDS (en vigueur du 1er août 2026 au 31 janvier 2027).
 * Il est modifiable dans les Réglages (settings.livretRate) ; passé le mois settings.livretRateUntil,
 * l'onglet Épargne rappelle de le mettre à jour. Les taux sont révisés au 1er février et au 1er août.
 */
export const LIVRET_A_RATE = 1.7;
export const LIVRET_A_UNTIL = '2027-01';
export const REGULATED_KINDS = ['livret-a', 'ldds'];

export const CATS = {
  fixe: { label: 'Charges fixes', short: 'Fixes', color: '#8fa8ff' },
  vie: { label: 'Vie courante', short: 'Vie courante', color: '#3ee0a1' },
  shopping: { label: 'Shopping', short: 'Shopping', color: '#ff7ab8' },
  dette: { label: 'Dettes ponctuelles', short: 'Dettes', color: '#ffc24b' },
  projet: { label: 'Projets (achats prévus)', short: 'Projets', color: '#ffe14d' },
  epargne: { label: 'Épargne', short: 'Épargne', color: '#c4a1ff' },
  revenu: { label: 'Revenus annexes', short: 'Revenus', color: '#5ee0ff' },
  autre: { label: 'Hors budget', short: 'Hors budget', color: '#ff8a5c' },
};
export const CAT_ORDER = ['revenu', 'fixe', 'vie', 'shopping', 'dette', 'projet', 'epargne'];
export const SPEND_CATS = ['fixe', 'vie', 'shopping', 'dette', 'projet', 'autre'];

/**
 * Chiffres réels de Mohamed (décembre 2026) : mission d'intérim prolongée jusqu'au 28 février 2027,
 * paie versée vers le 10 du mois suivant, scooter 125 acheté comptant en janvier.
 * settings.salary = paie reçue en décembre ; salaryChanges = paies prévues ensuite (montants prudents).
 */
export const realItems = () => ([
  { id: 'maman', name: 'Participation maman', amount: 200, cat: 'fixe', rec: 'mensuel', day: null },
  { id: 'coiffeur', name: 'Coiffeur', amount: 25, cat: 'fixe', rec: 'mensuel', day: null },
  { id: 'ugc', name: 'UGC Illimité', amount: 20, cat: 'fixe', rec: 'mensuel', day: null },
  { id: 'canal', name: 'Canal+', amount: 16, cat: 'fixe', rec: 'mensuel', day: null },
  { id: 'bouygues', name: 'Bouygues Telecom', amount: 10, cat: 'fixe', rec: 'mensuel', from: '2027-01', day: null },
  { id: 'assurance-scooter', name: 'Assurance scooter', amount: 85, cat: 'fixe', rec: 'mensuel', from: '2027-01', day: null },
  { id: 'essence', name: 'Essence scooter', amount: 40, cat: 'fixe', rec: 'mensuel', from: '2027-01', day: null },
  { id: 'perso', name: 'Dépenses perso', amount: 150, cat: 'vie', rec: 'mensuel', from: '2027-01', rollover: 'save' },
  { id: 'cadeau-salma', name: 'Cadeau Salma', amount: 50, cat: 'shopping', rec: 'ponctuel', month: '2026-12', rollover: 'save' },
  { id: 'hadrien', name: 'Remboursement Hadrien', amount: 300, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
  { id: 'nordine', name: 'Remboursement Nordine', amount: 100, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
  { id: 'klarna', name: 'Klarna', amount: 60, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
  { id: 'cooltra', name: 'Cooltra', amount: 17, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
  { id: 'yego', name: 'Yego', amount: 15, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
  { id: 'scooter', name: 'Scooter : 1er paiement', amount: 2300, cat: 'projet', rec: 'ponctuel', month: '2027-01', note: 'Sur 2 700 € de scooter' },
  { id: 'scooter-2', name: 'Scooter : le reste', amount: 840, cat: 'projet', rec: 'ponctuel', month: '2027-02', note: 'Reste du scooter 400 € + carte grise 140 € + équipement 300 €' },
  { id: 'formation', name: 'Formation 7 h', amount: 300, cat: 'projet', rec: 'ponctuel', month: '2027-01', maybe: true, note: 'Seulement si elle n\'est pas encore payée' },
  { id: 'virement-epargne', name: 'Virement épargne', amount: 500, cat: 'epargne', rec: 'mensuel', from: '2026-12', day: 1 },
  { id: 'site-1', name: 'Site internet — tranche 1', amount: 300, cat: 'revenu', rec: 'ponctuel', month: '2026-12', day: null },
  { id: 'site-2', name: 'Site internet — tranche 2', amount: 300, cat: 'revenu', rec: 'ponctuel', month: '2027-01', day: null },
]);
/** Les paies prévues suivent toujours les nuits de la mission. */
export const withPays = (settings) => (settings.mission ? { ...settings, salaryChanges: salaryChangesFrom(settings.mission) } : settings);

/** Ce qui est déjà payé en décembre 2026 (relevé BoursoBank du 17/12). */
export const realPaid = () => {
  const at = '2026-12-17T06:00:00.000Z';
  return {
    '2026-12:hadrien': { at, amount: 300 },
    '2026-12:maman': { at, amount: 250 },
    '2026-12:coiffeur': { at, amount: 25 },
    '2026-12:ugc': { at, amount: 20 },
    '2026-12:canal': { at, amount: 15.99 },
    // 500 € en liquide + 404 € sur Trade Republic, mis de côté
    '2026-12:virement-epargne': { at, amount: 904 },
  };
};

/** Relevé déjà repris dans realExpenses et realPaid : l'import bancaire ne recompte pas cette période. */
export const REAL_STATEMENT = { from: '2026-12-09', to: '2026-12-17', idPrefix: 'bourso-2612-' };

/** Dépenses du relevé BoursoBank du 9 au 17 décembre 2026 (hors épargne, maman, Hadrien et charges cochées). */
export const realExpenses = () => ([
  ['2026-12-10', 'cadeau-salma', 50, 'Virement Salma'],
  ['2026-12-10', null, 15.12, 'Yego'], ['2026-12-10', null, 12.18, 'Yego'], ['2026-12-10', null, 11.78, 'Yego'],
  ['2026-12-10', null, 25.62, 'Pathé'], ['2026-12-10', null, 8.3, 'Pathé'], ['2026-12-10', null, 20, 'Revolut'],
  ['2026-12-10', null, 20, 'Buffet Dost'], ['2026-12-10', null, 45.45, 'TotalEnergies'], ['2026-12-10', null, 8.4, 'Coca-Cola (2)'],
  ['2026-12-11', null, 24.95, 'Auchan'], ['2026-12-11', null, 11.87, 'Joybuy'],
  ['2026-12-13', null, 5.5, 'Selecta (3)'], ['2026-12-13', null, 5.04, 'Jelo'], ['2026-12-13', null, 4, 'Virement vers moi'],
  ['2026-12-14', null, 7.1, 'Selecta (4)'], ['2026-12-14', null, 5.04, 'Jelo'],
  ['2026-12-15', null, 3.3, 'Selecta (2)'], ['2026-12-15', null, 6.62, 'Jelo'], ['2026-12-15', null, 30, 'Revolut'], ['2026-12-15', null, 7.4, 'Virement vers moi'],
  ['2026-12-16', null, 21.6, 'Anthropic'], ['2026-12-16', null, 4.99, 'Twitch'], ['2026-12-16', null, 29.9, 'Yego'],
  ['2026-12-17', null, 15.14, 'Yego'], ['2026-12-17', null, 21.9, 'NAV Paris'], ['2026-12-17', null, 17.7, 'Pathé Alésia'], ['2026-12-17', null, 9.9, 'SPM Paris'],
].map(([date, itemId, amount, note], i) => ({ id: `${REAL_STATEMENT.idPrefix}${i}`, itemId, amount, note, date })));

/**
 * Fin du contrat, prolongé deux fois fin décembre 2026 (2 janvier, puis 14 février, puis 28 février).
 * La nuit du 28 finit en mars : tant qu'elle n'est pas confirmée, la dernière nuit comptée est celle du 27. Elle s'ajoute dans « Ma paie ».
 */
export const CONTRACT_END = '2027-02-28';
export const LAST_NIGHT = '2027-02-27';

export const realMission = () => ({
  start: '2026-11-09', end: '2027-02-28', flexEnd: CONTRACT_END, days: [5, 6, 0, 1], off: [], extra: [],
  actual: { '2026-11': { brut: 2667.14, net: 2096.6, nights: 14, sundays: 3 } },
  peak: { brut: 500, payKey: '2027-01', count: false },
  rules: {},
});

export const realSettings = () => withPays({
  salary: 2100, payDay: 10, startMonth: '2026-12',
  // Mission d'intérim : nuits du vendredi au lundi, 25 décembre et 1er janvier compris (écran « Ma paie »).
  // Les paies prévues sont calculées à partir des nuits. Prime PEAK : à confirmer, pas comptée par défaut.
  mission: realMission(),
});

export const defaultState = () => ({
  version: SCHEMA_VERSION,
  settings: { ...realSettings(), remindDays: 7, firstName: 'Mohamed', livretRate: LIVRET_A_RATE, livretRateUntil: LIVRET_A_UNTIL },
  accounts: [{ id: 'epargne', name: 'Épargne', kind: 'epargne', balance: 0, rate: 0, share: 100 }],
  items: realItems(),
  expenses: realExpenses(),
  paid: realPaid(),
  months: {},
  pots: [],
  scenarios: [],
  favorites: [],
  importRules: {},
  imported: [],
  meta: { updatedAt: null, lastBackupAt: null, installHintDismissed: false, celebrated: [] },
});

/** Accepte une sauvegarde v1 (artifact claude.ai) ou v2 et renvoie un état v2 complet. */
export function migrate(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.items) || !input.settings) {
    throw new Error('invalid');
  }
  const base = defaultState();
  const s = JSON.parse(JSON.stringify(input));

  if (!s.version || s.version < 2) {
    const startSavings = Number(s.settings.startSavings ?? 0);
    s.accounts = [{ id: 'epargne', name: 'Épargne', kind: 'epargne', balance: startSavings, rate: 0, share: 100 }];
    delete s.settings.startSavings;
    s.items = s.items.map((it) => ({
      ...it,
      day: it.day ?? null,
      ...(it.cat === 'vie' || it.cat === 'shopping' ? { rollover: it.rollover || 'save' } : {}),
    }));
    s.expenses = (s.expenses || []).map((e) => ({
      id: e.id,
      itemId: e.itemId ?? e.envId ?? null,
      amount: Number(e.amount) || 0,
      note: e.note || '',
      date: e.date && e.date.length > 10 ? dayKeyOf(new Date(e.date)) : e.date,
    }));
    const paid = {};
    for (const [k, v] of Object.entries(s.paid || {})) {
      const id = k.split(':')[1];
      const it = s.items.find((x) => x.id === id);
      paid[k] = { at: typeof v === 'string' ? v : new Date().toISOString(), amount: it ? it.amount : 0 };
    }
    s.paid = paid;
    s.pots = (s.pots || []).map((p) => ({ deadline: null, initial: 0, ...p }));
    s.months = {};
    s.version = 2;
  }

  if (s.version < 3) {
    // L'épargne devient une ligne du budget : 75 % du surplus du mois type, arrondi aux 50 € inférieurs.
    if (!s.items.some((i) => i.cat === 'epargne')) {
      const probe = { ...base, ...s, settings: { ...base.settings, salaryChanges: [], mission: null, ...s.settings }, months: s.months || {} };
      const surplus = standardMonth(probe).saved;
      const amount = Math.max(0, Math.floor((surplus * 0.75) / 50) * 50);
      const from = s.settings.startMonth && s.settings.startMonth >= '2026-12' ? s.settings.startMonth : '2026-12';
      s.items.push({ id: 'virement-epargne', name: 'Virement épargne', amount, cat: 'epargne', rec: 'mensuel', from, day: 1 });
    }
    s.settings.salaryChanges = s.settings.salaryChanges || [];
    s.scenarios = s.scenarios || [];
    s.version = 3;
  }

  if (s.version < 4) {
    // Novembre 2026 est oublié : première paie en décembre. Le suivi démarre en décembre,
    // tout ce qui était prévu en novembre (dettes, régularisations, revenus ponctuels) passe en décembre.
    const noClosed = !s.months || Object.keys(s.months).length === 0;
    if (s.settings.startMonth === '2026-11' && noClosed) {
      s.settings.startMonth = '2026-12';
      s.items = s.items.map((i) => (i.rec === 'ponctuel' && i.month === '2026-11' ? { ...i, month: '2026-12' } : i));
      s.paid = Object.fromEntries(Object.entries(s.paid || {}).filter(([k]) => !k.startsWith('2026-11:')));
    }
    s.version = 4;
  }

  if (s.version < 5) {
    // v4.4 : la nuit du 25 décembre est travaillée (règle des jours fériés), la prime Q4 devient
    // la prime PEAK de la mission (500 € brut, janvier ou février), réglages de paie modifiables.
    const m = s.settings.mission;
    if (m) {
      s.settings.mission = { ...m, off: (m.off || []).filter((d) => d !== '2026-12-25'), peak: m.peak || { brut: 500, payKey: '2027-01', count: false }, rules: m.rules || {} };
      s.settings.salaryChanges = salaryChangesFrom(s.settings.mission);
      s.items = (s.items || []).filter((i) => i.id !== 'prime-q4');
    }
    s.version = 5;
  }

  if (s.version < 6) {
    // v4.22 : la mission est prolongée. La paie de février devient une paie classique, le solde de tout compte passe en mars.
    const m = s.settings.mission;
    if (m && m.start < '2027-01-01') {
      // La nuit du 2 janvier a pu être retirée à la main : elle est de nouveau travaillée.
      s.settings.mission = extendMission(m, '2027-02-14', '2027-01-02');
      s.settings.salaryChanges = mergePays(s.settings.salaryChanges, s.settings.mission);
    }
    s.version = 6;
  }

  if (s.version < 7) {
    // v4.23 : l'argent du compte sert à vivre jusqu'à la paie de janvier, il ne compte plus dans ce qui reste en fin de mois.
    s.settings.liveUntil = s.settings.liveUntil || '2027-01-10';
    s.version = 7;
  }

  if (s.version < 8) {
    // v4.25 : la mission est encore prolongée, jusqu'au 28 février. Le solde de tout compte reste en mars, avec plus de nuits.
    const m = s.settings.mission;
    if (m && m.start < '2027-01-01') {
      s.settings.mission = extendMission(m, LAST_NIGHT, m.end, CONTRACT_END);
      s.settings.salaryChanges = mergePays(s.settings.salaryChanges, s.settings.mission);
    }
    s.version = SCHEMA_VERSION;
  }

  return {
    ...base,
    ...s,
    settings: { ...base.settings, ...s.settings },
    scenarios: s.scenarios || [],
    favorites: s.favorites || [],
    accounts: s.accounts?.length ? s.accounts : base.accounts,
    meta: { ...base.meta, ...(s.meta || {}) },
    months: s.months || {},
    paid: s.paid || {},
    expenses: s.expenses || [],
    pots: s.pots || [],
    importRules: s.importRules || {},
    imported: s.imported || [],
  };
}
