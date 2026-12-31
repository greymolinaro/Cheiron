import { useState } from 'react';
import { Copy, Plus, Save } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatLanguageLabel, type PromptRow } from '../types.ts';

interface PromptsViewProps {
  prompts: PromptRow[];
  canEdit: boolean;
  onRefresh: () => void;
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

export function PromptsView({ prompts, canEdit, onRefresh, onNotify }: PromptsViewProps) {
  const [selectedId, setSelectedId] = useState<number | null>(prompts[0]?.id ?? null);
  const [editing, setEditing] = useState<PromptRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newPrompt, setNewPrompt] = useState({
    name: '',
    language: 'python',
    version: '1.0',
    notes: '',
    systemPrompt: '',
    userPromptTemplate: '',
  });

  const activePrompt = prompts.find((p) => p.id === selectedId) ?? prompts[0] ?? null;

  const startEdit = (prompt: PromptRow) => {
    setEditing({ ...prompt });
    setCreating(false);
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/prompts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editing),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error guardando prompt');
      onNotify(`Prompt "${editing.name}" actualizado en PostgreSQL.`);
      setEditing(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/prompts', {
        method: 'POST',
        body: JSON.stringify(newPrompt),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error creando prompt');
      onNotify(`Prompt "${data.prompt.name}" anexado a la base de datos.`);
      setCreating(false);
      setSelectedId(data.prompt.id);
      setNewPrompt({ name: '', language: 'python', version: '1.0', notes: '', systemPrompt: '', userPromptTemplate: '' });
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setSaving(false);
    }
  };

  const copyPrompt = (prompt: PromptRow) => {
    const combined = `# ${prompt.name} (v${prompt.version})\n\n## System Prompt\n${prompt.systemPrompt}\n\n## Plantilla de transformación\n${prompt.userPromptTemplate}`;
    navigator.clipboard.writeText(combined).then(
      () => onNotify('Prompt completo copiado al portapapeles.'),
      () => onNotify('No se pudo copiar.', 'err'),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Biblioteca de prompts almacenados en PostgreSQL para modificar el código fuente con verificaciones de procesador y licencia antes de compilar.
        </p>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setCreating((v) => !v);
              setEditing(null);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo prompt</span>
          </button>
        )}
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">Agregar prompt de protección</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              required
              placeholder="Nombre del prompt *"
              value={newPrompt.name}
              onChange={(e) => setNewPrompt({ ...newPrompt, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <select
              value={newPrompt.language}
              onChange={(e) => setNewPrompt({ ...newPrompt, language: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-[#1e3a5f] focus:outline-none"
            >
              <option value="python">Python</option>
              <option value="html">HTML / Web</option>
              <option value="appscript">Apps Script</option>
              <option value="javascript">JavaScript</option>
              <option value="other">Otro / Genérico</option>
            </select>
            <input
              placeholder="Versión (ej. 1.0)"
              value={newPrompt.version}
              onChange={(e) => setNewPrompt({ ...newPrompt, version: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
          </div>
          <textarea
            required
            rows={4}
            placeholder="System prompt (reglas estrictas del ingeniero de seguridad) *"
            value={newPrompt.systemPrompt}
            onChange={(e) => setNewPrompt({ ...newPrompt, systemPrompt: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
          />
          <textarea
            required
            rows={6}
            placeholder="Plantilla de usuario (usa {{LANGUAGE}}, {{CHECKPOINTS}}, {{OBFUSCATION_LEVEL}}, {{SOURCE_CODE}}) *"
            value={newPrompt.userPromptTemplate}
            onChange={(e) => setNewPrompt({ ...newPrompt, userPromptTemplate: e.target.value })}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
          />
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b]"
            >
              {saving ? 'Guardando…' : 'Anexar prompt'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {prompts.map((p) => {
            const selected = activePrompt?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedId(p.id);
                  setEditing(null);
                }}
                className={`w-full text-left px-4 py-3.5 transition-colors ${selected ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm text-slate-900 truncate">{p.name}</span>
                  <span className="font-mono text-xs text-slate-500 shrink-0">v{p.version}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {formatLanguageLabel(p.language)} · {p.code}
                </p>
              </button>
            );
          })}
        </div>

        {activePrompt && (
          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {editing ? 'Editando prompt' : activePrompt.name}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {formatLanguageLabel(activePrompt.language)} · {activePrompt.code} · Versión {activePrompt.version}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyPrompt(activePrompt)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar prompt</span>
                </button>
                {canEdit && !editing && (
                  <button
                    type="button"
                    onClick={() => startEdit(activePrompt)}
                    className="rounded-lg bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1e293b]"
                  >
                    Editar
                  </button>
                )}
              </div>
            </div>

            {editing ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">System prompt</label>
                  <textarea
                    rows={6}
                    value={editing.systemPrompt}
                    onChange={(e) => setEditing({ ...editing, systemPrompt: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Plantilla de transformación</label>
                  <textarea
                    rows={10}
                    value={editing.userPromptTemplate}
                    onChange={(e) => setEditing({ ...editing, userPromptTemplate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveEdit}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b]"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? 'Guardando…' : 'Guardar cambios'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {activePrompt.notes && (
                  <p className="text-sm text-slate-600">{activePrompt.notes}</p>
                )}
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-700">Instrucción de sistema</p>
                  <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
                    {activePrompt.systemPrompt}
                  </pre>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-700">Plantilla de modificación de código</p>
                  <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                    {activePrompt.userPromptTemplate}
                  </pre>
                </div>
                <p className="text-xs text-slate-500">
                  Variables soportadas: <span className="font-mono text-slate-700">{'{{LANGUAGE}} · {{CHECKPOINTS}} · {{OBFUSCATION_LEVEL}} · {{SOURCE_CODE}}'}</span>
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
