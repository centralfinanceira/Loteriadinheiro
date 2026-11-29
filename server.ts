import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { isModalidadeSlug, type ModalidadeSlug } from './src/domain/modalidades.ts';
import { requireFirebaseAuth } from './server/authMiddleware.ts';
import {
  defaultLotteryAdapter,
  sleepMs,
  type ScrapedDraw,
} from './server/lotolotoScraper.ts';
import { createProjectZipBuffer } from './server/projectZip.ts';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, source: defaultLotteryAdapter.sourceName });
  });

  app.get('/api/export-project.zip', requireFirebaseAuth, (_req, res) => {
    try {
      const zipBuffer = createProjectZipBuffer(process.cwd());
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="lotometrica-app.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar pacote ZIP.';
      res.status(500).json({ error: msg });
    }
  });

  // Catalog metadata: total pages and latest contest available on LotoLoto
  app.get('/api/lotoloto/info', requireFirebaseAuth, async (req, res) => {
    const modParam = String(req.query.modalidade ?? 'todas');
    const targets: ModalidadeSlug[] =
      modParam === 'todas'
        ? ['megasena', 'lotofacil', 'quina']
        : isModalidadeSlug(modParam)
          ? [modParam]
          : [];

    if (targets.length === 0) {
      res.status(400).json({ error: 'Modalidade inválida.' });
      return;
    }

    const info: Record<
      string,
      { totalPages: number; latestConcurso: number; dataUltimoSorteio: string | null }
    > = {};

    for (const slug of targets) {
      const page1 = await defaultLotteryAdapter.fetchPage(slug, 1);
      info[slug] = {
        totalPages: page1.totalPages ?? 1,
        latestConcurso: page1.draws[0]?.numero ?? 0,
        dataUltimoSorteio: page1.draws[0]?.dataSorteio ?? null,
      };
      if (targets.length > 1) await sleepMs(80);
    }

    res.json({
      ok: true,
      fonte: defaultLotteryAdapter.sourceName,
      info,
    });
  });

  // Latest draws (page 1 = latest 16 draws per modality)
  app.get('/api/lotoloto/latest', requireFirebaseAuth, async (req, res) => {
    const modParam = String(req.query.modalidade ?? 'todas');
    const targets: ModalidadeSlug[] =
      modParam === 'todas'
        ? ['megasena', 'lotofacil', 'quina']
        : isModalidadeSlug(modParam)
          ? [modParam]
          : [];

    if (targets.length === 0) {
      res.status(400).json({ error: 'Modalidade inválida.' });
      return;
    }

    const allDraws: ScrapedDraw[] = [];
    const allErrors: string[] = [];

    for (const slug of targets) {
      const result = await defaultLotteryAdapter.fetchPage(slug, 1);
      allDraws.push(...result.draws);
      allErrors.push(...result.errors);
      if (targets.length > 1) {
        await sleepMs(100);
      }
    }

    res.json({
      ok: allDraws.length > 0,
      fonte: defaultLotteryAdapter.sourceName,
      draws: allDraws,
      errors: allErrors,
    });
  });

  // Batch fetch paginated historical draws (up to 25 pages = 400 draws per call, fetched with concurrency 5)
  app.get('/api/lotoloto/pages', requireFirebaseAuth, async (req, res) => {
    const modParam = String(req.query.modalidade ?? '');
    if (!isModalidadeSlug(modParam)) {
      res.status(400).json({ error: 'Modalidade inválida.' });
      return;
    }

    const fromPage = Math.max(1, Number.parseInt(String(req.query.fromPage ?? '1'), 10) || 1);
    const requestedTo = Math.max(
      fromPage,
      Number.parseInt(String(req.query.toPage ?? String(fromPage)), 10) || fromPage,
    );
    const toPage = Math.min(1000, Math.min(fromPage + 24, requestedTo));

    const pages: number[] = [];
    for (let p = fromPage; p <= toPage; p++) {
      pages.push(p);
    }

    const drawsByNum = new Map<number, ScrapedDraw>();
    const errors: string[] = [];
    let detectedTotalPages = 0;

    // Fetch 5 pages concurrently per wave to stay fast while respecting LotoLoto
    const CONCURRENCY = 5;
    for (let i = 0; i < pages.length; i += CONCURRENCY) {
      const wave = pages.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        wave.map((p) => defaultLotteryAdapter.fetchPage(modParam, p)),
      );
      for (const result of results) {
        if (result.totalPages && result.totalPages > detectedTotalPages) {
          detectedTotalPages = result.totalPages;
        }
        for (const d of result.draws) {
          if (!drawsByNum.has(d.numero)) {
            drawsByNum.set(d.numero, d);
          }
        }
        errors.push(...result.errors);
      }
      if (i + CONCURRENCY < pages.length) {
        await sleepMs(120);
      }
    }

    const draws = Array.from(drawsByNum.values()).sort((a, b) => b.numero - a.numero);
    res.json({
      ok: draws.length > 0,
      fonte: defaultLotteryAdapter.sourceName,
      totalPages: detectedTotalPages || undefined,
      draws,
      errors,
    });
  });

  // Fetch single specific contest by number
  app.get('/api/lotoloto/contest', requireFirebaseAuth, async (req, res) => {
    const modParam = String(req.query.modalidade ?? '');
    const numero = Number.parseInt(String(req.query.numero ?? ''), 10);

    if (!isModalidadeSlug(modParam)) {
      res.status(400).json({ error: 'Modalidade inválida.' });
      return;
    }
    if (!Number.isInteger(numero) || numero < 1 || numero > 1000000) {
      res.status(400).json({ error: 'Número do concurso inválido.' });
      return;
    }

    const result = await defaultLotteryAdapter.fetchContest(modParam, numero);
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  });

  // Fetch explicit contest range (capped at 40 individual contests per request)
  app.get('/api/lotoloto/range', requireFirebaseAuth, async (req, res) => {
    const modParam = String(req.query.modalidade ?? '');
    const inicio = Number.parseInt(String(req.query.inicio ?? ''), 10);
    const fim = Number.parseInt(String(req.query.fim ?? ''), 10);

    if (!isModalidadeSlug(modParam)) {
      res.status(400).json({ error: 'Modalidade inválida.' });
      return;
    }
    if (!Number.isInteger(inicio) || !Number.isInteger(fim) || inicio < 1 || fim < inicio) {
      res.status(400).json({ error: 'Intervalo de concursos inválido.' });
      return;
    }
    if (fim - inicio + 1 > 40) {
      res.status(400).json({
        error: 'Limite de 40 concursos por solicitação de intervalo específico.',
      });
      return;
    }

    const draws: ScrapedDraw[] = [];
    const errors: string[] = [];

    for (let num = inicio; num <= fim; num++) {
      const result = await defaultLotteryAdapter.fetchContest(modParam, num);
      draws.push(...result.draws);
      errors.push(...result.errors);
      if (num < fim) {
        await sleepMs(120);
      }
    }

    res.json({
      ok: draws.length > 0,
      fonte: defaultLotteryAdapter.sourceName,
      draws,
      errors,
    });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build não encontrado.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LotoMétrica server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
