import { Plus } from 'lucide-react';
import { useApp } from '../lib/store';
import { eur } from '../lib/format';
import { monthLabel, monthName, addMonths } from '../lib/dates';
import { currentKey, planMonth, projectsView } from '../lib/engine';
import { ProjectRing } from './Home';

const COLORS = ['#e0b400', '#e04fa0', '#14b8a6', '#8fa8ff', '#ff8a5c'];

export default function Projets() {
  const { state, openSheet } = useApp();
  const now = new Date();
  const cur = currentKey(state, now);
  const view = projectsView(state, now);
  const savingsLine = planMonth(state, cur).savingsLine;
  const bonus = state.items.filter((i) => i.maybe && i.cat === 'revenu' && i.month >= cur);
  const real = view.filter((p) => !p.item.maybe);
  const total = real.reduce((a, p) => a + p.item.amount, 0);
  const newProject = () => openSheet('item', { cat: 'projet', rec: 'ponctuel', month: addMonths(cur, 1) });

  return (
    <div className="flex flex-col gap-3 pt-4">
      <header className="flex items-center justify-between gap-3 px-1">
        <h1 className="text-[30px] leading-[1.05] font-extrabold tracking-tight">Mes projets</h1>
        <button onClick={newProject} className="press h-[42px] px-3.5 rounded-full bg-card border border-line flex items-center gap-1.5 text-[14px] font-bold"><Plus size={18} strokeWidth={2.6} /> Nouveau</button>
      </header>

      <section className="rounded-[28px] bg-purple text-white p-5">
        <div className="text-[14px] font-bold text-white/85">{savingsLine > 0 ? 'Chaque mois, tu mets de côté' : 'Tes projets à venir'}</div>
        <div className="num text-[56px] font-extrabold tracking-[-0.03em] leading-[1.05]">{eur(savingsLine > 0 ? savingsLine : total, 0)}</div>
        {real.length > 0 && (
          <div className="mt-3 h-3 rounded-full overflow-hidden flex gap-[3px]" aria-hidden="true">
            {real.map((p, i) => <div key={p.item.id} style={{ width: `${(p.item.amount / total) * 100}%`, background: COLORS[i % COLORS.length] }} />)}
          </div>
        )}
        <div className="mt-2.5 text-[13.5px] font-semibold text-white/90">
          {bonus.length
            ? <>Pas compté : {bonus.map((b) => `${b.name.replace(/\s*\(bonus\)/i, '')} (~${eur(b.amount, 0)})`).join(', ')}. Si ça tombe, c'est du bonus.</>
            : <>Tes projets sont payés par ce que tu gardes chaque mois.</>}
        </div>
      </section>

      {view.map((p, i) => {
        const it = p.item;
        const color = it.maybe ? '#c497a4' : COLORS[real.indexOf(p) % COLORS.length];
        const status = it.maybe ? { t: 'À vérifier', c: '#ffc93c' } : p.ok ? { t: 'Dans les temps', c: '#4ade80' } : { t: `Manque ${eur(p.missing, 0)}`, c: '#ff8a8a' };
        const rest = Math.max(0, it.amount - p.funded);
        return (
          <button key={it.id} onClick={() => openSheet('item', it)} className="press rounded-[24px] bg-card p-4 flex items-center gap-3.5 text-left">
            <ProjectRing pct={it.maybe ? 0 : p.pct} size={76} stroke={10} color={color} track="var(--card2)" label={it.maybe ? '?' : undefined} />
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="text-[18px] font-extrabold leading-tight">{it.name}</div>
                <span className="text-[11.5px] font-extrabold px-2 py-1 rounded-full whitespace-nowrap" style={{ background: `${status.c}22`, color: status.c }}>{status.t}</span>
              </div>
              <div className="text-[13.5px] font-semibold text-muted">{monthLabel(it.month)}{it.note ? ` · ${it.note}` : ''}</div>
              <div className="num text-[14px] font-bold mt-1">
                {it.maybe
                  ? <>{eur(it.amount, 0)} · pas compté dans tes calculs</>
                  : <>{eur(p.funded, 0)} <span className="text-faint font-semibold">/ {eur(it.amount, 0)}</span>{rest > 0 ? ` · le reste sur la paie de ${monthName(it.month).toLowerCase()}` : ' · prêt'}</>}
              </div>
            </div>
          </button>
        );
      })}

      {view.length === 0 && (
        <button onClick={newProject} className="press rounded-[24px] bg-card p-5 text-left">
          <div className="text-[18px] font-extrabold">Ajoute un achat à prévoir</div>
          <div className="text-[14px] text-muted mt-1">Un montant et un mois : l'appli le met à part et te dit si ça passe.</div>
        </button>
      )}
      <p className="px-1 text-[12.5px] text-faint">Touche un projet pour le modifier. Un projet « à vérifier » est affiché mais pas compté.</p>
    </div>
  );
}
