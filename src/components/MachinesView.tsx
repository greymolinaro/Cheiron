import { useState } from 'react';
import { Download, Upload, Plus, Trash2, Monitor } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, type ClientRow, type MachineRow } from '../types.ts';

interface MachinesViewProps {
  machines: MachineRow[];
  clients: ClientRow[];
  canDelete: boolean;
  onRefresh: () => void;
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

export function MachinesView({
  machines,
  clients,
  canDelete,
  onRefresh,
  onNotify,
}: MachinesViewProps) {
  const [probeTarget, setProbeTarget] = useState<'windows' | 'linux' | 'macos' | 'python'>('windows');
  const [probeClientId, setProbeClientId] = useState('');
  const [probeTtl, setProbeTtl] = useState(120);
  const [generating, setGenerating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [openManual, setOpenManual] = useState(false);
  const [manual, setManual] = useState({
    hostname: '',
    cpuId: '',
    clientId: '',
    osName: 'Windows',
    osVersion: '11',
    architecture: 'AMD64',
    cpuModel: '',
    ramGb: '16',
    geoLocation: '',
    department: '',
    area: '',
    description: '',
  });

  const downloadProbe = async () => {
    setGenerating(true);
    try {
      const res = await authFetch('/api/probe/generate', {
        method: 'POST',
        body: JSON.stringify({
          target: probeTarget,
          packageFormat: 'executable',
          clientId: probeClientId ? Number(probeClientId) : null,
          ttlMinutes: probeTtl,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Error generando paquete ejecutable de sonda');
      }
      const filename =
        res.headers.get('X-Cheiron-Probe-Filename') || `cheiron_probe_${probeTarget}.zip`;
      const entryFile = res.headers.get('X-Cheiron-Probe-Entry') || '';
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(
        `Paquete ejecutable ${filename} descargado${entryFile ? ` (ejecuta ${entryFile})` : ''} · token válido por ${probeTtl} min.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setGenerating(false);
    }
  };

  const handleChpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const res = await fetch('/api/probe/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Archivo .chp inválido');
      onNotify(`Equipo "${data.hostname}" (${data.machineCode}) importado desde paquete cifrado.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo leer el archivo .chp', 'err');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/machines/manual', {
        method: 'POST',
        body: JSON.stringify({
          ...manual,
          clientId: manual.clientId ? Number(manual.clientId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error registrando equipo');
      onNotify(`Equipo "${data.machine.hostname}" (${data.machine.machineCode}) registrado.`);
      setOpenManual(false);
      setManual({
        hostname: '',
        cpuId: '',
        clientId: '',
        osName: 'Windows',
        osVersion: '11',
        architecture: 'AMD64',
        cpuModel: '',
        ramGb: '16',
        geoLocation: '',
        department: '',
        area: '',
        description: '',
      });
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    }
  };

  const handleDelete = async (m: MachineRow) => {
    try {
      const res = await authFetch(`/api/machines/${m.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Error eliminando equipo');
      onNotify(`Equipo ${m.machineCode} eliminado.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Generar sonda de análisis de hardware
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Descarga un paquete listo para ejecutar en el sistema elegido (lanzador doble clic <span className="font-mono">.cmd</span> en Windows, <span className="font-mono">.command</span> en macOS o <span className="font-mono">.sh</span> ejecutable en Linux). Cifra los datos del procesador y los envía a Cheiron o genera un archivo <span className="font-mono">.chp</span> para importación manual.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>{importing ? 'Importando…' : 'Importar .chp'}</span>
              <input type="file" accept=".chp,.json" className="hidden" onChange={handleChpUpload} />
            </label>
            <button
              type="button"
              onClick={() => setOpenManual((v) => !v)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Alta manual</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end border-t border-slate-100 pt-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Sistema ejecutable destino</label>
            <select
              value={probeTarget}
              onChange={(e) => setProbeTarget(e.target.value as 'windows' | 'linux' | 'macos' | 'python')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="windows">Windows (ejecutable .cmd + .ps1)</option>
              <option value="linux">Linux (ejecutable .sh con +x)</option>
              <option value="macos">macOS (ejecutable .command)</option>
              <option value="python">Multiplataforma (Python + lanzadores)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Cliente asignado</label>
            <select
              value={probeClientId}
              onChange={(e) => setProbeClientId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="">Sin asignar aún</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Vigencia del token (min)</label>
            <input
              type="number"
              min={15}
              max={1440}
              value={probeTtl}
              onChange={(e) => setProbeTtl(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={downloadProbe}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{generating ? 'Generando…' : 'Descargar sonda'}</span>
          </button>
        </div>
      </div>

      {openManual && (
        <form onSubmit={handleManualSubmit} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">Registro manual de equipo</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              required
              placeholder="Hostname del equipo *"
              value={manual.hostname}
              onChange={(e) => setManual({ ...manual, hostname: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <input
              required
              placeholder="ID único del procesador (CPU ID) *"
              value={manual.cpuId}
              onChange={(e) => setManual({ ...manual, cpuId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <select
              value={manual.clientId}
              onChange={(e) => setManual({ ...manual, clientId: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="">Cliente (opcional)</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input
              placeholder="Departamento"
              value={manual.department}
              onChange={(e) => setManual({ ...manual, department: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <input
              placeholder="Área o unidad"
              value={manual.area}
              onChange={(e) => setManual({ ...manual, area: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <input
              placeholder="Ubicación geográfica"
              value={manual.geoLocation}
              onChange={(e) => setManual({ ...manual, geoLocation: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <input
              placeholder="Sistema operativo"
              value={manual.osName}
              onChange={(e) => setManual({ ...manual, osName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <input
              placeholder="RAM (GB)"
              value={manual.ramGb}
              onChange={(e) => setManual({ ...manual, ramGb: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <input
              placeholder="Descripción del equipo"
              value={manual.description}
              onChange={(e) => setManual({ ...manual, description: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setOpenManual(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b]"
            >
              Guardar equipo
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {machines.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Equipo</th>
                  <th className="px-4 py-3 font-medium">Procesador (enmascarado)</th>
                  <th className="px-4 py-3 font-medium">Propiedades</th>
                  <th className="px-4 py-3 font-medium">Depto. / Ubicación</th>
                  <th className="px-4 py-3 font-medium text-right">Último contacto</th>
                  {canDelete && <th className="px-6 py-3 font-medium text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {machines.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3">
                      <p className="font-medium text-slate-900">{m.hostname}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {m.machineCode}{m.clientName ? ` · ${m.clientName}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      <p>{m.cpuIdMasked}</p>
                      <p className="text-slate-400">SHA256: {m.cpuIdHashShort}…</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {[m.osName, m.osVersion, m.architecture, m.ramGb ? `${m.ramGb} GB` : ''].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {[m.department, m.area, m.geoLocation].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                      {formatDateTime(m.lastSeenAt)}
                    </td>
                    {canDelete && (
                      <td className="px-6 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          className="p-1.5 text-slate-400 hover:text-red-700"
                          title="Eliminar equipo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center space-y-2">
            <Monitor className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-900">Aún no hay equipos analizados</p>
            <p className="text-xs text-slate-500">Descarga la sonda, ejecútala en la máquina destino o importa un archivo .chp cifrado.</p>
          </div>
        )}
      </div>
    </div>
  );
}
