import { useState } from 'react';
import { Plus, Wand2, Trash2, Code2, Copy } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatDateTime,
  formatLanguageLabel,
  type ClientRow,
  type MachineRow,
  type PromptRow,
  type SegmentRow,
} from '../types.ts';

interface SegmentsViewProps {
  segments: SegmentRow[];
  clients: ClientRow[];
  prompts: PromptRow[];
  machines: MachineRow[];
  canDelete: boolean;
  onRefresh: () => void;
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

const SAMPLE_SOURCES: Record<string, string> = {
  python: `def ejecutar_reporte(parametros):\n    print("Iniciando módulo principal de análisis...")\n    total = sum(parametros.get("valores", [10, 20, 30]))\n    return {"estado": "ok", "total": total}\n\nif __name__ == "__main__":\n    resultado = ejecutar_reporte({"valores": [15, 25, 40]})\n    print("Resultado:", resultado)\n`,
  html: `<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><title>Panel Cliente</title></head>\n<body>\n  <h2>Módulo Operativo</h2>\n  <p>Aplicación web protegida por Cheiron.</p>\n</body>\n</html>`,
  appscript: `function procesarHojaActiva() {\n  var hoja = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();\n  var filas = hoja.getDataRange().getValues();\n  Logger.log("Filas procesadas: " + filas.length);\n  return filas.length;\n}\n`,
};

export function SegmentsView({
  segments,
  clients,
  prompts,
  machines,
  canDelete,
  onRefresh,
  onNotify,
}: SegmentsViewProps) {
  const [openCreate, setOpenCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(segments[0]?.id ?? null);
  const [saving, setSaving] = useState(false);
  const [hardeningId, setHardeningId] = useState<number | null>(null);
  const [selectedMachineId, setSelectedMachineId] = useState('');
  const [serverCheckMinutes, setServerCheckMinutes] = useState(15);
  const [form, setForm] = useState({
    name: '',
    language: 'python',
    version: '1.0.0',
    description: '',
    clientId: '',
    promptId: '',
    obfuscationLevel: 'high',
    checkpoints: 'arranque, modulo_principal, exportacion',
    originalSource: SAMPLE_SOURCES.python,
  });

  const activeSegment = segments.find((s) => s.id === selectedId) ?? segments[0] ?? null;

  const handleLanguageChange = (lang: string) => {
    setForm((prev) => ({
      ...prev,
      language: lang,
      originalSource: SAMPLE_SOURCES[lang] ?? prev.originalSource,
    }));
  };

  const handleFileLoad = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const guessed =
        ext === 'py' ? 'python' :
        ext === 'html' || ext === 'htm' ? 'html' :
        ext === 'gs' ? 'appscript' :
        ext === 'js' ? 'javascript' :
        ext === 'ps1' ? 'powershell' :
        ext === 'sh' ? 'bash' : 'other';
      setForm((prev) => ({
        ...prev,
        name: prev.name || file.name.replace(/\.[^.]+$/, ''),
        language: guessed,
        originalSource: content,
      }));
    };
    reader.readAsText(file);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/segments', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          clientId: form.clientId ? Number(form.clientId) : null,
          promptId: form.promptId ? Number(form.promptId) : null,
          checkpoints: form.checkpoints.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error guardando segmento');
      onNotify(`Segmento "${data.segment.name}" cargado en el repositorio.`);
      setOpenCreate(false);
      setSelectedId(data.segment.id);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyPrompt = async (seg: SegmentRow) => {
    setHardeningId(seg.id);
    try {
      const res = await authFetch(`/api/segments/${seg.id}/apply-prompt`, {
        method: 'POST',
        body: JSON.stringify({
          promptId: seg.promptId,
          machineId: selectedMachineId ? Number(selectedMachineId) : null,
          serverCheckIntervalMinutes: serverCheckMinutes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo transformar el código');
      const boundNote = data.boundMachineCode
        ? ` vinculado al equipo ${data.boundMachineCode} (SHA256: ${data.cpuIdHashShort}…)`
        : '';
      onNotify(
        `Prompt "${data.promptUsed}" aplicado${boundNote} · revalidación servidor cada ${data.serverCheckIntervalMinutes} min.`,
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error aplicando prompt', 'err');
    } finally {
      setHardeningId(null);
    }
  };

  const handleDelete = async (seg: SegmentRow) => {
    try {
      const res = await authFetch(`/api/segments/${seg.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Error eliminando segmento');
      onNotify(`Segmento "${seg.name}" eliminado.`);
      if (selectedId === seg.id) setSelectedId(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(
      () => onNotify(`${label} copiado al portapapeles.`),
      () => onNotify('No se pudo copiar.', 'err'),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Carga fuentes en Python, HTML, Apps Script u otros lenguajes y aplica el prompt de protección antes de compilar por máquina.
        </p>
        <button
          type="button"
          onClick={() => setOpenCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Cargar código</span>
        </button>
      </div>

      {openCreate && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-slate-900">Nuevo segmento de código</h3>
            <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cargar archivo local
              <input type="file" accept=".py,.html,.htm,.gs,.js,.ps1,.sh,.txt" className="hidden" onChange={handleFileLoad} />
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nombre del segmento *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej. Módulo de Inventario"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lenguaje</label>
              <select
                value={form.language}
                onChange={(e) => handleLanguageChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#1e3a5f] focus:outline-none"
              >
                <option value="python">Python (.py / PyInstaller .exe)</option>
                <option value="html">HTML / Web App (.html)</option>
                <option value="appscript">Google Apps Script (.gs)</option>
                <option value="javascript">JavaScript / Node (.js)</option>
                <option value="powershell">PowerShell (.ps1)</option>
                <option value="bash">Bash / Shell (.sh)</option>
                <option value="other">Otro lenguaje</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Versión</label>
              <input
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#1e3a5f] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Cliente asociado</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#1e3a5f] focus:outline-none"
              >
                <option value="">General / Sin asignar</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prompt de protección</label>
              <select
                value={form.promptId}
                onChange={(e) => setForm({ ...form, promptId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#1e3a5f] focus:outline-none"
              >
                <option value="">Usar predeterminado del lenguaje</option>
                {prompts.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nivel de ofuscación</label>
              <select
                value={form.obfuscationLevel}
                onChange={(e) => setForm({ ...form, obfuscationLevel: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#1e3a5f] focus:outline-none"
              >
                <option value="standard">Estándar</option>
                <option value="high">Alta (recomendado)</option>
                <option value="paranoid">Máxima (claves extendidas)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Puntos críticos de verificación (separados por coma)</label>
            <input
              value={form.checkpoints}
              onChange={(e) => setForm({ ...form, checkpoints: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Código fuente original *</label>
            <textarea
              required
              rows={9}
              value={form.originalSource}
              onChange={(e) => setForm({ ...form, originalSource: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setOpenCreate(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-60"
            >
              {saving ? 'Guardando…' : 'Guardar segmento'}
            </button>
          </div>
        </form>
      )}

      {segments.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center space-y-2">
          <Code2 className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-900">Repositorio vacío</p>
          <p className="text-xs text-slate-500">Carga tu primer código fuente Python, HTML o Apps Script para endurecerlo y compilarlo.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
            {segments.map((seg) => {
              const selected = activeSegment?.id === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setSelectedId(seg.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors ${selected ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-slate-900 truncate">{seg.name}</span>
                    <span className="font-mono text-xs text-slate-500 shrink-0">v{seg.version}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {formatLanguageLabel(seg.language)} · {seg.protectedSource ? 'Prompt aplicado' : 'Sin transformar'} · {seg.downloadCount} comp.
                  </p>
                </button>
              );
            })}
          </div>

          {activeSegment && (
            <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900">{activeSegment.name}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {formatLanguageLabel(activeSegment.language)} · Versión {activeSegment.version} · Ofuscación {activeSegment.obfuscationLevel} · Actualizado {formatDateTime(activeSegment.updatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={hardeningId === activeSegment.id}
                    onClick={() => handleApplyPrompt(activeSegment)}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#152b47] disabled:opacity-60 whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{hardeningId === activeSegment.id ? 'Transformando…' : 'Aplicar prompt IA'}</span>
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(activeSegment)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-400 hover:text-red-700"
                      title="Eliminar segmento"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-8">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Equipo sondeado cuyo ID de procesador se enviará al prompt
                  </label>
                  <select
                    value={selectedMachineId}
                    onChange={(e) => setSelectedMachineId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#1e3a5f] focus:outline-none"
                  >
                    <option value="">Sin fijar aún (usar hash al compilar la licencia)</option>
                    {machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.hostname} ({m.machineCode}) · SHA256: {m.cpuIdHashShort}…
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Comparación remota servidor (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={serverCheckMinutes}
                    onChange={(e) => setServerCheckMinutes(Math.max(1, Number(e.target.value) || 15))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs tabular-nums focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
                <p className="md:col-span-12 text-[11px] text-slate-500">
                  El código modificado lee el procesador en cada arranque y punto crítico para compararlo <strong>localmente</strong> contra el hash del sondaje, y consulta al <strong>servidor</strong> con menor frecuencia (cada {serverCheckMinutes} min).
                </p>
              </div>

              <div className="text-xs text-slate-600">
                Puntos críticos: <span className="font-mono text-slate-800">{activeSegment.checkpoints.join(' · ')}</span>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700">Código original</span>
                    <button
                      type="button"
                      onClick={() => copyText(activeSegment.originalSource, 'Código original')}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                    >
                      <Copy className="w-3 h-3" /> Copiar
                    </button>
                  </div>
                  <pre className="h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                    {activeSegment.originalSource}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700">Código protegido (listo para compilar)</span>
                    {activeSegment.protectedSource && (
                      <button
                        type="button"
                        onClick={() => copyText(activeSegment.protectedSource, 'Código protegido')}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                      >
                        <Copy className="w-3 h-3" /> Copiar
                      </button>
                    )}
                  </div>
                  <pre className="h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100">
                    {activeSegment.protectedSource ||
                      'Aún no se ha aplicado el prompt de protección a este segmento.\n\nPulsa "Aplicar prompt IA" para insertar las llamadas de validación en puntos críticos y ofuscar las variables, o compílalo directamente desde Licencias (Cheiron envolverá el código con cifrado XOR y verificación remota).'}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
