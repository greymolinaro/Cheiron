import { useState } from 'react';
import { Plus, Smartphone, ShieldCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatRoleLabel, type CheironUser } from '../types.ts';

interface UsersViewProps {
  currentUser: CheironUser;
  users: CheironUser[];
  encryptionPersistent: boolean;
  onRefresh: () => void;
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

export function UsersView({
  currentUser,
  users,
  encryptionPersistent,
  onRefresh,
  onNotify,
}: UsersViewProps) {
  const canManage = currentUser.role === 'owner' || currentUser.role === 'admin';
  const [form, setForm] = useState({ email: '', fullName: '', role: 'operator', phoneHint: '' });
  const [adding, setAdding] = useState(false);

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [busyTotp, setBusyTotp] = useState(false);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await authFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error autorizando usuario');
      onNotify(`Usuario ${data.user.email} autorizado.`);
      setForm({ email: '', fullName: '', role: 'operator', phoneHint: '' });
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setAdding(false);
    }
  };

  const toggleUserActive = async (u: CheironUser) => {
    try {
      const res = await authFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar usuario');
      onNotify(`Estado de ${u.email} actualizado.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    }
  };

  const setupTotp = async () => {
    setBusyTotp(true);
    try {
      const res = await authFetch('/api/auth/totp/setup', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error generando QR');
      setQrDataUrl(data.qrDataUrl);
      setTotpSecret(data.secret);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setBusyTotp(false);
    }
  };

  const confirmTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyTotp(true);
    try {
      const res = await authFetch('/api/auth/totp/confirm', {
        method: 'POST',
        body: JSON.stringify({ code: totpConfirmCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Código incorrecto');
      setQrDataUrl(null);
      setTotpSecret(null);
      setTotpConfirmCode('');
      onNotify('Verificación móvil 2FA activada correctamente.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setBusyTotp(false);
    }
  };

  const disableTotp = async () => {
    setBusyTotp(true);
    try {
      const res = await authFetch('/api/auth/totp/disable', { method: 'POST' });
      if (!res.ok) throw new Error('No se pudo desactivar');
      onNotify('Verificación móvil TOTP desactivada.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error', 'err');
    } finally {
      setBusyTotp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {canManage && (
            <form onSubmit={handleAddUser} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-slate-900">Autorizar nuevo usuario</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  required
                  type="email"
                  placeholder="Correo Google autorizado *"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <input
                  placeholder="Nombre completo"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                >
                  <option value="admin">Administrador</option>
                  <option value="operator">Operador</option>
                  <option value="viewer">Consulta</option>
                </select>
                <input
                  placeholder="Referencia teléfono móvil"
                  value={form.phoneHint}
                  onChange={(e) => setForm({ ...form, phoneHint: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={adding}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0f172a] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  <span>{adding ? 'Autorizando…' : 'Autorizar cuenta'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-semibold text-slate-900">Usuarios autorizados</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 font-medium">Cuenta</th>
                    <th className="px-4 py-3 font-medium">Rol</th>
                    <th className="px-4 py-3 font-medium">2FA Móvil</th>
                    <th className="px-4 py-3 font-medium">Último acceso</th>
                    {canManage && <th className="px-6 py-3 font-medium text-right">Estado</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const isOwner = u.email === 'greymolinaro@gmail.com';
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3">
                          <p className="font-medium text-slate-900">{u.fullName || u.email}</p>
                          <p className="font-mono text-xs text-slate-500">{u.email}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">{formatRoleLabel(u.role)}</td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className={u.totpEnabled ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                            {u.totpEnabled ? 'Activo' : 'Google 2FA'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateTime(u.lastLoginAt)}
                        </td>
                        {canManage && (
                          <td className="px-6 py-3 text-right whitespace-nowrap">
                            {isOwner ? (
                              <span className="text-xs text-slate-400">Protegido</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleUserActive(u)}
                                className="text-xs font-medium text-[#1e3a5f] hover:underline"
                              >
                                {u.isActive ? 'Desactivar' : 'Reactivar'}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-[#1e3a5f] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">Verificación móvil en dos pasos</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Además de la verificación de seguridad de tu cuenta Google, puedes vincular tu teléfono mediante Google Authenticator o Authy (TOTP RFC 6238).
                </p>
              </div>
            </div>

            {currentUser.totpEnabled ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>El segundo factor móvil está activo para {currentUser.email}.</span>
                </div>
                <button
                  type="button"
                  disabled={busyTotp}
                  onClick={disableTotp}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Desactivar verificación TOTP
                </button>
              </div>
            ) : qrDataUrl ? (
              <form onSubmit={confirmTotp} className="space-y-4">
                <div className="flex flex-col items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <img src={qrDataUrl} alt="Código QR TOTP" className="w-44 h-44 rounded bg-white p-1" />
                  {totpSecret && (
                    <p className="font-mono text-xs text-slate-600 break-all text-center">
                      Clave manual: {totpSecret}
                    </p>
                  )}
                </div>
                <input
                  required
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Ingresa código de 6 dígitos"
                  value={totpConfirmCode}
                  onChange={(e) => setTotpConfirmCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-center tracking-[0.25em] text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setQrDataUrl(null)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busyTotp || totpConfirmCode.length !== 6}
                    className="flex-1 rounded-lg bg-[#0f172a] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Activar
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                disabled={busyTotp}
                onClick={setupTotp}
                className="w-full rounded-lg bg-[#0f172a] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-60"
              >
                {busyTotp ? 'Generando…' : 'Configurar código móvil (QR)'}
              </button>
            )}
          </div>

          {!encryptionPersistent && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-1.5 text-xs text-amber-900">
              <p className="font-semibold">Recomendación de cifrado persistente</p>
              <p className="leading-relaxed">
                Para conservar las claves maestras entre reinicios del servidor, define <span className="font-mono">CHEIRON_MASTER_KEY</span> y <span className="font-mono">CHEIRON_HMAC_SECRET</span> en el panel de secretos de despliegue.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
