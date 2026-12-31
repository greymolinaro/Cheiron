import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Globe,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ServerConfigResponse, ServerSettingsRow } from '../types.ts';

interface ServerConfigViewProps {
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

interface TestResult {
  ok: boolean;
  mode?: string;
  latencyMs?: number;
  database?: string;
  user?: string;
  tableCount?: number;
  version?: string;
  error?: string;
}

export function ServerConfigView({ onNotify }: ServerConfigViewProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<ServerConfigResponse | null>(null);
  const [draft, setDraft] = useState<ServerSettingsRow>({
    id: 'default',
    internalServerUrl: '',
    externalServerUrl: '',
    autoDetectFallback: true,
    pgHostHint: '',
    pgPortHint: '5432',
    pgDbHint: '',
    pgSslMode: 'require',
    githubActionsRepo: '',
    githubActionsWorkflow: 'compile-cheiron.yml',
    smtpHost: '',
    smtpPort: '587',
    smtpFrom: '',
    webhookAlertUrl: '',
    notes: '',
    updatedByEmail: 'system',
  });

  const [testingActive, setTestingActive] = useState(false);
  const [activeTest, setActiveTest] = useState<TestResult | null>(null);

  const [customPg, setCustomPg] = useState({
    host: '',
    port: '5432',
    database: '',
    user: '',
    password: '',
    sslMode: 'require',
  });
  const [testingCustom, setTestingCustom] = useState(false);
  const [customTest, setCustomTest] = useState<TestResult | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/server-config');
      const data: ServerConfigResponse = await res.json();
      if (!res.ok) {
        onNotify((data as unknown as { error?: string }).error || 'Error cargando configuración.', 'err');
        return;
      }
      setConfig(data);
      setDraft(data.settings);
      setCustomPg((prev) => ({
        ...prev,
        host: prev.host || data.settings.pgHostHint || '',
        port: prev.port || data.settings.pgPortHint || '5432',
        database: prev.database || data.settings.pgDbHint || '',
        sslMode: data.settings.pgSslMode || 'require',
      }));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error cargando configuración del servidor.', 'err');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/admin/server-config', {
        method: 'PATCH',
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'No se pudo guardar la configuración.', 'err');
        return;
      }
      onNotify('Configuración del servidor guardada. Las nuevas sondas y compilados usarán estas direcciones.');
      await loadConfig();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando configuración.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleTestActivePg = async () => {
    setTestingActive(true);
    setActiveTest(null);
    try {
      const res = await authFetch('/api/admin/server-config/test-postgres', {
        method: 'POST',
        body: JSON.stringify({ mode: 'active' }),
      });
      const data: TestResult = await res.json();
      setActiveTest(data);
      if (data.ok) {
        onNotify(`Conexión PostgreSQL activa verificada (${data.latencyMs} ms).`);
      } else {
        onNotify(data.error || 'Falló la prueba de conexión activa.', 'err');
      }
    } catch (err) {
      setActiveTest({ ok: false, error: err instanceof Error ? err.message : 'Error de red.' });
    } finally {
      setTestingActive(false);
    }
  };

  const handleTestCustomPg = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingCustom(true);
    setCustomTest(null);
    try {
      const res = await authFetch('/api/admin/server-config/test-postgres', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom',
          ...customPg,
        }),
      });
      const data: TestResult = await res.json();
      setCustomTest(data);
      if (data.ok) {
        onNotify(`Conexión externa verificada (${data.latencyMs} ms). La contraseña no se almacenó.`);
      } else {
        onNotify(data.error || 'No se pudo conectar al servidor PostgreSQL externo.', 'err');
      }
    } catch (err) {
      setCustomTest({ ok: false, error: err instanceof Error ? err.message : 'Error probando conexión.' });
    } finally {
      setTestingCustom(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Cargando configuración de infraestructura…
      </div>
    );
  }

  const envFlags = config
    ? [
        { key: 'SQL_HOST', ok: config.environment.sqlHostSet, detail: config.environment.sqlHostMasked },
        { key: 'SQL_DB_NAME', ok: Boolean(config.environment.sqlDbName), detail: config.environment.sqlDbName || 'No definido' },
        { key: 'SQL_USER', ok: config.environment.sqlUserSet, detail: config.environment.sqlUserSet ? 'Configurado' : 'Faltante' },
        { key: 'SQL_PASSWORD', ok: config.environment.sqlPasswordSet, detail: config.environment.sqlPasswordSet ? 'Configurado (secreto)' : 'Faltante' },
        { key: 'CHEIRON_MASTER_KEY', ok: config.environment.masterKeySet, detail: config.environment.masterKeySet ? 'Persistente' : 'Efímera (configurar en Secrets)' },
        { key: 'CHEIRON_HMAC_SECRET', ok: config.environment.hmacSecretSet, detail: config.environment.hmacSecretSet ? 'Persistente' : 'Efímera (configurar en Secrets)' },
        { key: 'GEMINI_API_KEY', ok: config.environment.geminiKeySet, detail: config.environment.geminiKeySet ? 'Configurado' : 'Opcional / Faltante' },
        { key: 'APP_URL', ok: config.environment.appUrlSet, detail: config.detectedExternalUrl },
        { key: 'GITHUB_TOKEN', ok: config.environment.githubTokenSet, detail: config.environment.githubTokenSet ? 'Listo para runners' : 'Opcional' },
        { key: 'SMTP_PASS', ok: config.environment.smtpPassSet, detail: config.environment.smtpPassSet ? 'Configurado' : 'Opcional' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Configuración del servidor y PostgreSQL
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Administra las direcciones interna (LAN) y externa (Internet) que Cheiron cifra dentro de cada sonda y ejecutable, prueba tu base de datos PostgreSQL y configura recursos externos sin guardar contraseñas en texto plano.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadConfig()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Recargar</span>
        </button>
      </div>

      {/* SECTION 1: INTERNAL & EXTERNAL SERVER URLS + OTHER RESOURCES */}
      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <Globe className="w-5 h-5 text-[#1e3a5f] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Direcciones interna y externa para sondas y recertificación
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Tanto las sondas (`.py`, `.ps1`, `.sh`) como los ejecutables compilados prueban primero la URL interna (LAN/VPN) y, si el equipo está fuera de la red local, hacen conmutación automática a la URL externa (Internet). Ambas viajan cifradas (XOR) dentro del código.
                </p>
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-4 py-2 text-xs font-medium text-white hover:bg-[#162c49] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando…' : 'Guardar configuración'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Dirección interna (LAN / red hospitalaria)
              </label>
              <input
                type="url"
                value={draft.internalServerUrl}
                onChange={(e) => setDraft((p) => ({ ...p, internalServerUrl: e.target.value }))}
                placeholder="http://192.168.1.50:3000"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
              />
              {config && config.detectedInternalIps.length > 0 && (
                <p className="mt-1 text-[11px] text-slate-500">
                  IPs locales detectadas en el servidor: <span className="font-mono">{config.detectedInternalIps.join(', ')}</span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Dirección externa (Internet / dominio público)
              </label>
              <input
                type="url"
                value={draft.externalServerUrl}
                onChange={(e) => setDraft((p) => ({ ...p, externalServerUrl: e.target.value }))}
                placeholder={config?.detectedExternalUrl || 'https://cheiron.mihospital.org'}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Autodetectada actualmente: <span className="font-mono">{config?.detectedExternalUrl || '—'}</span>
              </p>
            </div>
          </div>

          <label className="inline-flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.autoDetectFallback}
              onChange={(e) => setDraft((p) => ({ ...p, autoDetectFallback: e.target.checked }))}
              className="mt-0.5 rounded border-slate-300 text-[#1e3a5f] focus:ring-[#1e3a5f]"
            />
            <span>
              <strong className="font-medium text-slate-900">Usar autodetección si la dirección externa está vacía</strong>
              <span className="block text-slate-500">
                Cheiron usará automáticamente `APP_URL` o el dominio de la solicitud actual como respaldo para la sonda y la recertificación de licencias.
              </span>
            </span>
          </label>

          {config && (
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-600 space-y-1">
              <p className="font-medium text-slate-800">Rutas efectivas que se insertarán cifradas en nuevas sondas y compilados:</p>
              <p className="font-mono text-[11px]">
                1. Interna: {config.effectiveUrls.internalServerUrl ? `${config.effectiveUrls.internalServerUrl}/api/...` : 'No definida (se omite)'}
              </p>
              <p className="font-mono text-[11px]">
                2. Externa: {config.effectiveUrls.externalServerUrl ? `${config.effectiveUrls.externalServerUrl}/api/...` : 'No definida'}
              </p>
            </div>
          )}
        </div>

        {/* SECTION 2: POSTGRES REFERENCE & OTHER RESOURCES */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
              <Database className="w-5 h-5 text-[#1e3a5f] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Referencia PostgreSQL externa (opcional)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registra host, puerto, base y SSL para despliegues propios. Las credenciales reales se configuran únicamente en variables de entorno (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Host PostgreSQL</label>
                <input
                  type="text"
                  value={draft.pgHostHint}
                  onChange={(e) => setDraft((p) => ({ ...p, pgHostHint: e.target.value }))}
                  placeholder="db.mihospital.org"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Puerto</label>
                <input
                  type="text"
                  value={draft.pgPortHint}
                  onChange={(e) => setDraft((p) => ({ ...p, pgPortHint: e.target.value.replace(/[^0-9]/g, '') }))}
                  placeholder="5432"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nombre de base de datos</label>
                <input
                  type="text"
                  value={draft.pgDbHint}
                  onChange={(e) => setDraft((p) => ({ ...p, pgDbHint: e.target.value }))}
                  placeholder="cheiron_prod"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Modo SSL</label>
                <select
                  value={draft.pgSslMode}
                  onChange={(e) => setDraft((p) => ({ ...p, pgSslMode: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 bg-white focus:border-[#1e3a5f] focus:outline-none"
                >
                  <option value="require">require (recomendado)</option>
                  <option value="prefer">prefer</option>
                  <option value="disable">disable (solo LAN privada)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
              <Server className="w-5 h-5 text-[#1e3a5f] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Compilación nativa, correo y alertas
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configura recursos opcionales (GitHub Actions para binarios `.exe`, SMTP para avisos y webhook de alertas). Los tokens privados van en Secrets.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Repositorio GitHub Actions</label>
                <input
                  type="text"
                  value={draft.githubActionsRepo}
                  onChange={(e) => setDraft((p) => ({ ...p, githubActionsRepo: e.target.value }))}
                  placeholder="organizacion/cheiron-builds"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Workflow YAML</label>
                <input
                  type="text"
                  value={draft.githubActionsWorkflow}
                  onChange={(e) => setDraft((p) => ({ ...p, githubActionsWorkflow: e.target.value }))}
                  placeholder="compile-cheiron.yml"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Servidor SMTP</label>
                <input
                  type="text"
                  value={draft.smtpHost}
                  onChange={(e) => setDraft((p) => ({ ...p, smtpHost: e.target.value }))}
                  placeholder="smtp.gmail.com"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Puerto</label>
                <input
                  type="text"
                  value={draft.smtpPort}
                  onChange={(e) => setDraft((p) => ({ ...p, smtpPort: e.target.value.replace(/[^0-9]/g, '') }))}
                  placeholder="587"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Correo remitente</label>
                <input
                  type="email"
                  value={draft.smtpFrom}
                  onChange={(e) => setDraft((p) => ({ ...p, smtpFrom: e.target.value }))}
                  placeholder="cheiron@mihospital.org"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Webhook de alertas (https://)</label>
                <input
                  type="url"
                  value={draft.webhookAlertUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, webhookAlertUrl: e.target.value }))}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <label className="block text-xs font-medium text-slate-700">Notas de infraestructura / despliegue</label>
          <textarea
            rows={2}
            value={draft.notes}
            onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
            placeholder="Reglas de firewall, VPN hospitalaria, puertos internos permitidos o recordatorios de mantenimiento."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
          />
          <div className="flex items-center justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-4 py-2 text-xs font-medium text-white hover:bg-[#162c49] disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando…' : 'Guardar configuración'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* SECTION 3: LIVE POSTGRES TESTER & SECRETS READINESS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Prueba de conexión PostgreSQL
            </h3>
            <button
              type="button"
              onClick={() => void handleTestActivePg()}
              disabled={testingActive}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{testingActive ? 'Probando…' : 'Probar conexión activa'}</span>
            </button>
          </div>

          {activeTest && (
            <div
              className={`rounded-lg border px-4 py-3 text-xs ${
                activeTest.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {activeTest.ok ? (
                <div className="space-y-1">
                  <p className="font-medium">Conexión activa OK · {activeTest.latencyMs} ms</p>
                  <p className="font-mono text-[11px]">
                    Base: {activeTest.database} · Usuario: {activeTest.user} · Tablas: {activeTest.tableCount}
                  </p>
                  <p className="text-[11px] opacity-85">{activeTest.version}</p>
                </div>
              ) : (
                <p>{activeTest.error}</p>
              )}
            </div>
          )}

          <form onSubmit={(e) => void handleTestCustomPg(e)} className="space-y-3 pt-2">
            <p className="text-xs font-medium text-slate-700">
              Probar servidor PostgreSQL externo (la contraseña se usa solo en memoria para esta prueba y nunca se guarda)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                placeholder="Host"
                value={customPg.host}
                onChange={(e) => setCustomPg((p) => ({ ...p, host: e.target.value }))}
                className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Puerto"
                value={customPg.port}
                onChange={(e) => setCustomPg((p) => ({ ...p, port: e.target.value.replace(/[^0-9]/g, '') }))}
                className="rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                placeholder="Base de datos"
                value={customPg.database}
                onChange={(e) => setCustomPg((p) => ({ ...p, database: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Usuario"
                value={customPg.user}
                onChange={(e) => setCustomPg((p) => ({ ...p, user: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Contraseña (solo prueba)"
                value={customPg.password}
                onChange={(e) => setCustomPg((p) => ({ ...p, password: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
              />
              <select
                value={customPg.sslMode}
                onChange={(e) => setCustomPg((p) => ({ ...p, sslMode: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 bg-white focus:border-[#1e3a5f] focus:outline-none"
              >
                <option value="require">SSL: require</option>
                <option value="prefer">SSL: prefer</option>
                <option value="disable">SSL: disable</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={testingCustom}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {testingCustom ? 'Conectando…' : 'Probar servidor externo'}
            </button>

            {customTest && (
              <div
                className={`rounded-lg border px-4 py-3 text-xs ${
                  customTest.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                {customTest.ok
                  ? `Conectado a ${customTest.database} (${customTest.latencyMs} ms) · ${customTest.version}`
                  : customTest.error}
              </div>
            )}
          </form>
        </div>

        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
            <ShieldCheck className="w-5 h-5 text-[#1e3a5f] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Estado de variables y secretos del entorno
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Por seguridad, Cheiron nunca expone ni guarda claves privadas en la base de datos. Defínelas en <strong>Settings → Secrets</strong> (o en tu `.env` local en despliegue propio).
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {envFlags.map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="font-mono font-medium text-slate-900">{item.key}</span>
                <span className="inline-flex items-center gap-1.5 text-slate-600 text-right">
                  {item.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-[#9a6324] shrink-0" />
                  )}
                  <span className="truncate max-w-[200px]">{item.detail}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
