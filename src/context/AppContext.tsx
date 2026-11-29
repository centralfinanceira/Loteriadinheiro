import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import type { ModalidadeSlug } from '../domain/modalidades.ts';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../services/firebase.ts';
import {
  ensureUserBootstrap,
  updateConfiguracao,
  type StoredConferencia,
  type StoredConfiguracao,
  type StoredDesdobramento,
  type StoredLogAtualizacao,
  type StoredResultado,
} from '../services/lotteryRepository.ts';
import {
  syncAllHistoryForModalidade,
  syncLatestFromLotoLoto,
  type FullHistoryProgress,
  type SyncReport,
} from '../services/lotolotoClient.ts';

export type PageRoute =
  | 'dashboard'
  | 'estatisticas'
  | 'desdobramento'
  | 'meus-desdobramentos'
  | 'conferencia'
  | 'historico'
  | 'atualizacao'
  | 'configuracoes';

export interface FullSyncState {
  running: boolean;
  progress: FullHistoryProgress | null;
  lastSummary: string | null;
  error: string | null;
}

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  loginWithGoogle: () => Promise<User | null>;
  logout: () => Promise<void>;
  activePage: PageRoute;
  setActivePage: (page: PageRoute) => void;
  activeModalidade: ModalidadeSlug;
  setActiveModalidade: (slug: ModalidadeSlug) => void;
  selectedDpForCheck: string | null;
  setSelectedDpForCheck: (dpId: string | null) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => Promise<void>;
  dataLoading: boolean;
  resultados: StoredResultado[];
  existingResultadoIds: Set<string>;
  desdobramentos: StoredDesdobramento[];
  conferencias: StoredConferencia[];
  logsAtualizacao: StoredLogAtualizacao[];
  configuracao: StoredConfiguracao | null;
  isSyncing: boolean;
  lastSyncMessage: string | null;
  nextAutoSyncAt: Date | null;
  triggerManualSync: (target?: ModalidadeSlug | 'todas') => Promise<SyncReport | null>;
  fullSyncState: FullSyncState;
  startFullHistorySync: (target: ModalidadeSlug | 'todas') => Promise<void>;
  stopFullHistorySync: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<PageRoute>('dashboard');
  const [activeModalidade, setActiveModalidade] = useState<ModalidadeSlug>('megasena');
  const [selectedDpForCheck, setSelectedDpForCheck] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const [dataLoading, setDataLoading] = useState(false);
  const [resultados, setResultados] = useState<StoredResultado[]>([]);
  const [desdobramentos, setDesdobramentos] = useState<StoredDesdobramento[]>([]);
  const [conferencias, setConferencias] = useState<StoredConferencia[]>([]);
  const [logsAtualizacao, setLogsAtualizacao] = useState<StoredLogAtualizacao[]>([]);
  const [configuracao, setConfiguracao] = useState<StoredConfiguracao | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncMessage, setLastSyncMessage] = useState<string | null>(null);
  const [fullSyncState, setFullSyncState] = useState<FullSyncState>({
    running: false,
    progress: null,
    lastSummary: null,
    error: null,
  });

  const autoSyncedOnBootRef = useRef(false);
  const defaultAppliedRef = useRef(false);
  const fullSyncAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
      if (!u) {
        setResultados([]);
        setDesdobramentos([]);
        setConferencias([]);
        setLogsAtualizacao([]);
        setConfiguracao(null);
        setDataLoading(false);
        autoSyncedOnBootRef.current = false;
        defaultAppliedRef.current = false;
      }
    });
    return () => unsub();
  }, []);

  const loginWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao entrar com Google.';
      setAuthError(msg);
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    fullSyncAbortRef.current?.abort();
    await signOut(auth);
  }, []);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      return;
    }

    const uid = user.uid;
    let cancelled = false;
    const unsubscribers: (() => void)[] = [];

    setDataLoading(true);

    ensureUserBootstrap(uid, user.email || '')
      .then((cfg) => {
        if (cancelled) return;
        setConfiguracao(cfg);
        if (!defaultAppliedRef.current && cfg) {
          defaultAppliedRef.current = true;
          if (cfg.modalidadePadrao) setActiveModalidade(cfg.modalidadePadrao);
          if (cfg.tema) setTheme(cfg.tema);
        }

        unsubscribers.push(
          onSnapshot(
            query(collection(db, 'resultados'), where('ownerId', '==', uid)),
            (snap) => {
              const items = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<StoredResultado, 'id'>),
              }));
              items.sort((a, b) => b.numeroConcurso - a.numeroConcurso);
              setResultados(items);
              setDataLoading(false);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'resultados'),
          ),
        );

        unsubscribers.push(
          onSnapshot(
            query(collection(db, 'desdobramentos'), where('ownerId', '==', uid)),
            (snap) => {
              const items = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<StoredDesdobramento, 'id'>),
              }));
              items.sort(
                (a, b) =>
                  (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
              );
              setDesdobramentos(items);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'desdobramentos'),
          ),
        );

        unsubscribers.push(
          onSnapshot(
            query(collection(db, 'conferencias'), where('ownerId', '==', uid)),
            (snap) => {
              const items = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<StoredConferencia, 'id'>),
              }));
              items.sort(
                (a, b) =>
                  (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
              );
              setConferencias(items);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'conferencias'),
          ),
        );

        unsubscribers.push(
          onSnapshot(
            query(collection(db, 'logs_atualizacao'), where('ownerId', '==', uid)),
            (snap) => {
              const items = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<StoredLogAtualizacao, 'id'>),
              }));
              items.sort(
                (a, b) =>
                  (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
              );
              setLogsAtualizacao(items);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'logs_atualizacao'),
          ),
        );

        unsubscribers.push(
          onSnapshot(
            doc(db, 'configuracoes', uid),
            (snap) => {
              if (snap.exists()) {
                const data = snap.data() as StoredConfiguracao;
                setConfiguracao(data);
                if (data.tema === 'light' || data.tema === 'dark') {
                  setTheme(data.tema);
                }
              }
            },
            (err) => handleFirestoreError(err, OperationType.GET, `configuracoes/${uid}`),
          ),
        );
      })
      .catch((err) => {
        console.error('Bootstrap error:', err);
        setDataLoading(false);
      });

    return () => {
      cancelled = true;
      unsubscribers.forEach((u) => u());
    };
  }, [user]);

  const existingResultadoIds = useMemo(
    () => new Set(resultados.map((r) => r.id)),
    [resultados],
  );

  const existingIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    existingIdsRef.current = existingResultadoIds;
  }, [existingResultadoIds]);

  const triggerManualSync = useCallback(
    async (target: ModalidadeSlug | 'todas' = 'todas'): Promise<SyncReport | null> => {
      if (!user || isSyncing) return null;
      setIsSyncing(true);
      try {
        if (!configuracao) {
          const cfg = await ensureUserBootstrap(user.uid, user.email || '');
          setConfiguracao(cfg);
        }
        const report = await syncLatestFromLotoLoto(
          user.uid,
          target,
          existingIdsRef.current,
          'manual',
        );
        setLastSyncMessage(
          report.ok
            ? `${report.encontrados} concursos verificados · ${report.novos} novos salvos`
            : report.errors[0] || 'Erro na atualização.',
        );
        return report;
      } finally {
        setIsSyncing(false);
      }
    },
    [user, isSyncing, configuracao],
  );

  const startFullHistorySync = useCallback(
    async (target: ModalidadeSlug | 'todas') => {
      if (!user || fullSyncState.running) return;
      const controller = new AbortController();
      fullSyncAbortRef.current = controller;

      setFullSyncState({
        running: true,
        progress: null,
        lastSummary: null,
        error: null,
      });

      const targets: ModalidadeSlug[] =
        target === 'todas' ? ['megasena', 'lotofacil', 'quina'] : [target];

      let grandEncontrados = 0;
      let grandNovos = 0;
      const grandErrors: string[] = [];

      try {
        if (!configuracao) {
          const cfg = await ensureUserBootstrap(user.uid, user.email || '');
          setConfiguracao(cfg);
        }

        for (const slug of targets) {
          if (controller.signal.aborted) break;
          const report = await syncAllHistoryForModalidade(
            user.uid,
            slug,
            existingIdsRef.current,
            (progress) => {
              setFullSyncState((prev) => ({
                ...prev,
                progress,
              }));
            },
            controller.signal,
          );
          grandEncontrados += report.encontrados;
          grandNovos += report.novos;
          if (report.errors.length > 0) {
            grandErrors.push(...report.errors);
          }
        }

        setFullSyncState({
          running: false,
          progress: null,
          lastSummary: `Coleta concluída: ${grandEncontrados} concursos processados e ${grandNovos} novos salvos no Firestore.`,
          error: grandErrors.length > 0 ? grandErrors.slice(0, 3).join(' | ') : null,
        });
      } catch (err) {
        setFullSyncState({
          running: false,
          progress: null,
          lastSummary: null,
          error: err instanceof Error ? err.message : 'Erro na coleta completa.',
        });
      } finally {
        fullSyncAbortRef.current = null;
      }
    },
    [user, fullSyncState.running, configuracao],
  );

  const stopFullHistorySync = useCallback(() => {
    fullSyncAbortRef.current?.abort();
  }, []);

  const nextAutoSyncAt = useMemo(() => {
    if (!configuracao?.atualizacaoAutomatica) return null;
    const intervalMs = Math.max(15, configuracao.intervaloMinutos || 180) * 60 * 1000;
    const lastLogMs = logsAtualizacao[0]?.createdAt?.toMillis?.();
    if (!lastLogMs) return new Date(Date.now() + intervalMs);
    return new Date(lastLogMs + intervalMs);
  }, [configuracao, logsAtualizacao]);

  // Automatic update scheduler (runs on initial load if stale and every intervaloMinutos, default 3h = 180m)
  useEffect(() => {
    if (!user || !user.emailVerified || dataLoading || !configuracao?.atualizacaoAutomatica) {
      return;
    }

    const intervalMs = Math.max(15, configuracao.intervaloMinutos || 180) * 60 * 1000;
    const lastLogMs = logsAtualizacao[0]?.createdAt?.toMillis?.() ?? 0;
    const isStale = Date.now() - lastLogMs > intervalMs || resultados.length === 0;

    if (!autoSyncedOnBootRef.current && isStale && !isSyncing && !fullSyncState.running) {
      autoSyncedOnBootRef.current = true;
      setIsSyncing(true);
      syncLatestFromLotoLoto(user.uid, 'todas', existingIdsRef.current, 'automatica')
        .then((report) => {
          setLastSyncMessage(
            report.ok
              ? `Atualização automática: ${report.novos} novos concursos`
              : report.errors[0] || 'Erro na atualização automática.',
          );
        })
        .finally(() => setIsSyncing(false));
    }

    const timer = window.setInterval(() => {
      if (!isSyncing && !fullSyncState.running) {
        setIsSyncing(true);
        syncLatestFromLotoLoto(user.uid, 'todas', existingIdsRef.current, 'automatica')
          .then((report) => {
            setLastSyncMessage(
              report.ok
                ? `Atualização automática: ${report.novos} novos concursos`
                : report.errors[0] || 'Erro na atualização automática.',
            );
          })
          .finally(() => setIsSyncing(false));
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [
    user,
    dataLoading,
    configuracao,
    logsAtualizacao,
    resultados.length,
    isSyncing,
    fullSyncState.running,
  ]);

  const toggleTheme = useCallback(async () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (user && user.emailVerified) {
      await updateConfiguracao(user.uid, { tema: next });
    }
  }, [theme, user]);

  const value = useMemo<AppContextValue>(
    () => ({
      user,
      authLoading,
      authError,
      loginWithGoogle,
      logout,
      activePage,
      setActivePage,
      activeModalidade,
      setActiveModalidade,
      selectedDpForCheck,
      setSelectedDpForCheck,
      theme,
      toggleTheme,
      dataLoading,
      resultados,
      existingResultadoIds,
      desdobramentos,
      conferencias,
      logsAtualizacao,
      configuracao,
      isSyncing,
      lastSyncMessage,
      nextAutoSyncAt,
      triggerManualSync,
      fullSyncState,
      startFullHistorySync,
      stopFullHistorySync,
    }),
    [
      user,
      authLoading,
      authError,
      loginWithGoogle,
      logout,
      activePage,
      activeModalidade,
      selectedDpForCheck,
      theme,
      toggleTheme,
      dataLoading,
      resultados,
      existingResultadoIds,
      desdobramentos,
      conferencias,
      logsAtualizacao,
      configuracao,
      isSyncing,
      lastSyncMessage,
      nextAutoSyncAt,
      triggerManualSync,
      fullSyncState,
      startFullHistorySync,
      stopFullHistorySync,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider.');
  return ctx;
}
