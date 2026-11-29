import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  RefreshCw,
  Save,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { NumberBall } from '../components/NumberBall.tsx';
import { useApp } from '../context/AppContext.tsx';
import {
  combinationCount,
  combinationKey,
  formatDezena,
  generateCombinations,
  MATHEMATICAL_DISCLAIMER,
  MAX_SAVED_COMBINATIONS,
} from '../domain/math.ts';
import { getModalidadeConfig, MODALIDADES_LIST } from '../domain/modalidades.ts';
import { exportCombinationsCsv, exportCombinationsPdf } from '../services/exporters.ts';
import { saveDesdobramento } from '../services/lotteryRepository.ts';

export function GeneratorPage() {
  const { user, loginWithGoogle, activeModalidade, setActiveModalidade, setActivePage } = useApp();
  const modConfig = getModalidadeConfig(activeModalidade);

  const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);
  const [dezenasPorJogo, setDezenasPorJogo] = useState<number>(modConfig.minDezenasAposta);
  const [quantidadeSolicitada, setQuantidadeSolicitada] = useState<number>(10);

  const [generatedGames, setGeneratedGames] = useState<number[][]>([]);
  const [selectedGameKeys, setSelectedGameKeys] = useState<Set<string>>(new Set());
  const [genError, setGenError] = useState<string | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  const [nomeDesdobramento, setNomeDesdobramento] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Reset cleanly when switching modality
  useEffect(() => {
    setSelectedNumbers([]);
    setDezenasPorJogo(modConfig.minDezenasAposta);
    setQuantidadeSolicitada(10);
    setGeneratedGames([]);
    setSelectedGameKeys(new Set());
    setGenError(null);
    setGeneratedAt(null);
    setNomeDesdobramento('');
    setFeedback(null);
  }, [activeModalidade, modConfig.minDezenasAposta]);

  const allNumbers = useMemo(() => {
    const arr: number[] = [];
    for (let i = modConfig.minNumero; i <= modConfig.maxNumero; i++) {
      arr.push(i);
    }
    return arr;
  }, [modConfig.minNumero, modConfig.maxNumero]);

  const totalPossible = useMemo(
    () => combinationCount(selectedNumbers.length, dezenasPorJogo),
    [selectedNumbers.length, dezenasPorJogo],
  );

  const toggleNumber = (num: number) => {
    setSelectedNumbers((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num].sort((a, b) => a - b),
    );
  };

  const selectRandomBase = (qty: number) => {
    const pool = [...allNumbers];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setSelectedNumbers(pool.slice(0, Math.min(qty, pool.length)).sort((a, b) => a - b));
  };

  const handleGenerate = () => {
    setFeedback(null);
    const result = generateCombinations(
      selectedNumbers,
      dezenasPorJogo,
      quantidadeSolicitada,
      modConfig,
    );
    if (!result.ok) {
      setGenError(result.error || 'Não foi possível gerar combinações.');
      return;
    }
    setGenError(null);
    setGeneratedGames(result.combinations);
    setSelectedGameKeys(new Set());
    setGeneratedAt(new Date().toLocaleString('pt-BR'));
    if (!nomeDesdobramento.trim()) {
      setNomeDesdobramento(
        `${modConfig.nome} (${result.sortedBase.length} dez → ${result.combinations.length} jogos)`,
      );
    }
  };

  const removeSingleGame = (key: string) => {
    setGeneratedGames((prev) => prev.filter((g) => combinationKey(g) !== key));
    setSelectedGameKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const toggleGameSelection = (key: string) => {
    setSelectedGameKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const removeSelectedGames = () => {
    if (selectedGameKeys.size === 0) return;
    setGeneratedGames((prev) => prev.filter((g) => !selectedGameKeys.has(combinationKey(g))));
    setSelectedGameKeys(new Set());
  };

  const copyGamesToClipboard = async () => {
    const target =
      selectedGameKeys.size > 0
        ? generatedGames.filter((g) => selectedGameKeys.has(combinationKey(g)))
        : generatedGames;
    if (target.length === 0) return;
    const text = target.map((g) => g.map(formatDezena).join(' ')).join('\n');
    await navigator.clipboard.writeText(text);
    setFeedback(`${target.length} jogo(s) copiados para a área de transferência.`);
  };

  const handleSave = async () => {
    if (generatedGames.length === 0 || saving) return;
    setSaving(true);
    setFeedback(null);
    setGenError(null);
    try {
      const activeUser = user ?? (await loginWithGoogle());
      if (!activeUser) {
        setGenError(
          'Conecte sua conta Google para salvar o desdobramento na nuvem (você já pode copiar ou exportar em CSV/PDF).',
        );
        return;
      }
      await saveDesdobramento(activeUser.uid, {
        modalidadeSlug: activeModalidade,
        nome: nomeDesdobramento || `${modConfig.nome} (${generatedGames.length} jogos)`,
        numerosBase: selectedNumbers,
        dezenasPorJogo,
        combinacoes: generatedGames,
      });
      setFeedback('Desdobramento salvo permanentemente no Firestore.');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro ao salvar desdobramento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Configuration & Number Picker */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold">
                Seleção de dezenas — {modConfig.nome}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {modConfig.descricao}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Modalidade do desdobramento"
                value={activeModalidade}
                onChange={(e) => setActiveModalidade(e.target.value as typeof activeModalidade)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
              >
                {MODALIDADES_LIST.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.nome}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => selectRandomBase(Math.min(modConfig.maxNumero, modConfig.minDezenasAposta + 4))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Sugerir base aleatória
              </button>
              <button
                type="button"
                onClick={() => setSelectedNumbers([])}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Limpar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
            {allNumbers.map((num) => {
              const isSelected = selectedNumbers.includes(num);
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => toggleNumber(num)}
                  className={`h-10 rounded-lg font-mono text-sm font-semibold tabular-nums border transition-colors ${
                    isSelected
                      ? `${modConfig.corBadgeBg} text-white border-transparent`
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                  }`}
                >
                  {formatDezena(num)}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="tabular-nums">
              Dezenas selecionadas: <strong>{selectedNumbers.length}</strong>
            </span>
            <span className="font-mono tabular-nums">
              {selectedNumbers.length > 0 ? selectedNumbers.map(formatDezena).join(' · ') : 'Nenhuma selecionada'}
            </span>
          </div>
        </section>

        {/* Combination Settings & Summary */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-base font-display font-semibold">Configuração do desdobramento</h2>

            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Quantidade de dezenas utilizadas
                <input
                  type="text"
                  readOnly
                  value={`${selectedNumbers.length} dezenas selecionadas`}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-sm font-mono tabular-nums"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Dezenas por combinação ({modConfig.minDezenasAposta} a {modConfig.maxDezenasAposta})
                <input
                  type="number"
                  min={modConfig.minDezenasAposta}
                  max={modConfig.maxDezenasAposta}
                  value={dezenasPorJogo}
                  onChange={(e) =>
                    setDezenasPorJogo(
                      Math.max(
                        modConfig.minDezenasAposta,
                        Math.min(modConfig.maxDezenasAposta, Number(e.target.value) || modConfig.minDezenasAposta),
                      ),
                    )
                  }
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono tabular-nums"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Quantidade de combinações (máx. {MAX_SAVED_COMBINATIONS})
                <input
                  type="number"
                  min={1}
                  max={MAX_SAVED_COMBINATIONS}
                  value={quantidadeSolicitada}
                  onChange={(e) => setQuantidadeSolicitada(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono tabular-nums"
                />
              </label>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Máximo matemático C(n, k):</span>
                <span className="font-mono font-semibold tabular-nums">
                  {totalPossible.toLocaleString('pt-BR')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Dezenas por jogo:</span>
                <span className="font-mono tabular-nums">{dezenasPorJogo}</span>
              </div>
            </div>

            {genError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{genError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-sm font-medium hover:opacity-90 transition-opacity"
            >
              <RefreshCw className="w-4 h-4" />
              {generatedGames.length > 0 ? 'Gerar novamente' : 'Gerar combinações'}
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 pt-4 border-t border-slate-100 dark:border-slate-800">
            {MATHEMATICAL_DISCLAIMER}
          </p>
        </section>
      </div>

      {/* Generated Combinations Output & Save */}
      {generatedGames.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <h2 className="text-base font-display font-semibold">
                Resumo da geração — {modConfig.nome}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {generatedGames.length} jogos gerados · {dezenasPorJogo} dezenas/jogo · Base:{' '}
                {selectedNumbers.length} dezenas · Criado em {generatedAt}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedGameKeys.size > 0 && (
                <button
                  type="button"
                  onClick={removeSelectedGames}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir selecionadas ({selectedGameKeys.size})
                </button>
              )}
              <button
                type="button"
                onClick={() => void copyGamesToClipboard()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Copy className="w-3.5 h-3.5" />
                Copiar {selectedGameKeys.size > 0 ? 'selecionadas' : 'todas'}
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCombinationsCsv(
                    nomeDesdobramento || `Desdobramento ${modConfig.nome}`,
                    modConfig,
                    generatedGames,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCombinationsPdf(
                    nomeDesdobramento || `Desdobramento ${modConfig.nome}`,
                    modConfig,
                    selectedNumbers,
                    generatedGames,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FileText className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
          </div>

          {/* Save Box */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              value={nomeDesdobramento}
              onChange={(e) => setNomeDesdobramento(e.target.value)}
              maxLength={120}
              placeholder="Nome personalizado do desdobramento"
              className="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Salvando...' : 'Salvar desdobramento'}
            </button>
          </div>

          {feedback && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300">
              <span className="flex items-center gap-2">
                <Check className="w-4 h-4" />
                {feedback}
              </span>
              <button
                type="button"
                onClick={() => setActivePage('meus-desdobramentos')}
                className="font-semibold underline"
              >
                Abrir Meus Desdobramentos
              </button>
            </div>
          )}

          {/* Combinations List */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[480px] overflow-y-auto">
            {generatedGames.map((combo, idx) => {
              const key = combinationKey(combo);
              const checked = selectedGameKeys.has(key);
              return (
                <div
                  key={key}
                  className="py-2.5 px-2 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleGameSelection(key)}
                      aria-label={`Selecionar jogo ${idx + 1}`}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span className="font-mono text-xs text-slate-400 w-9 tabular-nums shrink-0">
                      #{idx + 1}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {combo.map((num) => (
                        <NumberBall
                          key={num}
                          numero={num}
                          modalidade={activeModalidade}
                          variant="default"
                          size="sm"
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSingleGame(key)}
                    aria-label={`Remover jogo ${idx + 1}`}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
