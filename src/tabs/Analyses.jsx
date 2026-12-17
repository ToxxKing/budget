import { useState } from 'react';
import { TrendingDown, TrendingUp, Landmark } from 'lucide-react';
import { useApp } from '../lib/store';
import { CATS, SPEND_CATS } from '../lib/defaults';
import { eur } from '../lib/format';
import { addMonths, monthLabel, monthRange, monthShort, monthDiff, todayKey } from '../lib/dates';
import { actualMonth, expensesOf, planMonth } from '../lib/engine';
import { PageTitle, SectionTitle, MonthSelect, Bar } from '../components/ui';
import { Donut, CompareBars } from '../components/charts';

/** Dépenses réelles d'un mois par catégorie : la clôture si le mois est clos, sinon le réel saisi. */
function spentByCat(state, key) {
  const snap = state.months[key];
  return snap?.byCat ? { ...snap.byCat } : actualMonth(state, key).byCat;
}

/** Barres verticales : dépensé vs revenus sur les derniers mois. */
function TrendBars({ rows }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.spent, r.income]));
  return (
    <div className="flex items-end gap-2 h-[150px]">
      {rows.map((r) => (
        <div key={r.key} className="flex-1 flex flex-col items-center gap-1 min-w-0">
          <div className="num text-[10px] text-muted">{eur(r.spent, 0)}</div>
          <div className="relative w-full flex-1 flex items-end justify-center gap-0.5">
            <div className="w-[38%] rounded-t-md bg-accent/25" style={{ height: `${(r.income / max) * 100}%` }} title={`Revenus ${eur(r.income)}`} />
            <div className="w-[38%] rounded-t-md" style={{ height: `${(r.spent / max) * 100}%`, background: r.spent > r.income ? 'var(--bad)' : 'var(--accent)' }} title={`Dépensé ${eur(r.spent)}`} />
          </div>
          <div className={`text-[11px] ${r.current ? 'text-fg font-semibold' : 'text-faint'}`}>{monthShort(r.key)}</div>
        </div>
      ))}
    </div>
  );
}

export default function Analyses() {
  const { state, go, openSheet } = useApp();
  const tKey = todayKey();
  const start = state.settings.startMonth;
  const last = tKey < start ? start : tKey;
  const months = monthRange(start, monthDiff(start, last) + 1);
  const [key, setKey] = useState(last);

  const byCat = spentByCat(state, key);
  const total = SPEND_CATS.reduce((a, c) => a + (byCat[c] || 0), 0);
  const donut = SPEND_CATS.filter((c) => byCat[c] > 0).map((c) => ({ key: c, label: CATS[c].short, value: byCat[c], color: CATS[c].color }));

  const plan = planMonth(state, key);
  const compare = SPEND_CATS.filter((c) => (plan.byCat[c] || 0) > 0 || (byCat[c] || 0) > 0)
    .map((c) => ({ key: c, label: CATS[c].label, color: CATS[c].color, planned: plan.byCat[c] || 0, actual: byCat[c] || 0 }));

  // Comparaison avec le mois d'avant
  const prevKey = addMonths(key, -1);
  const hasPrev = prevKey >= start;
  const prevTotal = hasPrev ? SPEND_CATS.reduce((a, c) => a + (spentByCat(state, prevKey)[c] || 0), 0) : null;
  const delta = prevTotal != null ? total - prevTotal : null;

  // 6 derniers mois
  const trend = monthRange(addMonths(last, -5), 6).filter((k) => k >= start).map((k) => {
    const snap = state.months[k];
    const b = spentByCat(state, k);
    return { key: k, spent: SPEND_CATS.reduce((a, c) => a + (b[c] || 0), 0), income: snap ? snap.income : planMonth(state, k).income, current: k === key };
  });

  // Enveloppes du mois
  const envelopes = plan.envelopes.map((e) => ({ ...e, spent: expensesOf(state, key, e.item.id).reduce((a, x) => a + x.amount, 0) }));

  // Plus grosses dépenses du mois, regroupées par libellé
  const groups = new Map();
  for (const e of expensesOf(state, key)) {
    const label = (e.note || state.items.find((i) => i.id === e.itemId)?.name || 'Hors budget').trim();
    const k = label.toLowerCase();
    const g = groups.get(k) || { label, amount: 0, n: 0, cat: state.items.find((i) => i.id === e.itemId)?.cat || 'autre' };
    g.amount += e.amount; g.n += 1;
    groups.set(k, g);
  }
  const top = [...groups.values()].sort((a, b) => b.amount - a.amount).slice(0, 6);

  return (
    <div>
      <PageTitle eyebrow="Où part ton argent" title="Analyses" right={
        <button onClick={() => go('home')} className="press h-11 px-4 rounded-full bg-card border border-line text-[15px] font-semibold text-accent">Terminé</button>
      } />

      <div className="mb-4">
        <MonthSelect id="an-month" value={key} onChange={setKey} months={[...months].reverse()} labelFn={monthLabel} />
      </div>

      <section className="card p-4 mb-5">
        <div className="flex items-baseline justify-between mb-1">
          <span className="text-[13px] text-muted font-medium">Dépensé en {monthLabel(key).toLowerCase()}{state.months[key] ? ' (clôturé)' : ''}</span>
          {delta != null && Math.abs(delta) >= 1 && (
            <span className={`flex items-center gap-1 text-[13px] font-semibold num ${delta > 0 ? 'text-bad' : 'text-good'}`}>
              {delta > 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}{delta > 0 ? '+' : '−'}{eur(Math.abs(delta), 0)} vs {monthShort(prevKey)}
            </span>
          )}
        </div>
        {total > 0 ? <Donut key={key} data={donut} total={total} /> : (
          <div className="py-6 text-center text-[14px] text-muted">
            Aucune dépense ce mois-ci pour l'instant.
            <button onClick={() => openSheet('bank')} className="mt-3 mx-auto flex items-center gap-2 text-accent font-medium"><Landmark size={16} /> Importer un relevé bancaire</button>
          </div>
        )}
      </section>

      {compare.length > 0 && (
        <>
          <SectionTitle right="réel / prévu">Prévu vs réel</SectionTitle>
          <section className="card p-4 mb-5"><CompareBars rows={compare} /></section>
        </>
      )}

      {envelopes.length > 0 && (
        <>
          <SectionTitle>Enveloppes</SectionTitle>
          <section className="card p-4 mb-5 space-y-3.5">
            {envelopes.map((e) => (
              <div key={e.item.id}>
                <div className="flex items-baseline justify-between text-[14px] mb-1.5 gap-2">
                  <span className="truncate">{e.item.name}</span>
                  <span className="num whitespace-nowrap"><span className={`font-semibold ${e.spent > e.budget ? 'text-bad' : ''}`}>{eur(e.spent, 0)}</span><span className="text-faint"> / {eur(e.budget, 0)}</span></span>
                </div>
                <Bar value={e.spent} max={e.budget} color={CATS[e.item.cat].color} />
              </div>
            ))}
          </section>
        </>
      )}

      {top.length > 0 && (
        <>
          <SectionTitle>Plus grosses dépenses</SectionTitle>
          <section className="card divide-y divide-line mb-5">
            {top.map((g) => (
              <div key={g.label} className="flex items-center gap-3 px-4 py-3">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: CATS[g.cat]?.color || CATS.autre.color }} />
                <div className="flex-1 min-w-0"><div className="text-[14px] truncate">{g.label}</div>{g.n > 1 && <div className="text-[12px] text-faint">{g.n} fois</div>}</div>
                <div className="num text-[15px] font-semibold">{eur(g.amount)}</div>
              </div>
            ))}
          </section>
        </>
      )}

      {trend.length > 1 && (
        <>
          <SectionTitle right="revenus · dépensé">Mois après mois</SectionTitle>
          <section className="card p-4 mb-5"><TrendBars rows={trend} /></section>
        </>
      )}
    </div>
  );
}
