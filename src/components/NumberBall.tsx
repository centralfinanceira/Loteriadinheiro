import { formatDezena } from '../domain/math.ts';
import type { ModalidadeSlug } from '../domain/modalidades.ts';

interface NumberBallProps {
  numero: number;
  modalidade?: ModalidadeSlug;
  variant?: 'default' | 'hit' | 'muted' | 'selected';
  size?: 'sm' | 'md' | 'lg';
}

const ACCENT_BY_MOD: Record<ModalidadeSlug, string> = {
  megasena: 'bg-emerald-600 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-500',
  lotofacil: 'bg-purple-600 text-white border-purple-700 dark:bg-purple-600 dark:border-purple-500',
  quina: 'bg-blue-600 text-white border-blue-700 dark:bg-blue-600 dark:border-blue-500',
};

export function NumberBall({
  numero,
  modalidade = 'megasena',
  variant = 'default',
  size = 'md',
}: NumberBallProps) {
  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
        ? 'w-10 h-10 text-sm'
        : 'w-8 h-8 text-xs';

  let colorClass = '';
  if (variant === 'hit') {
    colorClass =
      'bg-emerald-600 text-white border-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400 font-bold';
  } else if (variant === 'selected') {
    colorClass = `${ACCENT_BY_MOD[modalidade]} font-semibold`;
  } else if (variant === 'muted') {
    colorClass =
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  } else {
    colorClass =
      'bg-slate-900 text-white border-slate-950 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-200 font-semibold';
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg border font-mono tabular-nums select-none shrink-0 ${sizeClass} ${colorClass}`}
    >
      {formatDezena(numero)}
    </span>
  );
}
