import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ExternalLink, Megaphone } from 'lucide-react';
import { BrandMark } from './BrandMark.tsx';
import {
  formatAdFormatLabel,
  formatMoney,
  type CommunityData,
  type PaymentProviderRow,
} from '../types.ts';

interface PublicCommunityPageProps {
  onGoAdmin: () => void;
  userEmail?: string;
  onSignOut?: () => void;
}

export function PublicCommunityPage({ onGoAdmin, userEmail, onSignOut }: PublicCommunityPageProps) {
  const [data, setData] = useState<CommunityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const [form, setForm] = useState({
    sponsorName: '',
    sponsorEmail: '',
    sponsorPhone: '',
    title: '',
    bodyText: '',
    mediaFormat: 'tip_text',
    mediaUrl: '',
    clickUrl: '',
    targetProfessions: 'Médico Especialista, Enfermería',
    targetSpecialties: 'Medicina Crítica / UCI, Urgencias',
    durationDays: 15,
    paymentMethodCode: 'google_pay',
    paymentReference: '',
  });

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/public/community');
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Error cargando estadísticas.');
        setData(json);
        if (json.paymentProviders?.length) {
          setForm((prev) => ({ ...prev, paymentMethodCode: json.paymentProviders[0].code }));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const dailyRateCents = form.mediaFormat === 'video' ? 1800 : form.mediaFormat === 'image' ? 1200 : 800;
  const estimatedBudgetCents = dailyRateCents * form.durationDays;

  const submitCampaign = async (e: React.FormEvent, gpayRef?: string) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await fetch('/api/public/ads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          paymentReference: gpayRef || form.paymentReference,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'No se pudo enviar la campaña.');
      setSuccessMsg(
        `Campaña ${json.campaign.campaignCode} registrada (${formatMoney(json.campaign.budgetCents, json.campaign.currency)}). Queda pendiente de autorización del administrador antes de enviarse a licencias gratuitas.`,
      );
      setForm((prev) => ({
        ...prev,
        title: '',
        bodyText: '',
        mediaUrl: '',
        clickUrl: '',
        paymentReference: '',
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSubmitting(false);
    }
  };

  const trackClick = (id: number) => {
    void fetch(`/api/public/ads/${id}/click`, { method: 'POST' });
  };

  const providers: PaymentProviderRow[] = data?.paymentProviders ?? [];

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <BrandMark className="w-7 h-7" />
            <span>Cheiron</span>
            <span className="hidden sm:inline text-xs font-sans font-normal text-slate-500">· Publicidad</span>
          </button>
          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#metricas" className="hover:text-slate-900 whitespace-nowrap shrink-0">Estadísticas</a>
            <a href="#pautar" className="hover:text-slate-900 whitespace-nowrap shrink-0">Publicar tip</a>
          </nav>
          <a
            href="#pautar"
            className="hidden sm:inline-flex items-center rounded-lg bg-[#9a6324] px-4 py-2 text-xs font-medium text-white hover:bg-[#82521d] whitespace-nowrap shrink-0"
          >
            Contratar espacio
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-10 space-y-12">
        <section id="metricas" className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs text-[#9a6324] font-medium">Red clínica Cheiron</p>
            <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
              Alcance en tiempo real y patrocinio de tips clínicos.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Los anuncios se distribuyen exclusivamente en <strong>licencias abiertas (gratuitas)</strong> a partir de perfiles profesionales agregados con consentimiento explícito. Nunca se recopilan datos de pacientes.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
            <div className="p-6 space-y-1">
              <p className="text-xs text-slate-500">Módulos en funcionamiento</p>
              <p className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                {loading ? '—' : data?.stats.activeModules ?? 0}
              </p>
              <p className="text-xs text-slate-500">Licencias activas verificadas</p>
            </div>
            <div className="p-6 space-y-1">
              <p className="text-xs text-slate-500">Usuarios activos en sistemas</p>
              <p className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                {loading ? '—' : data?.stats.loggedUsers ?? 0}
              </p>
              <p className="text-xs text-slate-500">Sesiones reportadas y estimadas</p>
            </div>
            <div className="p-6 space-y-1">
              <p className="text-xs text-slate-500">Módulos gratuitos con publicidad</p>
              <p className="font-mono text-3xl font-semibold text-[#1e3a5f] tabular-nums">
                {loading ? '—' : data?.stats.freeAdReachModules ?? 0}
              </p>
              <p className="text-xs text-slate-500">Planes pagos 100% libres de anuncios</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Profesiones registradas (con consentimiento)</h2>
              {data && data.professions.length > 0 ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.professions} layout="vertical" margin={{ left: 10, right: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis type="category" dataKey="label" width={130} tick={{ fontSize: 11, fill: '#334155' }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Equipos" fill="#1e3a5f" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-10 text-center">
                  Aún no hay perfiles profesionales agregados. Se poblará automáticamente conforme las sondas autoricen compartir su profesión.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Especialidades médicas activas</h2>
              {data && data.specialties.length > 0 ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.specialties} layout="vertical" margin={{ left: 10, right: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis type="category" dataKey="label" width={130} tick={{ fontSize: 11, fill: '#334155' }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Equipos" fill="#9a6324" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-10 text-center">
                  Sin especialidades registradas todavía.
                </p>
              )}
            </div>
          </div>
        </section>

        <section id="pautar" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={submitCampaign}
            className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 md:p-8 space-y-5"
          >
            <div className="flex items-start gap-3">
              <Megaphone className="w-5 h-5 text-[#1e3a5f] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">Contratar espacio para tips publicitarios</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toda campaña requiere autorización del administrador antes de distribuirse a los módulos con licencia libre.
                </p>
              </div>
            </div>

            {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}
            {successMsg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{successMsg}</div>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                required
                placeholder="Empresa / Laboratorio / Patrocinador *"
                value={form.sponsorName}
                onChange={(e) => setForm({ ...form, sponsorName: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              />
              <input
                required
                type="email"
                placeholder="Correo de contacto *"
                value={form.sponsorEmail}
                onChange={(e) => setForm({ ...form, sponsorEmail: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              />
              <input
                placeholder="Teléfono"
                value={form.sponsorPhone}
                onChange={(e) => setForm({ ...form, sponsorPhone: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              />
              <select
                value={form.mediaFormat}
                onChange={(e) => setForm({ ...form, mediaFormat: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              >
                <option value="tip_text">Tip clínico / Texto ($8 / día)</option>
                <option value="image">Imagen / Banner ($12 / día)</option>
                <option value="video">Video promocional ($18 / día)</option>
                <option value="banner_link">Enlace patrocinado ($8 / día)</option>
              </select>
            </div>

            <input
              required
              placeholder="Título del tip o campaña *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <textarea
              required
              rows={3}
              placeholder="Mensaje o descripción clínica breve *"
              value={form.bodyText}
              onChange={(e) => setForm({ ...form, bodyText: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="url"
                placeholder="URL de imagen o video (https://…)"
                value={form.mediaUrl}
                onChange={(e) => setForm({ ...form, mediaUrl: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
              />
              <input
                type="url"
                placeholder="Enlace de destino al hacer clic (https://…)"
                value={form.clickUrl}
                onChange={(e) => setForm({ ...form, clickUrl: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
              />
              <input
                placeholder="Profesiones objetivo"
                value={form.targetProfessions}
                onChange={(e) => setForm({ ...form, targetProfessions: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              />
              <input
                placeholder="Especialidades médicas objetivo"
                value={form.targetSpecialties}
                onChange={(e) => setForm({ ...form, targetSpecialties: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              />
              <select
                value={form.durationDays}
                onChange={(e) => setForm({ ...form, durationDays: Number(e.target.value) })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              >
                <option value={7}>7 días</option>
                <option value={15}>15 días</option>
                <option value={30}>30 días</option>
                <option value={60}>60 días</option>
              </select>
              <select
                value={form.paymentMethodCode}
                onChange={(e) => setForm({ ...form, paymentMethodCode: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
              >
                {providers.map((p) => (
                  <option key={p.code} value={p.code}>{p.displayName}</option>
                ))}
              </select>
            </div>

            {form.paymentMethodCode !== 'google_pay' && (
              <input
                placeholder="Referencia / comprobante de pago"
                value={form.paymentReference}
                onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
              <div>
                <p className="text-xs text-slate-500">Presupuesto estimado</p>
                <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                  {formatMoney(estimatedBudgetCents, 'USD')}
                </p>
              </div>
              {form.paymentMethodCode === 'google_pay' ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={(e) => void submitCampaign(e as unknown as React.FormEvent, `GPAY-AD-${Date.now().toString(36).toUpperCase()}`)}
                  className="rounded-lg bg-black px-6 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting ? 'Enviando…' : 'Pagar con Google Pay y enviar'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#0f172a] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-60"
                >
                  {submitting ? 'Enviando…' : 'Enviar campaña a revisión'}
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">Tips aprobados actualmente</h3>
            {data && data.approvedAds.length > 0 ? (
              <div className="space-y-4">
                {data.approvedAds.map((ad) => (
                  <article key={ad.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <p className="text-xs text-slate-500">
                      {ad.sponsorName} · {formatAdFormatLabel(ad.mediaFormat)}
                    </p>
                    <h4 className="font-display text-sm font-semibold text-slate-900">{ad.title}</h4>
                    <p className="text-xs leading-relaxed text-slate-600">{ad.bodyText}</p>
                    {ad.mediaFormat === 'image' && ad.mediaUrl && (
                      <img
                        src={ad.mediaUrl}
                        alt={ad.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-40 object-cover rounded-lg border border-slate-200"
                      />
                    )}
                    {ad.mediaFormat === 'video' && ad.mediaUrl && (
                      <video src={ad.mediaUrl} controls className="w-full h-44 rounded-lg bg-slate-900" />
                    )}
                    {ad.clickUrl && (
                      <a
                        href={ad.clickUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackClick(ad.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1e3a5f] hover:underline"
                      >
                        <span>Más información</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                No hay campañas aprobadas activas en este momento.
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="mt-12 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-2 px-6 py-5 text-xs text-slate-500">
          <span>Cheiron · Portal independiente de publicidad y patrocinios clínicos</span>
          <div className="flex items-center gap-4">
            {userEmail && onSignOut && (
              <span className="inline-flex items-center gap-2 text-[11px] text-slate-500">
                <span className="truncate max-w-[180px]">{userEmail}</span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-slate-600 hover:text-slate-900 underline"
                >
                  Salir
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={onGoAdmin}
              className="text-[11px] text-slate-400 hover:text-slate-700 transition-colors"
            >
              Administración
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
