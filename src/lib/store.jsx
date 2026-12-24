import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { defaultState, migrate } from './defaults';
import { reopenCurrentMonth } from './engine';
import { finishPlan } from './plan';
import { loadState, saveState, requestPersistence } from './storage';
import { backupFilename, shareOrDownload, toJSON } from './backup';
import { uid } from './format';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function StoreProvider({ children }) {
  const [state, setState] = useState(null);
  const [saveMode, setSaveMode] = useState(undefined); // 'idb' | 'local' | null (échec) | undefined (rien écrit encore)
  const [toast, setToast] = useState(null);
  const [sheet, setSheet] = useState(null);
  const pending = useRef(null);
  const timer = useRef(null);
  const toastTimer = useRef(null);

  // Chargement initial
  useEffect(() => {
    (async () => {
      const raw = await loadState();
      let s;
      try { s = raw ? migrate(raw) : defaultState(); } catch (e) { s = defaultState(); }
      s = reopenCurrentMonth(s);
      const done = finishPlan(s);
      setState(done ? done.state : s);
      // « Annuler » garde planRev : les lignes retirées reviennent, sans être retirées à nouveau au prochain lancement.
      if (done?.removed.length) setSheet({ type: 'paste', data: { before: { ...s, planRev: done.state.planRev }, count: 0, subs: [], notes: [], removed: done.removed } });
      requestPersistence();
    })();
  }, []);

  // Sauvegarde différée de 300 ms : regroupe les saisies rapides en une seule écriture.
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    const s = pending.current;
    pending.current = null;
    setSaveMode(await saveState(s));
  }, []);

  useEffect(() => {
    if (!state) return;
    pending.current = state;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 300);
  }, [state, flush]);

  // iOS peut tuer une PWA en arrière-plan sans prévenir : on écrit dès que l'app est masquée.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); };
  }, [flush]);

  // Chaque modification reçoit un numéro de révision : « Annuler » vérifie qu'aucune autre modification n'a eu lieu entre-temps.
  const stamp = (next) => ({ ...next, meta: { ...next.meta, updatedAt: new Date().toISOString(), rev: uid() } });
  const stateRef = useRef(null);
  stateRef.current = state;
  const undoRef = useRef(null); // { rev, before } de la dernière modification annulable

  const update = useCallback((fn) => {
    undoRef.current = null; // une nouvelle modification rend l'ancien « Annuler » caduc
    setState((s) => stamp(fn(s)));
    setToast((t) => (t?.action?.undo ? null : t));
  }, []);

  // Pour les réglages internes (bannières) : ne compte pas comme une modification à sauvegarder.
  const updateMeta = useCallback((patch) => setState((s) => ({ ...s, meta: { ...s.meta, ...patch } })), []);

  /** action = { label, run } affiche un bouton dans le toast (ex. « Annuler »). */
  const notify = useCallback((msg, kind = 'info', action = null) => {
    setToast({ msg, kind, action, id: Date.now() });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), action ? 4500 : 2400);
  }, []);
  const dismissToast = useCallback(() => { clearTimeout(toastTimer.current); setToast(null); }, []);

  /**
   * Modification réversible : garde l'état d'avant et propose « Annuler » dans le toast.
   * « Annuler » ne remet l'état d'avant que si rien n'a changé depuis : sinon on perdrait les saisies faites entre-temps.
   */
  const updateUndoable = useCallback((fn, msg, kind = 'info') => {
    const before = stateRef.current;
    const next = stamp(fn(before));
    undoRef.current = { rev: next.meta.rev, before };
    setState(next);
    const rev = next.meta.rev;
    notify(msg, kind, {
      label: 'Annuler',
      undo: true,
      run: () => {
        const u = undoRef.current;
        if (u && u.rev === rev && stateRef.current?.meta?.rev === rev) {
          undoRef.current = null;
          setState((s) => ({ ...u.before, meta: { ...s.meta, updatedAt: new Date().toISOString(), rev: uid() } }));
          notify('Annulé');
        } else {
          notify("Impossible d'annuler : d'autres changements ont eu lieu depuis");
        }
      },
    });
  }, [notify]);

  const [tab, setTab] = useState('home');
  const go = useCallback((t) => { setTab(t); window.scrollTo({ top: 0 }); }, []);

  const backupNow = useCallback(async () => {
    try {
      const how = await shareOrDownload(backupFilename('json'), toJSON(state), 'application/json');
      updateMeta({ lastBackupAt: new Date().toISOString() });
      notify(how === 'shared' ? 'Sauvegarde prête' : 'Sauvegarde téléchargée', 'good');
      return true;
    } catch (e) {
      if (e?.name !== 'AbortError') notify('Sauvegarde impossible sur cet appareil');
      return false;
    }
  }, [state, notify, updateMeta]);

  const value = { state, update, updateUndoable, updateMeta, notify, dismissToast, toast, tab, go, sheet, openSheet: (type, data = {}) => setSheet({ type, data }), closeSheet: () => setSheet(null), saveMode, backupNow, replaceState: (s) => update(() => s) };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
