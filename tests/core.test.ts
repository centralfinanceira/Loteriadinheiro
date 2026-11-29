import assert from 'node:assert/strict';
import { LotoLotoAdapter } from '../server/lotolotoScraper.ts';
import { conferirJogos, parseManualGames } from '../src/domain/conferencia.ts';
import {
  combinationCount,
  combinationKey,
  generateCombinations,
} from '../src/domain/math.ts';
import { MODALIDADES_REGISTRY } from '../src/domain/modalidades.ts';
import { analyzeFrequency, type DrawRecord } from '../src/domain/statistics.ts';

async function runTests() {
  console.log('Running LotoMétrica core verification tests...');

  // 1-3: Statistical frequency, missing numbers, percentages, and duplicate contest prevention
  const sampleDraws: DrawRecord[] = [
    {
      modalidadeSlug: 'megasena',
      numeroConcurso: 100,
      dataSorteio: '2026-01-01',
      dezenas: [1, 2, 3, 4, 5, 6],
    },
    {
      modalidadeSlug: 'megasena',
      numeroConcurso: 101,
      dataSorteio: '2026-01-04',
      dezenas: [1, 2, 10, 20, 30, 40],
    },
    // Duplicate contest 101 should be ignored
    {
      modalidadeSlug: 'megasena',
      numeroConcurso: 101,
      dataSorteio: '2026-01-04',
      dezenas: [1, 2, 10, 20, 30, 40],
    },
    // Out of range contest 105 should be excluded when checking 100..102
    {
      modalidadeSlug: 'megasena',
      numeroConcurso: 105,
      dataSorteio: '2026-01-15',
      dezenas: [55, 56, 57, 58, 59, 60],
    },
  ];

  const stats100to102 = analyzeFrequency(
    sampleDraws,
    MODALIDADES_REGISTRY.megasena,
    100,
    102,
  );
  assert.equal(stats100to102.totalConcursosAnalisados, 2);
  assert.equal(stats100to102.totalConcursosEsperados, 3);
  assert.equal(stats100to102.concursosFaltantesNoIntervalo, 1);
  assert.equal(stats100to102.dadosCompletos, false);
  assert.equal(stats100to102.totalDezenasSorteadas, 12);

  const statNum1 = stats100to102.stats.find((s) => s.numero === 1)!;
  assert.equal(statNum1.ocorrencias, 2);
  assert.ok(Math.abs(statNum1.percentualDezenas - (2 / 12) * 100) < 0.0001);
  assert.ok(Math.abs(statNum1.percentualConcursos - 100) < 0.0001);

  const sumPct = stats100to102.stats.reduce((acc, s) => acc + s.percentualDezenas, 0);
  assert.ok(Math.abs(sumPct - 100) < 0.001, `Expected sumPct ~100, got ${sumPct}`);
  assert.equal(stats100to102.numerosAusentes.length, 50); // 60 total - 10 distinct drawn

  // 4-6: Combinatorics, uniqueness, and limit enforcement
  assert.equal(combinationCount(8, 6), 28n);
  assert.equal(combinationCount(25, 15), 3268760n);

  const fullWheel = generateCombinations(
    [1, 2, 3, 4, 5, 6, 7, 8],
    6,
    28,
    MODALIDADES_REGISTRY.megasena,
  );
  assert.equal(fullWheel.ok, true);
  assert.equal(fullWheel.combinations.length, 28);
  const uniqueKeys = new Set(fullWheel.combinations.map(combinationKey));
  assert.equal(uniqueKeys.size, 28);

  const overLimit = generateCombinations(
    [1, 2, 3, 4, 5, 6, 7, 8],
    6,
    29,
    MODALIDADES_REGISTRY.megasena,
  );
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.combinations.length, 0);

  const sampled = generateCombinations(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    6,
    50,
    MODALIDADES_REGISTRY.megasena,
  );
  assert.equal(sampled.ok, true);
  assert.equal(sampled.combinations.length, 50);
  assert.equal(new Set(sampled.combinations.map(combinationKey)).size, 50);

  // 9-10: Ticket checking & manual parsing across modalities
  const checkMega = conferirJogos(
    [
      [4, 19, 22, 23, 28, 37], // 6 hits (Sena)
      [4, 19, 22, 23, 50, 60], // 4 hits (Quadra)
      [1, 2, 3, 5, 6, 7], // 0 hits
    ],
    [4, 19, 22, 23, 28, 37],
    MODALIDADES_REGISTRY.megasena,
  );
  assert.equal(checkMega.totalJogos, 3);
  assert.equal(checkMega.totalPremiados, 2);
  assert.equal(checkMega.melhorAcerto, 6);
  assert.equal(checkMega.jogosConferidos[0].faixa, 'Sena (6 acertos)');
  assert.equal(checkMega.jogosConferidos[1].faixa, 'Quadra (4 acertos)');

  const parsedLotofacil = parseManualGames(
    '01 02 03 04 05 06 07 08 09 10 11 12 13 14 15\n01 02 99',
    MODALIDADES_REGISTRY.lotofacil,
  );
  assert.equal(parsedLotofacil.validGames.length, 1);
  assert.equal(parsedLotofacil.errors.length, 1);

  // 12: Real LotoLoto scraping check across all 3 modalities
  const adapter = new LotoLotoAdapter();
  const [megaRes, lotoRes, quinaRes] = await Promise.all([
    adapter.fetchPage('megasena', 1),
    adapter.fetchPage('lotofacil', 1),
    adapter.fetchPage('quina', 1),
  ]);
  assert.equal(megaRes.ok, true);
  assert.ok(megaRes.draws.length > 0);
  assert.equal(megaRes.draws[0].dezenas.length, 6);

  assert.equal(lotoRes.ok, true);
  assert.ok(lotoRes.draws.length > 0);
  assert.equal(lotoRes.draws[0].dezenas.length, 15);

  assert.equal(quinaRes.ok, true);
  assert.ok(quinaRes.draws.length > 0);
  assert.equal(quinaRes.draws[0].dezenas.length, 5);

  console.log(
    `All tests passed! Live LotoLoto check: Mega-Sena #${megaRes.draws[0].numero}, Lotofácil #${lotoRes.draws[0].numero}, Quina #${quinaRes.draws[0].numero}`,
  );
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
