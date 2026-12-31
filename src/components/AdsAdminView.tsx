import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, PauseCircle, XCircle, Megaphone } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatAdFormatLabel,
  formatDateTime,
  formatMoney,
  type AdCampaignRow,
} from '../types.ts';

interface AdsAdminViewProps {
  onNotify: (message: string, type?: 'ok' | 'err') => void;
}

type AdFilter = 'all' | 'pending_review' | 'approved' | 'other';

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

function formatApprovalLabel(status: string): string {
  switch (status) {
    case 'approved':
      return 'Aprobada y activa';
    case 'paused':
      return 'Pausada';
    case 'rejected':
      return 'Rechazada';
    default:
      return 'Pendiente de revisión';
  }
}

export function AdsAdminView({ onNotify }: AdsAdminViewProps) {
  const [ads, setAds] = useState<AdCampaignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<AdFilter>('all');
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const loadAds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/ads');
      if (!res.ok) return;
      const data = await res.json();
      setAds(data.ads ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error cargando campañas publicitarias.', 'err');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAds();
  }, [loadAds]);

  const updateStatus = async (
    id: number,
    approvalStatus: 'approved' | 'paused' | 'rejected' | 'pending_review',
    markPaid = false,
  ) => {
    setUpdatingId(id);
    try {
      const res = await authFetch(`/api/admin/ads/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          approvalStatus,
          ...(markPaid ? { paymentStatus: 'paid' } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'No se pudo actualizar la campaña.', 'err');
        return;
      }
      onNotify(
        approvalStatus === 'approved'
          ? 'Campaña aprobada. Ahora se distribuirá únicamente en licencias gratuitas.'
          : 'Estado de campaña actualizado.',
      );
      await loadAds();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error actualizando campaña.', 'err');
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = ads.filter((ad) => {
    if (filter === 'pending_review') return ad.approvalStatus === 'pending_review';
    if (filter === 'approved') return ad.approvalStatus === 'approved';
    if (filter === 'other') return ad.approvalStatus === 'paused' || ad.approvalStatus === 'rejected';
    return true;
  });

  const pendingCount = ads.filter((a) => a.approvalStatus === 'pending_review').length;
  const approvedCount = ads.filter((a) => a.approvalStatus === 'approved').length;
  const totalImpressions = ads.reduce((sum, a) => sum + (a.impressionsCount || 0), 0);
  const totalClicks = ads.reduce((sum, a) => sum + (a.clicksCount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Autorización de publicidad y tips clínicos
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Revisa y autoriza las campañas enviadas por patrocinadores. Los anuncios aprobados se envían exclusivamente a licencias gratuitas (abiertas).
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
          {pendingCount} pendientes · {approvedCount} activas · {totalImpressions} impresiones · {totalClicks} clics
        </div>
      </div>

      {/* Standalone URL bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-700">Dirección independiente para anunciantes y patrocinadores</p>
          <p className="font-mono text-xs text-slate-500 truncate mt-0.5">
            {typeof window !== 'undefined' ? `${window.location.origin}/publicidad` : '/publicidad'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const url = `${window.location.origin}/publicidad`;
              void navigator.clipboard.writeText(url).then(() => {
                onNotify('Enlace de publicidad copiado.');
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copiar enlace</span>
          </button>
          <a
            href="/publicidad"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir página</span>
          </a>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto">
        {(
          [
            { key: 'all', label: `Todas (${ads.length})` },
            { key: 'pending_review', label: `Pendientes (${pendingCount})` },
            { key: 'approved', label: `Aprobadas (${approvedCount})` },
            { key: 'other', label: 'Pausadas / Rechazadas' },
          ] as Array<{ key: AdFilter; label: string }>
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              filter === t.key
                ? 'border-[#1e3a5f] text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Cargando campañas publicitarias…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Megaphone className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-900">No hay campañas en esta vista</p>
          <p className="text-xs text-slate-500">
            Cuando los patrocinadores contraten un espacio en la página pública de comunidad, aparecerán aquí para tu aprobación.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((ad) => {
            const safeMedia = isSafeHttpUrl(ad.mediaUrl);
            const safeClick = isSafeHttpUrl(ad.clickUrl);
            const busy = updatingId === ad.id;

            return (
              <div
                key={ad.id}
                className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                        <span className="font-mono text-slate-700">{ad.campaignCode}</span>
                        <span>·</span>
                        <span>{formatAdFormatLabel(ad.mediaFormat)}</span>
                        <span>·</span>
                        <span
                          className={
                            ad.approvalStatus === 'approved'
                              ? 'text-[#1e3a5f] font-medium'
                              : ad.approvalStatus === 'pending_review'
                                ? 'text-[#9a6324] font-medium'
                                : 'text-slate-500'
                          }
                        >
                          {formatApprovalLabel(ad.approvalStatus)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 mt-1">
                        {ad.title}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {ad.sponsorName} · {ad.sponsorEmail}
                        {ad.sponsorPhone ? ` · ${ad.sponsorPhone}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-medium text-sm text-slate-900">
                        {formatMoney(ad.budgetCents, ad.currency)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {ad.durationDays} días · {ad.paymentStatus === 'paid' ? 'Pagado' : 'Pago pendiente'}
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {ad.bodyText}
                  </p>

                  {ad.mediaFormat === 'image' && safeMedia && (
                    <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                      <img
                        src={ad.mediaUrl}
                        alt={ad.title}
                        className="w-full max-h-52 object-cover"
                        loading="lazy"
                      />
                    </div>
                  )}

                  {ad.mediaFormat === 'video' && safeMedia && (
                    <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-900">
                      <video
                        src={ad.mediaUrl}
                        controls
                        preload="metadata"
                        className="w-full max-h-52"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 pt-1">
                    <div>
                      <span className="text-slate-400">Profesiones objetivo: </span>
                      <span className="text-slate-800">{ad.targetProfessions || 'Todas'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Especialidades: </span>
                      <span className="text-slate-800">{ad.targetSpecialties || 'Todas'}</span>
                    </div>
                    <div className="tabular-nums">
                      <span className="text-slate-400">Rendimiento: </span>
                      <span className="text-slate-800">
                        {ad.impressionsCount} impresiones · {ad.clicksCount} clics
                      </span>
                    </div>
                    <div className="tabular-nums">
                      <span className="text-slate-400">Recibido: </span>
                      <span className="text-slate-800">{formatDateTime(ad.createdAt)}</span>
                    </div>
                  </div>

                  {safeClick && (
                    <div>
                      <a
                        href={ad.clickUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1e3a5f] hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir enlace destino</span>
                      </a>
                    </div>
                  )}

                  {ad.paymentReference && (
                    <div className="text-[11px] font-mono text-slate-400">
                      Pasarela: {ad.paymentMethodCode} · Ref: {ad.paymentReference}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 flex-wrap">
                  {ad.approvalStatus !== 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void updateStatus(ad.id, 'approved', ad.paymentStatus !== 'paid')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#162c49] disabled:opacity-60 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{ad.paymentStatus !== 'paid' ? 'Confirmar pago y aprobar' : 'Aprobar y enviar'}</span>
                    </button>
                  )}
                  {ad.approvalStatus === 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void updateStatus(ad.id, 'paused')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                      <span>Pausar</span>
                    </button>
                  )}
                  {ad.approvalStatus !== 'rejected' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void updateStatus(ad.id, 'rejected')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rechazar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
