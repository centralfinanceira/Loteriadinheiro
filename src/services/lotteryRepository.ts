import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { JogoConferidoItem } from '../domain/conferencia.ts';
import {
  MODALIDADES_LIST,
  MODALIDADES_REGISTRY,
  isModalidadeSlug,
  type ModalidadeSlug,
} from '../domain/modalidades.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

export interface StoredConcurso {
  id: string;
  ownerId: string;
  modalidadeId: string;
  modalidadeSlug: ModalidadeSlug;
  numero: number;
  dataSorteio: string;
  fonte: string;
  status: 'oficial' | 'atualizado';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoredResultado {
  id: string;
  ownerId: string;
  concursoDocId: string;
  modalidadeSlug: ModalidadeSlug;
  numeroConcurso: number;
  dataSorteio: string;
  dezenas: number[];
  acumulou: boolean;
  fonte: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoredDesdobramento {
  id: string;
  ownerId: string;
  modalidadeId: string;
  modalidadeSlug: ModalidadeSlug;
  nome: string;
  numerosBase: number[];
  dezenasPorJogo: number;
  quantidadeJogos: number;
  statusConferencia: 'nao_conferido' | 'conferido';
  totalConferencias: number;
  ultimoConcursoConferido: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoredCombinacao {
  id: string;
  ownerId: string;
  desdobramentoId: string;
  modalidadeSlug: ModalidadeSlug;
  indice: number;
  dezenas: number[];
  createdAt?: Timestamp;
}

export interface StoredConferencia {
  id: string;
  ownerId: string;
  modalidadeSlug: ModalidadeSlug;
  concursoNumero: number;
  dataSorteio: string;
  dezenasSorteadas: number[];
  tipoOrigem: 'desdobramento' | 'manual';
  desdobramentoId: string;
  desdobramentoNome: string;
  totalJogos: number;
  totalPremiados: number;
  melhorAcerto: number;
  resumoAcertos: Record<string, number>;
  jogosConferidos: JogoConferidoItem[];
  createdAt?: Timestamp;
}

export interface StoredConfiguracao {
  ownerId: string;
  modalidadePadrao: ModalidadeSlug;
  atualizacaoAutomatica: boolean;
  intervaloMinutos: number;
  tema: 'light' | 'dark';
  emailProprietario: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoredLogAtualizacao {
  id: string;
  ownerId: string;
  modalidadeSlug: ModalidadeSlug | 'todas';
  tipo: 'manual' | 'automatica';
  status: 'sucesso' | 'erro' | 'parcial';
  fonte: string;
  concursosEncontrados: number;
  concursosNovos: number;
  mensagem: string;
  createdAt?: Timestamp;
}

export interface DrawInput {
  modalidadeSlug: ModalidadeSlug;
  numero: number;
  dataSorteio: string;
  dezenas: number[];
  acumulou: boolean;
  fonte: string;
}

function generateId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`;
}

export function getModalidadeDocId(uid: string, slug: ModalidadeSlug): string {
  return `${uid}_${slug}`;
}

export function getConcursoDocId(uid: string, slug: ModalidadeSlug, numero: number): string {
  return `${uid}_${slug}_${numero}`;
}

/**
 * Ensures default modalidades and user configuration exist in Firestore.
 */
export async function ensureUserBootstrap(
  uid: string,
  email: string,
): Promise<StoredConfiguracao> {
  // 1. Ensure all 3 modalidades exist for this owner
  for (const mod of MODALIDADES_LIST) {
    const docId = getModalidadeDocId(uid, mod.slug);
    const ref = doc(db, 'modalidades', docId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          slug: mod.slug,
          nome: mod.nome,
          minNumero: mod.minNumero,
          maxNumero: mod.maxNumero,
          dezenasSorteadas: mod.dezenasSorteadas,
          minDezenasAposta: mod.minDezenasAposta,
          maxDezenasAposta: mod.maxDezenasAposta,
          faixasAcerto: mod.faixasAcerto,
          ativo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `modalidades/${docId}`);
    }
  }

  // 2. Ensure configuracoes/{uid} exists
  const cfgRef = doc(db, 'configuracoes', uid);
  try {
    const cfgSnap = await getDoc(cfgRef);
    if (!cfgSnap.exists()) {
      const initialConfig = {
        ownerId: uid,
        modalidadePadrao: 'megasena' as ModalidadeSlug,
        atualizacaoAutomatica: true,
        intervaloMinutos: 180,
        tema: 'light' as const,
        emailProprietario: (email || 'proprietario@local').slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(cfgRef, initialConfig);
      const created = await getDoc(cfgRef);
      return created.data() as StoredConfiguracao;
    }
    return cfgSnap.data() as StoredConfiguracao;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `configuracoes/${uid}`);
  }
}

export async function updateConfiguracao(
  uid: string,
  updates: Partial<
    Pick<
      StoredConfiguracao,
      'modalidadePadrao' | 'atualizacaoAutomatica' | 'intervaloMinutos' | 'tema'
    >
  >,
): Promise<void> {
  const ref = doc(db, 'configuracoes', uid);
  try {
    await updateDoc(ref, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `configuracoes/${uid}`);
  }
}

export async function upsertDrawsBatch(
  uid: string,
  draws: DrawInput[],
  existingResultadoIds: Set<string>,
  overwriteExisting = false,
): Promise<{ novos: number; atualizados: number; ignorados: number }> {
  let novos = 0;
  let atualizados = 0;
  let ignorados = 0;

  // Validate every draw strictly against modality rules before writing
  const validDraws: DrawInput[] = [];
  for (const d of draws) {
    if (!isModalidadeSlug(d.modalidadeSlug)) {
      ignorados++;
      continue;
    }
    const cfg = MODALIDADES_REGISTRY[d.modalidadeSlug];
    const uniqueNums = Array.from(new Set(d.dezenas)).filter(
      (n) => Number.isInteger(n) && n >= cfg.minNumero && n <= cfg.maxNumero,
    );
    if (
      uniqueNums.length !== cfg.dezenasSorteadas ||
      !Number.isInteger(d.numero) ||
      d.numero < 1 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(d.dataSorteio)
    ) {
      ignorados++;
      continue;
    }
    validDraws.push({
      ...d,
      dezenas: uniqueNums.sort((a, b) => a - b),
      fonte: d.fonte.slice(0, 120),
    });
  }

  // Deduplicate within input array
  const dedupedMap = new Map<string, DrawInput>();
  for (const d of validDraws) {
    const docId = getConcursoDocId(uid, d.modalidadeSlug, d.numero);
    if (!dedupedMap.has(docId)) {
      dedupedMap.set(docId, d);
    }
  }

  const allEntries = Array.from(dedupedMap.entries());
  const pendingEntries: Array<[string, DrawInput, boolean]> = [];

  for (const [docId, d] of allEntries) {
    const exists = existingResultadoIds.has(docId);
    if (exists && !overwriteExisting) {
      ignorados++;
    } else {
      pendingEntries.push([docId, d, exists]);
    }
  }

  // Each new draw performs 2 getAfter lookups in rules (concurso + resultado), so keep <= 5 draws (10 lookups) per batch
  const CHUNK_SIZE = 5;
  const batches: Array<ReturnType<typeof writeBatch>> = [];

  for (let i = 0; i < pendingEntries.length; i += CHUNK_SIZE) {
    const chunk = pendingEntries.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const [docId, d, exists] of chunk) {
      const concursoRef = doc(db, 'concursos', docId);
      const resultadoRef = doc(db, 'resultados', docId);
      const modalidadeId = getModalidadeDocId(uid, d.modalidadeSlug);

      if (!exists) {
        batch.set(concursoRef, {
          ownerId: uid,
          modalidadeId,
          modalidadeSlug: d.modalidadeSlug,
          numero: d.numero,
          dataSorteio: d.dataSorteio,
          fonte: d.fonte,
          status: 'oficial',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(resultadoRef, {
          ownerId: uid,
          concursoDocId: docId,
          modalidadeSlug: d.modalidadeSlug,
          numeroConcurso: d.numero,
          dataSorteio: d.dataSorteio,
          dezenas: d.dezenas,
          acumulou: d.acumulou,
          fonte: d.fonte,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        novos++;
      } else {
        batch.update(concursoRef, {
          dataSorteio: d.dataSorteio,
          fonte: d.fonte,
          status: 'atualizado',
          updatedAt: serverTimestamp(),
        });
        batch.update(resultadoRef, {
          dataSorteio: d.dataSorteio,
          dezenas: d.dezenas,
          acumulou: d.acumulou,
          fonte: d.fonte,
          updatedAt: serverTimestamp(),
        });
        atualizados++;
      }
    }

    batches.push(batch);
  }

  // Commit in parallel waves of 4 batches for high throughput on full-history imports
  const WAVE_SIZE = 4;
  for (let w = 0; w < batches.length; w += WAVE_SIZE) {
    const wave = batches.slice(w, w + WAVE_SIZE);
    try {
      await Promise.all(wave.map((b) => b.commit()));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'concursos/resultados');
    }
  }

  return { novos, atualizados, ignorados };
}

export async function createLogAtualizacao(
  uid: string,
  payload: {
    modalidadeSlug: ModalidadeSlug | 'todas';
    tipo: 'manual' | 'automatica';
    status: 'sucesso' | 'erro' | 'parcial';
    fonte: string;
    concursosEncontrados: number;
    concursosNovos: number;
    mensagem: string;
  },
): Promise<void> {
  const id = generateId('log');
  const ref = doc(db, 'logs_atualizacao', id);
  try {
    await setDoc(ref, {
      ownerId: uid,
      modalidadeSlug: payload.modalidadeSlug,
      tipo: payload.tipo,
      status: payload.status,
      fonte: payload.fonte.slice(0, 120),
      concursosEncontrados: Math.max(0, payload.concursosEncontrados),
      concursosNovos: Math.max(0, payload.concursosNovos),
      mensagem: (payload.mensagem || 'Atualização concluída.').slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `logs_atualizacao/${id}`);
  }
}

export async function saveDesdobramento(
  uid: string,
  input: {
    modalidadeSlug: ModalidadeSlug;
    nome: string;
    numerosBase: number[];
    dezenasPorJogo: number;
    combinacoes: number[][];
  },
): Promise<string> {
  const dpId = generateId('dp');
  const modalidadeId = getModalidadeDocId(uid, input.modalidadeSlug);
  const nomeLimpo = input.nome.trim().slice(0, 120) || 'Desdobramento sem nome';

  const dpPayload = {
    ownerId: uid,
    modalidadeId,
    modalidadeSlug: input.modalidadeSlug,
    nome: nomeLimpo,
    numerosBase: [...input.numerosBase].sort((a, b) => a - b),
    dezenasPorJogo: input.dezenasPorJogo,
    quantidadeJogos: input.combinacoes.length,
    statusConferencia: 'nao_conferido',
    totalConferencias: 0,
    ultimoConcursoConferido: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Write parent first, then combinations in batches of 8 to respect per-batch getAfter lookup limits
  try {
    await setDoc(doc(db, 'desdobramentos', dpId), dpPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `desdobramentos/${dpId}`);
  }

  const COMB_CHUNK = 8;
  for (let offset = 0; offset < input.combinacoes.length; offset += COMB_CHUNK) {
    const chunk = input.combinacoes.slice(offset, offset + COMB_CHUNK);
    const batch = writeBatch(db);
    chunk.forEach((dezenas, idx) => {
      const realIndex = offset + idx + 1;
      const combId = `${dpId}_${realIndex}`;
      batch.set(doc(db, 'combinacoes', combId), {
        ownerId: uid,
        desdobramentoId: dpId,
        modalidadeSlug: input.modalidadeSlug,
        indice: realIndex,
        dezenas: [...dezenas].sort((a, b) => a - b),
        createdAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'combinacoes');
    }
  }

  return dpId;
}

export async function renameDesdobramento(
  desdobramentoId: string,
  novoNome: string,
): Promise<void> {
  const cleanName = novoNome.trim().slice(0, 120);
  if (!cleanName) throw new Error('O nome do desdobramento não pode ficar vazio.');
  try {
    await updateDoc(doc(db, 'desdobramentos', desdobramentoId), {
      nome: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `desdobramentos/${desdobramentoId}`);
  }
}

export async function fetchCombinacoesByDesdobramento(
  uid: string,
  desdobramentoId: string,
): Promise<StoredCombinacao[]> {
  try {
    const q = query(
      collection(db, 'combinacoes'),
      where('ownerId', '==', uid),
      where('desdobramentoId', '==', desdobramentoId),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StoredCombinacao, 'id'>) }))
      .sort((a, b) => a.indice - b.indice);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'combinacoes');
  }
}

export async function duplicateDesdobramento(
  uid: string,
  original: StoredDesdobramento,
): Promise<string> {
  const combinacoes = await fetchCombinacoesByDesdobramento(uid, original.id);
  return saveDesdobramento(uid, {
    modalidadeSlug: original.modalidadeSlug,
    nome: `${original.nome.slice(0, 105)} (Cópia)`,
    numerosBase: original.numerosBase,
    dezenasPorJogo: original.dezenasPorJogo,
    combinacoes: combinacoes.map((c) => c.dezenas),
  });
}

export async function deleteDesdobramento(
  uid: string,
  desdobramentoId: string,
): Promise<void> {
  const combinacoes = await fetchCombinacoesByDesdobramento(uid, desdobramentoId);

  // Delete combinations in batches of 400
  for (let i = 0; i < combinacoes.length; i += 400) {
    const chunk = combinacoes.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((c) => {
      batch.delete(doc(db, 'combinacoes', c.id));
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'combinacoes');
    }
  }

  try {
    await deleteDoc(doc(db, 'desdobramentos', desdobramentoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `desdobramentos/${desdobramentoId}`);
  }
}

export async function saveConferencia(
  uid: string,
  payload: {
    modalidadeSlug: ModalidadeSlug;
    concursoNumero: number;
    dataSorteio: string;
    dezenasSorteadas: number[];
    tipoOrigem: 'desdobramento' | 'manual';
    desdobramentoId: string;
    desdobramentoNome: string;
    totalJogos: number;
    totalPremiados: number;
    melhorAcerto: number;
    resumoAcertos: Record<string, number>;
    jogosConferidos: JogoConferidoItem[];
    currentTotalConferencias?: number;
  },
): Promise<string> {
  const confId = generateId('conf');
  const batch = writeBatch(db);

  batch.set(doc(db, 'conferencias', confId), {
    ownerId: uid,
    modalidadeSlug: payload.modalidadeSlug,
    concursoNumero: payload.concursoNumero,
    dataSorteio: payload.dataSorteio,
    dezenasSorteadas: [...payload.dezenasSorteadas].sort((a, b) => a - b),
    tipoOrigem: payload.tipoOrigem,
    desdobramentoId: payload.desdobramentoId,
    desdobramentoNome: payload.desdobramentoNome.slice(0, 120),
    totalJogos: payload.totalJogos,
    totalPremiados: payload.totalPremiados,
    melhorAcerto: payload.melhorAcerto,
    resumoAcertos: payload.resumoAcertos,
    jogosConferidos: payload.jogosConferidos.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  if (payload.tipoOrigem === 'desdobramento' && payload.desdobramentoId) {
    batch.update(doc(db, 'desdobramentos', payload.desdobramentoId), {
      statusConferencia: 'conferido',
      totalConferencias: (payload.currentTotalConferencias ?? 0) + 1,
      ultimoConcursoConferido: payload.concursoNumero,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `conferencias/${confId}`);
  }

  return confId;
}

export async function deleteConferencia(conferenciaId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'conferencias', conferenciaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `conferencias/${conferenciaId}`);
  }
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  configuracao?: Partial<StoredConfiguracao>;
  resultados: DrawInput[];
  desdobramentos: {
    id: string;
    modalidadeSlug: ModalidadeSlug;
    nome: string;
    numerosBase: number[];
    dezenasPorJogo: number;
    combinacoes: number[][];
  }[];
  conferencias: Omit<StoredConferencia, 'createdAt' | 'ownerId'>[];
}

export async function exportFullBackup(uid: string): Promise<BackupPayload> {
  try {
    const [cfgSnap, resSnap, dpSnap, combSnap, confSnap] = await Promise.all([
      getDoc(doc(db, 'configuracoes', uid)),
      getDocs(query(collection(db, 'resultados'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'desdobramentos'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'combinacoes'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'conferencias'), where('ownerId', '==', uid), orderBy('createdAt', 'desc'))),
    ]);

    const combsByDp = new Map<string, StoredCombinacao[]>();
    combSnap.docs.forEach((d) => {
      const c = d.data() as StoredCombinacao;
      const list = combsByDp.get(c.desdobramentoId) ?? [];
      list.push(c);
      combsByDp.set(c.desdobramentoId, list);
    });

    const cfgData = cfgSnap.exists() ? (cfgSnap.data() as StoredConfiguracao) : undefined;

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      configuracao: cfgData
        ? {
            modalidadePadrao: cfgData.modalidadePadrao,
            atualizacaoAutomatica: cfgData.atualizacaoAutomatica,
            intervaloMinutos: cfgData.intervaloMinutos,
            tema: cfgData.tema,
          }
        : undefined,
      resultados: resSnap.docs.map((d) => {
        const r = d.data() as StoredResultado;
        return {
          modalidadeSlug: r.modalidadeSlug,
          numero: r.numeroConcurso,
          dataSorteio: r.dataSorteio,
          dezenas: r.dezenas,
          acumulou: r.acumulou,
          fonte: r.fonte,
        };
      }),
      desdobramentos: dpSnap.docs.map((d) => {
        const dp = d.data() as StoredDesdobramento;
        const combs = (combsByDp.get(d.id) ?? [])
          .sort((a, b) => a.indice - b.indice)
          .map((c) => c.dezenas);
        return {
          id: d.id,
          modalidadeSlug: dp.modalidadeSlug,
          nome: dp.nome,
          numerosBase: dp.numerosBase,
          dezenasPorJogo: dp.dezenasPorJogo,
          combinacoes: combs,
        };
      }),
      conferencias: confSnap.docs.map((d) => {
        const c = d.data() as StoredConferencia;
        return {
          id: d.id,
          modalidadeSlug: c.modalidadeSlug,
          concursoNumero: c.concursoNumero,
          dataSorteio: c.dataSorteio,
          dezenasSorteadas: c.dezenasSorteadas,
          tipoOrigem: c.tipoOrigem,
          desdobramentoId: c.desdobramentoId,
          desdobramentoNome: c.desdobramentoNome,
          totalJogos: c.totalJogos,
          totalPremiados: c.totalPremiados,
          melhorAcerto: c.melhorAcerto,
          resumoAcertos: c.resumoAcertos,
          jogosConferidos: c.jogosConferidos,
        };
      }),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'backup');
  }
}

export async function restoreFromBackup(
  uid: string,
  backup: BackupPayload,
  existingResultadoIds: Set<string>,
): Promise<{ resultadosRestaurados: number; desdobramentosRestaurados: number }> {
  if (!backup || backup.version !== 1 || !Array.isArray(backup.resultados)) {
    throw new Error('Arquivo de backup inválido ou incompatível.');
  }

  let resultadosRestaurados = 0;
  let desdobramentosRestaurados = 0;

  if (backup.resultados.length > 0) {
    const res = await upsertDrawsBatch(uid, backup.resultados, existingResultadoIds, false);
    resultadosRestaurados = res.novos;
  }

  if (Array.isArray(backup.desdobramentos)) {
    for (const dp of backup.desdobramentos) {
      if (
        isModalidadeSlug(dp.modalidadeSlug) &&
        Array.isArray(dp.combinacoes) &&
        dp.combinacoes.length > 0
      ) {
        await saveDesdobramento(uid, {
          modalidadeSlug: dp.modalidadeSlug,
          nome: dp.nome,
          numerosBase: dp.numerosBase,
          dezenasPorJogo: dp.dezenasPorJogo,
          combinacoes: dp.combinacoes,
        });
        desdobramentosRestaurados++;
      }
    }
  }

  if (backup.configuracao) {
    const patch: Partial<
      Pick<
        StoredConfiguracao,
        'modalidadePadrao' | 'atualizacaoAutomatica' | 'intervaloMinutos' | 'tema'
      >
    > = {};
    if (backup.configuracao.modalidadePadrao && isModalidadeSlug(backup.configuracao.modalidadePadrao)) {
      patch.modalidadePadrao = backup.configuracao.modalidadePadrao;
    }
    if (typeof backup.configuracao.atualizacaoAutomatica === 'boolean') {
      patch.atualizacaoAutomatica = backup.configuracao.atualizacaoAutomatica;
    }
    if (
      typeof backup.configuracao.intervaloMinutos === 'number' &&
      backup.configuracao.intervaloMinutos >= 15 &&
      backup.configuracao.intervaloMinutos <= 1440
    ) {
      patch.intervaloMinutos = backup.configuracao.intervaloMinutos;
    }
    if (backup.configuracao.tema === 'light' || backup.configuracao.tema === 'dark') {
      patch.tema = backup.configuracao.tema;
    }
    if (Object.keys(patch).length > 0) {
      await updateConfiguracao(uid, patch);
    }
  }

  return { resultadosRestaurados, desdobramentosRestaurados };
}
