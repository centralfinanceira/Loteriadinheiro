import React, { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Database,
  FolderKanban,
  Grid3X3,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { MODALIDADES_LIST } from '../domain/modalidades.ts';
import { useApp, type PageRoute } from '../context/AppContext.tsx';

interface NavItem {
  id: PageRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'estatisticas', label: 'Análise estatística', icon: BarChart3 },
  { id: 'desdobramento', label: 'Desdobramento (DP)', icon: Grid3X3 },
  { id: 'meus-desdobramentos', label: 'Meus desdobramentos', icon: FolderKanban },
  { id: 'conferencia', label: 'Conferência de jogos', icon: CheckCircle2 },
  { id: 'historico', label: 'Histórico de concursos', icon: History },
  { id: 'atualizacao', label: 'Atualização de dados', icon: Database },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    user,
    authError,
    loginWithGoogle,
    logout,
    activePage,
    setActivePage,
    activeModalidade,
    setActiveModalidade,
    theme,
    toggleTheme,
    isSyncing,
    triggerManualSync,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  const handleSelectPage = (page: PageRoute) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectPage('dashboard')}
            className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap"
          >
            LotoMétrica
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPage(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
          {user ? (
            <>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user.email || 'Conta conectada'}
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair da conta
              </button>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Acesso direto (sem login)
              </div>
              <button
                type="button"
                onClick={() => void loginWithGoogle()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Conectar Google
              </button>
              {authError && (
                <p className="text-[11px] text-red-600 dark:text-red-400 break-words">
                  {authError}
                </p>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
                Painel
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-slate-50 truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Modality Selector */}
            <div
              role="group"
              aria-label="Modalidade ativa"
              className="hidden md:flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {MODALIDADES_LIST.map((mod) => {
                const selected = activeModalidade === mod.slug;
                return (
                  <button
                    key={mod.slug}
                    type="button"
                    onClick={() => setActiveModalidade(mod.slug)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {mod.nome}
                  </button>
                );
              })}
            </div>

            {/* Mobile Modality Select */}
            <select
              aria-label="Selecionar modalidade"
              value={activeModalidade}
              onChange={(e) => setActiveModalidade(e.target.value as typeof activeModalidade)}
              className="md:hidden px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {MODALIDADES_LIST.map((mod) => (
                <option key={mod.slug} value={mod.slug}>
                  {mod.nome}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  void loginWithGoogle();
                } else {
                  void triggerManualSync('todas');
                }
              }}
              disabled={isSyncing}
              title={
                user
                  ? 'Atualizar concursos via LotoLoto'
                  : 'Conectar conta Google para atualizar concursos'
              }
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {isSyncing ? 'Atualizando...' : user ? 'Atualizar' : 'Sincronizar'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label="Alternar tema claro e escuro"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
