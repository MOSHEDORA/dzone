import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  MapPin,
  ShoppingBag,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatINR } from '../lib/format';
import { fetchGeoBroadcasts, respondToGeoBroadcast } from '../lib/geoDispatchClient';
import { playServiceAlertChime } from '../lib/serviceEngine';
import type { GeoVendorBroadcast } from '../types';

interface VendorRapidoAlertOverlayProps {
  enabled: boolean;
  vendorUid: string | null;
  soundEnabled: boolean;
  onNotify: (msg: string) => void;
  onAccepted?: (broadcast: GeoVendorBroadcast) => void;
}

export function VendorRapidoAlertOverlay({
  enabled,
  vendorUid,
  soundEnabled,
  onNotify,
  onAccepted,
}: VendorRapidoAlertOverlayProps) {
  const [pendingBroadcasts, setPendingBroadcasts] = useState<GeoVendorBroadcast[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const chimedIdsRef = useRef<Set<string>>(new Set());

  const loadPending = useCallback(async () => {
    if (!enabled || !vendorUid) {
      setPendingBroadcasts([]);
      return;
    }
    try {
      const list = await fetchGeoBroadcasts('vendor');
      const livePending = list.filter((b) => {
        if (b.status !== 'searching') return false;
        const myPing = b.pings.find((p) => p.vendorId === vendorUid);
        return myPing?.status === 'pending';
      });
      setPendingBroadcasts(livePending);

      let hasUnseen = false;
      for (const b of livePending) {
        if (!chimedIdsRef.current.has(b.broadcastId)) {
          chimedIdsRef.current.add(b.broadcastId);
          hasUnseen = true;
        }
      }
      if (hasUnseen && soundEnabled) {
        playServiceAlertChime();
      }
    } catch {
      // Non-blocking background poll
    }
  }, [enabled, vendorUid, soundEnabled]);

  useEffect(() => {
    if (!enabled || !vendorUid) {
      setPendingBroadcasts([]);
      return;
    }
    void loadPending();
    const timer = window.setInterval(() => {
      void loadPending();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [enabled, vendorUid, loadPending]);

  const activeAlert = pendingBroadcasts.find((b) => !dismissedIds[b.broadcastId]) || null;

  useEffect(() => {
    if (!activeAlert) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [activeAlert]);

  const handleRespond = async (broadcast: GeoVendorBroadcast, action: 'accept' | 'decline') => {
    setBusyId(broadcast.broadcastId);
    try {
      const updated = await respondToGeoBroadcast(
        broadcast.broadcastId,
        action,
        action === 'decline' ? 'Passed from instant vendor popup' : undefined
      );
      setPendingBroadcasts((prev) => prev.filter((item) => item.broadcastId !== broadcast.broadcastId));
      if (action === 'accept') {
        onNotify(`Order accepted first! ${updated.referenceNumber} is now assigned to you.`);
        onAccepted?.(updated);
      } else {
        onNotify('Passed. Passing alert to the next nearby partner.');
      }
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'This order was already accepted by another partner.'
      );
      setPendingBroadcasts((prev) => prev.filter((item) => item.broadcastId !== broadcast.broadcastId));
    } finally {
      setBusyId(null);
    }
  };

  if (!enabled || !vendorUid || !activeAlert) return null;

  const myPing = activeAlert.pings.find((p) => p.vendorId === vendorUid);
  const secondsLeft = activeAlert.nextEscalateAt
    ? Math.max(0, Math.ceil((Date.parse(activeAlert.nextEscalateAt) - nowMs) / 1000))
    : activeAlert.ringTimeoutSeconds;
  const totalSec = Math.max(15, activeAlert.ringTimeoutSeconds || 45);
  const progressPct = Math.max(0, Math.min(100, Math.round((secondsLeft / totalSec) * 100)));
  const isKirana = /(kirana|grocer|essential|mart|pantry)/i.test(
    `${activeAlert.category} ${activeAlert.title}`
  );

  return (
    <AnimatePresence>
      <motion.div
        key={activeAlert.broadcastId}
        initial={{ opacity: 0, y: -24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -20, scale: 0.98 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="fixed top-16 md:top-20 right-4 left-4 sm:left-auto sm:w-[420px] z-50 bg-[#171514] text-white border border-[#9E1B32] shadow-2xl overflow-hidden"
        role="alertdialog"
        aria-label="Incoming first-come order alert"
      >
        {/* Top Countdown Bar */}
        <div className="h-1 bg-white/10 w-full">
          <div
            className="h-full bg-[#9E1B32] transition-all duration-1000"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 bg-[#9E1B32] text-white flex items-center justify-center shrink-0 mt-0.5">
                {activeAlert.broadcastType === 'service' ? (
                  <Wrench className="w-4 h-4" />
                ) : (
                  <ShoppingBag className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#F4B8C2] flex items-center gap-1.5">
                  <BellRing className="w-3 h-3 shrink-0" />
                  <span>
                    {activeAlert.broadcastType === 'service'
                      ? 'Incoming Service Order'
                      : isKirana
                        ? 'Incoming Kirana Order'
                        : 'Incoming Nearby Order'}{' '}
                    · First to Accept Gets It
                  </span>
                </p>
                <h4 className="text-sm font-semibold text-white mt-0.5 truncate">
                  {activeAlert.title}
                </h4>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setDismissedIds((prev) => ({ ...prev, [activeAlert.broadcastId]: true }))
              }
              aria-label="Minimize alert"
              className="text-white/55 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-white/5 border border-white/10 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-white/80">{activeAlert.referenceNumber}</span>
              <span className="font-mono font-semibold tabular-nums text-white">
                {activeAlert.amount > 0 ? formatINR(activeAlert.amount) : 'List Quote'} ·{' '}
                {activeAlert.paymentMethod}
              </span>
            </div>
            {activeAlert.itemSummary && (
              <p className="text-[11px] text-white/75 line-clamp-2">{activeAlert.itemSummary}</p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-white/75">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#F4B8C2]" />
                {myPing ? `${myPing.distanceKm.toFixed(1)} km away` : 'Nearby'} ·{' '}
                {activeAlert.buyerCity || 'Local Area'}
                {activeAlert.buyerPostalCode ? ` (${activeAlert.buyerPostalCode})` : ''}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F4B8C2]">
                <Clock className="w-3 h-3" />
                {secondsLeft}s left
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={busyId === activeAlert.broadcastId}
              onClick={() => void handleRespond(activeAlert, 'accept')}
              className="flex-1 min-h-[40px] bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{busyId === activeAlert.broadcastId ? 'Accepting...' : 'Accept Order Now'}</span>
            </button>
            <button
              type="button"
              disabled={busyId === activeAlert.broadcastId}
              onClick={() => void handleRespond(activeAlert, 'decline')}
              className="min-h-[40px] px-4 bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <XCircle className="w-4 h-4" />
              <span>Pass</span>
            </button>
          </div>

          {pendingBroadcasts.length > 1 && (
            <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-white/55 text-right">
              +{pendingBroadcasts.length - 1} more nearby order alert(s) waiting
            </p>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
