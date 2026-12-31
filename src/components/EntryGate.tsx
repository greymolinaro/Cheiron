import { ArrowRight, Download, LogOut, Megaphone, ShieldCheck } from 'lucide-react';
import { AuthCosmicPanel } from './AuthCosmicPanel.tsx';
import { BrandMark } from './BrandMark.tsx';
import type { PortalPurpose } from '../types.ts';

interface EntryGateProps {
  mode: 'login' | 'checking' | 'choose';
  userEmail?: string;
  userName?: string;
  errorMessage?: string;
  loading?: boolean;
  savingPurpose?: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onChoosePurpose: (purpose: Exclude<PortalPurpose, ''>) => Promise<void>;
}

export function EntryGate({
  mode,
  userEmail,
  userName,
  errorMessage,
  loading,
  savingPurpose,
  onSignIn,
  onSignOut,
  onChoosePurpose,
}: EntryGateProps) {
  return (
    <div className="min-h-screen w-full flex flex-col lg:grid lg:grid-cols-12 bg-[#f7f8fa]">
      <AuthCosmicPanel compact />
      <AuthCosmicPanel />

      <div className="flex-1 lg:col-span-6 flex items-center justify-center p-8 lg:p-16 bg-white">
        <div className="w-full max-w-md space-y-8">

          {mode === 'checking' && (
            <div className="space-y-3 py-8">
              <div className="flex items-center gap-3 text-slate-900">
                <BrandMark className="w-7 h-7" />
                <span className="font-display text-xl font-semibold">Verificando cuenta…</span>
              </div>
              <p className="text-sm text-slate-500">
                Comprobando permisos y preparando tu sección correspondiente.
              </p>
            </div>
          )}

          {mode === 'login' && (
            <>
              <div className="space-y-2">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
                  Bienvenido a Cheiron
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">
                  Inicia sesión o regístrate con tu cuenta de Google para dirigirte a la sección adecuada según tu perfil.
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
                className="w-full flex items-center justify-center gap-3 rounded-lg bg-[#0f172a] px-5 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[#1e293b] disabled:opacity-60 whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{loading ? 'Abriendo autenticación…' : 'Autenticarse con Google'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <p className="border-t border-slate-200 pt-5 text-xs leading-relaxed text-slate-500">
                Si eres administrador, entrarás directamente a la consola completa. Si es tu primer ingreso como usuario externo, te preguntaremos si deseas descargar aplicaciones o enviar publicidad.
              </p>
            </>
          )}

          {mode === 'choose' && (
            <>
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#1e3a5f]">Registro de usuario</p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                  ¿Qué deseas hacer en Cheiron?
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">
                  Hola <strong className="font-medium text-slate-900">{userName || userEmail}</strong>. Selecciona tu objetivo para abrir la sección correspondiente:
                </p>
              </div>

              {errorMessage && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {errorMessage}
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={savingPurpose}
                  onClick={() => void onChoosePurpose('installer')}
                  className="w-full text-left rounded-xl border border-slate-200 bg-white p-5 transition-all hover:border-[#1e3a5f] hover:bg-slate-50/70 disabled:opacity-60 group"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1e3a5f]/10 text-[#1e3a5f]">
                        <Download className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-display text-base font-semibold text-slate-900">
                          Descargar e instalar aplicaciones
                        </p>
                        <p className="text-xs leading-relaxed text-slate-600">
                          Explora el catálogo de software, elige tu plan o licencia abierta, ejecuta la sonda y descarga tu ejecutable personalizado.
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#1e3a5f] mt-1" />
                  </div>
                </button>

                <button
                  type="button"
                  disabled={savingPurpose}
                  onClick={() => void onChoosePurpose('advertiser')}
                  className="w-full text-left rounded-xl border border-slate-200 bg-white p-5 transition-all hover:border-[#9a6324] hover:bg-amber-50/30 disabled:opacity-60 group"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#9a6324]/10 text-[#9a6324]">
                        <Megaphone className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-display text-base font-semibold text-slate-900">
                          Enviar publicidad y tips clínicos
                        </p>
                        <p className="text-xs leading-relaxed text-slate-600">
                          Consulta estadísticas de alcance en la red médica y contrata espacios para tips en texto, imagen, video o enlace.
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#9a6324] mt-1" />
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-500">
                <span className="truncate">{userEmail}</span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
