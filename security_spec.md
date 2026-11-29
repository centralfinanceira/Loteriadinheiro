# Security Specification & Invariants

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every path not explicitly matched is denied for all reads and writes.
2. **Verified Identity**: Write operations and private reads require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Strict Ownership**: Every document in `modalidades`, `concursos`, `resultados`, `desdobramentos`, `combinacoes`, `conferencias`, `configuracoes`, and `logs_atualizacao` is bound to `ownerId == request.auth.uid`, and `ownerId` is immutable after creation.
4. **Relational Integrity**:
   - A `Concurso` requires an existing `Modalidade` (`modalidadeId`) owned by the same user.
   - A `Resultado` requires an existing (or same-batch) `Concurso` (`concursoDocId`) owned by the same user.
   - A `Desdobramento` requires an existing `Modalidade` (`modalidadeId`) owned by the same user.
   - A `Combinacao` requires an existing (or same-batch) `Desdobramento` (`desdobramentoId`) owned by the same user.
5. **Path Hardening**: All document IDs (`modalidadeDocId`, `concursoDocId`, `resultadoDocId`, `desdobramentoId`, `combinacaoId`, `conferenciaId`, `configDocId`, `logId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
6. **Temporal Integrity**: `createdAt` on create and `updatedAt` on update must strictly equal `request.time`.
7. **PII Isolation**: `configuracoes` contains `emailProprietario` and is strictly readable and writable only by the owning UID (`configDocId == request.auth.uid && existing().ownerId == request.auth.uid`).

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated List**: Listing `/desdobramentos` with `auth == null`.
2. **Unverified Email Write**: Creating a `/desdobramentos` doc with `email_verified: false`.
3. **Identity Spoofing**: Creating a `/desdobramentos` doc with `ownerId: "other-uid"`.
4. **Cross-Tenant List**: Querying `/conferencias` without `where('ownerId', '==', uid)` or reading another user's document.
5. **Shadow Update (Ghost Field)**: Updating `/desdobramentos/{id}` with an extra undeclared field `isVip: true`.
6. **Owner Immutability Bypass**: Updating `/desdobramentos/{id}` to change `ownerId` to another UID.
7. **ID Poisoning**: Creating `/concursos/invalid$id..with..dots` or an ID exceeding 128 characters.
8. **Orphaned Resultado**: Creating `/resultados/{id}` pointing to a non-existent `concursoDocId`.
9. **Orphaned Combinacao**: Creating `/combinacoes/{id}` pointing to a non-existent `desdobramentoId`.
10. **Client Timestamp Forgery**: Creating `/logs_atualizacao/{id}` with a forged past/future `createdAt` instead of `request.time`.
11. **Value Poisoning**: Updating `/desdobramentos/{id}` with `nome` exceeding 120 chars or invalid `statusConferencia`.
12. **PII Read Leak**: Reading `/configuracoes/{victimUid}` as a different authenticated user.
