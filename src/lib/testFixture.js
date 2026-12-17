// Jeu de données d'exemple (ancienne version par défaut) : sert de base stable aux tests.
import { LIVRET_A_RATE, LIVRET_A_UNTIL, SCHEMA_VERSION } from './defaults';

export const legacyState = () => ({
  version: SCHEMA_VERSION,
  settings: { salary: 2000, startMonth: '2026-12', remindDays: 7, firstName: 'Mohamed', salaryChanges: [], livretRate: LIVRET_A_RATE, livretRateUntil: LIVRET_A_UNTIL },
  accounts: [{ id: 'epargne', name: 'Épargne', kind: 'epargne', balance: 900, rate: 0, share: 100 }],
  items: [
    { id: 'maman', name: 'Participation maman', amount: 200, cat: 'fixe', rec: 'mensuel', day: null },
    { id: 'ugc', name: 'UGC Illimité', amount: 25, cat: 'fixe', rec: 'mensuel', day: null },
    { id: 'canal', name: 'Canal+', amount: 16, cat: 'fixe', rec: 'mensuel', day: null },
    { id: 'bouygues', name: 'Bouygues Telecom', amount: 10, cat: 'fixe', rec: 'mensuel', day: null },
    { id: 'coiffeur', name: 'Coiffeur', amount: 25, cat: 'fixe', rec: 'mensuel', day: null },
    { id: 'sorties', name: 'Sorties & Restaurants', amount: 150, cat: 'vie', rec: 'mensuel', rollover: 'save' },
    { id: 'courses', name: 'Courses & Repas extérieurs', amount: 100, cat: 'vie', rec: 'mensuel', rollover: 'save' },
    { id: 'shopping', name: 'Shopping & Vêtements', amount: 130, cat: 'shopping', rec: 'mensuel', rollover: 'save' },
    { id: 'hadrien', name: 'Remboursement Hadrien', amount: 300, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
    { id: 'nordine', name: 'Remboursement Nordine', amount: 100, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
    { id: 'klarna', name: 'Klarna', amount: 60, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
    { id: 'ugc-retard', name: 'Régularisation retard UGC', amount: 25, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
    { id: 'canal-retard', name: 'Régularisation retard Canal+', amount: 16, cat: 'dette', rec: 'ponctuel', month: '2026-12', day: null },
    { id: 'virement-epargne', name: 'Virement épargne', amount: 1000, cat: 'epargne', rec: 'mensuel', from: '2026-12', day: 1 },
    { id: 'site-1', name: 'Site internet — tranche 1', amount: 300, cat: 'revenu', rec: 'ponctuel', month: '2026-12', day: null },
    { id: 'site-2', name: 'Site internet — tranche 2', amount: 300, cat: 'revenu', rec: 'ponctuel', month: '2027-01', day: null },
  ],
  expenses: [],
  paid: {},
  months: {},
  pots: [
    { id: 'matelas', name: 'Matelas de sécurité', pct: 40, target: 3000, deadline: null, initial: 0 },
    { id: 'voyage', name: 'Voyage', pct: 30, target: 1500, deadline: null, initial: 0 },
    { id: 'voiture', name: 'Voiture', pct: 20, target: 6000, deadline: null, initial: 0 },
  ],
  scenarios: [],
  favorites: [],
  importRules: {},
  imported: [],
  meta: { updatedAt: null, lastBackupAt: null, installHintDismissed: false, celebrated: [] },
});

