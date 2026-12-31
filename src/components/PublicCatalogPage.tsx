import { useEffect, useState } from 'react';
import { Download, Upload, ArrowRight, CheckCircle2, CreditCard, Search } from 'lucide-react';
import { BrandMark } from './BrandMark.tsx';
import {
  formatLanguageLabel,
  formatMoney,
  formatPlanLabel,
  type PaymentProviderRow,
  type PublicCatalogItem,
} from '../types.ts';

interface PublicCatalogPageProps {
  onGoAdmin: () => void;
  userEmail?: string;
  onSignOut?: () => void;
}

interface TrackedOrder {
  orderCode: string;
  segmentName: string;
  segmentLanguage?: string;
  planType: string;
  amountCents: number;
  currency: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  targetOs: string;
  probeReady: boolean;
  machineCode?: string | null;
  hostname?: string | null;
  buildCode?: string | null;
  licenseKey?: string | null;
}

export function PublicCatalogPage({ onGoAdmin, userEmail, onSignOut }: PublicCatalogPageProps) {
  const [catalog, setCatalog] = useState<PublicCatalogItem[]>([]);
  const [providers, setProviders] = useState<PaymentProviderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedItem, setSelectedItem] = useState<PublicCatalogItem | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'annual' | 'free'>('monthly');
  const [selectedProvider, setSelectedProvider] = useState('google_pay');
  const [targetOs, setTargetOs] = useState('Windows');
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [profession, setProfession] = useState('');
  const [medicalSpecialty, setMedicalSpecialty] = useState('');
  const [facilityType, setFacilityType] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [trackCode, setTrackCode] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(null);
  const [trackError, setTrackError] = useState('');
  const [uploadingChp, setUploadingChp] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/public/catalog');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error cargando catálogo.');
        setCatalog(data.catalog ?? []);
        setProviders(data.paymentProviders ?? []);
        if (data.paymentProviders?.length) {
          setSelectedProvider(data.paymentProviders[0].code);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'No se pudo cargar el catálogo.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const openCheckout = (item: PublicCatalogItem, plan: 'monthly' | 'annual' | 'free') => {
    setSelectedItem(item);
    setSelectedPlan(plan);
    setPaymentReference('');
    setStatusNote('');
  };

  const activeProvider = providers.find((p) => p.code === selectedProvider) ?? providers[0];

  const handleOrderSubmit = async (e: React.FormEvent, gpayTokenRef?: string) => {
    e.preventDefault();
    if (!selectedItem) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segmentId: selectedItem.id,
          planType: selectedPlan,
          buyerName,
          buyerEmail,
          buyerPhone,
          organization,
          profession,
          medicalSpecialty,
          facilityType,
          targetOs,
          paymentMethodCode: selectedPlan === 'free' ? 'free_license' : selectedProvider,
          paymentReference: gpayTokenRef || paymentReference,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo registrar la orden.');
      setTrackedOrder(data.order);
      setTrackCode(data.order.orderCode);
      setSelectedItem(null);
      setStatusNote(
        data.order.probeReady
          ? `Orden ${data.order.orderCode} confirmada. Descarga tu sonda personalizada abajo para vincular tu equipo.`
          : `Orden ${data.order.orderCode} creada. El administrador validará el comprobante para liberar tu sonda.`,
      );
      document.getElementById('seguimiento-pedido')?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creando orden.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGooglePay = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!buyerName.trim() || !buyerEmail.includes('@')) {
      setError('Completa tu nombre y correo electrónico antes de pagar con Google Pay.');
      return;
    }
    const syntheticRef = `GPAY-${Date.now().toString(36).toUpperCase()}`;
    void handleOrderSubmit(e as unknown as React.FormEvent, syntheticRef);
  };

  const lookupOrder = async (e?: React.FormEvent, overrideCode?: string) => {
    if (e) e.preventDefault();
    const code = (overrideCode || trackCode).trim().toUpperCase();
    if (!code) return;
    setTrackError('');
    try {
      const res = await fetch(`/api/public/orders/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Pedido no encontrado.');
      setTrackedOrder(data.order);
    } catch (err) {
      setTrackedOrder(null);
      setTrackError(err instanceof Error ? err.message : 'No encontrado.');
    }
  };

  const handleChpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !trackedOrder) return;
    setUploadingChp(true);
    setTrackError('');
    try {
      const parsed = JSON.parse(await file.text());
      const res = await fetch('/api/probe/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error procesando archivo .chp.');
      setStatusNote(`Equipo ${data.hostname} registrado y compilación personalizada lista para descarga.`);
      await lookupOrder(undefined, trackedOrder.orderCode);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Archivo .chp inválido.');
    } finally {
      setUploadingChp(false);
      e.target.value = '';
    }
  };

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
            <span className="hidden sm:inline text-xs font-sans font-normal text-slate-500">· Aplicaciones</span>
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#catalogo" className="hover:text-slate-900 whitespace-nowrap shrink-0">Aplicaciones</a>
            <a href="#seguimiento-pedido" className="hover:text-slate-900 whitespace-nowrap shrink-0">Seguir pedido</a>
          </nav>

          <a
            href="#catalogo"
            className="hidden sm:inline-flex items-center rounded-lg bg-[#1e3a5f] px-4 py-2 text-xs font-medium text-white hover:bg-[#162c49] whitespace-nowrap shrink-0"
          >
            Instalar software
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-10 space-y-14">
        <section className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-white">
          <img
            src="/src/assets/images/cheiron_banner_hardware_1798721139168.jpg"
            alt="Hardware médico y compilación segura Cheiron"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-45"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-900/75 to-slate-900/35" />
          <div className="relative z-10 p-8 md:p-12 max-w-2xl space-y-4">
            <p className="text-xs text-amber-200/90">Software médico y clínico protegido</p>
            <h1 className="font-display text-3xl md:text-5xl font-semibold leading-tight tracking-tight [text-wrap:balance]">
              Aplicaciones compiladas exclusivamente para tu equipo.
            </h1>
            <p className="text-sm md:text-base leading-relaxed text-slate-200/90">
              Elige tu plan mensual, anual o licencia abierta gratuita (con tips clínicos patrocinados). Tras confirmar tu suscripción, ejecuta nuestra sonda cifrada y recibe tu ejecutable listo para instalar en Windows, Linux o macOS.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#catalogo"
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-slate-900 hover:bg-slate-100 whitespace-nowrap"
              >
                <span>Ver aplicaciones</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="#seguimiento-pedido"
                className="rounded-lg border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/20 whitespace-nowrap"
              >
                Seguir mi pedido
              </a>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <section id="catalogo" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-semibold text-slate-900">Catálogo de aplicaciones</h2>
              <p className="text-sm text-slate-500">
                Suscripciones sin publicidad · Licencias abiertas gratuitas sostenidas con tips clínicos
              </p>
            </div>
            <p className="text-xs text-slate-500 tabular-nums">{catalog.length} módulos publicados</p>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
              ))}
            </div>
          ) : catalog.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">Catálogo en preparación</p>
              <p className="text-xs text-slate-500">
                El administrador aún no ha publicado aplicaciones con precios. Ingresa al panel de administración para publicar el primer módulo.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {catalog.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 space-y-6"
                >
                  <div className="space-y-2.5">
                    <p className="text-xs text-slate-500">
                      {item.publicCategory} · {formatLanguageLabel(item.language)} · v{item.version}
                    </p>
                    <h3 className="font-display text-lg font-semibold text-slate-900">{item.name}</h3>
                    <p className="text-sm leading-relaxed text-slate-600">
                      {item.shortPitch || item.description || 'Módulo clínico protegido con verificación por procesador.'}
                    </p>
                    <p className="text-xs text-slate-500">Sistemas: {item.targetOs}</p>
                  </div>

                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-slate-600">Mensual (sin anuncios)</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMoney(item.priceMonthlyCents, item.currency)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-slate-600">Anual (sin anuncios)</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMoney(item.priceAnnualCents, item.currency)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => openCheckout(item, 'monthly')}
                        className="w-full rounded-lg bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b]"
                      >
                        Suscribir plan mensual
                      </button>
                      <button
                        type="button"
                        onClick={() => openCheckout(item, 'annual')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        Elegir plan anual
                      </button>
                      {item.allowFreeLicense && (
                        <button
                          type="button"
                          onClick={() => openCheckout(item, 'free')}
                          className="w-full rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100"
                        >
                          Obtener licencia libre (con tips)
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {selectedItem && (
          <section className="rounded-xl border border-slate-300 bg-white p-6 md:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs text-slate-500">Solicitud y pago</p>
                <h2 className="font-display text-xl font-semibold text-slate-900">{selectedItem.name}</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  {formatPlanLabel(selectedPlan)} ·{' '}
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {selectedPlan === 'free'
                      ? 'Gratis'
                      : formatMoney(
                          selectedPlan === 'annual'
                            ? selectedItem.priceAnnualCents
                            : selectedItem.priceMonthlyCents,
                          selectedItem.currency,
                        )}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleOrderSubmit} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input
                  required
                  placeholder="Nombre completo *"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <input
                  required
                  type="email"
                  placeholder="Correo electrónico *"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <input
                  placeholder="Teléfono / WhatsApp"
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <input
                  placeholder="Institución / Clínica / Hospital"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <input
                  placeholder="Profesión (ej. Médico Especialista)"
                  value={profession}
                  onChange={(e) => setProfession(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <input
                  placeholder="Especialidad (ej. Medicina Crítica)"
                  value={medicalSpecialty}
                  onChange={(e) => setMedicalSpecialty(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <input
                  placeholder="Tipo de establecimiento"
                  value={facilityType}
                  onChange={(e) => setFacilityType(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                />
                <select
                  value={targetOs}
                  onChange={(e) => setTargetOs(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1e3a5f] focus:outline-none"
                >
                  <option value="Windows">Windows (sonda ejecutable .cmd + .ps1)</option>
                  <option value="Linux">Linux (sonda ejecutable .sh)</option>
                  <option value="macOS">macOS (sonda ejecutable .command)</option>
                  <option value="Web / Apps Script">Web / Google Apps Script (sonda multiplataforma)</option>
                </select>
              </div>

              {selectedPlan !== 'free' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <CreditCard className="w-4 h-4" />
                    <span>Selecciona método de pago</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {providers.map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        onClick={() => setSelectedProvider(p.code)}
                        className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                          selectedProvider === p.code
                            ? 'border-[#0f172a] bg-[#0f172a] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {p.displayName}
                      </button>
                    ))}
                  </div>
                  {activeProvider && (
                    <p className="text-xs text-slate-600">{activeProvider.instructions}</p>
                  )}
                  {selectedProvider !== 'google_pay' && (
                    <input
                      placeholder="Número de comprobante / referencia de pago"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      className="w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
                    />
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3">
                {selectedPlan !== 'free' && selectedProvider === 'google_pay' ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleGooglePay}
                    className="rounded-lg bg-black px-6 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {submitting ? 'Procesando…' : 'Pagar con Google Pay'}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#0f172a] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#1e293b] disabled:opacity-60"
                  >
                    {submitting
                      ? 'Procesando…'
                      : selectedPlan === 'free'
                        ? 'Reclamar licencia libre y recibir sonda'
                        : 'Registrar pedido y pago'}
                  </button>
                )}
              </div>
            </form>
          </section>
        )}

        <section id="seguimiento-pedido" className="rounded-xl border border-slate-200 bg-white p-6 md:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">Seguimiento, sonda y descarga</h2>
              <p className="text-xs text-slate-500 mt-1">
                Ingresa tu código de orden para descargar la sonda de análisis, subir el archivo <span className="font-mono">.chp</span> o bajar tu ejecutable compilado.
              </p>
            </div>
            <form onSubmit={lookupOrder} className="flex gap-2 w-full md:w-auto">
              <div className="relative flex-1 md:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value.toUpperCase())}
                  placeholder="ORD-XXXX-XXXX"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 font-mono text-xs focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#0f172a] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e293b] whitespace-nowrap"
              >
                Consultar
              </button>
            </form>
          </div>

          {statusNote && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
              {statusNote}
            </div>
          )}
          {trackError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {trackError}
            </div>
          )}

          {trackedOrder && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-mono text-sm font-semibold text-slate-900">
                    {trackedOrder.orderCode} · {trackedOrder.segmentName}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {formatPlanLabel(trackedOrder.planType)} · SO: {trackedOrder.targetOs} · Pago: {trackedOrder.paymentStatus === 'paid' ? 'Confirmado' : 'Pendiente de verificación'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1e3a5f]">
                  <CheckCircle2 className="w-4 h-4" />
                  {trackedOrder.fulfillmentStatus === 'compiled_ready'
                    ? 'Ejecutable compilado listo'
                    : trackedOrder.fulfillmentStatus === 'awaiting_probe'
                      ? 'Esperando análisis de equipo (sonda)'
                      : 'Esperando confirmación de pago'}
                </span>
              </div>

              {trackedOrder.probeReady && (
                <div className="flex flex-wrap gap-3 pt-2">
                  <a
                    href={`/api/public/orders/${encodeURIComponent(trackedOrder.orderCode)}/probe`}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar sonda ejecutable ({trackedOrder.targetOs})</span>
                  </a>
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingChp ? 'Compilando…' : 'Subir archivo .chp y compilar'}</span>
                    <input type="file" accept=".chp,.json" className="hidden" onChange={handleChpUpload} />
                  </label>
                  {trackedOrder.fulfillmentStatus === 'compiled_ready' && (
                    <a
                      href={`/api/public/orders/${encodeURIComponent(trackedOrder.orderCode)}/download`}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] px-4 py-2 text-xs font-medium text-white hover:bg-[#152b47]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar ejecutable (.zip)</span>
                    </a>
                  )}
                </div>
              )}

              {trackedOrder.machineCode && (
                <p className="font-mono text-xs text-slate-600">
                  Equipo vinculado: {trackedOrder.hostname} ({trackedOrder.machineCode}) · Build: {trackedOrder.buildCode} · Licencia: {trackedOrder.licenseKey}
                </p>
              )}
            </div>
          )}
        </section>
      </main>

      <footer className="mt-12 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-2 px-6 py-5 text-xs text-slate-500">
          <span>Cheiron · Portal independiente de instalación de aplicaciones</span>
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
