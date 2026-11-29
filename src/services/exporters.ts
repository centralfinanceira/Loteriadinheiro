import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDezena } from '../domain/math.ts';
import type { FrequencyAnalysisResult } from '../domain/statistics.ts';
import type { ModalidadeConfig } from '../domain/modalidades.ts';
import type { BackupPayload } from './lotteryRepository.ts';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportStatisticsCsv(analysis: FrequencyAnalysisResult): void {
  const header = [
    'Dezena',
    'Ocorrencias',
    'Participacao_Dezenas_%',
    'Frequencia_Concursos_%',
    'Ranking',
    'Atraso_Concursos',
    'Ultimo_Concurso_Visto',
  ].join(';');

  const rows = analysis.stats.map((s) =>
    [
      formatDezena(s.numero),
      s.ocorrencias,
      s.percentualDezenas.toFixed(2).replace('.', ','),
      s.percentualConcursos.toFixed(2).replace('.', ','),
      s.ranking,
      s.atrasoConcursos,
      s.ultimoConcursoVisto ?? '-',
    ].join(';'),
  );

  const meta = `# ${analysis.modalidade.nome} | Intervalo: ${analysis.concursoInicio} a ${analysis.concursoFim} | Concursos analisados: ${analysis.totalConcursosAnalisados}`;
  const csv = `\uFEFF${meta}\n${header}\n${rows.join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(
    blob,
    `estatisticas_${analysis.modalidade.slug}_${analysis.concursoInicio}_${analysis.concursoFim}.csv`,
  );
}

export function exportStatisticsPdf(analysis: FrequencyAnalysisResult): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(15);
  doc.text(`Análise Estatística — ${analysis.modalidade.nome}`, 14, 16);

  doc.setFontSize(10);
  doc.setTextColor(80);
  doc.text(
    `Intervalo: Concursos ${analysis.concursoInicio} a ${analysis.concursoFim} | Analisados: ${analysis.totalConcursosAnalisados} de ${analysis.totalConcursosEsperados} | Total dezenas sorteadas: ${analysis.totalDezenasSorteadas}`,
    14,
    23,
  );
  if (!analysis.dadosCompletos) {
    doc.setTextColor(180, 80, 0);
    doc.text(
      `Aviso: Há ${analysis.concursosFaltantesNoIntervalo} concursos ausentes na base local para este intervalo.`,
      14,
      29,
    );
  }

  autoTable(doc, {
    startY: analysis.dadosCompletos ? 28 : 34,
    head: [['Dezena', 'Ocorrências', '% Dezenas', '% Concursos', 'Ranking', 'Atraso']],
    body: analysis.stats.map((s) => [
      formatDezena(s.numero),
      String(s.ocorrencias),
      `${s.percentualDezenas.toFixed(2)}%`,
      `${s.percentualConcursos.toFixed(2)}%`,
      `${s.ranking}º`,
      String(s.atrasoConcursos),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  doc.save(
    `estatisticas_${analysis.modalidade.slug}_${analysis.concursoInicio}_${analysis.concursoFim}.pdf`,
  );
}

export function exportCombinationsCsv(
  nome: string,
  modalidade: ModalidadeConfig,
  combinations: number[][],
): void {
  const header = ['Jogo', 'Dezenas'].join(';');
  const rows = combinations.map(
    (combo, idx) => `${idx + 1};"${combo.map(formatDezena).join(' - ')}"`,
  );
  const csv = `\uFEFF# ${nome} | ${modalidade.nome} | ${combinations.length} jogos\n${header}\n${rows.join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const safeName = nome.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'desdobramento';
  triggerDownload(blob, `${safeName}_${modalidade.slug}.csv`);
}

export function exportCombinationsPdf(
  nome: string,
  modalidade: ModalidadeConfig,
  numerosBase: number[],
  combinations: number[][],
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(15);
  doc.text(nome, 14, 16);
  doc.setFontSize(10);
  doc.setTextColor(80);
  doc.text(
    `Modalidade: ${modalidade.nome} | Total de jogos: ${combinations.length} | Base: ${numerosBase.map(formatDezena).join(', ')}`,
    14,
    23,
    { maxWidth: 182 },
  );

  autoTable(doc, {
    startY: 32,
    head: [['#', 'Dezenas do Jogo']],
    body: combinations.map((combo, idx) => [
      String(idx + 1),
      combo.map(formatDezena).join('  '),
    ]),
    styles: { fontSize: 9, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  const safeName = nome.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'desdobramento';
  doc.save(`${safeName}_${modalidade.slug}.pdf`);
}

export function exportBackupJsonFile(backup: BackupPayload): void {
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const datePart = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `lotometrica_backup_${datePart}.json`);
}
