import { useState } from 'react';
import { Package, Download, Plus, ShieldCheck, ShieldOff } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatDateTime,
  formatLanguageLabel,
  type BuildRow,
  type ClientRow,
  type LicenseRow,
  type MachineRow,
  type SegmentRow,
} from '../types.ts';

interface LicensesViewProps {
  licenses: LicenseRow[];
  builds: BuildRow[];
  machines: MachineRow[];
  segments: SegmentRow[];
  clients: ClientRow[];
  onRefresh: () => void;
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

export function LicensesView({
  licenses,
  builds,
  machines,
  segments,
  clients,
  onRefresh,
  onNotify,
}: LicensesViewProps) {
  const [openCreate, setOpenCreate] = useState(false);
  const [compilingId, setCompilingId] = useState<number | null>(null);
  const [internalServerUrl, setInternalServerUrl] = useState('');
  const [externalServerUrl, setExternalServerUrl] = useState('');
  const [form, setForm] = useState({
    machineId: '',
    segmentId: '',
    clientId: '',
    status: 'active',
    expiresAt: '',
    notes: '',
  });
  const [simLicenseKey, setSimLicenseKey] = useState('');
  const [simCpuId, setSimCpuId] = useState('');
  const [simResult, setSimResult] = useState<{ allow: boolean; reason: string; status?: string } | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/licenses', {
        method: 'POST',
        body: JSON.stringify({
          machineId: Number(form.machineId),
          segmentId: Number(form.segmentId),
          clientId: form.clientId ? Number(form.clientId) : null,
          status: form.status,
          expiresAt: form.expiresAt || null,
          notes: form.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error emitiendo licencia');
      onNotify(`Licencia ${data.license.licenseKey} creada.`);
      setOpenCreate(false);
      setForm({ machineId: '', segmentId: '', clientId: '', status: 'active', expiresAt: '', notes: '' });
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    }
  };

  const toggleStatus = async (lic: LicenseRow, nextStatus: string) => {
    try {
      const res = await authFetch(`/api/licenses/${lic.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error actualizando estado');
      onNotify(`Licencia ${lic.licenseKey} cambiada a ${nextStatus.toUpperCase()}.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    }
  };

  const compileAndDownload = async (lic: LicenseRow) => {
    setCompilingId(lic.id);
    try {
      const res = await authFetch(`/api/licenses/${lic.id}/compile`, {
        method: 'POST',
        body: JSON.stringify({
          internalServerUrl: internalServerUrl.trim(),
          externalServerUrl: externalServerUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error compilando artefacto');
      const dl = await authFetch(`/api/builds/${data.build.id}/download`);
      if (!dl.ok) throw new Error('Error descargando paquete ZIP');
      const blob = await dl.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cheiron_${data.build.buildCode}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`Paquete ${data.build.buildCode} compilado y descargado.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setCompilingId(null);
    }
  };

  const downloadExistingBuild = async (b: BuildRow) => {
    try {
      const dl = await authFetch(`/api/builds/${b.id}/download`);
      if (!dl.ok) throw new Error('No se pudo descargar el compilado.');
      const blob = await dl.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cheiron_${b.buildCode}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    }
  };

  const runSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/license/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          licenseKey: simLicenseKey.trim(),
          cpuId: simCpuId.trim(),
          checkpoint: 'prueba_manual',
        }),
      });
      const data = await res.json();
      setSimResult({ allow: Boolean(data.allow), reason: data.reason || 'Sin detalle', status: data.status });
      onRefresh();
    } catch {
      setSimResult({ allow: false, reason: 'Error conectando con /api/license/verify.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Activa o desactiva licencias en tiempo real y compila paquetes vinculados al procesador con la dirección de Cheiron encriptada.
        </p>
        <button
          type="button"
          onClick={() => setOpenCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Emitir licencia</span>
        </button>
      </div>

      {openCreate && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">Vincular equipo y segmento de código</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              required
              value={form.machineId}
              onChange={(e) => setForm({ ...form, machineId: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="">Selecciona equipo *</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>{m.hostname} ({m.machineCode})</option>
              ))}
            </select>
            <select
              required
              value={form.segmentId}
              onChange={(e) => setForm({ ...form, segmentId: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="">Selecciona segmento *</option>
              {segments.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({formatLanguageLabel(s.language)})</option>
              ))}
            </select>
            <select
              value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="">Cliente (opcional)</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="active">Activa</option>
              <option value="inactive">Inactiva</option>
              <option value="suspended">Suspendida</option>
            </select>
            <input
              type="date"
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <input
              placeholder="Notas internas"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
          {(machines.length === 0 || segments.length === 0) && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Necesitas al menos un equipo registrado y un segmento de código cargado para emitir una licencia.
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setOpenCreate(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={machines.length === 0 || segments.length === 0}
              className="rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
            >
              Crear licencia
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="space-y-0.5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Direcciones de verificación inyectadas al compilar (cifradas)
          </h3>
          <p className="text-xs text-slate-500">
            Al pulsar Compilar ZIP, Cheiron cifra ambas direcciones junto con el hash del procesador autorizado. Si dejas estos campos en blanco, se heredan automáticamente los valores definidos en <strong>Configuración servidor</strong> (con autodetección como respaldo).
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              URL interna / LAN (opcional)
            </label>
            <input
              type="url"
              value={internalServerUrl}
              onChange={(e) => setInternalServerUrl(e.target.value)}
              placeholder="http://192.168.1.50:3000"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              URL externa / Internet (si se omite, usa la URL actual de Cheiron)
            </label>
            <input
              type="url"
              value={externalServerUrl}
              onChange={(e) => setExternalServerUrl(e.target.value)}
              placeholder="https://cheiron.tu-dominio.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {licenses.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Licencia</th>
                  <th className="px-4 py-3 font-medium">Equipo</th>
                  <th className="px-4 py-3 font-medium">Segmento</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-6 py-3 font-medium text-right">Control y compilación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {licenses.map((lic) => {
                  const isActive = lic.status === 'active';
                  return (
                    <tr key={lic.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3">
                        <p className="font-mono text-xs font-medium text-slate-900">{lic.licenseKey}</p>
                        <p className="text-xs text-slate-500">{lic.clientName || 'Sin cliente'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium text-slate-900">{lic.hostname}</p>
                        <p className="font-mono text-xs text-slate-500">{lic.machineCode} · {lic.cpuIdMasked}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p className="font-medium text-slate-900">{lic.segmentName}</p>
                        <p className="text-slate-500">{formatLanguageLabel(lic.segmentLanguage)} · v{lic.segmentVersion}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                        <span className={isActive ? 'text-emerald-700' : 'text-red-700'}>
                          {isActive ? 'Activa' : lic.status === 'inactive' ? 'Inactiva' : lic.status === 'suspended' ? 'Suspendida' : 'Revocada'}
                        </span>
                      </td>
                      <td className="px-6 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleStatus(lic, isActive ? 'inactive' : 'active')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            {isActive ? <ShieldOff className="w-3.5 h-3.5 text-red-700" /> : <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />}
                            <span>{isActive ? 'Desactivar' : 'Activar'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={compilingId === lic.id}
                            onClick={() => compileAndDownload(lic)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#152b47] disabled:opacity-60 whitespace-nowrap"
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>{compilingId === lic.id ? 'Compilando…' : 'Compilar ZIP'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">Sin licencias emitidas</p>
            <p className="text-xs text-slate-500">Vincula un equipo analizado con un segmento de código para activar y compilar su ejecutable.</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900">Historial de compilaciones</h3>
          </div>
          {builds.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-2.5 font-medium">Paquete</th>
                    <th className="px-4 py-2.5 font-medium">Equipo</th>
                    <th className="px-4 py-2.5 font-medium text-right">Fecha</th>
                    <th className="px-6 py-2.5 font-medium text-right">ZIP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {builds.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-2.5">
                        <p className="font-mono text-xs text-slate-900">{b.buildCode}</p>
                        <p className="text-xs text-slate-500 truncate max-w-[200px]">{b.targetFilename}</p>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{b.machineCode} · {b.hostname}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                        {formatDateTime(b.createdAt)}
                      </td>
                      <td className="px-6 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => downloadExistingBuild(b)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1e3a5f] hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" /> Bajar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              No se ha compilado ningún artefacto todavía.
            </div>
          )}
        </div>

        <form onSubmit={runSimulation} className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">Probar verificación en vivo</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Comprueba cómo responde <span className="font-mono">/api/license/verify</span> ante un procesador válido, distinto o una licencia inactiva.
            </p>
          </div>
          <input
            required
            placeholder="Clave de licencia (CHR-…)"
            value={simLicenseKey}
            onChange={(e) => setSimLicenseKey(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
          />
          <input
            required
            placeholder="CPU ID a evaluar"
            value={simCpuId}
            onChange={(e) => setSimCpuId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b]"
          >
            Ejecutar prueba y registrar evento
          </button>
          {simResult && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                simResult.allow
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <p className="font-semibold">{simResult.allow ? 'Ejecución autorizada' : 'Ejecución bloqueada'}</p>
              <p className="mt-0.5">{simResult.reason}</p>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
