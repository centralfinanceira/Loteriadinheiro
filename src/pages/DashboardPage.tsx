import { useMemo } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  Grid3X3,
  History,
  LogIn,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { NumberBall } from '../components/NumberBall.tsx';
import { useApp } from '../context/AppContext.tsx';
import { formatDezena } from '../domain/math.ts';
import { getModalidadeConfig } from '../domain/modalidades.ts';
import { analyzeFrequency } from '../domain/statistics.ts';

function formatIsoDateBr(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function DashboardPage() {
  const {
    user,
    loginWithGoogle,
    activeModalidade,
    resultados,
    desdobramentos,
    conferencias,
    logsAtualizacao,
    configuracao,
    nextAutoSyncAt,
    setActivePage,
    isSyncing,
    triggerManualSync,
    dataLoading,
  } = useApp();

  const modConfig = getModalidadeConfig(activeModalidade);

  const resultadosDaModalidade = useMemo(
    () =>
      resultados
        .filter((r) => r.modalidadeSlug === activeModalidade)
        .sort((a, b) => b.numeroConcurso - a.numeroConcurso),
    [resultados, activeModalidade],
  );

  const ultimoResultado = resultadosDaModalidade[0] ?? null;

  const totalDesdobramentos = desdobramentos.length;
  const totalJogosRegistrados = useMemo(
    () => desdobramentos.reduce((acc, dp) => acc + (dp.quantidadeJogos || 0), 0),
    [desdobramentos],
  );

  const ultimaAtualizacao = useMemo(() => {
    const latestLog = logsAtualizacao[0];
    if (!latestLog?.createdAt?.toDate) return 'Ainda não sincronizado';
    return latestLog.createdAt.toDate().toLocaleString('pt-BR');
  }, [logsAtualizacao]);

  const frequencySummary = useMemo(() => {
    if (resultadosDaModalidade.length === 0) return null;
    const minC = resultadosDaModalidade[resultadosDaModalidade.length - 1].numeroConcurso;
    const maxC = resultadosDaModalidade[0].numeroConcurso;
    return analyzeFrequency(resultadosDaModalidade, modConfig, minC, maxC);
  }, [resultadosDaModalidade, modConfig]);

  const chartData = useMemo(() => {
    if (!frequencySummary) return [];
    return frequencySummary.maisFrequentes.map((item) => ({
      dezena: formatDezena(item.numero),
      ocorrencias: item.ocorrencias,
      percentual: Number(item.percentualConcursos.toFixed(1)),
    }));
  }, [frequencySummary]);

  return (
    <div className="space-y-8">
      {/* Empty / First Sync Banner */}
      {!dataLoading && resultados.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {user ? 'Base de concursos vazia' : 'Acesso aberto — Sincronização na nuvem opcional'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {user
                ? 'Conecte-se ao LotoLoto para importar os últimos concursos oficiais de Mega-Sena, Lotofácil e Quina diretamente para o Firestore.'
                : 'Você já pode gerar desdobramentos e exportar em CSV/PDF livremente. Para importar resultados do LotoLoto e salvar seus dados no Firestore, conecte sua conta Google.'}
            </p>
          </div>
          {user ? (
            <button
              type="button"
              onClick={() => void triggerManualSync('todas')}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Coletando...' : 'Importar últimos resultados'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void loginWithGoogle()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-sm font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              Conectar Google para sincronizar
            </button>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Modalidade selecionada</p>
          <p className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
            {modConfig.nome}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Último concurso:{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {ultimoResultado ? `#${ultimoResultado.numeroConcurso}` : '—'}
            </span>{' '}
            · {ultimoResultado ? formatIsoDateBr(ultimoResultado.dataSorteio) : 'Sem dados'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Concursos armazenados</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {resultadosDaModalidade.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Total geral na base: {resultados.length} concursos
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Desdobramentos e jogos</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {totalDesdobramentos}{' '}
            <span className="text-sm font-sans font-normal text-slate-500 dark:text-slate-400">
              salvos
            </span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalJogosRegistrados} jogos registrados · {conferencias.length} conferências
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Última atualização dos dados</p>
          <p className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50 pt-1">
            {ultimaAtualizacao}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {configuracao?.atualizacaoAutomatica && nextAutoSyncAt
              ? `Auto (${Math.round((configuracao.intervaloMinutos || 180) / 60)}h): próx. ${nextAutoSyncAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
              : 'Fonte: LotoLoto (lotoloto.com.br)'}
          </p>
        </div>
      </section>

      {/* Latest Draw Highlight + Quick Shortcuts */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                Último resultado disponível — {modConfig.nome}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {ultimoResultado
                  ? `Concurso ${ultimoResultado.numeroConcurso} · Sorteado em ${formatIsoDateBr(ultimoResultado.dataSorteio)} · ${ultimoResultado.acumulou ? 'Acumulou' : 'Teve ganhadores'}`
                  : 'Nenhum resultado armazenado para esta modalidade.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('historico')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
            >
              Ver histórico completo
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {ultimoResultado ? (
            <div className="flex flex-wrap gap-2">
              {ultimoResultado.dezenas.map((num) => (
                <NumberBall
                  key={num}
                  numero={num}
                  modalidade={activeModalidade}
                  variant="selected"
                  size="lg"
                />
              ))}
            </div>
          ) : (
            <div className="py-6 text-sm text-slate-500 dark:text-slate-400">
              Clique em "Atualizar" no topo para carregar os resultados oficiais.
            </div>
          )}

          {/* Top 10 Frequency Bar Chart */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Top 10 dezenas mais sorteadas nos concursos armazenados
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {frequencySummary
                  ? `${frequencySummary.totalConcursosAnalisados} concursos`
                  : '—'}
              </span>
            </div>

            {chartData.length > 0 ? (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="dezena" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: unknown) => [`${String(value)} ocorrências`, 'Frequência']}
                      labelFormatter={(label) => `Dezena ${String(label)}`}
                    />
                    <Bar
                      dataKey="ocorrencias"
                      fill={modConfig.corPrimaria}
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-40 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Sem concursos suficientes para exibir gráfico.
              </div>
            )}
          </div>
        </div>

        {/* Shortcuts & Recent Draws */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
              Atalhos rápidos
            </h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setActivePage('estatisticas')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-sm font-medium transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <BarChart3 className="w-4 h-4 text-slate-500" />
                  Análise estatística
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => setActivePage('desdobramento')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-sm font-medium transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Grid3X3 className="w-4 h-4 text-slate-500" />
                  Gerar desdobramento
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => setActivePage('conferencia')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-sm font-medium transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-slate-500" />
                  Conferir jogos
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => setActivePage('atualizacao')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-sm font-medium transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Database className="w-4 h-4 text-slate-500" />
                  Sincronizar LotoLoto
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" />
                Concursos recentes
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">{modConfig.nome}</span>
            </div>

            {resultadosDaModalidade.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {resultadosDaModalidade.slice(0, 5).map((r) => (
                  <div key={r.id} className="py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        Concurso {r.numeroConcurso}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatIsoDateBr(r.dataSorteio)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {r.dezenas.map((n) => (
                        <NumberBall key={n} numero={n} variant="muted" size="sm" />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum concurso armazenado ainda.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
