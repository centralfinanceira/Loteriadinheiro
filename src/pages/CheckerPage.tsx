import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  History,
  Play,
  Trash2,
} from 'lucide-react';
import { NumberBall } from '../components/NumberBall.tsx';
import { useApp } from '../context/AppContext.tsx';
import { conferirJogos, parseManualGames } from '../domain/conferencia.ts';
import { formatDezena } from '../domain/math.ts';
import { getModalidadeConfig, MODALIDADES_LIST } from '../domain/modalidades.ts';
import {
  deleteConferencia,
  fetchCombinacoesByDesdobramento,
  saveConferencia,
  type StoredConferencia,
} from '../services/lotteryRepository.ts';

export function CheckerPage() {
  const {
    user,
    activeModalidade,
    setActiveModalidade,
    resultados,
    desdobramentos,
    conferencias,
    selectedDpForCheck,
    setSelectedDpForCheck,
  } = useApp();

  const modConfig = getModalidadeConfig(activeModalidade);

  const modResultados = useMemo(
    () =>
      resultados
        .filter((r) => r.modalidadeSlug === activeModalidade)
        .sort((a, b) => b.numeroConcurso - a.numeroConcurso),
    [resultados, activeModalidade],
  );

  const modDesdobramentos = useMemo(
    () => desdobramentos.filter((d) => d.modalidadeSlug === activeModalidade),
    [desdobramentos, activeModalidade],
  );

  const [selectedConcursoNum, setSelectedConcursoNum] = useState<number>(
    modResultados[0]?.numeroConcurso ?? 0,
  );
  const [sourceType, setSourceType] = useState<'desdobramento' | 'manual'>(
    selectedDpForCheck ? 'desdobramento' : modDesdobramentos.length > 0 ? 'desdobramento' : 'manual',
  );
  const [selectedDpId, setSelectedDpId] = useState<string>(
    selectedDpForCheck ?? modDesdobramentos[0]?.id ?? '',
  );
  const [manualInput, setManualInput] = useState<string>('');
  const [manualLabel, setManualLabel] = useState<string>('Aposta manual');

  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<Omit<StoredConferencia, 'id' | 'ownerId'> | null>(
    null,
  );

  useEffect(() => {
    setSelectedConcursoNum(modResultados[0]?.numeroConcurso ?? 0);
    if (selectedDpForCheck) {
      setSourceType('desdobramento');
      setSelectedDpId(selectedDpForCheck);
      setSelectedDpForCheck(null);
    } else if (modDesdobramentos.length > 0 && !modDesdobramentos.some((d) => d.id === selectedDpId)) {
      setSelectedDpId(modDesdobramentos[0].id);
    }
  }, [activeModalidade, modResultados, modDesdobramentos, selectedDpForCheck, selectedDpId, setSelectedDpForCheck]);

  const selectedConcurso = useMemo(
    () => modResultados.find((r) => r.numeroConcurso === selectedConcursoNum) ?? null,
    [modResultados, selectedConcursoNum],
  );

  const handleCheck = async () => {
    if (!user || !selectedConcurso || running) return;
    setErrorMsg(null);
    setRunning(true);

    try {
      let jogos: number[][] = [];
      let dpNome = manualLabel.trim() || 'Aposta manual';
      let dpId = '';
      let currentTotalConf = 0;

      if (sourceType === 'desdobramento') {
        const dp = modDesdobramentos.find((d) => d.id === selectedDpId);
        if (!dp) {
          setErrorMsg('Selecione um desdobramento válido.');
          return;
        }
        const combos = await fetchCombinacoesByDesdobramento(user.uid, dp.id);
        if (combos.length === 0) {
          setErrorMsg('Nenhuma combinação encontrada neste desdobramento.');
          return;
        }
        jogos = combos.map((c) => c.dezenas);
        dpNome = dp.nome;
        dpId = dp.id;
        currentTotalConf = dp.totalConferencias || 0;
      } else {
        const parsed = parseManualGames(manualInput, modConfig);
        if (parsed.errors.length > 0) {
          setErrorMsg(parsed.errors.join(' '));
          return;
        }
        if (parsed.validGames.length === 0) {
          setErrorMsg('Insira pelo menos um jogo válido para conferir.');
          return;
        }
        if (parsed.validGames.length > 500) {
          setErrorMsg('Limite máximo de 500 jogos manuais por conferência.');
          return;
        }
        jogos = parsed.validGames;
      }

      const resultado = conferirJogos(jogos, selectedConcurso.dezenas, modConfig);

      await saveConferencia(user.uid, {
        modalidadeSlug: activeModalidade,
        concursoNumero: selectedConcurso.numeroConcurso,
        dataSorteio: selectedConcurso.dataSorteio,
        dezenasSorteadas: selectedConcurso.dezenas,
        tipoOrigem: sourceType,
        desdobramentoId: dpId,
        desdobramentoNome: dpNome,
        totalJogos: resultado.totalJogos,
        totalPremiados: resultado.totalPremiados,
        melhorAcerto: resultado.melhorAcerto,
        resumoAcertos: resultado.resumoAcertos,
        jogosConferidos: resultado.jogosConferidos,
        currentTotalConferencias: currentTotalConf,
      });

      setActiveResult({
        modalidadeSlug: activeModalidade,
        concursoNumero: selectedConcurso.numeroConcurso,
        dataSorteio: selectedConcurso.dataSorteio,
        dezenasSorteadas: selectedConcurso.dezenas,
        tipoOrigem: sourceType,
        desdobramentoId: dpId,
        desdobramentoNome: dpNome,
        totalJogos: resultado.totalJogos,
        totalPremiados: resultado.totalPremiados,
        melhorAcerto: resultado.melhorAcerto,
        resumoAcertos: resultado.resumoAcertos,
        jogosConferidos: resultado.jogosConferidos,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao executar conferência.');
    } finally {
      setRunning(false);
    }
  };

  const sortedResumoKeys = useMemo(() => {
    if (!activeResult) return [];
    return Object.keys(activeResult.resumoAcertos).sort((a, b) => Number(b) - Number(a));
  }, [activeResult]);

  return (
    <div className="space-y-6">
      {/* Setup Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            1. Modalidade
            <select
              value={activeModalidade}
              onChange={(e) => setActiveModalidade(e.target.value as typeof activeModalidade)}
              className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              {MODALIDADES_LIST.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            2. Concurso oficial ({modResultados.length} disponíveis)
            <select
              value={selectedConcursoNum}
              onChange={(e) => setSelectedConcursoNum(Number(e.target.value))}
              className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
            >
              {modResultados.length === 0 ? (
                <option value={0}>Nenhum concurso armazenado</option>
              ) : (
                modResultados.map((r) => (
                  <option key={r.id} value={r.numeroConcurso}>
                    Concurso {r.numeroConcurso} ({r.dataSorteio})
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            3. Origem dos jogos
            <div className="mt-1.5 grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setSourceType('desdobramento')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                  sourceType === 'desdobramento'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Desdobramento salvo
              </button>
              <button
                type="button"
                onClick={() => setSourceType('manual')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                  sourceType === 'manual'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Inserção manual
              </button>
            </div>
          </div>
        </div>

        {sourceType === 'desdobramento' ? (
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Selecionar desdobramento salvo ({modDesdobramentos.length} em {modConfig.nome})
            <select
              value={selectedDpId}
              onChange={(e) => setSelectedDpId(e.target.value)}
              className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              {modDesdobramentos.length === 0 ? (
                <option value="">Nenhum desdobramento salvo nesta modalidade</option>
              ) : (
                modDesdobramentos.map((dp) => (
                  <option key={dp.id} value={dp.id}>
                    {dp.nome} ({dp.quantidadeJogos} jogos de {dp.dezenasPorJogo} dezenas)
                  </option>
                ))
              )}
            </select>
          </label>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Identificação da aposta manual
              <input
                type="text"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                maxLength={120}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Jogos (um jogo por linha, dezenas separadas por espaço, vírgula ou hífen)
              <textarea
                rows={4}
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder={`Ex: ${Array.from({ length: modConfig.dezenasSorteadas }, (_, i) => formatDezena(i + 1)).join(' ')}`}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </label>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          {selectedConcurso ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>Dezenas sorteadas no concurso {selectedConcurso.numeroConcurso}:</span>
              <div className="flex flex-wrap gap-1">
                {selectedConcurso.dezenas.map((n) => (
                  <NumberBall key={n} numero={n} modalidade={activeModalidade} variant="selected" size="sm" />
                ))}
              </div>
            </div>
          ) : (
            <span className="text-xs text-slate-500">
              Sincronize os resultados na aba Atualização de dados para conferir.
            </span>
          )}

          <button
            type="button"
            onClick={() => void handleCheck()}
            disabled={running || !selectedConcurso}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            {running ? 'Conferindo...' : 'Executar conferência'}
          </button>
        </div>
      </section>

      {/* Active Result View */}
      {activeResult && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-display font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Resultado da conferência — {activeResult.desdobramentoNome}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {getModalidadeConfig(activeResult.modalidadeSlug).nome} · Concurso{' '}
                {activeResult.concursoNumero} ({activeResult.dataSorteio}) · {activeResult.totalJogos}{' '}
                jogos conferidos · {activeResult.totalPremiados} premiados
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {activeResult.dezenasSorteadas.map((n) => (
                <NumberBall
                  key={n}
                  numero={n}
                  modalidade={activeResult.modalidadeSlug}
                  variant="selected"
                  size="sm"
                />
              ))}
            </div>
          </div>

          {/* Grouped Hits Summary */}
          <div className="flex flex-wrap gap-3">
            {sortedResumoKeys.map((hitsKey) => (
              <div
                key={hitsKey}
                className="px-4 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <span className="text-slate-500 dark:text-slate-400">{hitsKey} acertos: </span>
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {activeResult.resumoAcertos[hitsKey]} jogo(s)
                </strong>
              </div>
            ))}
          </div>

          {/* Individual Games Ranked by Hits */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
            {activeResult.jogosConferidos.map((j) => {
              const hitSet = new Set(j.acertadas);
              return (
                <div
                  key={j.indice}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-400 w-10 tabular-nums shrink-0">
                      #{j.indice}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {j.dezenas.map((n) => (
                        <NumberBall
                          key={n}
                          numero={n}
                          variant={hitSet.has(n) ? 'hit' : 'muted'}
                          size="sm"
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
                    <span className="font-mono font-semibold">
                      {j.acertos} acerto(s)
                    </span>
                    <span
                      className={
                        j.premiado
                          ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {j.faixa}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Historical Checks */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-display font-semibold flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            Histórico de conferências salvas ({conferencias.length})
          </h2>
        </div>

        {conferencias.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhuma conferência registrada ainda.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {conferencias.map((conf) => (
              <div
                key={conf.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <button
                  type="button"
                  onClick={() => setActiveResult(conf)}
                  className="text-left space-y-1 flex-1"
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {conf.desdobramentoNome}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {getModalidadeConfig(conf.modalidadeSlug).nome} · Concurso {conf.concursoNumero}{' '}
                    ({conf.dataSorteio}) · Melhor acerto: {conf.melhorAcerto} · Premiados:{' '}
                    {conf.totalPremiados}/{conf.totalJogos}
                  </p>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveResult(conf)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Ver detalhes
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteConferencia(conf.id)}
                    aria-label="Excluir conferência"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
