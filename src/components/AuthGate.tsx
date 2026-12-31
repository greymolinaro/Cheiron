import { useState } from 'react';
import { Lock, ShieldCheck, Smartphone, ArrowRight } from 'lucide-react';
import { AuthCosmicPanel } from './AuthCosmicPanel.tsx';

interface AuthGateProps {
  mode: 'login' | 'denied' | 'totp';
  errorMessage?: string;
  deniedEmail?: string;
  loading?: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onVerifyTotp: (code: string) => Promise<void>;
}

export function AuthGate({
  mode,
  errorMessage,
  deniedEmail,
  loading,
  onSignIn,
  onSignOut,
  onVerifyTotp,
}: AuthGateProps) {
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onVerifyTotp(totpCode.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:grid lg:grid-cols-12 bg-[#f7f8fa]">
      <AuthCosmicPanel compact />
      <AuthCosmicPanel />

      <div className="flex-1 lg:col-span-6 flex items-center justify-center p-8 lg:p-16 bg-white">
        <div className="w-full max-w-md space-y-8">

          {mode === 'login' && (
            <>
              <div className="space-y-2">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
                  Acceso al repositorio
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">
                  Ingreso exclusivo para cuentas autorizadas con verificación de seguridad en su teléfono móvil.
                </p>
              </div>

              {errorMessage && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {errorMessage}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 rounded-lg bg-[#0f172a] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#1e293b] disabled:opacity-60 whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{loading ? 'Verificando sesión…' : 'Iniciar sesión con Google'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <div className="border-t border-slate-200 pt-6 space-y-3 text-xs text-slate-500">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>Cuenta principal autorizada: <strong className="font-medium text-slate-700">greymolinaro@gmail.com</strong>.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Smartphone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>Protegido con verificación móvil de Google y segundo factor opcional (TOTP) integrado en Cheiron.</span>
                </div>
              </div>
            </>
          )}

          {mode === 'denied' && (
            <>
              <div className="space-y-2">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
                  Acceso restringido
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">
                  La cuenta <span className="font-mono text-slate-900">{deniedEmail}</span> no figura en la lista de operadores autorizados de Cheiron.
                </p>
              </div>
              {errorMessage && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {errorMessage}
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={onSignIn}
                  className="flex-1 rounded-lg bg-[#0f172a] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1e293b] whitespace-nowrap"
                >
                  Cambiar cuenta
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Cerrar sesión
                </button>
              </div>
            </>
          )}

          {mode === 'totp' && (
            <>
              <div className="space-y-2">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
                  Verificación móvil
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">
                  Introduce el código de 6 dígitos generado en la aplicación autenticadora de tu teléfono.
                </p>
              </div>

              {errorMessage && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleTotpSubmit} className="space-y-4">
                <div>
                  <label htmlFor="totp-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Código de verificación
                  </label>
                  <input
                    id="totp-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 font-mono text-xl tracking-[0.35em] text-center text-slate-900 focus:border-[#1e3a5f] focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting || totpCode.length !== 6}
                  className="w-full rounded-lg bg-[#0f172a] px-4 py-3 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-50"
                >
                  {submitting ? 'Comprobando…' : 'Confirmar identidad'}
                </button>
              </form>

              <button
                type="button"
                onClick={onSignOut}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Cerrar sesión y volver
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
