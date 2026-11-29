import { useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { NumberBall } from '../components/NumberBall.tsx';
import { useApp } from '../context/AppContext.tsx';
import { getModalidadeConfig, MODALIDADES_LIST, type ModalidadeSlug } from '../domain/modalidades.ts';
import { syncSingleContestFromLotoLoto } from '../services/lotolotoClient.ts';

function formatIsoDateBr(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function HistoryPage() {
  const {
    user,
    activeModalidade,
    setActiveModalidade,
    resultados,
    existingResultadoIds,
  } = useApp();

  const [filterMod, setFilterMod] = useState<'todas' | ModalidadeSlug>(activeModalidade);
  const [searchContest, setSearchContest] = useState<string>('');
  const [fetchContestNum, setFetchContestNum] = useState<string>('');
  const [fetchingNum, setFetchingNum] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return resultados
      .filter((r) => {
        if (filterMod !== 'todas' && r.modalidadeSlug !== filterMod) return false;
        if (searchContest.trim()) {
          return String(r.numeroConcurso).includes(searchContest.trim());
        }
        return true;
      })
      .sort((a, b) => b.numeroConcurso - a.numeroConcurso);
  }, [resultados, filterMod, searchContest]);

  // Duplicate check across local snapshot (deterministic doc ID prevents duplicates in DB)
  const duplicateCount = useMemo(() => {
    const seen = new Set<string>();
    let dups = 0;
    for (const r of resultados) {
      const key = `${r.modalidadeSlug}_${r.numeroConcurso}`;
      if (seen.has(key)) dups++;
      seen.add(key);
    }
    return dups;
  }, [resultados]);

  const handleFetchSpecific = async (modSlug: ModalidadeSlug, numero: number, overwrite: boolean) => {
    if (!user || fetchingNum !== null || !Number.isInteger(numero) || numero < 1) return;
    setFetchingNum(numero);
    setFeedback(null);
    try {
      const report = await syncSingleContestFromLotoLoto(
        user.uid,
        modSlug,
        numero,
        existingResultadoIds,
        overwrite,
      );
      setFeedback(
        report.ok
          ? `Concurso ${numero} (${getModalidadeConfig(modSlug).nome}): ${report.novos > 0 ? 'adicionado' : 'atualizado'} com sucesso.`
          : report.errors[0] || `Concurso ${numero} não encontrado.`,
      );
    } finally {
      setFetchingNum(null);
    }
  };

  const targetFetchMod: ModalidadeSlug = filterMod === 'todas' ? activeModalidade : filterMod;

  return (
    <div className="space-y-6">
      {/* Search & Specific Contest Fetch */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filtrar modalidade no histórico"
              value={filterMod}
              onChange={(e) => {
                const v = e.target.value as 'todas' | ModalidadeSlug;
                setFilterMod(v);
                if (v !== 'todas') setActiveModalidade(v);
              }}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium"
            >
              <option value="todas">Todas as modalidades</option>
              {MODALIDADES_LIST.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.nome}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchContest}
                onChange={(e) => setSearchContest(e.target.value)}
                placeholder="Pesquisar nº concurso..."
                className="pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums w-48"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={1}
              value={fetchContestNum}
              onChange={(e) => setFetchContestNum(e.target.value)}
              placeholder={`Buscar ${getModalidadeConfig(targetFetchMod).nome} nº...`}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums w-48"
            />
            <button
              type="button"
              onClick={() =>
                void handleFetchSpecific(targetFetchMod, Number.parseInt(fetchContestNum, 10), true)
              }
              disabled={fetchingNum !== null || !fetchContestNum}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingNum !== null ? 'animate-spin' : ''}`} />
              Importar concurso
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="tabular-nums">
            Exibindo {filtered.length} de {resultados.length} concursos armazenados
          </span>
          <span className="tabular-nums">
            Verificação de integridade: {duplicateCount} registros duplicados encontrados
          </span>
        </div>

        {feedback && (
          <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200">
            {feedback}
          </div>
        )}
      </section>

      {/* Contests Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhum concurso encontrado. Use a busca acima ou sincronize na aba Atualização de dados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3">Modalidade</th>
                  <th className="px-4 py-3">Concurso</th>
                  <th className="px-4 py-3">Data do sorteio</th>
                  <th className="px-4 py-3">Dezenas sorteadas</th>
                  <th className="px-4 py-3">Fonte</th>
                  <th className="px-4 py-3">Atualizado em</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.slice(0, 150).map((r) => {
                  const mod = getModalidadeConfig(r.modalidadeSlug);
                  const updatedStr = r.updatedAt?.toDate
                    ? r.updatedAt.toDate().toLocaleDateString('pt-BR')
                    : '—';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`text-xs font-semibold ${mod.corBadgeText}`}>
                          {mod.nome}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                        #{r.numeroConcurso}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatIsoDateBr(r.dataSorteio)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {r.dezenas.map((n) => (
                            <NumberBall
                              key={n}
                              numero={n}
                              modalidade={r.modalidadeSlug}
                              variant="default"
                              size="sm"
                            />
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {r.fonte}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {updatedStr}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            void handleFetchSpecific(r.modalidadeSlug, r.numeroConcurso, true)
                          }
                          disabled={fetchingNum !== null}
                          title="Revalidar concurso no LotoLoto"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${fetchingNum === r.numeroConcurso ? 'animate-spin' : ''}`}
                          />
                          Revalidar
                        </button>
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
