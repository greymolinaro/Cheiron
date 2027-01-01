import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  Building2,
  Code2,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Monitor,
  RefreshCw,
  ScrollText,
  Server,
  Store,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { BrandMark } from './components/BrandMark.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { EntryGate } from './components/EntryGate.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { ClientsView } from './components/ClientsView.tsx';
import { SegmentsView } from './components/SegmentsView.tsx';
import { PromptsView } from './components/PromptsView.tsx';
import { MachinesView } from './components/MachinesView.tsx';
import { LicensesView } from './components/LicensesView.tsx';
import { CatalogAdminView } from './components/CatalogAdminView.tsx';
import { AdsAdminView } from './components/AdsAdminView.tsx';
import { AuditView } from './components/AuditView.tsx';
import { ServerConfigView } from './components/ServerConfigView.tsx';
import { UsersView } from './components/UsersView.tsx';
import { PublicCatalogPage } from './components/PublicCatalogPage.tsx';
import { PublicCommunityPage } from './components/PublicCommunityPage.tsx';
import {
  formatRoleLabel,
  type BuildRow,
  type CheironUser,
  type ClientRow,
  type DashboardData,
  type LicenseRow,
  type MachineRow,
  type PortalPurpose,
  type PortalUserProfile,
  type PromptRow,
  type PublicRoute,
  type SegmentRow,
  type VerificationLogRow,
  type ViewKey,
} from './types.ts';

const NAV_ITEMS: Array<{ key: ViewKey; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> = [
  { key: 'overview', label: 'Resumen', icon: LayoutDashboard },
  { key: 'clients', label: 'Clientes', icon: Building2 },
  { key: 'segments', label: 'Segmentos de código', icon: Code2 },
  { key: 'prompts', label: 'Prompts de protección', icon: ScrollText },
  { key: 'machines', label: 'Equipos y sonda', icon: Monitor },
  { key: 'licenses', label: 'Licencias y compilados', icon: KeyRound },
  { key: 'catalog_admin', label: 'Catálogo y pagos', icon: Store, adminOnly: true },
  { key: 'ads_admin', label: 'Publicidad y tips', icon: Megaphone, adminOnly: true },
  { key: 'audit', label: 'Auditoría', icon: Activity },
  { key: 'server_config', label: 'Configuración servidor', icon: Server, adminOnly: true },
  { key: 'users', label: 'Usuarios y seguridad', icon: Users },
];

const VIEW_TITLES: Record<ViewKey, string> = {
  overview: 'Resumen operativo',
  clients: 'Clientes',
  segments: 'Segmentos de código',
  prompts: 'Prompts de protección',
  machines: 'Equipos y sonda de hardware',
  licenses: 'Licencias y compilados',
  catalog_admin: 'Catálogo público y pasarelas de pago',
  ads_admin: 'Autorización de publicidad y tips',
  audit: 'Estadísticas y auditoría',
  server_config: 'Configuración del servidor y PostgreSQL',
  users: 'Usuarios autorizados y seguridad',
};

function readInitialPublicRoute(): PublicRoute {
  if (typeof window === 'undefined') return 'entry';
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/publicidad' || path === '/anuncios' || path === '/comunidad') return 'community';
  if (path === '/admin' || path === '/consola') return 'admin';
  if (path === '/catalogo' || path === '/instalar') return 'catalog';

  const params = new URLSearchParams(window.location.search);
  const page = (params.get('page') || '').toLowerCase();
  if (page === 'publicidad' || page === 'anuncios' || page === 'comunidad' || page === 'community') {
    return 'community';
  }
  if (page === 'admin' || page === 'consola') return 'admin';
  if (page === 'catalogo' || page === 'instalar') return 'catalog';
  return 'entry';
}

export default function App() {
  const [publicRoute, setPublicRoute] = useState<PublicRoute>(readInitialPublicRoute);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cheironUser, setCheironUser] = useState<CheironUser | null>(null);
  const [portalUser, setPortalUser] = useState<PortalUserProfile | null>(null);
  const [needsPurposeChoice, setNeedsPurposeChoice] = useState(false);
  const [savingPurpose, setSavingPurpose] = useState(false);
  const [encryptionPersistent, setEncryptionPersistent] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'denied' | 'totp' | 'ok'>('login');
  const [authError, setAuthError] = useState('');
  const [deniedEmail, setDeniedEmail] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [totpVerifiedSession, setTotpVerifiedSession] = useState(false);

  const [view, setView] = useState<ViewKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'ok' | 'err' } | null>(null);

  const navigatePublic = useCallback((route: PublicRoute) => {
    setPublicRoute(route);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const targetPath =
        route === 'community'
          ? '/publicidad'
          : route === 'admin'
            ? '/admin'
            : route === 'catalog'
              ? '/catalogo'
              : '/';
      window.history.pushState({}, '', targetPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (publicRoute === 'community') {
      document.title = 'Cheiron — Publicidad y patrocinios clínicos';
    } else if (publicRoute === 'admin') {
      document.title = 'Cheiron — Consola de administración';
    } else if (publicRoute === 'catalog') {
      document.title = 'Cheiron — Catálogo e instalación de aplicaciones';
    } else {
      document.title = 'Cheiron — Acceso al repositorio';
    }
  }, [publicRoute]);

  useEffect(() => {
    const onPop = () => setPublicRoute(readInitialPublicRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [prompts, setPrompts] = useState<PromptRow[]>([]);
  const [segments, setSegments] = useState<SegmentRow[]>([]);
  const [machines, setMachines] = useState<MachineRow[]>([]);
  const [licenses, setLicenses] = useState<LicenseRow[]>([]);
  const [builds, setBuilds] = useState<BuildRow[]>([]);
  const [logs, setLogs] = useState<VerificationLogRow[]>([]);
  const [users, setUsers] = useState<CheironUser[]>([]);

  const notify = useCallback((message: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const loadAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const [dRes, cRes, pRes, sRes, mRes, lRes, bRes, logRes, uRes] = await Promise.all([
        authFetch('/api/dashboard'),
        authFetch('/api/clients'),
        authFetch('/api/prompts'),
        authFetch('/api/segments'),
        authFetch('/api/machines'),
        authFetch('/api/licenses'),
        authFetch('/api/builds'),
        authFetch('/api/logs'),
        authFetch('/api/users'),
      ]);

      if (dRes.ok) setDashboard(await dRes.json());
      if (cRes.ok) setClients((await cRes.json()).clients ?? []);
      if (pRes.ok) setPrompts((await pRes.json()).prompts ?? []);
      if (sRes.ok) setSegments((await sRes.json()).segments ?? []);
      if (mRes.ok) setMachines((await mRes.json()).machines ?? []);
      if (lRes.ok) setLicenses((await lRes.json()).licenses ?? []);
      if (bRes.ok) setBuilds((await bRes.json()).builds ?? []);
      if (logRes.ok) setLogs((await logRes.json()).logs ?? []);
      if (uRes.ok) setUsers((await uRes.json()).users ?? []);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Error sincronizando datos.', 'err');
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  const checkAuthorization = useCallback(async (user: User | null) => {
    if (!user) {
      setCheironUser(null);
      setPortalUser(null);
      setNeedsPurposeChoice(false);
      setTotpVerifiedSession(false);
      setAuthMode('login');
      setAuthReady(true);
      return;
    }

    try {
      const res = await authFetch('/api/portal/session');
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'No se pudo validar la sesión.');
        setAuthMode('login');
        setAuthReady(true);
        return;
      }

      if (data.accountType === 'admin') {
        setAuthError('');
        setPortalUser(null);
        setNeedsPurposeChoice(false);
        setCheironUser(data.user);
        setEncryptionPersistent(Boolean(data.encryptionPersistent));
        if (data.user.totpEnabled && !totpVerifiedSession) {
          setAuthMode('totp');
        } else {
          setAuthMode('ok');
        }
        // When authenticating from the entry screen, send admins straight to the full console
        const currentPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
        if (currentPath === '' || currentPath === '/') {
          navigatePublic('admin');
        }
      } else {
        // External non-admin user: never grant admin console access
        setCheironUser(null);
        setDeniedEmail(user.email || data.portalUser?.email || '');
        setPortalUser(data.portalUser || null);
        const purpose = data.portalUser?.purpose || '';
        setAuthError('');
        setAuthMode('denied');

        const currentPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
        if (currentPath === '' || currentPath === '/') {
          if (purpose === 'installer') {
            setNeedsPurposeChoice(false);
            navigatePublic('catalog');
          } else if (purpose === 'advertiser') {
            setNeedsPurposeChoice(false);
            navigatePublic('community');
          } else {
            setNeedsPurposeChoice(true);
          }
        } else {
          setNeedsPurposeChoice(Boolean(data.needsRegistration));
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Error validando acceso.');
      setAuthMode('login');
    } finally {
      setAuthReady(true);
    }
  }, [totpVerifiedSession, navigatePublic]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      void checkAuthorization(u);
    });
    return () => unsub();
  }, [checkAuthorization]);

  useEffect(() => {
    if (publicRoute === 'admin' && authMode === 'ok' && cheironUser) {
      void loadAll();
    }
  }, [publicRoute, authMode, cheironUser, loadAll]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setTotpVerifiedSession(false);
    setCheironUser(null);
    setPortalUser(null);
    setNeedsPurposeChoice(false);
    await logOut();
    setAuthMode('login');
    navigatePublic('entry');
  };

  const handleChoosePurpose = async (purpose: Exclude<PortalPurpose, ''>) => {
    setSavingPurpose(true);
    setAuthError('');
    try {
      const res = await authFetch('/api/portal/register', {
        method: 'POST',
        body: JSON.stringify({
          purpose,
          fullName: portalUser?.fullName || firebaseUser?.displayName || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'No se pudo registrar tu selección.');
        return;
      }
      setPortalUser(data.portalUser);
      setNeedsPurposeChoice(false);
      navigatePublic(purpose === 'installer' ? 'catalog' : 'community');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Error guardando tu selección.');
    } finally {
      setSavingPurpose(false);
    }
  };

  const handleVerifyTotp = async (code: string) => {
    setAuthError('');
    const res = await authFetch('/api/auth/totp/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (!res.ok || !data.verified) {
      setAuthError(data.error || 'Código inválido.');
      return;
    }
    setTotpVerifiedSession(true);
    setAuthMode('ok');
  };

  // Root entry screen: authenticate first, then route admins vs public users
  if (publicRoute === 'entry') {
    if (!authReady) {
      return (
        <EntryGate
          mode="checking"
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onChoosePurpose={handleChoosePurpose}
        />
      );
    }

    if (firebaseUser && cheironUser && authMode === 'totp') {
      return (
        <AuthGate
          mode="totp"
          errorMessage={authError}
          deniedEmail={deniedEmail}
          loading={signingIn}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onVerifyTotp={handleVerifyTotp}
        />
      );
    }

    if (firebaseUser && needsPurposeChoice) {
      return (
        <EntryGate
          mode="choose"
          userEmail={firebaseUser.email || portalUser?.email || ''}
          userName={portalUser?.fullName || firebaseUser.displayName || ''}
          errorMessage={authError}
          savingPurpose={savingPurpose}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onChoosePurpose={handleChoosePurpose}
        />
      );
    }

    return (
      <EntryGate
        mode="login"
        errorMessage={authError}
        loading={signingIn}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onChoosePurpose={handleChoosePurpose}
      />
    );
  }

  // Public pages are strictly separated and do not link to one another
  if (publicRoute === 'catalog') {
    return (
      <PublicCatalogPage
        onGoAdmin={() => navigatePublic('admin')}
        userEmail={firebaseUser?.email || undefined}
        onSignOut={firebaseUser ? () => void handleSignOut() : undefined}
      />
    );
  }

  if (publicRoute === 'community') {
    return (
      <PublicCommunityPage
        onGoAdmin={() => navigatePublic('admin')}
        userEmail={firebaseUser?.email || undefined}
        onSignOut={firebaseUser ? () => void handleSignOut() : undefined}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa]">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <BrandMark className="w-7 h-7" />
          <span>Verificando acceso a Cheiron…</span>
        </div>
      </div>
    );
  }

  if (authMode !== 'ok' || !cheironUser || !firebaseUser) {
    return (
      <AuthGate
        mode={authMode === 'ok' ? 'login' : authMode}
        errorMessage={authError}
        deniedEmail={deniedEmail}
        loading={signingIn}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onVerifyTotp={handleVerifyTotp}
      />
    );
  }

  const canAdmin = cheironUser.role === 'owner' || cheironUser.role === 'admin';
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || canAdmin);

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-center gap-3 px-6 h-16 border-b border-slate-200">
          <BrandMark className="w-7 h-7 shrink-0" />
          <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            Cheiron
          </span>
        </div>
        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {visibleNavItems.map(({ key, label, icon: Icon }) => {
            const active = view === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setView(key)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 font-medium text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#1e3a5f]' : 'text-slate-400'}`} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-slate-100 space-y-0.5">
            <p className="px-3 pb-1 text-[11px] font-medium text-slate-400">
              Páginas públicas independientes
            </p>
            <button
              type="button"
              onClick={() => navigatePublic('catalog')}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span className="truncate">Aplicaciones (/catalogo)</span>
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('community')}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span className="truncate">Publicidad (/publicidad)</span>
            </button>
          </div>
        </nav>
        <div className="border-t border-slate-200 p-4 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 truncate">{cheironUser.fullName}</p>
            <p className="text-xs text-slate-500 truncate">{formatRoleLabel(cheironUser.role)} · {cheironUser.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200">
            <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <BrandMark className="w-7 h-7" />
                <span className="font-display text-lg font-semibold text-slate-900">Cheiron</span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
              {visibleNavItems.map(({ key, label, icon: Icon }) => {
                const active = view === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setView(key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                      active ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
              <div className="pt-4 mt-4 border-t border-slate-100 space-y-0.5">
                <p className="px-3 pb-1 text-[11px] font-medium text-slate-400">
                  Páginas públicas independientes
                </p>
                <button
                  type="button"
                  onClick={() => navigatePublic('catalog')}
                  className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs text-slate-600"
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span>Aplicaciones (/catalogo)</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigatePublic('community')}
                  className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs text-slate-600"
                >
                  <Megaphone className="w-3.5 h-3.5 shrink-0" />
                  <span>Publicidad (/publicidad)</span>
                </button>
              </div>
            </nav>
            <div className="border-t border-slate-200 p-4">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 h-16 px-5 lg:px-8 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Cheiron</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {VIEW_TITLES[view]}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loadingData}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1400px] w-full mx-auto">
          {view === 'overview' && (
            <OverviewView data={dashboard} loading={loadingData} onNavigate={setView} />
          )}
          {view === 'clients' && (
            <ClientsView
              clients={clients}
              canDelete={canAdmin}
              onRefresh={() => void loadAll()}
              onNotify={notify}
            />
          )}
          {view === 'segments' && (
            <SegmentsView
              segments={segments}
              clients={clients}
              prompts={prompts}
              machines={machines}
              canDelete={canAdmin}
              onRefresh={() => void loadAll()}
              onNotify={notify}
            />
          )}
          {view === 'prompts' && (
            <PromptsView
              prompts={prompts}
              canEdit={canAdmin}
              onRefresh={() => void loadAll()}
              onNotify={notify}
            />
          )}
          {view === 'machines' && (
            <MachinesView
              machines={machines}
              clients={clients}
              canDelete={canAdmin}
              onRefresh={() => void loadAll()}
              onNotify={notify}
            />
          )}
          {view === 'licenses' && (
            <LicensesView
              licenses={licenses}
              builds={builds}
              machines={machines}
              segments={segments}
              clients={clients}
              onRefresh={() => void loadAll()}
              onNotify={notify}
            />
          )}
          {view === 'catalog_admin' && canAdmin && (
            <CatalogAdminView
              segments={segments}
              onRefresh={() => void loadAll()}
              onNotify={notify}
            />
          )}
          {view === 'ads_admin' && canAdmin && (
            <AdsAdminView onNotify={notify} />
          )}
          {view === 'audit' && <AuditView logs={logs} />}
          {view === 'server_config' && canAdmin && (
            <ServerConfigView onNotify={notify} />
          )}
          {view === 'users' && (
            <UsersView
              currentUser={cheironUser}
              users={users}
              encryptionPersistent={encryptionPersistent}
              onRefresh={() => void loadAll()}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border px-4 py-3 text-xs font-medium shadow-lg ${
            toast.type === 'err'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-slate-800 bg-slate-900 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
