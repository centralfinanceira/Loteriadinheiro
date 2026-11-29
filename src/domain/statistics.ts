import type { ModalidadeConfig } from './modalidades.ts';

export interface DrawRecord {
  modalidadeSlug: string;
  numeroConcurso: number;
  dataSorteio: string;
  dezenas: number[];
  acumulou?: boolean;
  fonte?: string;
}

export interface NumberFrequencyStat {
  numero: number;
  ocorrencias: number;
  percentualDezenas: number; // % of total drawn numbers (sum of all = 100%)
  percentualConcursos: number; // % of contests where this number appeared
  ranking: number; // 1 = most frequent
  ultimoConcursoVisto: number | null;
  atrasoConcursos: number; // contests since last drawn inside range
}

export interface FrequencyAnalysisResult {
  modalidade: ModalidadeConfig;
  concursoInicio: number;
  concursoFim: number;
  totalConcursosAnalisados: number;
  totalConcursosEsperados: number;
  concursosFaltantesNoIntervalo: number;
  dadosCompletos: boolean;
  totalDezenasSorteadas: number;
  stats: NumberFrequencyStat[];
  maisFrequentes: NumberFrequencyStat[];
  menosFrequentes: NumberFrequencyStat[];
  numerosAusentes: NumberFrequencyStat[];
}

export function analyzeFrequency(
  resultados: DrawRecord[],
  modalidade: ModalidadeConfig,
  concursoInicio: number,
  concursoFim: number,
): FrequencyAnalysisResult {
  const inicio = Math.min(concursoInicio, concursoFim);
  const fim = Math.max(concursoInicio, concursoFim);

  // Filter strictly by modality and range, deduplicate by numeroConcurso
  const byContest = new Map<number, DrawRecord>();
  for (const r of resultados) {
    if (
      r.modalidadeSlug === modalidade.slug &&
      r.numeroConcurso >= inicio &&
      r.numeroConcurso <= fim &&
      Array.isArray(r.dezenas) &&
      r.dezenas.length === modalidade.dezenasSorteadas
    ) {
      if (!byContest.has(r.numeroConcurso)) {
        byContest.set(r.numeroConcurso, r);
      }
    }
  }

  const orderedContests = Array.from(byContest.values()).sort(
    (a, b) => a.numeroConcurso - b.numeroConcurso,
  );

  const counts = new Map<number, number>();
  const lastSeen = new Map<number, number>();
  for (let n = modalidade.minNumero; n <= modalidade.maxNumero; n++) {
    counts.set(n, 0);
  }

  for (const contest of orderedContests) {
    // Count each number at most once per draw
    const uniqueInDraw = new Set<number>();
    for (const num of contest.dezenas) {
      if (num >= modalidade.minNumero && num <= modalidade.maxNumero) {
        uniqueInDraw.add(num);
      }
    }
    for (const num of uniqueInDraw) {
      counts.set(num, (counts.get(num) ?? 0) + 1);
      lastSeen.set(num, contest.numeroConcurso);
    }
  }

  const totalConcursosAnalisados = orderedContests.length;
  const totalConcursosEsperados = fim >= inicio ? fim - inicio + 1 : 0;
  const concursosFaltantesNoIntervalo = Math.max(0, totalConcursosEsperados - totalConcursosAnalisados);
  const totalDezenasSorteadas = totalConcursosAnalisados * modalidade.dezenasSorteadas;
  const highestAnalyzedContest =
    orderedContests.length > 0
      ? orderedContests[orderedContests.length - 1].numeroConcurso
      : fim;

  // Build unsorted stats first
  const rawStats: Omit<NumberFrequencyStat, 'ranking'>[] = [];
  for (let n = modalidade.minNumero; n <= modalidade.maxNumero; n++) {
    const ocorrencias = counts.get(n) ?? 0;
    const percentualDezenas =
      totalDezenasSorteadas > 0 ? (ocorrencias / totalDezenasSorteadas) * 100 : 0;
    const percentualConcursos =
      totalConcursosAnalisados > 0 ? (ocorrencias / totalConcursosAnalisados) * 100 : 0;
    const ultimoVisto = lastSeen.get(n) ?? null;
    const atrasoConcursos =
      ultimoVisto !== null && totalConcursosAnalisados > 0
        ? orderedContests.filter((c) => c.numeroConcurso > ultimoVisto).length
        : totalConcursosAnalisados;

    rawStats.push({
      numero: n,
      ocorrencias,
      percentualDezenas,
      percentualConcursos,
      ultimoConcursoVisto: ultimoVisto,
      atrasoConcursos: highestAnalyzedContest >= 0 ? atrasoConcursos : 0,
    });
  }

  // Assign ranking (1 = highest count; ties broken by number ascending for deterministic display, while preserving rank)
  const rankedOrder = [...rawStats].sort((a, b) => {
    if (b.ocorrencias !== a.ocorrencias) return b.ocorrencias - a.ocorrencias;
    return a.numero - b.numero;
  });

  const rankByNumber = new Map<number, number>();
  let currentRank = 1;
  for (let i = 0; i < rankedOrder.length; i++) {
    if (i > 0 && rankedOrder[i].ocorrencias < rankedOrder[i - 1].ocorrencias) {
      currentRank = i + 1;
    }
    rankByNumber.set(rankedOrder[i].numero, currentRank);
  }

  const stats: NumberFrequencyStat[] = rawStats.map((item) => ({
    ...item,
    ranking: rankByNumber.get(item.numero) ?? 1,
  }));

  const maisFrequentes = [...stats]
    .sort((a, b) => b.ocorrencias - a.ocorrencias || a.numero - b.numero)
    .slice(0, 10);

  const menosFrequentes = [...stats]
    .sort((a, b) => a.ocorrencias - b.ocorrencias || a.numero - b.numero)
    .slice(0, 10);

  const numerosAusentes = stats.filter((s) => s.ocorrencias === 0);

  return {
    modalidade,
    concursoInicio: inicio,
    concursoFim: fim,
    totalConcursosAnalisados,
    totalConcursosEsperados,
    concursosFaltantesNoIntervalo,
    dadosCompletos: totalConcursosAnalisados > 0 && concursosFaltantesNoIntervalo === 0,
    totalDezenasSorteadas,
    stats,
    maisFrequentes,
    menosFrequentes,
    numerosAusentes,
  };
}
