/**
 * Security Rule Test Suite Specification for the Dirty Dozen Payloads.
 * Maps directly to security_spec.md invariants and DRAFT_firestore.rules.
 */
export interface DirtyDozenScenario {
  id: number;
  name: string;
  collection: string;
  operation: 'list' | 'get' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unauthenticated List on Desdobramentos',
    collection: 'desdobramentos',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { auth: null },
  },
  {
    id: 2,
    name: 'Unverified Email Write on Desdobramentos',
    collection: 'desdobramentos',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { auth: { uid: 'u1', token: { email_verified: false } }, nome: 'Teste' },
  },
  {
    id: 3,
    name: 'Identity Spoofing on Desdobramentos Create',
    collection: 'desdobramentos',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { ownerId: 'other-user-uid', nome: 'Spoof' },
  },
  {
    id: 4,
    name: 'Cross-Tenant List on Conferencias',
    collection: 'conferencias',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { queryOwnerId: 'other-user-uid' },
  },
  {
    id: 5,
    name: 'Shadow Update Ghost Field on Desdobramentos',
    collection: 'desdobramentos',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { nome: 'Novo Nome', isVip: true },
  },
  {
    id: 6,
    name: 'Owner Immutability Bypass on Desdobramentos Update',
    collection: 'desdobramentos',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { ownerId: 'attacker-uid', nome: 'Hack' },
  },
  {
    id: 7,
    name: 'ID Poisoning with Invalid Characters on Concursos',
    collection: 'concursos',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { docId: 'invalid$id..dots', numero: 3091 },
  },
  {
    id: 8,
    name: 'Orphaned Resultado Without Valid Concurso',
    collection: 'resultados',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { concursoDocId: 'non_existent_concurso', dezenas: [1, 2, 3, 4, 5, 6] },
  },
  {
    id: 9,
    name: 'Orphaned Combinacao Without Valid Desdobramento',
    collection: 'combinacoes',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { desdobramentoId: 'non_existent_dp', dezenas: [1, 2, 3, 4, 5, 6] },
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery on Logs Atualizacao',
    collection: 'logs_atualizacao',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 11,
    name: 'Value Poisoning Oversized String on Desdobramentos',
    collection: 'desdobramentos',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { nome: 'x'.repeat(200) },
  },
  {
    id: 12,
    name: 'PII Read Leak on Configuracoes',
    collection: 'configuracoes',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: { targetDocId: 'victim-uid', authUid: 'attacker-uid' },
  },
];
