import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  FileText,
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
import { getModalidadeConfig, MODALIDADES_LIST } from '../domain/modalidades.ts';
import { analyzeFrequency } from '../domain/statistics.ts';
import { exportStatisticsCsv, exportStatisticsPdf } from '../services/exporters.ts';
import { syncRangeFromLotoLoto } from '../services/lotolotoClient.ts';

type SortField = 'numero' | 'ocorrencias' | 'ranking' | 'atrasoConcursos';

export function StatisticsPage() {
  const {
    user,
    activeModalidade,
    setActiveModalidade,
    resultados,
    existingResultadoIds,
  } = useApp();

  const modConfig = getModalidadeConfig(activeModalidade);

  const modResultados = useMemo(
    () =>
      resultados
        .filter((r) => r.modalidadeSlug === activeModalidade)
        .sort((a, b) => a.numeroConcurso - b.numeroConcurso),
    [resultados, activeModalidade],
  );

  const minStored = modResultados[0]?.numeroConcurso ?? 1;
  const maxStored = modResultados[modResultados.length - 1]?.numeroConcurso ?? 1;

  const [concursoInicio, setConcursoInicio] = useState<number>(minStored);
  const [concursoFim, setConcursoFim] = useState<number>(maxStored);
  const [sortField, setSortField] = useState<SortField>('ocorrencias');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [fetchingMissing, setFetchingMissing] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);

  useEffect(() => {
    setConcursoInicio(minStored);
    setConcursoFim(maxStored);
    setFetchMsg(null);
  }, [activeModalidade, minStored, maxStored]);

  const analysis = useMemo(() => {
    return analyzeFrequency(
      modResultados,
      modConfig,
      concursoInicio || 1,
      concursoFim || 1,
    );
  }, [modResultados, modConfig, concursoInicio, concursoFim]);

  const sortedStats = useMemo(() => {
    const copy = [...analysis.stats];
    copy.sort((a, b) => {
      const diff = a[sortField] - b[sortField];
      if (diff !== 0) return sortAsc ? diff : -diff;
      return a.numero - b.numero;
    });
    return copy;
  }, [analysis.stats, sortField, sortAsc]);

  const chartData = useMemo(
    () =>
      analysis.stats.map((s) => ({
        dezena: formatDezena(s.numero),
        ocorrencias: s.ocorrencias,
        percentual: Number(s.percentualDezenas.toFixed(2)),
      })),
    [analysis.stats],
  );

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'numero' || field === 'ranking');
    }
  };

  const applyQuickRange = (count: number | 'all') => {
    if (modResultados.length === 0) return;
    if (count === 'all') {
      setConcursoInicio(minStored);
      setConcursoFim(maxStored);
    } else {
      const sliceStart = Math.max(0, modResultados.length - count);
      setConcursoInicio(modResultados[sliceStart].numeroConcurso);
      setConcursoFim(maxStored);
    }
  };

  const handleFetchMissingRange = async () => {
    if (!user || fetchingMissing) return;
    const start = Math.min(concursoInicio, concursoFim);
    const end = Math.max(concursoInicio, concursoFim);
    if (end - start + 1 > 40) {
      setFetchMsg(
        'Para buscar concursos específicos diretamente, selecione um intervalo de até 40 concursos (ou importe páginas em Atualização de dados).',
      );
      return;
    }
    setFetchingMissing(true);
    setFetchMsg(null);
    try {
      const report = await syncRangeFromLotoLoto(
        user.uid,
        activeModalidade,
        start,
        end,
        existingResultadoIds,
      );
      setFetchMsg(
        report.ok
          ? `${report.encontrados} concursos verificados no LotoLoto · ${report.novos} novos salvos.`
          : report.errors[0] || 'Não foi possível completar o intervalo.',
      );
    } finally {
      setFetchingMissing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Modalidade
              <select
                value={activeModalidade}
                onChange={(e) => setActiveModalidade(e.target.value as typeof activeModalidade)}
                className="ml-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                {MODALIDADES_LIST.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.nome}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Concurso inicial
              <input
                type="number"
                min={1}
                value={concursoInicio}
                onChange={(e) => setConcursoInicio(Math.max(1, Number(e.target.value) || 1))}
                className="ml-2 w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Concurso final
              <input
                type="number"
                min={1}
                value={concursoFim}
                onChange={(e) => setConcursoFim(Math.max(1, Number(e.target.value) || 1))}
                className="ml-2 w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportStatisticsCsv(analysis)}
              disabled={analysis.totalConcursosAnalisados === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={() => exportStatisticsPdf(analysis)}
              disabled={analysis.totalConcursosAnalisados === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              Exportar PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Atalhos de período:</span>
          {[10, 16, 30, 50].map((qty) => (
            <button
              key={qty}
              type="button"
              onClick={() => applyQuickRange(qty)}
              className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              Últimos {qty}
            </button>
          ))}
          <button
            type="button"
            onClick={() => applyQuickRange('all')}
            className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            Todos armazenados ({modResultados.length})
          </button>
        </div>

        {!analysis.dadosCompletos && (
          <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Dados parciais no intervalo selecionado</p>
                <p>
                  Há {analysis.totalConcursosAnalisados} concursos armazenados de{' '}
                  {analysis.totalConcursosEsperados} esperados ({analysis.concursosFaltantesNoIntervalo}{' '}
                  ausentes entre #{analysis.concursoInicio} e #{analysis.concursoFim}).
                </p>
                {fetchMsg && <p className="mt-1 font-medium">{fetchMsg}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleFetchMissingRange()}
              disabled={fetchingMissing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingMissing ? 'animate-spin' : ''}`} />
              {fetchingMissing ? 'Buscando...' : 'Coletar intervalo no LotoLoto'}
            </button>
          </div>
        )}
      </section>

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Concursos analisados</p>
          <p className="text-2xl font-mono font-bold tabular-nums mt-1">
            {analysis.totalConcursosAnalisados}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {analysis.dadosCompletos ? 'Intervalo completo' : 'Intervalo parcial'}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total de dezenas sorteadas</p>
          <p className="text-2xl font-mono font-bold tabular-nums mt-1">
            {analysis.totalDezenasSorteadas}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {modConfig.dezenasSorteadas} por concurso
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Dezena líder</p>
          <p className="text-2xl font-mono font-bold tabular-nums mt-1">
            {analysis.maisFrequentes[0] ? formatDezena(analysis.maisFrequentes[0].numero) : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {analysis.maisFrequentes[0]?.ocorrencias ?? 0} ocorrências
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Números ausentes</p>
          <p className="text-2xl font-mono font-bold tabular-nums mt-1">
            {analysis.numerosAusentes.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            0 aparições no período
          </p>
        </div>
      </section>

      {/* Bar Chart */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-display font-semibold">
            Frequência de todas as dezenas ({formatDezena(modConfig.minNumero)} a{' '}
            {formatDezena(modConfig.maxNumero)})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Passe o cursor nas barras para ver o percentual
          </span>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
              <XAxis dataKey="dezena" tick={{ fontSize: 10 }} interval={modConfig.maxNumero > 60 ? 2 : 1} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value: unknown, _name, props) => [
                  `${String(value)} vezes (${String(props?.payload?.percentual ?? 0)}% das dezenas)`,
                  'Ocorrências',
                ]}
                labelFormatter={(label) => `Dezena ${String(label)}`}
              />
              <Bar dataKey="ocorrencias" fill={modConfig.corPrimaria} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Ranking Highlights & Missing Numbers */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">10 dezenas mais frequentes</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {analysis.maisFrequentes.map((item) => (
              <div key={item.numero} className="py-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-slate-400 w-6 tabular-nums">{item.ranking}º</span>
                  <NumberBall numero={item.numero} modalidade={activeModalidade} variant="selected" size="sm" />
                </div>
                <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {item.ocorrencias}x · {item.percentualConcursos.toFixed(1)}%
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">10 dezenas menos frequentes</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {analysis.menosFrequentes.map((item) => (
              <div key={item.numero} className="py-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-slate-400 w-6 tabular-nums">{item.ranking}º</span>
                  <NumberBall numero={item.numero} variant="muted" size="sm" />
                </div>
                <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {item.ocorrencias}x · {item.percentualConcursos.toFixed(1)}%
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold">Números ausentes no período</h3>
          {analysis.numerosAusentes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Todas as dezenas possíveis ({formatDezena(modConfig.minNumero)} a{' '}
              {formatDezena(modConfig.maxNumero)}) apareceram pelo menos uma vez neste intervalo.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {analysis.numerosAusentes.map((item) => (
                <NumberBall key={item.numero} numero={item.numero} variant="muted" size="sm" />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Complete Table of All Numbers */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-display font-semibold">
            Tabela completa de dezenas ({analysis.stats.length} números)
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Clique nos cabeçalhos para ordenar
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('numero')}
                    className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-white"
                  >
                    Número
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('ocorrencias')}
                    className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-white"
                  >
                    Ocorrências
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">% das dezenas</th>
                <th className="px-4 py-3 text-right">% dos concursos</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('ranking')}
                    className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-white"
                  >
                    Ranking
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('atrasoConcursos')}
                    className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-white"
                  >
                    Atraso
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedStats.map((row) => (
                <tr
                  key={row.numero}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="px-4 py-2.5">
                    <NumberBall
                      numero={row.numero}
                      modalidade={activeModalidade}
                      variant={row.ocorrencias === 0 ? 'muted' : 'default'}
                      size="sm"
                    />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                    {row.ocorrencias}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {row.percentualDezenas.toFixed(2)}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {row.percentualConcursos.toFixed(2)}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {row.ranking}º
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {row.atrasoConcursos}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
