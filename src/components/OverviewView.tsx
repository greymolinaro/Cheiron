import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import {
  formatDateTime,
  formatEventLabel,
  type DashboardData,
  type ViewKey,
} from '../types.ts';

interface OverviewViewProps {
  data: DashboardData | null;
  loading: boolean;
  onNavigate: (view: ViewKey) => void;
}

export function OverviewView({ data, loading, onNavigate }: OverviewViewProps) {
  const stats = data?.stats ?? {
    clients: 0,
    segments: 0,
    machines: 0,
    activeLicenses: 0,
    totalLicenses: 0,
    violations: 0,
    builds: 0,
  };

  return (
    <div className="space-y-8">
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-white">
        <img
          src="/src/assets/images/cheiron_banner_hardware_1798721139168.jpg"
          alt="Microprocesador y trazas de seguridad Cheiron"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-50"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/75 to-slate-900/40" />
        <div className="relative z-10 flex flex-col gap-6 p-7 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl space-y-2">
            <p className="text-xs text-amber-200/90">Repositorio protegido de código y ejecutables</p>
            <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight [text-wrap:balance]">
              Vincula cada compilado al procesador autorizado.
            </h1>
            <p className="text-sm text-slate-200/90 leading-relaxed">
              Inicia con la sonda cifrada de hardware, endurece tu fuente con los prompts de Cheiron y emite artefactos que detienen su ejecución ante cualquier violación.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('machines')}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-slate-900 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <span>Descargar sonda</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('segments')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20 whitespace-nowrap shrink-0"
            >
              Cargar código
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
        <div className="p-5 space-y-1">
          <p className="text-xs text-slate-500">Equipos registrados</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : stats.machines}
          </p>
          <p className="text-xs text-slate-500">{stats.clients} clientes</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs text-slate-500">Licencias activas</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : `${stats.activeLicenses}`}
            <span className="text-sm font-normal text-slate-400"> / {stats.totalLicenses}</span>
          </p>
          <p className="text-xs text-slate-500">Control instantáneo</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs text-slate-500">Segmentos de código</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : stats.segments}
          </p>
          <p className="text-xs text-slate-500">{stats.builds} compilados emitidos</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs text-slate-500">Violaciones bloqueadas</p>
          <p className={`font-mono text-2xl font-semibold tabular-nums ${stats.violations > 0 ? 'text-red-700' : 'text-slate-900'}`}>
            {loading ? '—' : stats.violations}
          </p>
          <p className="text-xs text-slate-500">Hardware o licencia inválida</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Verificaciones de los últimos 14 días
              </h2>
              <p className="text-xs text-slate-500">
                Autorizadas · Bloqueadas · Registros y compilaciones
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-[#1e3a5f] hover:underline whitespace-nowrap shrink-0"
            >
              Ver auditoría
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.chart ?? []} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="ok" name="Autorizadas" fill="#1e3a5f" radius={[3, 3, 0, 0]} />
                <Bar dataKey="probes" name="Sondas / Builds" fill="#9a6324" radius={[3, 3, 0, 0]} />
                <Bar dataKey="blocked" name="Bloqueadas" fill="#dc2626" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Flujo de despliegue seguro
            </h2>
            <ol className="divide-y divide-slate-100 text-sm">
              <li className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">01. Capturar hardware del equipo</p>
                  <p className="text-xs text-slate-500 mt-0.5">Envía la sonda cifrada para obtener CPU ID, ubicación y propiedades.</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('machines')}
                  className="text-xs font-medium text-[#1e3a5f] hover:underline whitespace-nowrap shrink-0"
                >
                  Abrir
                </button>
              </li>
              <li className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">02. Modificar código con prompt</p>
                  <p className="text-xs text-slate-500 mt-0.5">Inserta puntos críticos de validación y ofuscación según lenguaje.</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('prompts')}
                  className="text-xs font-medium text-[#1e3a5f] hover:underline whitespace-nowrap shrink-0"
                >
                  Prompts
                </button>
              </li>
              <li className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">03. Compilar y vincular licencia</p>
                  <p className="text-xs text-slate-500 mt-0.5">Genera el paquete con la URL de Cheiron encriptada para esa máquina.</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('licenses')}
                  className="text-xs font-medium text-[#1e3a5f] hover:underline whitespace-nowrap shrink-0"
                >
                  Licencias
                </button>
              </li>
              <li className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">04. Control de operadores y 2FA</p>
                  <p className="text-xs text-slate-500 mt-0.5">Autoriza usuarios y protege tu cuenta con código móvil TOTP.</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('users')}
                  className="text-xs font-medium text-[#1e3a5f] hover:underline whitespace-nowrap shrink-0"
                >
                  Seguridad
                </button>
              </li>
            </ol>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Actividad reciente
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs font-medium text-[#1e3a5f] hover:underline whitespace-nowrap"
          >
            Ver registro completo
          </button>
        </div>
        {data && data.recentLogs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Evento</th>
                  <th className="px-4 py-3 font-medium">Equipo</th>
                  <th className="px-4 py-3 font-medium">Detalle</th>
                  <th className="px-6 py-3 font-medium text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentLogs.map((log) => {
                  const isError = ['hardware_mismatch', 'license_inactive', 'auth_denied'].includes(log.eventType);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className={`px-6 py-3 font-medium whitespace-nowrap ${isError ? 'text-red-700' : 'text-slate-900'}`}>
                        {formatEventLabel(log.eventType)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {log.machineCode || '—'}
                        {log.hostname ? ` · ${log.hostname}` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-md truncate">{log.details}</td>
                      <td className="px-6 py-3 font-mono text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            Aún no hay eventos registrados. Comienza descargando la sonda de hardware o cargando un segmento de código.
          </div>
        )}
      </div>
    </div>
  );
}
