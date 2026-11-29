import type { ModalidadeSlug } from '../domain/modalidades.ts';
import { auth } from './firebase.ts';
import {
  createLogAtualizacao,
  getConcursoDocId,
  upsertDrawsBatch,
  type DrawInput,
} from './lotteryRepository.ts';

interface ApiLotoResponse {
  ok: boolean;
  fonte: string;
  totalPages?: number;
  draws: DrawInput[];
  errors: string[];
  error?: string;
}

export interface LotoLotoModalityInfo {
  totalPages: number;
  latestConcurso: number;
  dataUltimoSorteio: string | null;
}

interface ApiInfoResponse {
  ok: boolean;
  fonte: string;
  info: Record<string, LotoLotoModalityInfo>;
  error?: string;
}

async function authorizedFetch<T>(url: string, signal?: AbortSignal): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Usuário não autenticado.');
  }
  const token = await user.getIdToken();
  const res = await fetch(url, {
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok && !(data as unknown as ApiLotoResponse).draws) {
    throw new Error(data.error || `Erro HTTP ${res.status} na coleta de dados.`);
  }
  return data;
}

export interface SyncReport {
  ok: boolean;
  encontrados: number;
  novos: number;
  atualizados: number;
  ignorados: number;
  errors: string[];
}

export interface FullHistoryProgress {
  modalidade: ModalidadeSlug;
  currentPage: number;
  totalPages: number;
  encontrados: number;
  novos: number;
  ignorados: number;
}

export async function fetchLotoLotoInfo(
  modalidade: ModalidadeSlug | 'todas' = 'todas',
): Promise<Record<string, LotoLotoModalityInfo>> {
  const res = await authorizedFetch<ApiInfoResponse>(
    `/api/lotoloto/info?modalidade=${encodeURIComponent(modalidade)}`,
  );
  return res.info || {};
}

export async function syncLatestFromLotoLoto(
  uid: string,
  modalidade: ModalidadeSlug | 'todas',
  existingResultadoIds: Set<string>,
  tipo: 'manual' | 'automatica' = 'manual',
): Promise<SyncReport> {
  try {
    const res = await authorizedFetch<ApiLotoResponse>(
      `/api/lotoloto/latest?modalidade=${encodeURIComponent(modalidade)}`,
    );

    const persistResult = await upsertDrawsBatch(uid, res.draws, existingResultadoIds, false);
    const hasErrors = res.errors.length > 0;
    const status: 'sucesso' | 'erro' | 'parcial' =
      res.draws.length === 0 ? 'erro' : hasErrors ? 'parcial' : 'sucesso';

    const mensagem =
      res.draws.length > 0
        ? `Coletados ${res.draws.length} concursos (${persistResult.novos} novos, ${persistResult.ignorados} já cadastrados).${hasErrors ? ' Avisos: ' + res.errors.join(' | ') : ''}`
        : res.errors.join(' | ') || 'Nenhum concurso válido retornado pela fonte.';

    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo,
      status,
      fonte: res.fonte || 'lotoloto.com.br',
      concursosEncontrados: res.draws.length,
      concursosNovos: persistResult.novos,
      mensagem,
    });

    return {
      ok: res.draws.length > 0,
      encontrados: res.draws.length,
      novos: persistResult.novos,
      atualizados: persistResult.atualizados,
      ignorados: persistResult.ignorados,
      errors: res.errors,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha desconhecida ao sincronizar.';
    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo,
      status: 'erro',
      fonte: 'lotoloto.com.br',
      concursosEncontrados: 0,
      concursosNovos: 0,
      mensagem: msg,
    }).catch(() => {});
    return {
      ok: false,
      encontrados: 0,
      novos: 0,
      atualizados: 0,
      ignorados: 0,
      errors: [msg],
    };
  }
}

export async function syncPagesFromLotoLoto(
  uid: string,
  modalidade: ModalidadeSlug,
  fromPage: number,
  toPage: number,
  existingResultadoIds: Set<string>,
  overwriteExisting = false,
): Promise<SyncReport> {
  try {
    const res = await authorizedFetch<ApiLotoResponse>(
      `/api/lotoloto/pages?modalidade=${encodeURIComponent(modalidade)}&fromPage=${fromPage}&toPage=${toPage}`,
    );

    const persistResult = await upsertDrawsBatch(
      uid,
      res.draws,
      existingResultadoIds,
      overwriteExisting,
    );
    const hasErrors = res.errors.length > 0;
    const status: 'sucesso' | 'erro' | 'parcial' =
      res.draws.length === 0 ? 'erro' : hasErrors ? 'parcial' : 'sucesso';

    const mensagem =
      res.draws.length > 0
        ? `Páginas ${fromPage}–${toPage} (${modalidade}): ${res.draws.length} concursos processados (${persistResult.novos} novos, ${persistResult.atualizados} atualizados).`
        : res.errors.join(' | ') || 'Nenhum concurso encontrado nas páginas solicitadas.';

    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status,
      fonte: res.fonte || 'lotoloto.com.br',
      concursosEncontrados: res.draws.length,
      concursosNovos: persistResult.novos,
      mensagem,
    });

    return {
      ok: res.draws.length > 0,
      encontrados: res.draws.length,
      novos: persistResult.novos,
      atualizados: persistResult.atualizados,
      ignorados: persistResult.ignorados,
      errors: res.errors,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao coletar páginas históricas.';
    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status: 'erro',
      fonte: 'lotoloto.com.br',
      concursosEncontrados: 0,
      concursosNovos: 0,
      mensagem: msg,
    }).catch(() => {});
    return {
      ok: false,
      encontrados: 0,
      novos: 0,
      atualizados: 0,
      ignorados: 0,
      errors: [msg],
    };
  }
}

/**
 * Imports EVERY historical contest page from LotoLoto (page 1 to totalPages) in chunks of 20 pages.
 * Skips already-stored contests automatically and supports pause/cancellation via AbortSignal.
 */
export async function syncAllHistoryForModalidade(
  uid: string,
  modalidade: ModalidadeSlug,
  existingResultadoIds: Set<string>,
  onProgress: (progress: FullHistoryProgress) => void,
  signal?: AbortSignal,
): Promise<SyncReport> {
  const workingIds = new Set(existingResultadoIds);
  let totalEncontrados = 0;
  let totalNovos = 0;
  let totalIgnorados = 0;
  const allErrors: string[] = [];

  try {
    const infoMap = await fetchLotoLotoInfo(modalidade);
    const totalPages = infoMap[modalidade]?.totalPages ?? 1;
    const PAGE_STEP = 10;

    for (let startPage = 1; startPage <= totalPages; startPage += PAGE_STEP) {
      if (signal?.aborted) {
        allErrors.push('Importação pausada pelo usuário.');
        break;
      }

      const endPage = Math.min(totalPages, startPage + PAGE_STEP - 1);
      const res = await authorizedFetch<ApiLotoResponse>(
        `/api/lotoloto/pages?modalidade=${encodeURIComponent(modalidade)}&fromPage=${startPage}&toPage=${endPage}`,
        signal,
      );

      const persist = await upsertDrawsBatch(uid, res.draws, workingIds, false);
      for (const d of res.draws) {
        workingIds.add(getConcursoDocId(uid, d.modalidadeSlug, d.numero));
      }

      totalEncontrados += res.draws.length;
      totalNovos += persist.novos;
      totalIgnorados += persist.ignorados;
      allErrors.push(...res.errors);

      onProgress({
        modalidade,
        currentPage: endPage,
        totalPages,
        encontrados: totalEncontrados,
        novos: totalNovos,
        ignorados: totalIgnorados,
      });
    }

    const status: 'sucesso' | 'erro' | 'parcial' =
      totalEncontrados === 0 ? 'erro' : allErrors.length > 0 ? 'parcial' : 'sucesso';

    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status,
      fonte: 'lotoloto.com.br',
      concursosEncontrados: totalEncontrados,
      concursosNovos: totalNovos,
      mensagem: `Coleta histórica completa (${modalidade}): ${totalEncontrados} concursos lidos, ${totalNovos} novos gravados, ${totalIgnorados} já existentes.`,
    });

    return {
      ok: totalEncontrados > 0,
      encontrados: totalEncontrados,
      novos: totalNovos,
      atualizados: 0,
      ignorados: totalIgnorados,
      errors: allErrors,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const msg = isAbort
      ? 'Importação pausada pelo usuário.'
      : err instanceof Error
        ? err.message
        : 'Falha durante a coleta histórica completa.';

    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status: isAbort && totalEncontrados > 0 ? 'parcial' : 'erro',
      fonte: 'lotoloto.com.br',
      concursosEncontrados: totalEncontrados,
      concursosNovos: totalNovos,
      mensagem: `${msg} (${totalNovos} novos salvos antes da interrupção).`,
    }).catch(() => {});

    return {
      ok: totalEncontrados > 0,
      encontrados: totalEncontrados,
      novos: totalNovos,
      atualizados: 0,
      ignorados: totalIgnorados,
      errors: [...allErrors, msg],
    };
  }
}

export async function syncSingleContestFromLotoLoto(
  uid: string,
  modalidade: ModalidadeSlug,
  numero: number,
  existingResultadoIds: Set<string>,
  overwriteExisting = true,
): Promise<SyncReport> {
  try {
    const res = await authorizedFetch<ApiLotoResponse>(
      `/api/lotoloto/contest?modalidade=${encodeURIComponent(modalidade)}&numero=${numero}`,
    );

    const persistResult = await upsertDrawsBatch(
      uid,
      res.draws,
      existingResultadoIds,
      overwriteExisting,
    );

    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status: res.draws.length > 0 ? 'sucesso' : 'erro',
      fonte: res.fonte || 'lotoloto.com.br',
      concursosEncontrados: res.draws.length,
      concursosNovos: persistResult.novos,
      mensagem:
        res.draws.length > 0
          ? `Concurso ${numero} (${modalidade}) sincronizado com sucesso.`
          : res.errors.join(' | ') || `Concurso ${numero} não encontrado.`,
    });

    return {
      ok: res.draws.length > 0,
      encontrados: res.draws.length,
      novos: persistResult.novos,
      atualizados: persistResult.atualizados,
      ignorados: persistResult.ignorados,
      errors: res.errors,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao buscar concurso específico.';
    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status: 'erro',
      fonte: 'lotoloto.com.br',
      concursosEncontrados: 0,
      concursosNovos: 0,
      mensagem: msg,
    }).catch(() => {});
    return {
      ok: false,
      encontrados: 0,
      novos: 0,
      atualizados: 0,
      ignorados: 0,
      errors: [msg],
    };
  }
}

export async function syncRangeFromLotoLoto(
  uid: string,
  modalidade: ModalidadeSlug,
  inicio: number,
  fim: number,
  existingResultadoIds: Set<string>,
): Promise<SyncReport> {
  try {
    const res = await authorizedFetch<ApiLotoResponse>(
      `/api/lotoloto/range?modalidade=${encodeURIComponent(modalidade)}&inicio=${inicio}&fim=${fim}`,
    );

    const persistResult = await upsertDrawsBatch(uid, res.draws, existingResultadoIds, false);
    const hasErrors = res.errors.length > 0;
    const status: 'sucesso' | 'erro' | 'parcial' =
      res.draws.length === 0 ? 'erro' : hasErrors ? 'parcial' : 'sucesso';

    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status,
      fonte: res.fonte || 'lotoloto.com.br',
      concursosEncontrados: res.draws.length,
      concursosNovos: persistResult.novos,
      mensagem: `Intervalo ${inicio}–${fim} (${modalidade}): ${res.draws.length} obtidos, ${persistResult.novos} novos.`,
    });

    return {
      ok: res.draws.length > 0,
      encontrados: res.draws.length,
      novos: persistResult.novos,
      atualizados: persistResult.atualizados,
      ignorados: persistResult.ignorados,
      errors: res.errors,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao coletar intervalo.';
    await createLogAtualizacao(uid, {
      modalidadeSlug: modalidade,
      tipo: 'manual',
      status: 'erro',
      fonte: 'lotoloto.com.br',
      concursosEncontrados: 0,
      concursosNovos: 0,
      mensagem: msg,
    }).catch(() => {});
    return {
      ok: false,
      encontrados: 0,
      novos: 0,
      atualizados: 0,
      ignorados: 0,
      errors: [msg],
    };
  }
}
