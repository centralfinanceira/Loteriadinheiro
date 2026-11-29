import { isModalidadeSlug, type ModalidadeSlug } from '../../src/domain/modalidades.ts';
import { verifyFirebaseIdToken } from '../../server/authMiddleware.ts';
import {
  defaultLotteryAdapter,
  sleepMs,
  type ScrapedDraw,
} from '../../server/lotolotoScraper.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (path.endsWith('/health')) {
    return jsonResponse({ ok: true, source: defaultLotteryAdapter.sourceName });
  }

  // Authenticate Firebase user for all /api/lotoloto/* routes
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Autenticação obrigatória.' }, 401);
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return jsonResponse({ error: 'Token de autenticação vazio.' }, 401);
  }

  try {
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified) {
      return jsonResponse({ error: 'Conta sem e-mail verificado.' }, 403);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha na autenticação.';
    return jsonResponse({ error: msg }, 401);
  }

  if (path.endsWith('/info')) {
    const modParam = url.searchParams.get('modalidade') ?? 'todas';
    const targets: ModalidadeSlug[] =
      modParam === 'todas'
        ? ['megasena', 'lotofacil', 'quina']
        : isModalidadeSlug(modParam)
          ? [modParam]
          : [];

    if (targets.length === 0) {
      return jsonResponse({ error: 'Modalidade inválida.' }, 400);
    }

    const info: Record<
      string,
      { totalPages: number; latestConcurso: number; dataUltimoSorteio: string | null }
    > = {};

    const results = await Promise.all(
      targets.map(async (slug) => ({
        slug,
        page1: await defaultLotteryAdapter.fetchPage(slug, 1),
      })),
    );
    for (const { slug, page1 } of results) {
      info[slug] = {
        totalPages: page1.totalPages ?? 1,
        latestConcurso: page1.draws[0]?.numero ?? 0,
        dataUltimoSorteio: page1.draws[0]?.dataSorteio ?? null,
      };
    }

    return jsonResponse({
      ok: true,
      fonte: defaultLotteryAdapter.sourceName,
      info,
    });
  }

  if (path.endsWith('/latest')) {
    const modParam = url.searchParams.get('modalidade') ?? 'todas';
    const targets: ModalidadeSlug[] =
      modParam === 'todas'
        ? ['megasena', 'lotofacil', 'quina']
        : isModalidadeSlug(modParam)
          ? [modParam]
          : [];

    if (targets.length === 0) {
      return jsonResponse({ error: 'Modalidade inválida.' }, 400);
    }

    const allDraws: ScrapedDraw[] = [];
    const allErrors: string[] = [];

    const results = await Promise.all(
      targets.map((slug) => defaultLotteryAdapter.fetchPage(slug, 1)),
    );
    for (const result of results) {
      allDraws.push(...result.draws);
      allErrors.push(...result.errors);
    }

    return jsonResponse({
      ok: allDraws.length > 0,
      fonte: defaultLotteryAdapter.sourceName,
      draws: allDraws,
      errors: allErrors,
    });
  }

  if (path.endsWith('/pages')) {
    const modParam = url.searchParams.get('modalidade') ?? '';
    if (!isModalidadeSlug(modParam)) {
      return jsonResponse({ error: 'Modalidade inválida.' }, 400);
    }

    const fromPage = Math.max(1, Number.parseInt(url.searchParams.get('fromPage') ?? '1', 10) || 1);
    const requestedTo = Math.max(
      fromPage,
      Number.parseInt(url.searchParams.get('toPage') ?? String(fromPage), 10) || fromPage,
    );
    const toPage = Math.min(1000, Math.min(fromPage + 24, requestedTo));

    const pages: number[] = [];
    for (let p = fromPage; p <= toPage; p++) pages.push(p);

    const drawsByNum = new Map<number, ScrapedDraw>();
    const errors: string[] = [];
    let detectedTotalPages = 0;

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
          if (!drawsByNum.has(d.numero)) drawsByNum.set(d.numero, d);
        }
        errors.push(...result.errors);
      }
      if (i + CONCURRENCY < pages.length) await sleepMs(100);
    }

    const draws = Array.from(drawsByNum.values()).sort((a, b) => b.numero - a.numero);
    return jsonResponse({
      ok: draws.length > 0,
      fonte: defaultLotteryAdapter.sourceName,
      totalPages: detectedTotalPages || undefined,
      draws,
      errors,
    });
  }

  if (path.endsWith('/contest')) {
    const modParam = url.searchParams.get('modalidade') ?? '';
    const numero = Number.parseInt(url.searchParams.get('numero') ?? '', 10);

    if (!isModalidadeSlug(modParam)) {
      return jsonResponse({ error: 'Modalidade inválida.' }, 400);
    }
    if (!Number.isInteger(numero) || numero < 1 || numero > 1000000) {
      return jsonResponse({ error: 'Número do concurso inválido.' }, 400);
    }

    const result = await defaultLotteryAdapter.fetchContest(modParam, numero);
    return jsonResponse(result, result.ok ? 200 : 404);
  }

  if (path.endsWith('/range')) {
    const modParam = url.searchParams.get('modalidade') ?? '';
    const inicio = Number.parseInt(url.searchParams.get('inicio') ?? '', 10);
    const fim = Number.parseInt(url.searchParams.get('fim') ?? '', 10);

    if (!isModalidadeSlug(modParam)) {
      return jsonResponse({ error: 'Modalidade inválida.' }, 400);
    }
    if (!Number.isInteger(inicio) || !Number.isInteger(fim) || inicio < 1 || fim < inicio) {
      return jsonResponse({ error: 'Intervalo de concursos inválido.' }, 400);
    }
    if (fim - inicio + 1 > 40) {
      return jsonResponse(
        { error: 'Limite de 40 concursos por solicitação de intervalo específico.' },
        400,
      );
    }

    const nums: number[] = [];
    for (let num = inicio; num <= fim; num++) nums.push(num);

    const draws: ScrapedDraw[] = [];
    const errors: string[] = [];
    const CONCURRENCY = 5;
    for (let i = 0; i < nums.length; i += CONCURRENCY) {
      const wave = nums.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        wave.map((num) => defaultLotteryAdapter.fetchContest(modParam, num)),
      );
      for (const result of results) {
        draws.push(...result.draws);
        errors.push(...result.errors);
      }
      if (i + CONCURRENCY < nums.length) await sleepMs(100);
    }

    return jsonResponse({
      ok: draws.length > 0,
      fonte: defaultLotteryAdapter.sourceName,
      draws,
      errors,
    });
  }

  return jsonResponse({ error: 'Rota não encontrada.' }, 404);
}
