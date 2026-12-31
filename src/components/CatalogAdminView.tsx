import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Plus,
  Save,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatDateTime,
  formatLanguageLabel,
  formatMoney,
  formatPlanLabel,
  type CatalogOrderRow,
  type PaymentProviderRow,
  type SegmentRow,
} from '../types.ts';

interface CatalogAdminViewProps {
  segments: SegmentRow[];
  onRefresh: () => void;
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

type AdminTab = 'pricing' | 'payments' | 'orders';

interface SegmentDraft {
  isPublicCatalog: boolean;
  publicCategory: string;
  shortPitch: string;
  priceMonthly: string;
  priceAnnual: string;
  currency: string;
  allowFreeLicense: boolean;
  targetOs: string;
}

function buildSegmentDraft(seg: SegmentRow): SegmentDraft {
  return {
    isPublicCatalog: Boolean(seg.isPublicCatalog),
    publicCategory: seg.publicCategory || 'Clínica General',
    shortPitch: seg.shortPitch || '',
    priceMonthly: ((seg.priceMonthlyCents || 0) / 100).toFixed(2),
    priceAnnual: ((seg.priceAnnualCents || 0) / 100).toFixed(2),
    currency: seg.currency || 'USD',
    allowFreeLicense: Boolean(seg.allowFreeLicense),
    targetOs: seg.targetOs || 'Windows / Linux / macOS',
  };
}

function formatPaymentStatus(status: string): string {
  switch (status) {
    case 'paid':
      return 'Pagado';
    case 'free':
      return 'Licencia libre';
    case 'failed':
      return 'Fallido';
    default:
      return 'Pendiente';
  }
}

function formatFulfillmentStatus(status: string): string {
  switch (status) {
    case 'compiled_ready':
      return 'Ejecutable listo';
    case 'awaiting_probe':
      return 'Esperando sonda';
    case 'awaiting_payment':
      return 'Esperando pago';
    default:
      return status;
  }
}

export function CatalogAdminView({ segments, onRefresh, onNotify }: CatalogAdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('pricing');
  const [drafts, setDrafts] = useState<Record<number, SegmentDraft>>({});
  const [savingSegId, setSavingSegId] = useState<number | null>(null);

  const [providers, setProviders] = useState<PaymentProviderRow[]>([]);
  const [providerDrafts, setProviderDrafts] = useState<Record<number, PaymentProviderRow>>({});
  const [savingProviderId, setSavingProviderId] = useState<number | null>(null);
  const [loadingProviders, setLoadingProviders] = useState(false);

  const [showNewProvider, setShowNewProvider] = useState(false);
  const [newProvider, setNewProvider] = useState({
    displayName: '',
    code: '',
    providerType: 'custom',
    environment: 'TEST',
    merchantId: '',
    publicKeyHint: '',
    webhookUrl: '',
    instructions: '',
    isEnabled: true,
  });
  const [creatingProvider, setCreatingProvider] = useState(false);

  const [orders, setOrders] = useState<CatalogOrderRow[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [confirmingOrderId, setConfirmingOrderId] = useState<number | null>(null);

  useEffect(() => {
    const next: Record<number, SegmentDraft> = {};
    for (const seg of segments) {
      next[seg.id] = buildSegmentDraft(seg);
    }
    setDrafts(next);
  }, [segments]);

  const loadProviders = useCallback(async () => {
    setLoadingProviders(true);
    try {
      const res = await authFetch('/api/admin/payment-providers');
      if (!res.ok) return;
      const data = await res.json();
      const list: PaymentProviderRow[] = data.providers ?? [];
      setProviders(list);
      const map: Record<number, PaymentProviderRow> = {};
      for (const p of list) {
        if (p.id !== undefined) map[p.id] = { ...p };
      }
      setProviderDrafts(map);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error cargando métodos de pago.', 'err');
    } finally {
      setLoadingProviders(false);
    }
  }, [onNotify]);

  const loadOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await authFetch('/api/admin/orders');
      if (!res.ok) return;
      const data = await res.json();
      setOrders(data.orders ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error cargando órdenes.', 'err');
    } finally {
      setLoadingOrders(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadProviders();
    void loadOrders();
  }, [loadProviders, loadOrders]);

  const saveSegmentCatalog = async (segId: number) => {
    const d = drafts[segId];
    if (!d) return;
    setSavingSegId(segId);
    try {
      const priceMonthlyCents = Math.max(0, Math.round((Number.parseFloat(d.priceMonthly) || 0) * 100));
      const priceAnnualCents = Math.max(0, Math.round((Number.parseFloat(d.priceAnnual) || 0) * 100));
      const res = await authFetch(`/api/segments/${segId}/catalog`, {
        method: 'PATCH',
        body: JSON.stringify({
          isPublicCatalog: d.isPublicCatalog,
          publicCategory: d.publicCategory,
          shortPitch: d.shortPitch,
          priceMonthlyCents,
          priceAnnualCents,
          currency: d.currency,
          allowFreeLicense: d.allowFreeLicense,
          targetOs: d.targetOs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'No se pudo actualizar el catálogo.', 'err');
        return;
      }
      onNotify('Precios y publicación actualizados.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando configuración.', 'err');
    } finally {
      setSavingSegId(null);
    }
  };

  const saveProvider = async (id: number) => {
    const p = providerDrafts[id];
    if (!p) return;
    setSavingProviderId(id);
    try {
      const res = await authFetch(`/api/admin/payment-providers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: p.displayName,
          isEnabled: Boolean(p.isEnabled),
          environment: p.environment,
          merchantId: p.merchantId,
          publicKeyHint: p.publicKeyHint ?? '',
          webhookUrl: p.webhookUrl ?? '',
          instructions: p.instructions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'No se pudo actualizar el sistema de pago.', 'err');
        return;
      }
      onNotify(`Pasarela "${p.displayName}" actualizada.`);
      await loadProviders();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando pasarela.', 'err');
    } finally {
      setSavingProviderId(null);
    }
  };

  const handleCreateProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProvider.displayName.trim()) {
      onNotify('Indica el nombre de la pasarela.', 'err');
      return;
    }
    setCreatingProvider(true);
    try {
      const res = await authFetch('/api/admin/payment-providers', {
        method: 'POST',
        body: JSON.stringify(newProvider),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'No se pudo crear el método de pago.', 'err');
        return;
      }
      onNotify(`Pasarela "${newProvider.displayName}" agregada.`);
      setNewProvider({
        displayName: '',
        code: '',
        providerType: 'custom',
        environment: 'TEST',
        merchantId: '',
        publicKeyHint: '',
        webhookUrl: '',
        instructions: '',
        isEnabled: true,
      });
      setShowNewProvider(false);
      await loadProviders();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error creando pasarela.', 'err');
    } finally {
      setCreatingProvider(false);
    }
  };

  const confirmOrderPayment = async (orderId: number) => {
    setConfirmingOrderId(orderId);
    try {
      const res = await authFetch(`/api/admin/orders/${orderId}/confirm-payment`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'No se pudo confirmar el pago.', 'err');
        return;
      }
      onNotify('Pago confirmado. Sonda de hardware habilitada para el cliente.');
      await loadOrders();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error confirmando pago.', 'err');
    } finally {
      setConfirmingOrderId(null);
    }
  };

  const publishedCount = segments.filter((s) => s.isPublicCatalog).length;
  const enabledProvidersCount = providers.filter((p) => p.isEnabled).length;
  const pendingOrdersCount = orders.filter((o) => o.paymentStatus === 'pending_payment').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Catálogo público y pasarelas de pago
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Define precios mensuales y anuales, habilita licencias abiertas con publicidad, configura Google Pay y gestiona las órdenes entrantes.
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
          {publishedCount} publicados · {enabledProvidersCount} pasarelas activas · {pendingOrdersCount} pagos pendientes
        </div>
      </div>

      {/* Standalone URL bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-700">Dirección independiente para usuarios que instalan aplicaciones</p>
          <p className="font-mono text-xs text-slate-500 truncate mt-0.5">
            {typeof window !== 'undefined' ? `${window.location.origin}/catalogo` : '/catalogo'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const url = `${window.location.origin}/catalogo`;
              void navigator.clipboard.writeText(url).then(() => {
                onNotify('Enlace del catálogo copiado.');
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copiar enlace</span>
          </button>
          <a
            href="/catalogo"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir página</span>
          </a>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab('pricing')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            tab === 'pricing'
              ? 'border-[#1e3a5f] text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Tag className="w-4 h-4" />
          <span>Precios y catálogo</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('payments')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            tab === 'payments'
              ? 'border-[#1e3a5f] text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Sistemas de pago</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            tab === 'orders'
              ? 'border-[#1e3a5f] text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Órdenes recibidas ({orders.length})</span>
        </button>
      </div>

      {/* TAB 1: PRICING & CATALOG */}
      {tab === 'pricing' && (
        <div className="space-y-4">
          {segments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-900">Aún no hay segmentos de código cargados</p>
              <p className="mt-1 text-xs text-slate-500">
                Crea segmentos en la sección «Segmentos de código» para publicarlos en el catálogo comercial y fijar sus tarifas.
              </p>
            </div>
          ) : (
            segments.map((seg) => {
              const d = drafts[seg.id] || buildSegmentDraft(seg);
              const updateDraft = (patch: Partial<SegmentDraft>) => {
                setDrafts((prev) => ({
                  ...prev,
                  [seg.id]: { ...d, ...patch },
                }));
              };

              return (
                <div
                  key={seg.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display text-base font-semibold text-slate-900">
                          {seg.name}
                        </h3>
                        <span className="text-xs text-slate-500">
                          {formatLanguageLabel(seg.language)} · v{seg.version}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {seg.description || 'Sin descripción técnica registrada.'}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={d.isPublicCatalog}
                          onChange={(e) => updateDraft({ isPublicCatalog: e.target.checked })}
                          className="rounded border-slate-300 text-[#1e3a5f] focus:ring-[#1e3a5f]"
                        />
                        <span>Visible en catálogo público</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void saveSegmentCatalog(seg.id)}
                        disabled={savingSegId === seg.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162c49] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingSegId === seg.id ? 'Guardando…' : 'Guardar'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Categoría clínica / comercial</label>
                      <input
                        type="text"
                        value={d.publicCategory}
                        onChange={(e) => updateDraft({ publicCategory: e.target.value })}
                        placeholder="Ej. Cuidados Críticos"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Sistema operativo objetivo</label>
                      <input
                        type="text"
                        value={d.targetOs}
                        onChange={(e) => updateDraft({ targetOs: e.target.value })}
                        placeholder="Windows / Linux / macOS"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">Plan mensual</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={d.priceMonthly}
                          onChange={(e) => updateDraft({ priceMonthly: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Moneda</label>
                        <input
                          type="text"
                          value={d.currency}
                          onChange={(e) => updateDraft({ currency: e.target.value.toUpperCase().slice(0, 6) })}
                          className="w-full rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-900 uppercase focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Plan anual</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={d.priceAnnual}
                        onChange={(e) => updateDraft({ priceAnnual: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[#1e3a5f] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
                    <div className="lg:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Resumen comercial para el catálogo</label>
                      <input
                        type="text"
                        value={d.shortPitch}
                        onChange={(e) => updateDraft({ shortPitch: e.target.value })}
                        placeholder="Describe brevemente el valor clínico o administrativo del módulo."
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                      />
                    </div>
                    <label className="inline-flex items-start gap-2.5 pt-4 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={d.allowFreeLicense}
                        onChange={(e) => updateDraft({ allowFreeLicense: e.target.checked })}
                        className="mt-0.5 rounded border-slate-300 text-[#1e3a5f] focus:ring-[#1e3a5f]"
                      />
                      <span>
                        <strong className="font-medium text-slate-900">Permitir licencia abierta (libre)</strong>
                        <span className="block text-slate-500">Las licencias gratuitas reciben tips publicitarios autorizados.</span>
                      </span>
                    </label>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: PAYMENT PROVIDERS */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-slate-600">
              Google Pay inicia en modo <strong className="font-medium text-slate-900">TEST</strong> para pruebas seguras hasta ingresar tu Merchant ID real y cambiar a <strong className="font-medium text-slate-900">PRODUCTION</strong>. No almacenes claves privadas en el navegador.
            </p>
            <button
              type="button"
              onClick={() => setShowNewProvider((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162c49] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar pasarela</span>
            </button>
          </div>

          {showNewProvider && (
            <form
              onSubmit={(e) => void handleCreateProvider(e)}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
            >
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Registrar nuevo sistema de pago
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nombre visible *</label>
                  <input
                    required
                    type="text"
                    value={newProvider.displayName}
                    onChange={(e) => setNewProvider((p) => ({ ...p, displayName: e.target.value }))}
                    placeholder="Ej. Mercado Pago / Zelle"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Código interno</label>
                  <input
                    type="text"
                    value={newProvider.code}
                    onChange={(e) => setNewProvider((p) => ({ ...p, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))}
                    placeholder="mercado_pago"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
                  <select
                    value={newProvider.providerType}
                    onChange={(e) => setNewProvider((p) => ({ ...p, providerType: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 bg-white focus:border-[#1e3a5f] focus:outline-none"
                  >
                    <option value="custom">Pasarela personalizada</option>
                    <option value="wallet">Billetera digital</option>
                    <option value="card">Tarjeta / Checkout</option>
                    <option value="transfer">Transferencia / Manual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Entorno</label>
                  <select
                    value={newProvider.environment}
                    onChange={(e) => setNewProvider((p) => ({ ...p, environment: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 bg-white focus:border-[#1e3a5f] focus:outline-none"
                  >
                    <option value="TEST">TEST (Pruebas)</option>
                    <option value="PRODUCTION">PRODUCTION</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Merchant ID / Cuenta</label>
                  <input
                    type="text"
                    value={newProvider.merchantId}
                    onChange={(e) => setNewProvider((p) => ({ ...p, merchantId: e.target.value }))}
                    placeholder="Identificador público"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Referencia clave pública / Secret env</label>
                  <input
                    type="text"
                    value={newProvider.publicKeyHint}
                    onChange={(e) => setNewProvider((p) => ({ ...p, publicKeyHint: e.target.value }))}
                    placeholder="Ej. ENV:MP_ACCESS_TOKEN"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">URL de webhook (https://)</label>
                  <input
                    type="url"
                    value={newProvider.webhookUrl}
                    onChange={(e) => setNewProvider((p) => ({ ...p, webhookUrl: e.target.value }))}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Instrucciones visibles al cliente</label>
                <input
                  type="text"
                  value={newProvider.instructions}
                  onChange={(e) => setNewProvider((p) => ({ ...p, instructions: e.target.value }))}
                  placeholder="Pasos de pago o datos bancarios de referencia."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewProvider(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingProvider}
                  className="rounded-lg bg-[#1e3a5f] px-4 py-2 text-xs font-medium text-white hover:bg-[#162c49] disabled:opacity-60"
                >
                  {creatingProvider ? 'Creando…' : 'Registrar pasarela'}
                </button>
              </div>
            </form>
          )}

          {loadingProviders ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Cargando sistemas de pago…
            </div>
          ) : (
            <div className="space-y-4">
              {providers.map((prov) => {
                if (prov.id === undefined) return null;
                const d = providerDrafts[prov.id] || prov;
                const updateP = (patch: Partial<PaymentProviderRow>) => {
                  setProviderDrafts((prev) => ({
                    ...prev,
                    [prov.id!]: { ...d, ...patch },
                  }));
                };

                return (
                  <div
                    key={prov.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display text-base font-semibold text-slate-900">
                            {d.displayName}
                          </h3>
                          <span className="font-mono text-xs text-slate-500">
                            {prov.code} · {prov.providerType}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={Boolean(d.isEnabled)}
                            onChange={(e) => updateP({ isEnabled: e.target.checked })}
                            className="rounded border-slate-300 text-[#1e3a5f] focus:ring-[#1e3a5f]"
                          />
                          <span>{d.isEnabled ? 'Habilitado' : 'Deshabilitado'}</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => void saveProvider(prov.id!)}
                          disabled={savingProviderId === prov.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162c49] disabled:opacity-60 whitespace-nowrap shrink-0"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingProviderId === prov.id ? 'Guardando…' : 'Guardar'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Nombre visible</label>
                        <input
                          type="text"
                          value={d.displayName}
                          onChange={(e) => updateP({ displayName: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Entorno</label>
                        <select
                          value={d.environment}
                          onChange={(e) => updateP({ environment: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 bg-white focus:border-[#1e3a5f] focus:outline-none"
                        >
                          <option value="TEST">TEST (Pruebas)</option>
                          <option value="PRODUCTION">PRODUCTION</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Merchant ID / Cuenta</label>
                        <input
                          type="text"
                          value={d.merchantId}
                          onChange={(e) => updateP({ merchantId: e.target.value })}
                          placeholder="Sin configurar"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Referencia clave / Env</label>
                        <input
                          type="text"
                          value={d.publicKeyHint ?? ''}
                          onChange={(e) => updateP({ publicKeyHint: e.target.value })}
                          placeholder="Solo referencia pública"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">URL de webhook (opcional)</label>
                        <input
                          type="url"
                          value={d.webhookUrl ?? ''}
                          onChange={(e) => updateP({ webhookUrl: e.target.value })}
                          placeholder="https://..."
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Instrucciones para el comprador</label>
                        <input
                          type="text"
                          value={d.instructions}
                          onChange={(e) => updateP({ instructions: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ORDERS */}
      {tab === 'orders' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3">Pedido</th>
                  <th className="px-4 py-3">Comprador / Clínica</th>
                  <th className="px-4 py-3">Módulo y plan</th>
                  <th className="px-4 py-3">Monto / Pago</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingOrders ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                      Cargando órdenes…
                    </td>
                  </tr>
                ) : orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                      Aún no se han recibido pedidos desde el catálogo público.
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="font-mono text-xs font-medium text-slate-900">{order.orderCode}</div>
                        <div className="text-xs text-slate-500 tabular-nums">{formatDateTime(order.createdAt)}</div>
                        <div className="text-xs text-slate-500">{order.targetOs}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-slate-900">{order.buyerName}</div>
                        <div className="text-xs text-slate-500">{order.buyerEmail}</div>
                        {(order.organization || order.medicalSpecialty) && (
                          <div className="text-xs text-slate-500">
                            {[order.organization, order.medicalSpecialty].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-slate-900">{order.segmentName || `Segmento #${order.segmentId}`}</div>
                        <div className="text-xs text-slate-500">{formatPlanLabel(order.planType)}</div>
                      </td>
                      <td className="px-4 py-3 align-top tabular-nums">
                        <div className="font-medium text-slate-900">
                          {order.amountCents === 0 ? 'Gratis' : formatMoney(order.amountCents, order.currency)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {order.paymentMethodCode} · {formatPaymentStatus(order.paymentStatus)}
                        </div>
                        {order.paymentReference && (
                          <div className="font-mono text-[11px] text-slate-400 truncate max-w-[180px]">
                            Ref: {order.paymentReference}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="text-xs font-medium text-slate-900">
                          {formatFulfillmentStatus(order.fulfillmentStatus)}
                        </div>
                        {order.machineCode && (
                          <div className="font-mono text-[11px] text-slate-500">{order.machineCode}</div>
                        )}
                        {order.buildCode && (
                          <div className="font-mono text-[11px] text-[#1e3a5f]">{order.buildCode}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {order.paymentStatus === 'pending_payment' && (
                            <button
                              type="button"
                              onClick={() => void confirmOrderPayment(order.id)}
                              disabled={confirmingOrderId === order.id}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#1e3a5f] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#162c49] disabled:opacity-60 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{confirmingOrderId === order.id ? 'Confirmando…' : 'Confirmar pago'}</span>
                            </button>
                          )}
                          {order.fulfillmentStatus === 'compiled_ready' && (
                            <a
                              href={`/api/public/orders/${encodeURIComponent(order.orderCode)}/download`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>ZIP</span>
                            </a>
                          )}
                          {order.paymentStatus !== 'pending_payment' && order.fulfillmentStatus !== 'compiled_ready' && (
                            <a
                              href={`/api/public/orders/${encodeURIComponent(order.orderCode)}/probe`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Sonda</span>
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
