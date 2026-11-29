import React, { useEffect, useState } from 'react';
import { Download, Package, Save, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { MODALIDADES_LIST, type ModalidadeSlug } from '../domain/modalidades.ts';
import { auth } from '../services/firebase.ts';
import { exportBackupJsonFile } from '../services/exporters.ts';
import {
  exportFullBackup,
  restoreFromBackup,
  updateConfiguracao,
  type BackupPayload,
} from '../services/lotteryRepository.ts';

const INTERVAL_PRESETS = [
  { label: '1 hora', minutes: 60 },
  { label: '3 horas', minutes: 180 },
  { label: '6 horas', minutes: 360 },
  { label: '12 horas', minutes: 720 },
  { label: '24 horas', minutes: 1440 },
];

export function SettingsPage() {
  const {
    user,
    loginWithGoogle,
    configuracao,
    theme,
    toggleTheme,
    resultados,
    existingResultadoIds,
    desdobramentos,
    conferencias,
    logsAtualizacao,
    nextAutoSyncAt,
  } = useApp();

  const [modalidadePadrao, setModalidadePadrao] = useState<ModalidadeSlug>(
    configuracao?.modalidadePadrao ?? 'megasena',
  );
  const [atualizacaoAutomatica, setAtualizacaoAutomatica] = useState<boolean>(
    configuracao?.atualizacaoAutomatica ?? true,
  );
  const [intervaloMinutos, setIntervaloMinutos] = useState<number>(
    configuracao?.intervaloMinutos ?? 180,
  );
  const [saving, setSaving] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!configuracao) return;
    setModalidadePadrao(configuracao.modalidadePadrao);
    setAtualizacaoAutomatica(configuracao.atualizacaoAutomatica);
    setIntervaloMinutos(configuracao.intervaloMinutos);
  }, [configuracao]);

  const errorLogs = logsAtualizacao.filter((l) => l.status === 'erro' || l.status === 'parcial');

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const activeUser = user ?? (await loginWithGoogle());
      if (!activeUser) {
        setErrorMsg('Conecte sua conta Google para salvar as preferências no Firestore.');
        return;
      }
      await updateConfiguracao(activeUser.uid, {
        modalidadePadrao,
        atualizacaoAutomatica,
        intervaloMinutos: Math.max(15, Math.min(1440, intervaloMinutos)),
      });
      setFeedback('Configurações salvas no Firestore.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const activeUser = user ?? (await loginWithGoogle());
      if (!activeUser) {
        setErrorMsg('Conecte sua conta Google para exportar o backup do Firestore.');
        return;
      }
      const data = await exportFullBackup(activeUser.uid);
      exportBackupJsonFile(data);
      setFeedback('Backup completo exportado em JSON.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao exportar backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadProjectZip = async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        currentUser = await loginWithGoogle();
      }
      if (!currentUser) {
        setErrorMsg('Conecte sua conta Google para baixar o pacote ZIP pelo servidor.');
        return;
      }
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/export-project.zip', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        let msg = `Erro HTTP ${res.status} ao gerar pacote.`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson.error) msg = errJson.error;
        } catch {
          // ignore non-JSON body
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'lotometrica-app.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setFeedback('Pacote completo do app (lotometrica-app.zip) baixado com sucesso.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao baixar código-fonte. Use o botão Download do Google AI Studio.',
      );
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setBackupBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      const res = await restoreFromBackup(user.uid, parsed, existingResultadoIds);
      setFeedback(
        `Restauração concluída: ${res.resultadosRestaurados} concursos e ${res.desdobramentosRestaurados} desdobramentos restaurados.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Arquivo de backup inválido.');
    } finally {
      setBackupBusy(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Preferences Form */}
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          <h2 className="text-base font-display font-semibold">Preferências gerais</h2>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Modalidade padrão ao abrir o sistema
            <select
              value={modalidadePadrao}
              onChange={(e) => setModalidadePadrao(e.target.value as ModalidadeSlug)}
              className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              {MODALIDADES_LIST.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center justify-between py-2 border-y border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-sm font-medium">Atualização automática LotoLoto</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verifica novos sorteios automaticamente (padrão a cada 3 horas)
              </p>
            </div>
            <input
              type="checkbox"
              checked={atualizacaoAutomatica}
              onChange={(e) => setAtualizacaoAutomatica(e.target.checked)}
              className="w-4 h-4 rounded"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Intervalo de atualização automática (minutos, 15 a 1440)
              <input
                type="number"
                min={15}
                max={1440}
                value={intervaloMinutos}
                onChange={(e) => setIntervaloMinutos(Number(e.target.value) || 180)}
                className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </label>

            <div className="flex flex-wrap gap-1.5">
              {INTERVAL_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => setIntervaloMinutos(preset.minutes)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    intervaloMinutos === preset.minutes
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {nextAutoSyncAt && atualizacaoAutomatica && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Próxima coleta agendada: {nextAutoSyncAt.toLocaleString('pt-BR')}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              Tema atual: <strong>{theme === 'dark' ? 'Escuro' : 'Claro'}</strong>
            </span>
            <button
              type="button"
              onClick={() => void toggleTheme()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Alternar para {theme === 'dark' ? 'Claro' : 'Escuro'}
            </button>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-sm font-medium hover:opacity-90 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Salvando...' : 'Salvar configurações'}
          </button>
        </form>

        {/* Storage & Backup */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <h2 className="text-base font-display font-semibold">
            Armazenamento, backup e restauração
          </h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <p className="text-slate-500 dark:text-slate-400">Concursos / Resultados</p>
              <p className="text-lg font-mono font-bold tabular-nums mt-0.5">{resultados.length}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <p className="text-slate-500 dark:text-slate-400">Desdobramentos salvos</p>
              <p className="text-lg font-mono font-bold tabular-nums mt-0.5">
                {desdobramentos.length}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <p className="text-slate-500 dark:text-slate-400">Conferências registradas</p>
              <p className="text-lg font-mono font-bold tabular-nums mt-0.5">
                {conferencias.length}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <p className="text-slate-500 dark:text-slate-400">Logs de coleta</p>
              <p className="text-lg font-mono font-bold tabular-nums mt-0.5">
                {logsAtualizacao.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => void handleExportBackup()}
              disabled={backupBusy}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              Exportar backup completo (JSON)
            </button>

            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-4 h-4" />
              Restaurar por backup (JSON)
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleRestoreFile(e)}
                disabled={backupBusy}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => void handleDownloadProjectZip()}
              disabled={downloadingZip}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-60"
            >
              <Package className="w-4 h-4" />
              {downloadingZip ? 'Gerando ZIP...' : 'Baixar pacote do app (.zip)'}
            </button>
          </div>

          {feedback && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
              {feedback}
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}
        </section>
      </div>

      {/* Sync Errors Viewer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-display font-semibold">
            Erros e avisos recentes da coleta ({errorLogs.length})
          </h2>
        </div>
        {errorLogs.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
            Nenhum erro de coleta registrado.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {errorLogs.slice(0, 20).map((err) => (
              <div key={err.id} className="px-6 py-3 text-xs space-y-0.5">
                <p className="font-semibold text-red-700 dark:text-red-400">
                  {err.createdAt?.toDate ? err.createdAt.toDate().toLocaleString('pt-BR') : '—'} ·{' '}
                  {err.modalidadeSlug}
                </p>
                <p className="text-slate-600 dark:text-slate-300">{err.mensagem}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
