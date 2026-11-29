import { load } from 'cheerio';
import {
  MODALIDADES_REGISTRY,
  type ModalidadeConfig,
  type ModalidadeSlug,
} from '../src/domain/modalidades.ts';

export interface ScrapedDraw {
  modalidadeSlug: ModalidadeSlug;
  numero: number;
  dataSorteio: string; // YYYY-MM-DD
  dezenas: number[];
  acumulou: boolean;
  fonte: string;
}

export interface ScrapeResult {
  ok: boolean;
  fonte: string;
  draws: ScrapedDraw[];
  totalPages?: number;
  errors: string[];
}

export interface LotterySourceAdapter {
  readonly sourceName: string;
  fetchPage(slug: ModalidadeSlug, page: number): Promise<ScrapeResult>;
  fetchContest(slug: ModalidadeSlug, numero: number): Promise<ScrapeResult>;
}

const BASE_URL = 'https://www.lotoloto.com.br';
const REQUEST_TIMEOUT_MS = 12000;

function parseBrazilianDateToIso(raw: string): string | null {
  const match = raw.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const day = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const year = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) {
    return null;
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function validateDraw(
  rawConcurso: number | null,
  rawDate: string,
  rawNums: number[],
  rawResultado: string,
  config: ModalidadeConfig,
): ScrapedDraw | null {
  if (!rawConcurso || !Number.isInteger(rawConcurso) || rawConcurso < 1) {
    return null;
  }
  const isoDate = parseBrazilianDateToIso(rawDate);
  if (!isoDate) {
    return null;
  }
  if (rawNums.length !== config.dezenasSorteadas) {
    return null;
  }

  const uniqueValid = Array.from(new Set(rawNums)).filter(
    (n) => Number.isInteger(n) && n >= config.minNumero && n <= config.maxNumero,
  );
  if (uniqueValid.length !== config.dezenasSorteadas) {
    return null;
  }

  uniqueValid.sort((a, b) => a - b);
  const acumulou = /acumulou/i.test(rawResultado);

  return {
    modalidadeSlug: config.slug,
    numero: rawConcurso,
    dataSorteio: isoDate,
    dezenas: uniqueValid,
    acumulou,
    fonte: 'lotoloto.com.br',
  };
}

async function fetchHtmlSafely(urlPath: string): Promise<string> {
  // Strictly build URL against hardcoded BASE_URL to prevent SSRF
  const targetUrl = new URL(urlPath, BASE_URL);
  if (targetUrl.origin !== BASE_URL) {
    throw new Error('Origem não autorizada para coleta.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(targetUrl.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LotoMetrica/1.0)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'pt-BR,pt;q=0.9',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ao acessar ${targetUrl.pathname}`);
    }

    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

function extractTotalPages($: ReturnType<typeof load>): number {
  let maxPage = 1;
  $('.paginacao a').each((_, el) => {
    const href = $(el).attr('href') || '';
    const m = href.match(/\/p-(\d+)\//i);
    if (m) {
      const p = Number.parseInt(m[1], 10);
      if (Number.isInteger(p) && p > maxPage) {
        maxPage = p;
      }
    }
  });
  return maxPage;
}

function parseDrawsFromHtml(
  html: string,
  config: ModalidadeConfig,
  unitaryOnly: boolean,
): { draws: ScrapedDraw[]; totalPages: number; warning?: string } {
  const $ = load(html);
  const totalPages = extractTotalPages($);
  const containerSelector = unitaryOnly
    ? `.concursos .loteria.${config.lotoLotoSlug} .sorteios.unitario .item`
    : `.concursos .loteria.${config.lotoLotoSlug} .sorteios .item`;

  let items = $(containerSelector);
  if (items.length === 0) {
    items = $('.concursos .loteria .sorteios .item');
  }

  if (items.length === 0) {
    return {
      draws: [],
      totalPages,
      warning: `Estrutura HTML esperada não encontrada para ${config.nome}.`,
    };
  }

  const draws: ScrapedDraw[] = [];
  const seenConcursos = new Set<number>();

  items.each((_, el) => {
    const titulo = $(el).find('.titulo h3').first().text().trim();
    const numMatch = titulo.match(/(\d+)/);
    const concursoNum = numMatch ? Number.parseInt(numMatch[1], 10) : null;
    const dataText = $(el).find('.data').first().text().trim();
    const nums = $(el)
      .find('.numeros')
      .first()
      .find('.num')
      .map((__, n) => Number.parseInt($(n).text().trim(), 10))
      .get();
    const resultadoText = $(el).find('.resultado').first().text().trim();

    const validated = validateDraw(concursoNum, dataText, nums, resultadoText, config);
    if (validated && !seenConcursos.has(validated.numero)) {
      seenConcursos.add(validated.numero);
      draws.push(validated);
    }
  });

  if (draws.length === 0) {
    return {
      draws: [],
      totalPages,
      warning: `Nenhum resultado válido extraído para ${config.nome}.`,
    };
  }

  return { draws, totalPages };
}

export class LotoLotoAdapter implements LotterySourceAdapter {
  public readonly sourceName = 'lotoloto.com.br';

  async fetchPage(slug: ModalidadeSlug, page: number): Promise<ScrapeResult> {
    const config = MODALIDADES_REGISTRY[slug];
    const safePage = Math.max(1, Math.min(1000, Math.floor(page)));
    const urlPath =
      safePage === 1
        ? `/sorteios/${config.lotoLotoSlug}/`
        : `/sorteios/${config.lotoLotoSlug}/p-${safePage}/`;

    try {
      const html = await fetchHtmlSafely(urlPath);
      const parsed = parseDrawsFromHtml(html, config, false);
      return {
        ok: parsed.draws.length > 0,
        fonte: this.sourceName,
        draws: parsed.draws,
        totalPages: parsed.totalPages,
        errors: parsed.warning ? [parsed.warning] : [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido de conexão.';
      return {
        ok: false,
        fonte: this.sourceName,
        draws: [],
        errors: [`Falha ao coletar página ${safePage} (${config.nome}): ${msg}`],
      };
    }
  }

  async fetchContest(slug: ModalidadeSlug, numero: number): Promise<ScrapeResult> {
    const config = MODALIDADES_REGISTRY[slug];
    const safeNum = Math.floor(numero);
    if (!Number.isInteger(safeNum) || safeNum < 1) {
      return {
        ok: false,
        fonte: this.sourceName,
        draws: [],
        errors: ['Número de concurso inválido.'],
      };
    }

    const urlPath = `/sorteios/${config.lotoLotoSlug}/${safeNum}/`;
    try {
      const html = await fetchHtmlSafely(urlPath);
      const parsed = parseDrawsFromHtml(html, config, true);
      const exact = parsed.draws.filter((d) => d.numero === safeNum);
      if (exact.length === 0) {
        return {
          ok: false,
          fonte: this.sourceName,
          draws: [],
          errors: [
            parsed.warning ??
              `Concurso ${safeNum} (${config.nome}) indisponível ou com dados incompletos.`,
          ],
        };
      }
      return {
        ok: true,
        fonte: this.sourceName,
        draws: exact,
        errors: [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido de conexão.';
      return {
        ok: false,
        fonte: this.sourceName,
        draws: [],
        errors: [`Falha ao coletar concurso ${safeNum} (${config.nome}): ${msg}`],
      };
    }
  }
}

export const defaultLotteryAdapter: LotterySourceAdapter = new LotoLotoAdapter();

export async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
