import { useEffect, useState } from 'react';
import { ChevronDown, Plus, Minus, Check, X } from 'lucide-react';
import { useApp } from '../lib/store';
import { CATS, CAT_ORDER } from '../lib/defaults';
import { CAT_ICONS } from '../components/icons';
import { eur, parseAmount, toInput } from '../lib/format';
import { clampKey, monthLabel, monthShort, todayKey, addMonths } from '../lib/dates';
import { amountAt, expensesOf, firstOpenMonth, isEnvelope, itemApplies, paidKey, planMonth, salaryAt } from '../lib/engine';
import { Bar, CatIcon, SwipeRow } from '../components/ui';
import { AnimatedNumber } from '../components/motion';

/** Montant modifiable sur place : − / champ / +. Le changement est enregistré tout de suite. */
function AmountEditor({ value, onChange, label }) {
  const [txt, setTxt] = useState(toInput(value));
  useEffect(() => setTxt(toInput(value)), [value]);
  const step = value >= 200 ? 10 : 5;
  const commit = () => { const v = parseAmount(txt); if (v !== value) onChange(v); else setTxt(toInput(value)); };
  return (
    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="stepper" onClick={() => onChange(Math.max(0, Math.round((value - step) / step) * step))} aria-label={`Baisser ${label}`}><Minus size={16} /></button>
      <input value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        inputMode="decimal" className="amount-input" aria-label={`Montant ${label}`} onFocus={(e) => e.target.select()} />
      <button type="button" className="stepper" onClick={() => onChange(Math.round((value + step) / step) * step)} aria-label={`Augmenter ${label}`}><Plus size={16} /></button>
    </div>
  );
}

function subtitle(it, key) {
  const parts = [];
  if (amountAt(it, key) !== it.amount) parts.push(`${eur(amountAt(it, key))} en ${monthShort(key)}`);
  if (it.rec === 'ponctuel') parts.push(monthLabel(it.month));
  else {
    parts.push('Chaque mois');
    if (it.from) parts.push(`dès ${monthShort(it.from)}`);
    if (it.until) parts.push(`jusqu'à ${monthShort(it.until)}`);
  }
  if (it.maybe) parts.push('à vérifier, pas compté');
  if (isEnvelope(it)) parts.push(it.rollover === 'next' ? 'reste reporté' : 'reste épargné');
  else if (it.day) parts.push(`le ${it.day}`);
  return parts.join(' · ');
}

export default function Budget() {
  const { state, update, updateUndoable, notify, openSheet } = useApp();
  const [open, setOpen] = useState({ revenu: true, fixe: true, vie: true, shopping: true, dette: false, epargne: true });
  const [flash, setFlash] = useState(0);
  const key = clampKey(todayKey(), firstOpenMonth(state), addMonths(state.settings.startMonth, 36));
  const plan = planMonth(state, key);
  const salary = salaryAt(state, key);

  const setAmount = (it, v) => { update((s) => ({ ...s, items: s.items.map((x) => (x.id === it.id ? { ...x, amount: v } : x)) })); setFlash((f) => f + 1); };
  const setSalary = (v) => { update((s) => ({ ...s, settings: { ...s.settings, salary: v } })); setFlash((f) => f + 1); notify('Salaire mis à jour', 'good'); };
  const del = (it) => updateUndoable((s) => ({ ...s, items: s.items.filter((x) => x.id !== it.id) }), `${it.name} supprimé`);

  // Cascade : ce que devient le salaire ce mois-ci
  const steps = [
    { k: 'income', label: 'Revenus', v: plan.income, color: CATS.revenu.color, sign: '' },
    { k: 'fixe', label: 'Charges fixes', v: plan.byCat.fixe, color: CATS.fixe.color, sign: '−' },
    { k: 'vie', label: 'Vie courante', v: plan.byCat.vie, color: CATS.vie.color, sign: '−' },
    { k: 'shopping', label: 'Shopping', v: plan.byCat.shopping, color: CATS.shopping.color, sign: '−' },
    { k: 'dette', label: 'Dettes du mois', v: plan.byCat.dette, color: CATS.dette.color, sign: '−' },
    { k: 'projet', label: 'Projets', v: plan.byCat.projet, color: CATS.projet.color, sign: '−' },
    { k: 'epargne', label: 'Épargne', v: plan.savingsLine, color: CATS.epargne.color, sign: '−' },
  ].filter((x) => x.k === 'income' || x.v > 0);
  const max = Math.max(plan.income, 1);

  return (
    <div>
      <header className="mb-4 flex items-end justify-between gap-3 pt-2">
        <div className="min-w-0"><div className="label mb-1">{monthLabel(key)}</div><h1 className="text-[32px] leading-[1.05] font-extrabold tracking-tight">Budget</h1></div>
        <button onClick={() => openSheet('item', {})} className="press tap h-11 px-4 rounded-full bg-accent text-accent-ink font-semibold text-[15px] flex items-center gap-1.5"><Plus size={18} strokeWidth={2.6} /> Ligne</button>
      </header>

      {/* Cascade */}
      <section className="applecard p-5 mb-5">
        <div className="text-[13px] text-muted font-medium mb-3">Où va ton argent en {monthLabel(key).toLowerCase()}</div>
        <div className="space-y-2">
          {steps.map((x) => (
            <div key={x.k} className="grid grid-cols-[96px_1fr_auto] items-center gap-2 text-[13px]">
              <span className="text-muted truncate">{x.label}</span>
              <div className="h-2 rounded-full bg-black/30 overflow-hidden"><div className="bar-fill h-full rounded-full" style={{ width: `${(x.v / max) * 100}%`, background: x.color }} /></div>
              <span className="num font-semibold w-[72px] text-right">{x.sign}{eur(x.v, 0)}</span>
            </div>
          ))}
        </div>
        <div key={flash} className={`mt-4 pt-3 border-t border-white/10 flex items-end justify-between rounded-lg ${flash ? 'flash' : ''}`}>
          <div><div className="text-[13px] text-muted">Reste libre</div><div className="text-[12px] text-faint">pour l'imprévu, sinon il part en épargne</div></div>
          <AnimatedNumber value={plan.free} format={(v) => eur(v, 0)} duration={450} className={`num text-[32px] font-extrabold leading-none ${plan.free < 0 ? 'text-bad' : 'text-good'}`} />
        </div>
        {plan.free < 0 && <div className="mt-2 text-[13px] text-bad">Ton budget dépasse tes revenus de {eur(-plan.free, 0)} : baisse une ligne ou le virement épargne.</div>}
      </section>

      <div className="space-y-3">
        {CAT_ORDER.map((c) => {
          const items = state.items.filter((i) => i.cat === c);
          const active = items.filter((i) => itemApplies(i, key));
          const total = active.reduce((a, i) => a + amountAt(i, key), 0) + (c === 'revenu' ? salary : 0);
          const on = open[c];
          return (
            <section key={c} className="card overflow-hidden">
              <button onClick={() => setOpen({ ...open, [c]: !on })} className="w-full min-h-[64px] flex items-center gap-3 px-4" aria-expanded={on}>
                <CatIcon icon={CAT_ICONS[c] || CAT_ICONS.fixe} color={CATS[c].color} size={36} />
                <div className="flex-1 text-left"><div className="text-[16px] font-semibold">{c === 'revenu' ? 'Revenus' : CATS[c].label}</div><div className="text-[12px] text-faint">{c === 'revenu' ? 'Salaire et revenus annexes' : `${items.length} ligne${items.length > 1 ? 's' : ''}`}</div></div>
                <AnimatedNumber value={total} format={(v) => `${c === 'revenu' ? '+' : ''}${eur(v, 0)}`} duration={400} className={`num font-bold ${c === 'revenu' ? 'text-good' : ''}`} />
                <ChevronDown size={18} className={`text-faint transition ${on ? 'rotate-180' : ''}`} />
              </button>
              {on && (
                <div className="border-t border-line divide-y divide-line">
                  {c === 'revenu' && (
                    <div className="flex items-center gap-2 px-4 min-h-[60px]">
                      <div className="min-w-0 flex-1"><div className="text-[15px]">Paie de {monthLabel(state.settings.startMonth).toLowerCase()}</div>
                        <div className="text-[12px] text-faint truncate">{(state.settings.salaryChanges || []).length ? state.settings.salaryChanges.map((ch) => `${eur(ch.amount)} dès ${monthShort(ch.from)}`).join(' · ') : 'Chaque mois'}</div>
                      </div>
                      <AmountEditor value={state.settings.salary} onChange={setSalary} label="salaire" />
                    </div>
                  )}
                  {c === 'revenu' && (state.settings.salaryChanges || []).map((ch) => (
                    <div key={ch.from} className="flex items-center gap-2 px-4 min-h-[48px] text-[13px]">
                      <span className="flex-1 text-muted">Paie prévue dès {monthLabel(ch.from).toLowerCase()}</span>
                      <AmountEditor value={ch.amount} onChange={(v) => update((s) => ({ ...s, settings: { ...s.settings, salaryChanges: s.settings.salaryChanges.map((x) => (x.from === ch.from ? { ...x, amount: v } : x)) } }))} label={`paie de ${monthLabel(ch.from).toLowerCase()}`} />
                      <button onClick={() => updateUndoable((s) => ({ ...s, settings: { ...s.settings, salaryChanges: s.settings.salaryChanges.filter((x) => x.from !== ch.from) } }), 'Changement de salaire supprimé')} className="tap grid place-items-center text-faint" aria-label="Supprimer ce changement"><X size={16} /></button>
                    </div>
                  ))}
                  {items.map((it) => {
                    const env = isEnvelope(it);
                    const applies = itemApplies(it, key);
                    const spent = env ? expensesOf(state, key, it.id).reduce((a, e) => a + e.amount, 0) : 0;
                    const budget = env ? plan.envelopes.find((e) => e.item.id === it.id)?.budget ?? it.amount : 0;
                    const paid = !env && applies && state.paid[paidKey(key, it.id)];
                    return (
                      <SwipeRow key={it.id} onTap={() => openSheet('item', it)} onDelete={() => del(it)}>
                        <div className={`px-4 py-2.5 ${applies ? '' : 'opacity-50'}`}>
                          <div className="flex items-center gap-2 min-h-[44px]">
                            <div className="min-w-0 flex-1">
                              <div className="text-[15px] truncate flex items-center gap-1.5">{it.name}{paid && <Check size={14} strokeWidth={3} className="text-good shrink-0" aria-label="payé ce mois" />}</div>
                              <div className="text-[12px] text-faint truncate">{subtitle(it, key)}</div>
                            </div>
                            <AmountEditor value={it.amount} onChange={(v) => setAmount(it, v)} label={it.name} />
                          </div>
                          {env && applies && (
                            <div className="mt-1.5">
                              <Bar value={spent} max={budget} color={CATS[it.cat].color} height={6} />
                              <div className="num mt-1 text-[11px] text-faint flex justify-between"><span>{eur(spent, 0)} dépensés ce mois</span><span className={spent > budget ? 'text-bad' : ''}>{spent > budget ? `${eur(spent - budget, 0)} de trop` : `reste ${eur(budget - spent, 0)}`}</span></div>
                            </div>
                          )}
                        </div>
                      </SwipeRow>
                    );
                  })}
                  {c === 'epargne' && items.length === 0 && <div className="px-4 py-3 text-[14px] text-muted">Ajoute un virement mensuel pour te payer en premier.</div>}
                  <button onClick={() => openSheet('item', { cat: c, rec: c === 'dette' || c === 'projet' ? 'ponctuel' : 'mensuel' })} className="w-full min-h-[48px] flex items-center gap-2 px-4 text-[15px] text-accent"><Plus size={18} /> Ajouter</button>
                </div>
              )}
            </section>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] text-faint px-1">Utilise − et + ou tape directement un montant. Touche le nom d'une ligne pour plus d'options, glisse-la vers la gauche pour la supprimer.</p>
    </div>
  );
}
