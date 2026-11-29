import type { ModalidadeConfig } from './modalidades.ts';

export const MAX_SAVED_COMBINATIONS = 500;

export const MATHEMATICAL_DISCLAIMER =
  'Nota matemática: Todos os sorteios são eventos independentes. Combinações geradas a partir de filtros ou históricos não possuem probabilidade matemática maior de premiação do que qualquer outra aposta válida com a mesma quantidade de dezenas.';

export function formatDezena(num: number): string {
  return num < 10 ? `0${num}` : String(num);
}

/**
 * Computes exact binomial coefficient C(n, k) using BigInt to avoid overflow.
 */
export function combinationCount(n: number, k: number): bigint {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || n < 0 || k > n) {
    return 0n;
  }
  if (k === 0 || k === n) return 1n;
  const effectiveK = k > n - k ? n - k : k;
  let result = 1n;
  for (let i = 1; i <= effectiveK; i++) {
    result = (result * BigInt(n - effectiveK + i)) / BigInt(i);
  }
  return result;
}

/**
 * Unranks the r-th (0-indexed) lexicographical k-combination from an n-element sorted array.
 * Uses combinatorial number system so any rank in [0, C(n, k) - 1] maps 1-to-1 to a unique combination.
 */
export function unrankCombination(sortedPool: number[], k: number, rank: bigint): number[] {
  const n = sortedPool.length;
  const chosen: number[] = [];
  let remainingRank = rank;
  let currentIndex = 0;

  for (let i = 0; i < k; i++) {
    const spotsLeft = k - 1 - i;
    while (currentIndex < n) {
      const countWithCurrent = combinationCount(n - 1 - currentIndex, spotsLeft);
      if (remainingRank < countWithCurrent) {
        chosen.push(sortedPool[currentIndex]);
        currentIndex++;
        break;
      }
      remainingRank -= countWithCurrent;
      currentIndex++;
    }
  }
  return chosen;
}

/**
 * Generates an unbiased BigInt in [0n, maxExclusive - 1n] using Web Crypto when available.
 */
function randomBigIntBelow(maxExclusive: bigint): bigint {
  if (maxExclusive <= 1n) return 0n;
  const bits = maxExclusive.toString(2).length;
  const byteLen = Math.ceil(bits / 8);
  const mask = (1n << BigInt(bits)) - 1n;
  const bytes = new Uint8Array(byteLen);

  while (true) {
    if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < byteLen; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    let val = 0n;
    for (let i = 0; i < byteLen; i++) {
      val = (val << 8n) | BigInt(bytes[i]);
    }
    val = val & mask;
    if (val < maxExclusive) {
      return val;
    }
  }
}

export interface GenerateCombinationsResult {
  ok: boolean;
  error?: string;
  combinations: number[][];
  totalPossible: bigint;
  sortedBase: number[];
}

/**
 * Generates valid, strictly unique, ascending combinations from selected numbers.
 */
export function generateCombinations(
  selectedNumbers: number[],
  dezenasPorJogo: number,
  quantidadeSolicitada: number,
  modalidade: ModalidadeConfig,
): GenerateCombinationsResult {
  const uniqueSorted = Array.from(new Set(selectedNumbers))
    .filter((n) => Number.isInteger(n) && n >= modalidade.minNumero && n <= modalidade.maxNumero)
    .sort((a, b) => a - b);

  if (dezenasPorJogo < modalidade.minDezenasAposta || dezenasPorJogo > modalidade.maxDezenasAposta) {
    return {
      ok: false,
      error: `Para ${modalidade.nome}, cada jogo deve ter entre ${modalidade.minDezenasAposta} e ${modalidade.maxDezenasAposta} dezenas.`,
      combinations: [],
      totalPossible: 0n,
      sortedBase: uniqueSorted,
    };
  }

  if (uniqueSorted.length < dezenasPorJogo) {
    return {
      ok: false,
      error: `Selecione pelo menos ${dezenasPorJogo} dezenas válidas para gerar combinações de ${dezenasPorJogo} números.`,
      combinations: [],
      totalPossible: 0n,
      sortedBase: uniqueSorted,
    };
  }

  const totalPossible = combinationCount(uniqueSorted.length, dezenasPorJogo);

  if (!Number.isInteger(quantidadeSolicitada) || quantidadeSolicitada < 1) {
    return {
      ok: false,
      error: 'A quantidade de combinações solicitada deve ser pelo menos 1.',
      combinations: [],
      totalPossible,
      sortedBase: uniqueSorted,
    };
  }

  if (quantidadeSolicitada > MAX_SAVED_COMBINATIONS) {
    return {
      ok: false,
      error: `Para preservar desempenho e armazenamento em lote, o limite por desdobramento é de ${MAX_SAVED_COMBINATIONS} combinações (solicitado: ${quantidadeSolicitada}).`,
      combinations: [],
      totalPossible,
      sortedBase: uniqueSorted,
    };
  }

  if (BigInt(quantidadeSolicitada) > totalPossible) {
    return {
      ok: false,
      error: `Quantidade solicitada (${quantidadeSolicitada}) excede o limite matemático de C(${uniqueSorted.length}, ${dezenasPorJogo}) = ${totalPossible.toString()} combinações possíveis.`,
      combinations: [],
      totalPossible,
      sortedBase: uniqueSorted,
    };
  }

  const combinations: number[][] = [];

  if (BigInt(quantidadeSolicitada) === totalPossible) {
    // Full mathematical enumeration in exact lexicographical order
    for (let r = 0n; r < totalPossible; r++) {
      combinations.push(unrankCombination(uniqueSorted, dezenasPorJogo, r));
    }
  } else {
    // Sample distinct ranks via Floyd / Set over combinatorial unranking -> zero duplicates guaranteed
    const usedRanks = new Set<string>();
    while (usedRanks.size < quantidadeSolicitada) {
      const rank = randomBigIntBelow(totalPossible);
      const key = rank.toString();
      if (!usedRanks.has(key)) {
        usedRanks.add(key);
        combinations.push(unrankCombination(uniqueSorted, dezenasPorJogo, rank));
      }
    }
    // Sort generated games lexicographically for clean presentation
    combinations.sort((a, b) => {
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
      }
      return 0;
    });
  }

  return {
    ok: true,
    combinations,
    totalPossible,
    sortedBase: uniqueSorted,
  };
}

export function combinationKey(dezenas: number[]): string {
  return [...dezenas].sort((a, b) => a - b).map(formatDezena).join('-');
}
