export type ModalidadeSlug = 'megasena' | 'lotofacil' | 'quina';

export interface FaixaPremiacao {
  acertos: number;
  nome: string;
}

export interface ModalidadeConfig {
  slug: ModalidadeSlug;
  nome: string;
  descricao: string;
  minNumero: number;
  maxNumero: number;
  dezenasSorteadas: number;
  minDezenasAposta: number;
  maxDezenasAposta: number;
  faixasPremiacao: FaixaPremiacao[];
  faixasAcerto: number[];
  corPrimaria: string;
  corBadgeBg: string;
  corBadgeText: string;
  lotoLotoSlug: string;
}

export const MODALIDADES_REGISTRY: Record<ModalidadeSlug, ModalidadeConfig> = {
  megasena: {
    slug: 'megasena',
    nome: 'Mega-Sena',
    descricao: 'Volante de 01 a 60 · 6 dezenas sorteadas · Apostas de 6 a 20 dezenas',
    minNumero: 1,
    maxNumero: 60,
    dezenasSorteadas: 6,
    minDezenasAposta: 6,
    maxDezenasAposta: 20,
    faixasPremiacao: [
      { acertos: 6, nome: 'Sena (6 acertos)' },
      { acertos: 5, nome: 'Quina (5 acertos)' },
      { acertos: 4, nome: 'Quadra (4 acertos)' },
    ],
    faixasAcerto: [4, 5, 6],
    corPrimaria: '#16A34A',
    corBadgeBg: 'bg-emerald-600',
    corBadgeText: 'text-emerald-700 dark:text-emerald-400',
    lotoLotoSlug: 'megasena',
  },
  lotofacil: {
    slug: 'lotofacil',
    nome: 'Lotofácil',
    descricao: 'Volante de 01 a 25 · 15 dezenas sorteadas · Apostas de 15 a 20 dezenas',
    minNumero: 1,
    maxNumero: 25,
    dezenasSorteadas: 15,
    minDezenasAposta: 15,
    maxDezenasAposta: 20,
    faixasPremiacao: [
      { acertos: 15, nome: '15 acertos' },
      { acertos: 14, nome: '14 acertos' },
      { acertos: 13, nome: '13 acertos' },
      { acertos: 12, nome: '12 acertos' },
      { acertos: 11, nome: '11 acertos' },
    ],
    faixasAcerto: [11, 12, 13, 14, 15],
    corPrimaria: '#9333EA',
    corBadgeBg: 'bg-purple-600',
    corBadgeText: 'text-purple-700 dark:text-purple-400',
    lotoLotoSlug: 'lotofacil',
  },
  quina: {
    slug: 'quina',
    nome: 'Quina',
    descricao: 'Volante de 01 a 80 · 5 dezenas sorteadas · Apostas de 5 a 15 dezenas',
    minNumero: 1,
    maxNumero: 80,
    dezenasSorteadas: 5,
    minDezenasAposta: 5,
    maxDezenasAposta: 15,
    faixasPremiacao: [
      { acertos: 5, nome: 'Quina (5 acertos)' },
      { acertos: 4, nome: 'Quadra (4 acertos)' },
      { acertos: 3, nome: 'Terno (3 acertos)' },
      { acertos: 2, nome: 'Duque (2 acertos)' },
    ],
    faixasAcerto: [2, 3, 4, 5],
    corPrimaria: '#2563EB',
    corBadgeBg: 'bg-blue-600',
    corBadgeText: 'text-blue-700 dark:text-blue-400',
    lotoLotoSlug: 'quina',
  },
};

export const MODALIDADES_LIST: ModalidadeConfig[] = [
  MODALIDADES_REGISTRY.megasena,
  MODALIDADES_REGISTRY.lotofacil,
  MODALIDADES_REGISTRY.quina,
];

export function isModalidadeSlug(value: string): value is ModalidadeSlug {
  return value === 'megasena' || value === 'lotofacil' || value === 'quina';
}

export function getModalidadeConfig(slug: ModalidadeSlug): ModalidadeConfig {
  return MODALIDADES_REGISTRY[slug];
}
