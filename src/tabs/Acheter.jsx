import { useState } from 'react';
import { ChevronLeft, Check, Clock } from 'lucide-react';
import { useApp } from '../lib/store';
import { eur, parseAmount, uid } from '../lib/format';
import { monthLabel } from '../lib/dates';
import { currentCapital, nextPayday, whenCanBuy } from '../lib/engine';
import { dayMonth } from './Home';

/** « Je peux me l'acheter ? » : un nom, un prix, et la réponse tout de suite. */
export default function Acheter() {
  const { state, update, notify, go } = useApp();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const val = parseAmount(price);
  const now = new Date();
  const r = val > 0 ? whenCanBuy(state, val, now) : null;
  const bonus = state.items.filter((i) => i.maybe && i.cat === 'revenu').reduce((a, i) => a + i.amount, 0);
  const capital = currentCapital(state);
  // Date conseillée : la paie du mois trouvé (le 10), sauf si c'est tout de suite
  const when = r?.key && !r.now ? (() => { const [y, m] = r.key.split('-').map(Number); return nextPayday(state, new Date(y, m - 1, 1)); })() : null;

  const makeProject = () => {
    if (!r?.key || !val) return;
    update((s) => ({ ...s, items: [...s.items, { id: uid(), name: name.trim() || 'Achat', amount: val, cat: 'projet', rec: 'ponctuel', month: r.key }] }));
    notify(`${name.trim() || 'Achat'} ajouté à tes projets`, 'good');
    go('projets');
  };

  return (
    <div className="-mx-4 -mt-3 min-h-[calc(100vh-60px)] bg-lime text-lime-ink px-4 pt-6 pb-8 flex flex-col gap-3" style={{ paddingLeft: 'max(16px, env(safe-area-inset-left))', paddingRight: 'max(16px, env(safe-area-inset-right))' }}>
      <div className="flex items-center gap-2.5">
        <button onClick={() => go('home')} aria-label="Retour" className="h-[42px] w-[42px] rounded-full bg-lime-ink/10 grid place-items-center"><ChevronLeft size={22} strokeWidth={2.6} /></button>
        <h1 className="text-[24px] font-extrabold">Je peux me l'acheter ?</h1>
      </div>

      <div className="px-1.5 pt-2">
        <label className="block">
          <span className="block text-[13px] font-bold opacity-70">Quoi ?</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : un top case" autoComplete="off"
            className="w-full bg-transparent border-0 border-b-2 border-lime-ink/25 text-[32px] font-extrabold text-lime-ink placeholder:text-lime-ink/35 pb-1.5 focus:outline-none focus:border-lime-ink" />
        </label>
        <label className="block mt-2.5">
          <span className="block text-[13px] font-bold opacity-70">Combien ?</span>
          <div className="flex items-baseline border-b-2 border-lime-ink/25 focus-within:border-lime-ink">
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="0"
              className="num w-full min-w-0 bg-transparent border-0 text-[48px] font-extrabold text-lime-ink placeholder:text-lime-ink/35 pb-1 focus:outline-none" />
            <span className="text-[40px] font-extrabold">€</span>
          </div>
        </label>
      </div>

      {r && (
        <section className="rounded-[26px] bg-lime-ink text-white p-5 mt-1.5" aria-live="polite">
          <div className="flex items-center gap-2.5">
            <span className={`h-9 w-9 rounded-full grid place-items-center shrink-0 ${r.key ? 'bg-lime text-lime-ink' : 'bg-bad text-lime-ink'}`}>{r.now ? <Check size={20} strokeWidth={3} /> : <Clock size={19} strokeWidth={2.6} />}</span>
            <div className="text-[24px] font-extrabold leading-tight">
              {r.now ? 'Oui, tout de suite' : r.key ? `Oui, à partir du ${dayMonth(when)}` : 'Pas avant longtemps'}
            </div>
          </div>
          <div className="text-[15.5px] leading-snug mt-2.5 text-white/90">
            {r.now
              ? <>Tes projets ne bougent pas. Il te restera <b className="num">{eur(r.leftAfter, 0)}</b> à dépenser au lieu de {eur(r.before, 0)}{r.perDayAfter != null ? <>, soit {eur(r.perDayAfter, 0)} par jour</> : null}.</>
              : r.key
                ? <>Maintenant, ça mettrait {state.items.some((i) => i.cat === 'projet' && !i.maybe) ? 'tes projets' : 'ton budget'} en danger. En {monthLabel(r.key).toLowerCase()}, il te restera encore <b className="num">{eur(r.leftAfter, 0)}</b>.</>
                : <>Avec tes paies prévues, cet achat ne passe pas dans les 18 prochains mois.</>}
          </div>
        </section>
      )}

      {r && (
        <>
          <div className="text-[14px] font-extrabold mt-1.5 mx-1">Les autres façons</div>
          <div className="grid grid-cols-2 gap-2.5">
            {capital > 0 ? (
              <div className="rounded-[20px] bg-white/65 p-3.5">
                <div className="text-[13px] font-bold">Sur ton épargne</div>
                <div className="text-[17px] font-extrabold mt-0.5">{capital >= val ? 'Possible' : 'Pas assez'}</div>
                <div className="text-[12.5px] font-semibold mt-0.5 num">{eur(capital, 0)} de côté aujourd'hui</div>
              </div>
            ) : (
              <div className="rounded-[20px] bg-white/65 p-3.5">
                <div className="text-[13px] font-bold">{r.now ? 'Par jour, ensuite' : 'Il te manque'}</div>
                <div className="num text-[17px] font-extrabold mt-0.5">{r.now ? `${eur(r.perDayAfter, 0)} au lieu de ${eur(r.perDayBefore, 0)}` : eur(Math.max(0, val - Math.max(0, r.before)), 0)}</div>
                <div className="text-[12.5px] font-semibold mt-0.5">{r.now ? `jusqu'au ${dayMonth(nextPayday(state, now))}` : 'pour l\'acheter maintenant'}</div>
              </div>
            )}
            <div className="rounded-[20px] bg-white/65 p-3.5">
              <div className="text-[13px] font-bold">{bonus > 0 ? 'Avec ton bonus' : 'Attendre un mois'}</div>
              <div className="text-[17px] font-extrabold mt-0.5">{bonus > 0 ? (bonus >= val ? 'Payé par le bonus' : `Couvre ${eur(bonus, 0)}`) : 'Plus serein'}</div>
              <div className="text-[12.5px] font-semibold mt-0.5">{bonus > 0 ? 'seulement s\'il tombe' : 'une paie de plus avant'}</div>
            </div>
          </div>
        </>
      )}

      <div className="mt-auto pt-6 flex flex-col gap-2">
        <button onClick={makeProject} disabled={!r?.key} className="press h-14 rounded-[18px] bg-lime-ink text-lime font-extrabold text-[16px] disabled:opacity-40">
          {r?.key ? `En faire un projet pour ${monthLabel(r.key).toLowerCase()}` : 'En faire un projet'}
        </button>
        <button onClick={() => go('home')} className="h-12 rounded-2xl font-bold text-[15px]">Juste regarder</button>
      </div>
    </div>
  );
}
