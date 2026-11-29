import type { ModalidadeConfig } from './modalidades.ts';

export interface JogoConferidoItem {
  indice: number;
  dezenas: number[];
  acertadas: number[];
  acertos: number;
  faixa: string;
  premiado: boolean;
}

export interface ResultadoConferencia {
  totalJogos: number;
  totalPremiados: number;
  melhorAcerto: number;
  resumoAcertos: Record<string, number>;
  jogosConferidos: JogoConferidoItem[];
}

export function getFaixaPremiacao(acertos: number, modalidade: ModalidadeConfig): string {
  const found = modalidade.faixasPremiacao.find((f) => f.acertos === acertos);
  return found ? found.nome : 'Sem premiação';
}

export function conferirJogos(
  jogos: number[][],
  dezenasSorteadas: number[],
  modalidade: ModalidadeConfig,
): ResultadoConferencia {
  const sorteioSet = new Set(dezenasSorteadas);
  const faixasValidas = new Set(modalidade.faixasPremiacao.map((f) => f.acertos));
  const resumoAcertos: Record<string, number> = {};

  let totalPremiados = 0;
  let melhorAcerto = 0;

  const jogosConferidos: JogoConferidoItem[] = jogos.map((jogo, idx) => {
    const ordenadas = [...jogo].sort((a, b) => a - b);
    const acertadas = ordenadas.filter((n) => sorteioSet.has(n));
    const acertos = acertadas.length;
    const premiado = faixasValidas.has(acertos);
    const faixa = getFaixaPremiacao(acertos, modalidade);

    if (premiado) totalPremiados++;
    if (acertos > melhorAcerto) melhorAcerto = acertos;

    const key = String(acertos);
    resumoAcertos[key] = (resumoAcertos[key] ?? 0) + 1;

    return {
      indice: idx + 1,
      dezenas: ordenadas,
      acertadas,
      acertos,
      faixa,
      premiado,
    };
  });

  // Sort by hits descending, then original index ascending
  jogosConferidos.sort((a, b) => {
    if (b.acertos !== a.acertos) return b.acertos - a.acertos;
    return a.indice - b.indice;
  });

  return {
    totalJogos: jogos.length,
    totalPremiados,
    melhorAcerto,
    resumoAcertos,
    jogosConferidos,
  };
}

export interface ParsedManualGames {
  validGames: number[][];
  errors: string[];
}

/**
 * Parses multi-line manual ticket input (spaces, commas, hyphens, semicolons).
 */
export function parseManualGames(rawText: string, modalidade: ModalidadeConfig): ParsedManualGames {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const validGames: number[][] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    const tokens = line
      .split(/[\s,;.\-/|]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const nums = tokens.map((t) => Number.parseInt(t, 10));
    if (nums.some((n) => Number.isNaN(n))) {
      errors.push(`Linha ${idx + 1}: contém valores não numéricos.`);
      return;
    }

    const unique = Array.from(new Set(nums)).sort((a, b) => a - b);
    if (unique.length !== nums.length) {
      errors.push(`Linha ${idx + 1}: contém dezenas repetidas.`);
      return;
    }

    const outOfRange = unique.filter((n) => n < modalidade.minNumero || n > modalidade.maxNumero);
    if (outOfRange.length > 0) {
      errors.push(
        `Linha ${idx + 1}: dezenas fora do intervalo [${modalidade.minNumero}..${modalidade.maxNumero}].`,
      );
      return;
    }

    if (
      unique.length < modalidade.minDezenasAposta ||
      unique.length > modalidade.maxDezenasAposta
    ) {
      errors.push(
        `Linha ${idx + 1}: quantidade de dezenas (${unique.length}) deve estar entre ${modalidade.minDezenasAposta} e ${modalidade.maxDezenasAposta}.`,
      );
      return;
    }

    validGames.push(unique);
  });

  return { validGames, errors };
}
