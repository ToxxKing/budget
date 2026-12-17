import { Home as HomeIcon, Target, ReceiptText, User, Plus, PartyPopper, Check, Info, Trophy } from 'lucide-react';
import { Celebration } from './components/celebration';
import { StoreProvider, useApp } from './lib/store';
import { AllSheets } from './components/sheets';
import { isEnvelope } from './lib/engine';
import Home from './tabs/Home';
import Budget from './tabs/Budget';
import Savings from './tabs/Savings';
import Simulate from './tabs/Simulate';
import Settings from './tabs/Settings';
import Analyses from './tabs/Analyses';
import Projets from './tabs/Projets';
import Depenses from './tabs/Depenses';
import Acheter from './tabs/Acheter';
import Paie from './tabs/Paie';

// 4 onglets + le bouton d'ajout au centre : la saisie d'une dépense est à un pouce depuis n'importe quel écran.
const TABS = [
  { id: 'home', label: 'Accueil', icon: HomeIcon },
  { id: 'projets', label: 'Projets', icon: Target },
  { id: 'add' },
  { id: 'depenses', label: 'Dépenses', icon: ReceiptText },
  { id: 'settings', label: 'Moi', icon: User },
];
// Pages ouvertes depuis un onglet : l'onglet parent reste allumé.
const PARENT = { budget: 'depenses', analyses: 'depenses', savings: 'settings', simulate: 'settings', acheter: 'home', paie: 'home' };

function Shell() {
  const { state, toast, tab, go, openSheet } = useApp();
  if (!state) return <div className="min-h-screen grid place-items-center text-muted">Chargement…</div>;
  const idx = TABS.findIndex((t) => t.id === (PARENT[tab] || tab));
  return (
    <div className="min-h-full w-full overflow-x-hidden">
      <main key={tab} className="stagger-root gutter mx-auto max-w-[520px] pt-3 main-pad">
        {tab === 'home' && <Home />}
        {tab === 'budget' && <Budget />}
        {tab === 'savings' && <Savings />}
        {tab === 'simulate' && <Simulate />}
        {tab === 'settings' && <Settings />}
        {tab === 'analyses' && <Analyses />}
        {tab === 'projets' && <Projets />}
        {tab === 'depenses' && <Depenses />}
        {tab === 'acheter' && <Acheter />}
        {tab === 'paie' && <Paie />}
      </main>

      <nav className="tabbar fixed bottom-0 inset-x-0 z-30 border-t border-line bg-bg/85 backdrop-blur-xl" aria-label="Navigation principale">
        <div className="relative mx-auto grid max-w-[520px] grid-cols-5">
          {idx >= 0 && (
            <div className="tab-pill pointer-events-none absolute top-1.5 left-0 h-[30px] w-[20%] flex justify-center" style={{ transform: `translateX(${idx * 100}%)` }} aria-hidden="true">
              <span className="h-full w-[52px] rounded-full bg-white/10" />
            </div>
          )}
          {TABS.map((t) => {
            if (t.id === 'add') {
              return (
                <div key="add" className="grid place-items-center">
                  <button onClick={() => openSheet('expense', { itemId: state.meta.lastItemId ?? state.items.find(isEnvelope)?.id })} aria-label="Ajouter une dépense"
                    className="add-btn press -mt-5 h-[58px] w-[58px] rounded-[20px] grid place-items-center text-lime-ink">
                    <Plus size={30} strokeWidth={2.8} />
                  </button>
                </div>
              );
            }
            const A = t.icon;
            const on = (PARENT[tab] || tab) === t.id;
            return (
              <button key={t.id} onClick={() => go(t.id)} aria-current={on ? 'page' : undefined}
                className={`relative min-h-[56px] flex flex-col items-center justify-center gap-1 pt-1.5 transition-colors ${on ? 'text-fg' : 'text-faint'}`}>
                <span key={on ? 'on' : 'off'} className={on ? 'hop' : ''}><A size={24} strokeWidth={on ? 2.3 : 1.8} /></span>
                <span className="text-[10.5px] font-semibold">{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AllSheets />
      <div aria-hidden="true" className="ambient" />
      <Celebration />
      {toast && (
        <div role="status" key={toast.id} className="toast toast-in fixed left-1/2 z-[60] flex items-center gap-2 rounded-full bg-fg pl-3 pr-2 py-1.5 text-[14px] font-semibold text-bg shadow-xl max-w-[94vw]">
          <span className={`grid place-items-center h-6 w-6 rounded-full shrink-0 ${toast.kind === 'party' ? 'bg-[#ffc24b]' : toast.kind === 'good' ? 'bg-[#3ee0a1]' : toast.kind === 'bad' ? 'bg-[#f87171]' : 'bg-[#8fa8ff]'}`}>
            {toast.kind === 'party' ? <PartyPopper size={14} strokeWidth={2.5} /> : toast.kind === 'good' ? <Check size={14} strokeWidth={3} /> : toast.kind === 'trophy' ? <Trophy size={14} strokeWidth={2.5} /> : <Info size={14} strokeWidth={2.5} />}
          </span>
          <span className="truncate py-1">{toast.msg}</span>
          {toast.action ? (
            <button onClick={toast.action.run} className="ml-1 min-h-[36px] shrink-0 rounded-full bg-bg/10 px-3 text-[14px] font-bold text-[#6b1530]">{toast.action.label}</button>
          ) : <span className="w-2" />}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return <StoreProvider><Shell /></StoreProvider>;
}
