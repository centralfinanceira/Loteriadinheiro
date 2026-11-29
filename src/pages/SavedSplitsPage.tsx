import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Trash2,
  X,
} from 'lucide-react';
import { NumberBall } from '../components/NumberBall.tsx';
import { useApp } from '../context/AppContext.tsx';
import { formatDezena } from '../domain/math.ts';
import { getModalidadeConfig, MODALIDADES_LIST, type ModalidadeSlug } from '../domain/modalidades.ts';
import { exportCombinationsCsv, exportCombinationsPdf } from '../services/exporters.ts';
import {
  deleteDesdobramento,
  duplicateDesdobramento,
  fetchCombinacoesByDesdobramento,
  renameDesdobramento,
  type StoredCombinacao,
  type StoredDesdobramento,
} from '../services/lotteryRepository.ts';

export function SavedSplitsPage() {
  const {
    user,
    desdobramentos,
    conferencias,
    setActiveModalidade,
    setSelectedDpForCheck,
    setActivePage,
  } = useApp();

  const [filterMod, setFilterMod] = useState<'todas' | ModalidadeSlug>('todas');
  const [filterStatus, setFilterStatus] = useState<'todos' | 'nao_conferido' | 'conferido'>('todos');
  const [filterDate, setFilterDate] = useState<string>('');
  const [searchText, setSearchText] = useState<string>('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [viewingDp, setViewingDp] = useState<StoredDesdobramento | null>(null);
  const [viewingCombos, setViewingCombos] = useState<StoredCombinacao[]>([]);
  const [loadingCombos, setLoadingCombos] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return desdobramentos.filter((dp) => {
      if (filterMod !== 'todas' && dp.modalidadeSlug !== filterMod) return false;
      if (filterStatus !== 'todos' && dp.statusConferencia !== filterStatus) return false;
      if (searchText.trim() && !dp.nome.toLowerCase().includes(searchText.trim().toLowerCase())) {
        return false;
      }
      if (filterDate) {
        const createdIso = dp.createdAt?.toDate ? dp.createdAt.toDate().toISOString().slice(0, 10) : '';
        if (createdIso !== filterDate) return false;
      }
      return true;
    });
  }, [desdobramentos, filterMod, filterStatus, searchText, filterDate]);

  const dpHistory = useMemo(() => {
    if (!viewingDp) return [];
    return conferencias.filter((c) => c.desdobramentoId === viewingDp.id);
  }, [conferencias, viewingDp]);

  const openViewer = async (dp: StoredDesdobramento) => {
    if (!user) return;
    setViewingDp(dp);
    setLoadingCombos(true);
    try {
      const combos = await fetchCombinacoesByDesdobramento(user.uid, dp.id);
      setViewingCombos(combos);
    } finally {
      setLoadingCombos(false);
    }
  };

  const handleRename = async (dpId: string) => {
    if (!editingName.trim()) return;
    await renameDesdobramento(dpId, editingName);
    setEditingId(null);
    setEditingName('');
    setStatusMsg('Nome atualizado.');
  };

  const handleCopy = async (dp: StoredDesdobramento) => {
    if (!user) return;
    const combos = await fetchCombinacoesByDesdobramento(user.uid, dp.id);
    const text = combos.map((c) => c.dezenas.map(formatDezena).join(' ')).join('\n');
    await navigator.clipboard.writeText(text);
    setStatusMsg(`${combos.length} jogo(s) de "${dp.nome}" copiados.`);
  };

  const handleExportCsv = async (dp: StoredDesdobramento) => {
    if (!user) return;
    const combos = await fetchCombinacoesByDesdobramento(user.uid, dp.id);
    exportCombinationsCsv(
      dp.nome,
      getModalidadeConfig(dp.modalidadeSlug),
      combos.map((c) => c.dezenas),
    );
  };

  const handleExportPdf = async (dp: StoredDesdobramento) => {
    if (!user) return;
    const combos = await fetchCombinacoesByDesdobramento(user.uid, dp.id);
    exportCombinationsPdf(
      dp.nome,
      getModalidadeConfig(dp.modalidadeSlug),
      dp.numerosBase,
      combos.map((c) => c.dezenas),
    );
  };

  const handleDuplicate = async (dp: StoredDesdobramento) => {
    if (!user) return;
    await duplicateDesdobramento(user.uid, dp);
    setStatusMsg(`Desdobramento "${dp.nome}" duplicado com sucesso.`);
  };

  const handleDelete = async (dpId: string) => {
    if (!user) return;
    await deleteDesdobramento(user.uid, dpId);
    setConfirmDeleteId(null);
    if (viewingDp?.id === dpId) {
      setViewingDp(null);
      setViewingCombos([]);
    }
    setStatusMsg('Desdobramento excluído.');
  };

  const handleGoCheck = (dp: StoredDesdobramento) => {
    setActiveModalidade(dp.modalidadeSlug);
    setSelectedDpForCheck(dp.id);
    setActivePage('conferencia');
  };

  return (
    <div className="space-y-6">
      {/* Filters */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Buscar por nome..."
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />

          <select
            aria-label="Filtrar por modalidade"
            value={filterMod}
            onChange={(e) => setFilterMod(e.target.value as 'todas' | ModalidadeSlug)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          >
            <option value="todas">Todas as modalidades</option>
            {MODALIDADES_LIST.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.nome}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por status"
            value={filterStatus}
            onChange={(e) =>
              setFilterStatus(e.target.value as 'todos' | 'nao_conferido' | 'conferido')
            }
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          >
            <option value="todos">Todos os status</option>
            <option value="nao_conferido">Não conferidos</option>
            <option value="conferido">Conferidos</option>
          </select>

          <input
            type="date"
            aria-label="Filtrar por data de criação"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
        </div>

        {statusMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
            <span>{statusMsg}</span>
            <button type="button" onClick={() => setStatusMsg(null)} className="p-0.5">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* List */}
      {filtered.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Nenhum desdobramento encontrado com os filtros atuais.
          </p>
          <button
            type="button"
            onClick={() => setActivePage('desdobramento')}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium"
          >
            Criar novo desdobramento
          </button>
        </section>
      ) : (
        <section className="space-y-3">
          {filtered.map((dp) => {
            const mod = getModalidadeConfig(dp.modalidadeSlug);
            const createdStr = dp.createdAt?.toDate
              ? dp.createdAt.toDate().toLocaleDateString('pt-BR')
              : 'Recente';
            const isEditing = editingId === dp.id;
            const isConfirmingDelete = confirmDeleteId === dp.id;

            return (
              <div
                key={dp.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          maxLength={120}
                          className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRename(dp.id)}
                          className="px-2.5 py-1 rounded-md bg-emerald-600 text-white text-xs font-medium"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50 truncate">
                        {dp.nome}
                      </h3>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className={`font-semibold ${mod.corBadgeText}`}>{mod.nome}</span>
                      <span aria-hidden="true">·</span>
                      <span>Criado em {createdStr}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {dp.quantidadeJogos} jogos de {dp.dezenasPorJogo} dezenas
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {dp.statusConferencia === 'conferido'
                          ? `Conferido (${dp.totalConferencias}x, último #${dp.ultimoConcursoConferido})`
                          : 'Não conferido'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleGoCheck(dp)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Conferir
                    </button>
                    <button
                      type="button"
                      onClick={() => void openViewer(dp)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Abrir
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(dp.id);
                        setEditingName(dp.nome);
                      }}
                      title="Editar nome"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(dp)}
                      title="Copiar jogos"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportCsv(dp)}
                      title="Exportar CSV"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportPdf(dp)}
                      title="Exportar PDF"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <FileText className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicate(dp)}
                      title="Duplicar desdobramento"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                    </button>
                    {isConfirmingDelete ? (
                      <div className="inline-flex items-center gap-1 ml-1">
                        <button
                          type="button"
                          onClick={() => void handleDelete(dp.id)}
                          className="px-2 py-1 rounded-md bg-red-600 text-white text-xs font-medium"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(dp.id)}
                        title="Excluir desdobramento"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                    Números base ({dp.numerosBase.length}):
                  </span>
                  {dp.numerosBase.map((n) => (
                    <NumberBall key={n} numero={n} variant="muted" size="sm" />
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Detail Viewer Modal */}
      {viewingDp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-display font-semibold">{viewingDp.nome}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {getModalidadeConfig(viewingDp.modalidadeSlug).nome} · {viewingDp.quantidadeJogos}{' '}
                  combinações salvas
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewingDp(null);
                  setViewingCombos([]);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {loadingCombos ? (
                <p className="text-sm text-slate-500">Carregando combinações do Firestore...</p>
              ) : (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Combinações originais preservadas ({viewingCombos.length})
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {viewingCombos.map((c) => (
                      <div key={c.id} className="px-3 py-2 flex items-center gap-3">
                        <span className="font-mono text-xs text-slate-400 w-8 tabular-nums">
                          #{c.indice}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {c.dezenas.map((n) => (
                            <NumberBall
                              key={n}
                              numero={n}
                              modalidade={viewingDp.modalidadeSlug}
                              variant="default"
                              size="sm"
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Histórico de conferências deste desdobramento ({dpHistory.length})
                </h4>
                {dpHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma conferência registrada até o momento.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {dpHistory.map((h) => (
                      <div
                        key={h.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-mono font-semibold tabular-nums">
                          Concurso {h.concursoNumero} ({h.dataSorteio})
                        </span>
                        <span className="tabular-nums text-slate-600 dark:text-slate-300">
                          Melhor acerto: <strong>{h.melhorAcerto}</strong> · Premiados:{' '}
                          <strong>{h.totalPremiados}</strong>/{h.totalJogos}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
