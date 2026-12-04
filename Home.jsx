import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Lock, Unlock, CloudUpload, Smartphone, X, Flame, Settings as Gear, PiggyBank, Sparkles, ChevronRight as Go } from 'lucide-react';
import { useApp } from '../lib/store';
import { CATS } from '../lib/defaults';
import { eur } from '../lib/format';
import { addMonths, clampKey, daysInMonth, formatDay, monthLabel, todayKey, monthName } from '../lib/dates';
import { canClose, certaintyOf, dueInfo, forecastMonth, itemApplies, isEnvelope, lastClosedMonth, paidKey, planMonth, streakDays, weekEnvelope, expensesOf } from '../lib/engine';
import { isIOS, isStandalone } from '../lib/storage';
import { Bar, SwipeRow } from '../components/ui';
import { AnimatedNumber, TiltCard, Ring } from '../components/motion';
import { confetti, confettiFrom } from '../lib/fx';

function dueChip(info, done, isIncome, isSaving) {
  if (done) return <span className="text-good">{isIncome ? 'Reçu' : isSaving ? 'Virement fait' : 'Payé'}</span>;
  if (!info) return <span className="text-faint">Sans date</span>;
  if (info.inDays < 0) return <span className="text-bad">En retard de {-info.inDays} j</span>;
  if (info.inDays === 0) return <span className="text-warn">Aujourd'hui</span>;
  if (info.inDays === 1) return <span className="text-warn">Demain</span>;
  if (info.inDays <= 5) return <span className="text-warn">Dans {info.inDays} jours</span>;
  return <span className="text-muted">Le {info.day}</span>;
}

const short = (name) => name.split(' & ')[0];

export default function Home() {
  const { state, update, updateMeta, notify, openSheet, backupNow, go } = useApp();
  const now = new Date();
  const tKey = todayKey(now);
  const start = state.settings.startMonth;
  const maxKey = addMonths(start, 25);
  const [key, setKey] = useState(() => clampKey(tKey, start, maxKey));
  const [allDues, setAllDues] = useState(false);

  const plan = planMonth(state, key);
  const fc = forecastMonth(state, key);
  const unsure = state.items.filter((i) => i.cat !== 'epargne' && certaintyOf(i) !== 'certain' && itemApplies(i, key));
  const unsureText = !unsure.length ? "Dis-lui ce que tu dois payer, même si ce n'est pas sûr."
    : plan.pending.expenses > 0 ? `${unsure.length} incertain${unsure.length > 1 ? 's' : ''} ce mois-ci · si tout arrive, il te reste ${eur(plan.freeWorst, 0)}`
    : plan.pending.incomes > 0 ? `${unsure.length} incertain${unsure.length > 1 ? 's' : ''} ce mois-ci · si tout se passe bien, il te reste ${eur(plan.freeBest, 0)}`
    : `${unsure.length} ligne${unsure.length > 1 ? 's' : ''} probable${unsure.length > 1 ? 's' : ''}, déjà comptée${unsure.length > 1 ? 's' : ''}`;
  const snap = state.months[key];
  const isCurrent = key === tKey;
  const live = isCurrent && !snap;
  const envelopes = state.items.filter(isEnvelope);
  const streak = live ? streakDays(state, now) : 0;

  // « Où j'en suis » : ce qu'il reste à dépenser cette semaine, et par jour jusqu'à dimanche
  const weeks = envelopes.map((env) => ({ env, w: weekEnvelope(state, env, now) }));
  const weekLeft = weeks.reduce((a, x) => a + x.w.remaining, 0);
  const daysLeft = weeks[0] ? weeks[0].w.endDay - now.getDate() + 1 : 1;
  const perDay = Math.max(0, weekLeft) / Math.max(1, daysLeft);
  const monthDaysLeft = daysInMonth(key) - now.getDate();

  // Bannières
  const lastBackup = state.meta.lastBackupAt ? new Date(state.meta.lastBackupAt) : null;
  const daysSince = lastBackup ? Math.floor((now - lastBackup) / 86400000) : null;
  const changedSince = !lastBackup || (state.meta.updatedAt && new Date(state.meta.updatedAt) > lastBackup);
  const needBackup = changedSince && state.meta.updatedAt && (daysSince == null || daysSince >= state.settings.remindDays);
  const showInstall = !isStandalone() && isIOS() && !state.meta.installHintDismissed;
  const closable = canClose(state, key, now);
  const closeSoon = closable && (key < tKey || monthDaysLeft <= 3);

  // Échéances : charges, dettes, virement épargne, revenus annexes
  const dues = [...plan.lines, ...plan.savingsLines, ...plan.incomes]
    .map((it) => ({ it, k: paidKey(key, it.id), info: dueInfo(it, key, now) }))
    .sort((a, b) => {
      const pa = !!state.paid[a.k], pb = !!state.paid[b.k];
      if (pa !== pb) return pa - pb;
      return (a.info ? a.info.day : 99) - (b.info ? b.info.day : 99) || b.it.amount - a.it.amount;
    });
  const unpaid = dues.filter((d) => !state.paid[d.k]);
  const toPay = unpaid.filter((d) => d.it.cat !== 'revenu').reduce((a, d) => a + d.it.amount, 0);
  const shownDues = allDues ? dues : unpaid.slice(0, 4);
  const toggle = (d, ev) => {
    if (snap) return;
    const on = !!state.paid[d.k];
    if (!on) {
      confettiFrom(ev?.currentTarget?.querySelector('[data-check]'), { count: 18, power: 0.7, spread: 1.4 });
      const left = dues.filter((x) => x.it.cat !== 'revenu' && !state.paid[x.k] && x.k !== d.k).length;
      if (left === 0 && d.it.cat !== 'revenu') setTimeout(() => { confetti({ y: window.innerHeight * 0.35, count: 120, power: 1.5, spread: 1.7 }); notify('Toutes les échéances sont réglées, bravo !', 'party'); }, 250);
    }
    update((s) => {
      const paid = { ...s.paid };
      if (on) delete paid[d.k]; else paid[d.k] = { at: new Date().toISOString(), amount: d.it.amount };
      return { ...s, paid };
    });
    if (on) notify(`${d.it.name} : décoché`);
    else notify(d.it.cat === 'revenu' ? `${d.it.name} reçu, super !` : d.it.cat === 'epargne' ? `+${eur(d.it.amount)} à l'abri, bien joué !` : `${d.it.name} réglé`, d.it.cat === 'epargne' ? 'party' : 'good');
  };

  const recent = [...state.expenses].sort((a, b) => b.date.localeCompare(a.date) || 0).slice(0, 4);
  const itemsById = new Map(state.items.map((i) => [i.id, i]));
  const reopenable = snap && lastClosedMonth(state) === key;
  const hour = now.getHours();
  const hello = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
  const total = Math.max(plan.income, plan.expenses + plan.savingsLine);
  const segs = [...['fixe', 'vie', 'shopping', 'dette'].map((c) => ({ c, v: plan.byCat[c] })), { c: 'epargne', v: plan.savingsLine }].filter((x) => x.v > 0);

  return (
    <div>
      <header className="mb-3 flex items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          <div className="label mb-1">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1 className="text-[30px] leading-[1.05] font-extrabold tracking-tight truncate">{hello}{state.settings.firstName ? ` ${state.settings.firstName}` : ''}</h1>
        </div>
        <button onClick={() => go('settings')} className="tap grid place-items-center rounded-full bg-card border border-line text-muted shrink-0" aria-label="Réglages"><Gear size={20} /></button>
      </header>

      {/* Bannières utiles */}
      {(closeSoon || showInstall || needBackup) && (
        <div className="space-y-2 mb-3">
          {closeSoon && (
            <button onClick={() => openSheet('close', { key })} className="press w-full rounded-2xl p-4 flex items-center gap-3 text-left" style={{ background: 'linear-gradient(120deg, rgba(143,168,255,.22), rgba(255,122,184,.16))', border: '1px solid rgba(143,168,255,.35)' }}>
              <Lock size={20} className="text-accent shrink-0" />
              <div className="flex-1 text-[14px]"><div className="font-semibold">{key < tKey ? `${monthName(key)} est terminé` : `Plus que ${monthDaysLeft + 1} jours en ${monthName(key).toLowerCase()}`}</div><div className="text-muted">Clôture le mois pour voir ce que tu as vraiment épargné.</div></div>
              <Go size={18} className="text-faint" />
            </button>
          )}
          {showInstall && (
            <div className="card p-4 flex gap-3 items-start">
              <Smartphone size={22} className="text-accent shrink-0 mt-0.5" />
              <div className="flex-1 text-[14px]"><div className="font-semibold mb-0.5">Installe l'appli</div><div className="text-muted">Safari : Partager, puis « Sur l'écran d'accueil ».</div></div>
              <button onClick={() => updateMeta({ installHintDismissed: true })} className="tap grid place-items-center -mr-2 -mt-2 text-faint" aria-label="Masquer"><X size={18} /></button>
            </div>
          )}
          {needBackup && (
            <button onClick={backupNow} className="w-full card p-4 flex gap-3 items-center text-left border-warn/40">
              <CloudUpload size={22} className="text-warn shrink-0" />
              <div className="flex-1 text-[14px]"><div className="font-semibold">{lastBackup ? `Dernière sauvegarde il y a ${daysSince} jours` : 'Aucune sauvegarde'}</div><div className="text-muted">Touche pour en enregistrer une dans Fichiers.</div></div>
            </button>
          )}
        </div>
      )}

      {/* Carte principale : la réponse à « combien je peux encore dépenser ? » */}
      {live && envelopes.length > 0 ? (
        <TiltCard className={`applecard p-5 mb-3 ${weekLeft >= 0 ? 'warm' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-muted">Tu peux encore dépenser</span>
            <span className="text-[12px] font-semibold rounded-full px-2.5 py-1 bg-white/10 text-white/80">jusqu'à dimanche</span>
          </div>
          <AnimatedNumber value={weekLeft} format={(v) => eur(v, 0)} className={`num block mt-1 text-[52px] font-extrabold tracking-tight leading-none ${weekLeft < 0 ? 'text-bad' : ''}`} />
          <div className="mt-1.5 text-[14px] text-muted">
            {weekLeft >= 0 ? <>soit <b className="text-fg num">{eur(perDay, 0)} par jour</b> pendant {daysLeft} jour{daysLeft > 1 ? 's' : ''}</> : <>Tu as dépassé tes enveloppes de la semaine.</>}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {weeks.map(({ env, w }) => {
              const avail = w.weekBudget + w.report;
              const left = w.remaining;
              const col = left < 0 ? 'var(--bad)' : CATS[env.cat].color;
              return (
                <button key={env.id} onClick={() => openSheet('expense', { itemId: env.id })} className="press rounded-2xl bg-black/30 p-2.5 flex flex-col items-center text-center" aria-label={`Ajouter une dépense : ${env.name}`}>
                  <div className="relative">
                    <Ring value={avail > 0 ? Math.max(0, left) / avail : 0} size={52} stroke={5} color={col} />
                    <span className="absolute inset-0 grid place-items-center num text-[13px] font-bold rotate-0">{eur(left, 0)}</span>
                  </div>
                  <div className="mt-1.5 text-[12px] font-medium leading-tight truncate w-full">{short(env.name)}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-2 text-center text-[11px] text-white/50">Touche une enveloppe pour y ajouter une dépense</div>
        </TiltCard>
      ) : (
        <TiltCard className="applecard p-5 mb-3">
          <div className="text-[13px] font-medium text-muted">{snap ? 'Épargné ce mois' : 'Reste libre prévu'}</div>
          <AnimatedNumber value={snap ? fc.saved : fc.free} format={(v) => eur(v, 0)} className="num block mt-1 text-[46px] font-extrabold tracking-tight leading-none" />
          <div className="mt-1 text-[13px] text-muted">{snap ? `${eur(snap.planned.saved, 0)} prévus` : `sur ${eur(fc.income)} de revenus, après ${eur(plan.savingsLine)} d'épargne`}</div>
        </TiltCard>
      )}

      {/* Assistant : parler de ce qu'on a à payer, certain ou non */}
      <button onClick={() => openSheet('assistant')} className="press card w-full p-4 mb-3 flex items-center gap-3 text-left">
        <span className="h-10 w-10 rounded-2xl grid place-items-center bg-accent/15 text-accent shrink-0"><Sparkles size={20} /></span>
        <div className="flex-1 min-w-0 text-[14px]">
          <div className="font-semibold">Parler à l'assistant</div>
          <div className="text-muted">{unsureText}</div>
        </div>
        <Go size={18} className="text-faint shrink-0" />
      </button>

      {/* Mois : navigation + résumé chiffré */}
      <section className="card p-4 mb-3">
        <div className="flex items-center gap-2 mb-3">
          <button onClick={() => setKey(addMonths(key, -1))} disabled={key <= start} className="tap grid place-items-center rounded-full disabled:opacity-30 -ml-2" aria-label="Mois précédent"><ChevronLeft size={20} /></button>
          <button onClick={() => setKey(clampKey(tKey, start, maxKey))} className="flex-1 text-center">
            <div className="text-[16px] font-bold leading-tight">{monthLabel(key)}</div>
            <div className="text-[12px] text-muted leading-tight">{snap ? 'Clôturé' : isCurrent ? 'Mois en cours' : key > tKey ? 'À venir' : 'Non clôturé'}</div>
          </button>
          <button onClick={() => setKey(addMonths(key, 1))} disabled={key >= maxKey} className="tap grid place-items-center rounded-full disabled:opacity-30 -mr-2" aria-label="Mois suivant"><ChevronRight size={20} /></button>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-card2 py-2.5 px-1"><div className="text-[11px] text-muted">Reste libre</div><AnimatedNumber value={fc.free} format={(v) => eur(v, 0)} className={`num block text-[18px] font-bold ${fc.free < 0 ? 'text-bad' : ''}`} /></div>
          <div className="rounded-xl bg-card2 py-2.5 px-1"><div className="text-[11px] text-muted">Épargne</div><AnimatedNumber value={fc.saved} format={(v) => eur(v, 0)} className="num block text-[18px] font-bold" style={{}} /></div>
          <div className="rounded-xl bg-card2 py-2.5 px-1"><div className="text-[11px] text-muted">À payer</div><AnimatedNumber value={toPay} format={(v) => eur(v, 0)} className="num block text-[18px] font-bold" /></div>
        </div>
        <div className="mt-3 h-2.5 rounded-full bg-line overflow-hidden flex gap-[2px]" aria-hidden="true">
          {segs.map((x) => <div key={x.c} className="bar-fill" style={{ width: `${(x.v / total) * 100}%`, background: CATS[x.c].color }} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
          {segs.map((x) => <span key={x.c} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: CATS[x.c].color }} />{CATS[x.c].short}</span>)}
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-line2" />Libre</span>
        </div>
        {fc.savingsLine > 0 && !snap && (
          <div className="mt-3 flex items-center gap-2 text-[13px] text-muted">
            <PiggyBank size={16} style={{ color: CATS.epargne.color }} />
            <span>{eur(fc.savingsLine)} de virement prévu{fc.free > 0 ? ` + ${eur(fc.free, 0)} libres` : ''} = <b className="text-fg num">{eur(fc.saved, 0)}</b> épargnés si tu tiens le budget</span>
          </div>
        )}
      </section>

      {live && streak > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[#ffc24b]/25 bg-[#ffc24b]/[.07] px-4 py-3">
          <Flame size={22} className="flicker text-[#ffc24b] shrink-0" fill="#ffc24b" fillOpacity={0.25} />
          <div className="flex-1 text-[14px]"><span className="font-semibold"><AnimatedNumber value={streak} format={(v) => `${Math.round(v)} jour${Math.round(v) > 1 ? 's' : ''}`} /> dans les clous</span> <span className="text-muted">sur tes enveloppes</span></div>
        </div>
      )}

      {/* Échéances */}
      <section className="mb-3">
        <div className="flex items-end justify-between mb-2 mt-4">
          <h2 className="text-[20px] font-bold tracking-tight">Échéances</h2>
          <span className="text-[13px] text-muted num">{toPay > 0 ? `${eur(toPay)} à régler` : 'Tout est réglé'}</span>
        </div>
        <div className="card divide-y divide-line overflow-hidden">
          {shownDues.map((d) => {
            const on = !!state.paid[d.k];
            const income = d.it.cat === 'revenu';
            const saving = d.it.cat === 'epargne';
            return (
              <button key={d.k} onClick={(e) => toggle(d, e)} disabled={!!snap} aria-pressed={on}
                className="row-press w-full min-h-[60px] flex items-center gap-3 px-4 text-left active:bg-card2 disabled:active:bg-transparent">
                <span data-check className={`h-7 w-7 shrink-0 rounded-full border-2 grid place-items-center transition-colors duration-300 ${on ? 'bg-good border-good text-black' : 'border-line2'}`} style={!on && saving ? { borderColor: CATS.epargne.color } : undefined}>{on && <Check size={16} strokeWidth={3} className="pop" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] truncate"><span className={`strike ${on ? 'on text-faint' : ''}`}>{d.it.name}</span></span>
                  <span className="block text-[12px] mt-0.5">{dueChip(d.info, on, income, saving)}</span>
                </span>
                <span className={`num font-semibold ${on ? 'text-faint' : income ? 'text-good' : ''}`} style={!on && saving ? { color: CATS.epargne.color } : undefined}>{income ? '+' : ''}{eur(d.it.amount)}</span>
              </button>
            );
          })}
          {shownDues.length === 0 && <div className="p-4 text-[14px] text-muted">{dues.length ? 'Tout est réglé pour ce mois.' : 'Aucune échéance ce mois-ci.'}</div>}
          {(dues.length > shownDues.length || allDues) && (
            <button onClick={() => setAllDues(!allDues)} className="w-full min-h-[46px] text-[14px] text-accent font-medium">{allDues ? 'Voir seulement les prochaines' : `Tout voir (${dues.length})`}</button>
          )}
        </div>
      </section>

      {/* Dépenses récentes */}
      {recent.length > 0 && (
        <section className="mb-3">
          <div className="flex items-end justify-between mb-2 mt-4">
            <h2 className="text-[20px] font-bold tracking-tight">Récentes</h2>
            <button onClick={() => openSheet('expenses', {})} className="text-[14px] text-accent font-medium min-h-[36px]">Tout voir</button>
          </div>
          <div className="card divide-y divide-line overflow-hidden">
            {recent.map((e) => {
              const it = itemsById.get(e.itemId);
              return (
                <SwipeRow key={e.id} onTap={() => openSheet('expense', { expense: e })}
                  onDelete={() => { const prev = e; update((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== e.id) })); notify('Dépense supprimée', 'info', { label: 'Annuler', run: () => update((s) => ({ ...s, expenses: [...s.expenses, prev] })) }); }}>
                  <div className="flex items-center gap-3 px-4 min-h-[56px]">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: CATS[it?.cat || 'autre'].color }} />
                    <div className="min-w-0 flex-1"><div className="text-[15px] truncate">{e.note || it?.name || 'Hors budget'}</div><div className="text-[12px] text-faint">{formatDay(e.date)} · {short(it?.name || 'Hors budget')}</div></div>
                    <div className="num font-semibold">−{eur(e.amount)}</div>
                  </div>
                </SwipeRow>
              );
            })}
          </div>
        </section>
      )}
      {live && state.expenses.length === 0 && (
        <div className="card p-4 text-[14px] text-muted mt-4">Aucune dépense saisie. Touche le gros <b className="text-fg">+</b> en bas dès que tu payes quelque chose : 3 secondes, et l'appli sait où tu en es.</div>
      )}

      {/* Clôture */}
      {closable && !closeSoon && (
        <button onClick={() => openSheet('close', { key })} className="mt-4 w-full card p-4 flex items-center gap-3 text-left">
          <Lock size={20} className="text-accent shrink-0" />
          <div className="flex-1"><div className="text-[15px] font-semibold">Clôturer {monthLabel(key).toLowerCase()}</div><div className="text-[13px] text-muted">Fige le réel, calcule l'épargne et les reports.</div></div>
          <Go size={18} className="text-faint" />
        </button>
      )}
      {snap && (
        <div className="mt-4 card p-4 flex items-center gap-3">
          <Lock size={20} className="text-good shrink-0" />
          <div className="flex-1 text-[14px]"><div className="font-semibold">Mois clôturé</div><div className="text-muted">le {new Date(snap.closedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</div></div>
          {reopenable && (
            <button onClick={() => { update((s) => { const months = { ...s.months }; delete months[key]; return { ...s, months }; }); notify(`${monthLabel(key)} rouvert`); }}
              className="tap px-3 rounded-xl bg-card2 border border-line text-[14px] flex items-center gap-1.5"><Unlock size={16} /> Rouvrir</button>
          )}
        </div>
      )}
    </div>
  );
}
