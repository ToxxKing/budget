import { describe, it, expect, vi, afterEach } from 'vitest';
import { defaultState } from './defaults';
import { applyTool, impactOf, buildContext, runAssistant, geminiTools, plain } from './assistant';
import { planMonth } from './engine';

const now = new Date(2026, 11, 3); // 3 décembre 2026
const base = () => defaultState();

describe('outils de l\'assistant', () => {
  it('achat en 4 fois : mensualités qui retombent sur le total, mois consécutifs', () => {
    const r = applyTool(base(), 'add_installment_purchase', { name: 'Téléphone', total: 600.01, installments: 4, first_month: '2027-01', certainty: 'probable' }, now);
    const lines = r.state.items.filter((i) => i.name.startsWith('Téléphone'));
    expect(lines.map((l) => l.month)).toEqual(['2027-01', '2027-02', '2027-03', '2027-04']);
    expect(Math.round(lines.reduce((a, l) => a + l.amount, 0) * 100) / 100).toBe(600.01);
    expect(lines.every((l) => l.certainty === 'probable')).toBe(true);
  });
  it('un mois passé est ramené au premier mois ouvert', () => {
    const r = applyTool(base(), 'add_line', { kind: 'expense', name: 'Dentiste', amount: 150, certainty: 'certain', recurrence: 'once', month: '2026-03' }, now);
    expect(r.state.items.at(-1).month).toBe('2026-12');
  });
  it('dépense possible : le budget ne bouge pas, le pire cas oui', () => {
    const s = base();
    const r = applyTool(s, 'add_line', { kind: 'expense', name: 'Dentiste', amount: 150, certainty: 'possible', recurrence: 'once', month: '2027-01' }, now);
    const a = planMonth(s, '2027-01');
    const b = planMonth(r.state, '2027-01');
    expect(b.free).toBe(a.free);
    expect(b.freeWorst).toBe(a.free - 150);
    expect(r.state.items.at(-1).certainty).toBe('possible');
  });
  it('passer une ligne de possible à certain la fait compter, et retire le champ', () => {
    const s = applyTool(base(), 'add_line', { kind: 'expense', name: 'Dentiste', amount: 150, certainty: 'possible', recurrence: 'once', month: '2027-01' }, now).state;
    const id = s.items.at(-1).id;
    const r = applyTool(s, 'update_line', { id, certainty: 'certain' }, now);
    expect('certainty' in r.state.items.at(-1)).toBe(false);
    expect(planMonth(r.state, '2027-01').expenses).toBe(planMonth(s, '2027-01').expenses + 150);
  });
  it('erreurs : montant invalide, id inconnu', () => {
    expect(applyTool(base(), 'add_line', { kind: 'expense', name: 'X', amount: -5, certainty: 'certain', recurrence: 'once' }, now).error).toMatch(/Montant/);
    expect(applyTool(base(), 'remove_line', { id: 'nope' }, now).error).toMatch(/id/);
    expect(applyTool(base(), 'inconnu', {}, now).error).toMatch(/inconnu/);
  });
  it('retrait sur épargne et impact chiffré', () => {
    const s = base();
    const r = applyTool(s, 'withdraw_from_savings', { name: 'Vélo', amount: 400, month: '2026-12' }, now);
    expect(r.state.withdrawals).toHaveLength(1);
    const imp = impactOf(s, r.state, r.months);
    expect(imp.capital_fin_2027_apres).toBeLessThan(imp.capital_fin_2027_avant);
  });
  it('le contexte liste les lignes avec leur certitude', () => {
    const ctx = buildContext(base(), now);
    expect(ctx.mois_courant).toBe('2026-12');
    expect(ctx.lignes.every((l) => l.certitude === 'certain')).toBe(true);
  });
});

describe('client Gemini (faux fetch)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (parts) => ({ ok: true, json: async () => ({ candidates: [{ content: { role: 'model', parts } }] }) });
  const fail = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });

  it('outils au format functionDeclarations', () => {
    const decl = geminiTools()[0].functionDeclarations;
    expect(decl.map((d) => d.name)).toContain('add_installment_purchase');
    expect(decl.every((d) => d.parameters.type === 'object' && !('input_schema' in d))).toBe(true);
  });
  it('appel d\'outil puis réponse : signature renvoyée, état modifié', async () => {
    const calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return calls.length === 1
        ? reply([{ functionCall: { name: 'add_line', args: { kind: 'expense', name: 'Dentiste', amount: 150, certainty: 'possible', recurrence: 'once', month: '2027-01' } }, thoughtSignature: 'SIG' }])
        : reply([{ text: '**Ajouté** : ça ne bouge pas ton budget.' }]);
    }));
    const r = await runAssistant({ apiKey: 'KEY', model: 'gemini-test', history: [{ role: 'user', text: 'salut' }, { role: 'assistant', text: 'coucou' }], userText: 'dentiste en janvier ?', state: base(), now });
    expect(r.changed).toBe(true);
    expect(r.text).toBe('Ajouté : ça ne bouge pas ton budget.');
    expect(calls[0].url).toContain('/gemini-test:generateContent');
    expect(calls[0].init.headers['x-goog-api-key']).toBe('KEY');
    expect(calls[0].body.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    const c2 = calls[1].body.contents;
    expect(c2.at(-2).parts[0].thoughtSignature).toBe('SIG');
    expect(c2.at(-1).parts[0].functionResponse.name).toBe('add_line');
    expect(c2.at(-1).parts[0].functionResponse.response.ok).toBe(true);
    expect(r.state.items.at(-1).certainty).toBe('possible');
  });
  it('un outil en erreur renvoie l\'erreur au modèle sans modifier le budget', async () => {
    let n = 0;
    const seen = [];
    vi.stubGlobal('fetch', vi.fn(async (u, init) => { seen.push(JSON.parse(init.body)); return ++n === 1 ? reply([{ functionCall: { name: 'remove_line', args: { id: 'nope' } } }]) : reply([{ text: 'Je ne trouve pas cette ligne.' }]); }));
    const r = await runAssistant({ apiKey: 'k', history: [], userText: 'x', state: base(), now });
    expect(r.changed).toBe(false);
    expect(seen[1].contents.at(-1).parts[0].functionResponse.response.error).toMatch(/id/);
  });
  it('erreurs HTTP traduites', async () => {
    const run = () => runAssistant({ apiKey: 'k', history: [], userText: 'x', state: base(), now });
    vi.stubGlobal('fetch', vi.fn(async () => fail(400, 'API key not valid. Please pass a valid API key.')));
    await expect(run()).rejects.toMatchObject({ code: 'auth' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'unauthenticated', status: 'UNAUTHENTICATED', details: [{ reason: 'ACCESS_TOKEN_TYPE_UNSUPPORTED' }] } }) })));
    await expect(run()).rejects.toMatchObject({ code: 'auth-format' });
    vi.stubGlobal('fetch', vi.fn(async () => fail(429, 'quota')));
    await expect(run()).rejects.toMatchObject({ code: 'rate' });
    vi.stubGlobal('fetch', vi.fn(async () => fail(404, 'models/x is not found')));
    await expect(run()).rejects.toMatchObject({ code: 'model' });
  });
  it('markdown retiré de la réponse', () => {
    expect(plain('**Gras** et\n* point un\n- point deux')).toBe('Gras et\n• point un\n• point deux');
  });
});
