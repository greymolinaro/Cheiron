import { useState } from 'react';
import { formatDateTime, formatEventLabel, type VerificationLogRow } from '../types.ts';

interface AuditViewProps {
  logs: VerificationLogRow[];
}

const FILTERS = [
  { id: '', label: 'Todos' },
  { id: 'startup_check', label: 'Arranque OK' },
  { id: 'hardware_mismatch', label: 'Procesador distinto' },
  { id: 'license_inactive', label: 'Licencia inactiva' },
  { id: 'probe_registered', label: 'Registros' },
  { id: 'build_compiled', label: 'Compilaciones' },
  { id: 'auth_denied', label: 'Accesos denegados' },
];

export function AuditView({ logs }: AuditViewProps) {
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');

  const filtered = logs.filter((l) => {
    if (filter && l.eventType !== filter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      l.details.toLowerCase().includes(q) ||
      (l.hostname || '').toLowerCase().includes(q) ||
      (l.machineCode || '').toLowerCase().includes(q) ||
      (l.ipAddress || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id || 'all'}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrar por IP, equipo o detalle…"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 w-full md:w-64 focus:border-[#1e3a5f] focus:outline-none"
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Evento</th>
                  <th className="px-4 py-3 font-medium">Equipo</th>
                  <th className="px-4 py-3 font-medium">Punto</th>
                  <th className="px-4 py-3 font-medium">CPU</th>
                  <th className="px-4 py-3 font-medium">Detalle</th>
                  <th className="px-4 py-3 font-medium">IP</th>
                  <th className="px-6 py-3 font-medium text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => {
                  const isViolation = ['hardware_mismatch', 'license_inactive', 'auth_denied'].includes(l.eventType);
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className={`px-6 py-3 font-medium text-xs whitespace-nowrap ${isViolation ? 'text-red-700' : 'text-slate-900'}`}>
                        {formatEventLabel(l.eventType)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {l.machineCode || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{l.checkpointName}</td>
                      <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${l.cpuMatch ? 'text-emerald-700' : 'text-red-700'}`}>
                        {l.cpuMatch ? 'Válido' : 'No coincide'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 max-w-sm truncate">{l.details}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{l.ipAddress || '—'}</td>
                      <td className="px-6 py-3 font-mono text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                        {formatDateTime(l.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No hay registros que coincidan con el filtro actual.
          </div>
        )}
      </div>
    </div>
  );
}
