import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  DownloadCloud,
  LogIn,
  RefreshCw,
  Square,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { getModalidadeConfig, MODALIDADES_LIST, type ModalidadeSlug } from '../domain/modalidades.ts';
import {
  fetchLotoLotoInfo,
  syncPagesFromLotoLoto,
  type LotoLotoModalityInfo,
  type SyncReport,
} from '../services/lotolotoClient.ts';

export function SyncPage() {
  const {
    user,
    loginWithGoogle,
    resultados,
    existingResultadoIds,
    logsAtualizacao,
    isSyncing,
    triggerManualSync,
    configuracao,
    nextAutoSyncAt,
    fullSyncState,
    startFullHistorySync,
    stopFullHistorySync,
  } = useApp();

  const [batchMod, setBatchMod] = useState<ModalidadeSlug>('megasena');
  const [fromPage, setFromPage] = useState<number>(1);
  const [toPage, setToPage] = useState<number>(10);
  const [batchBusy, setBatchBusy] = useState<boolean>(false);
  const [lastReport, setLastReport] = useState<SyncReport | null>(null);
  const [catalogInfo, setCatalogInfo] = useState<Record<string, LotoLotoModalityInfo> | null>(null);
  const [loadingInfo, setLoadingInfo] = useState<boolean>(false);

  const storedCountByMod = useMemo(() => {
    const counts: Record<ModalidadeSlug, number> = {
      megasena: 0,
      lotofacil: 0,
      quina: 0,
    };
    for (const r of resultados) {
      counts[r.modalidadeSlug] = (counts[r.modalidadeSlug] || 0) + 1;
    }
    return counts;
  }, [resultados]);

  useEffect(() => {
    if (!user) return;
    setLoadingInfo(true);
    fetchLotoLotoInfo('todas')
      .then((info) => setCatalogInfo(info))
      .catch(() => {})
      .finally(() => setLoadingInfo(false));
  }, [user]);

  const handleQuickLatest = async (target: ModalidadeSlug | 'todas') => {
    if (!user) {
      await loginWithGoogle();
      return;
    }
    const report = await triggerManualSync(target);
    if (report) setLastReport(report);
  };

  const handleBatchPages = async () => {
    if (!user) {
      await loginWithGoogle();
      return;
    }
    if (batchBusy) return;
    setBatchBusy(true);
    try {
      const safeFrom = Math.max(1, fromPage);
      const safeTo = Math.min(1000, Math.min(safeFrom + 24, Math.max(safeFrom, toPage)));
      const report = await syncPagesFromLotoLoto(
        user.uid,
        batchMod,
        safeFrom,
        safeTo,
        existingResultadoIds,
        false,
      );
      setLastReport(report);
    } finally {
      setBatchBusy(false);
    }
  };

  const progressPct = useMemo(() => {
    if (!fullSyncState.progress || fullSyncState.progress.totalPages <= 0) return 0;
    return Math.min(
      100,
      Math.round((fullSyncState.progress.currentPage / fullSyncState.progress.totalPages) * 100),
    );
  }, [fullSyncState.progress]);

  return (
    <div className="space-y-6">
      {!user && (
        <section className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 text-xs text-amber-900 dark:text-amber-200">
            <p className="text-sm font-semibold">Conecte sua conta Google para iniciar a raspagem</p>
            <p>
              As coletas do LotoLoto são autenticadas e gravadas na sua base pessoal do Firestore.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loginWithGoogle()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium hover:opacity-90 shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            Conectar Google
          </button>
        </section>
      )}

      {/* Full History Scraper */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold">
              Raspagem completa — Todos os concursos históricos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Varre todas as páginas do arquivo LotoLoto desde o concurso mais recente até o
              concurso #1 de cada modalidade, gravando em lotes e ignorando concursos já salvos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {fullSyncState.running ? (
              <button
                type="button"
                onClick={stopFullHistorySync}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                <Square className="w-3.5 h-3.5" />
                Pausar importação
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  user ? void startFullHistorySync('todas') : void loginWithGoogle()
                }
                disabled={isSyncing || batchBusy}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-60"
              >
                <DownloadCloud className="w-4 h-4" />
                Importar todas as modalidades
              </button>
            )}
          </div>
        </div>

        {/* Modality Coverage Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {MODALIDADES_LIST.map((m) => {
            const info = catalogInfo?.[m.slug];
            const stored = storedCountByMod[m.slug];
            const totalAvail = info?.latestConcurso ?? 0;
            const pct = totalAvail > 0 ? Math.min(100, Math.round((stored / totalAvail) * 100)) : 0;

            return (
              <div
                key={m.slug}
                className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className={`text-sm font-semibold ${m.corBadgeText}`}>{m.nome}</span>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {loadingInfo && !info
                      ? 'Verificando...'
                      : info
                        ? `${info.totalPages} págs`
                        : '—'}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">Armazenados</span>
                    <span className="font-mono font-semibold">
                      {stored.toLocaleString('pt-BR')} /{' '}
                      {totalAvail > 0 ? totalAvail.toLocaleString('pt-BR') : '—'} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: m.corPrimaria }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    user ? void startFullHistorySync(m.slug) : void loginWithGoogle()
                  }
                  disabled={fullSyncState.running || isSyncing || batchBusy}
                  className="w-full py-1.5 rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Importar tudo de {m.nome}
                </button>
              </div>
            );
          })}
        </div>

        {/* Live Progress */}
        {fullSyncState.running && (
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                {fullSyncState.progress
                  ? `Coletando ${getModalidadeConfig(fullSyncState.progress.modalidade).nome}: página ${fullSyncState.progress.currentPage} de ${fullSyncState.progress.totalPages}`
                  : 'Iniciando varredura no LotoLoto...'}
              </span>
              {fullSyncState.progress && (
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {progressPct}% · {fullSyncState.progress.novos} novos gravados
                </span>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {fullSyncState.lastSummary && (
          <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
            {fullSyncState.lastSummary}
          </div>
        )}

        {fullSyncState.error && (
          <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
            {fullSyncState.error}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Quick Latest Sync + 3h Auto-Sync Status */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold">
              Atualização rápida e agendamento automático
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Busca os 16 concursos mais recentes de cada modalidade para manter a base em dia.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleQuickLatest('todas')}
              disabled={isSyncing || batchBusy || fullSyncState.running}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Atualizar últimas de todas
            </button>

            {MODALIDADES_LIST.map((m) => (
              <button
                key={m.slug}
                type="button"
                onClick={() => void handleQuickLatest(m.slug)}
                disabled={isSyncing || batchBusy || fullSyncState.running}
                className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                {m.nome}
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <p>
              Atualização automática:{' '}
              <strong>
                {configuracao?.atualizacaoAutomatica
                  ? `Ativa a cada ${configuracao.intervaloMinutos} min (${(configuracao.intervaloMinutos / 60).toFixed(1).replace('.0', '')}h)`
                  : 'Desativada'}
              </strong>
            </p>
            {nextAutoSyncAt && configuracao?.atualizacaoAutomatica && (
              <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Próxima execução agendada: {nextAutoSyncAt.toLocaleString('pt-BR')}
              </p>
            )}
          </div>
        </section>

        {/* Custom Page Range Import */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold">
              Importação manual por intervalo de páginas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Importe blocos específicos de até 25 páginas (400 concursos) por chamada.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Modalidade
              <select
                value={batchMod}
                onChange={(e) => setBatchMod(e.target.value as ModalidadeSlug)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {MODALIDADES_LIST.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.nome}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Página inicial
              <input
                type="number"
                min={1}
                max={1000}
                value={fromPage}
                onChange={(e) => setFromPage(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </label>

            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Página final (máx. +24)
              <input
                type="number"
                min={fromPage}
                max={fromPage + 24}
                value={toPage}
                onChange={(e) => setToPage(Math.max(fromPage, Number(e.target.value) || fromPage))}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => void handleBatchPages()}
            disabled={batchBusy || isSyncing || fullSyncState.running}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-60"
          >
            <Database className={`w-4 h-4 ${batchBusy ? 'animate-spin' : ''}`} />
            {batchBusy ? 'Importando lote...' : 'Importar intervalo de páginas'}
          </button>
        </section>
      </div>

      {/* Latest Run Report */}
      {lastReport && (
        <section
          className={`p-4 rounded-xl border text-xs flex items-start gap-3 ${
            lastReport.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
          }`}
        >
          {lastReport.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <p className="font-semibold tabular-nums">
              Encontrados: {lastReport.encontrados} · Novos gravados: {lastReport.novos} ·
              Atualizados: {lastReport.atualizados} · Ignorados (já existentes):{' '}
              {lastReport.ignorados}
            </p>
            {lastReport.errors.length > 0 && <p>{lastReport.errors.join(' | ')}</p>}
          </div>
        </section>
      )}

      {/* Logs Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-display font-semibold">
            Histórico de coletas e logs ({logsAtualizacao.length})
          </h2>
        </div>

        {logsAtualizacao.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhum registro de coleta ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3">Data/Hora</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Modalidade</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Novos</th>
                  <th className="px-4 py-3">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logsAtualizacao.slice(0, 50).map((log) => {
                  const dateStr = log.createdAt?.toDate
                    ? log.createdAt.toDate().toLocaleString('pt-BR')
                    : '—';
                  const statusColor =
                    log.status === 'sucesso'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : log.status === 'parcial'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-700 dark:text-red-400';

                  return (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums whitespace-nowrap">
                        {dateStr}
                      </td>
                      <td className="px-4 py-2.5 text-xs capitalize whitespace-nowrap">
                        {log.tipo}
                      </td>
                      <td className="px-4 py-2.5 text-xs whitespace-nowrap">{log.modalidadeSlug}</td>
                      <td className={`px-4 py-2.5 text-xs font-semibold capitalize ${statusColor}`}>
                        {log.status}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                        {log.concursosNovos}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {log.mensagem}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
