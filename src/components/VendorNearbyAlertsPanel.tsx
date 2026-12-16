import {
  BellRing,
  Check,
  Clock,
  Crosshair,
  MapPin,
  RefreshCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { formatINR } from '../lib/format';
import {
  detectBrowserGps,
  fetchGeoBroadcasts,
  fetchMyVendorLocation,
  geocodeLocationInput,
  respondToGeoBroadcast,
  upsertVendorLocation,
} from '../lib/geoDispatchClient';
import type {
  GeoVendorBroadcast,
  GeoVendorType,
  VendorLocationProfile,
} from '../types';

interface VendorNearbyAlertsPanelProps {
  vendorId: string;
  vendorType: GeoVendorType;
  businessName: string;
  ownerName?: string;
  categories: string[];
  defaultCity: string;
  defaultAreaName?: string;
  defaultPostalCode?: string;
  defaultLat?: number;
  defaultLng?: number;
  defaultHasCoords?: boolean;
  defaultRadiusKm?: number;
  defaultIsOnline?: boolean;
  kycVerifiedOrSubmitted: boolean;
  onLocationSaved?: (saved: VendorLocationProfile) => Promise<void> | void;
  onAccepted?: (broadcast: GeoVendorBroadcast) => Promise<void> | void;
  onNotify: (msg: string) => void;
}

export function VendorNearbyAlertsPanel({
  vendorId,
  vendorType,
  businessName,
  ownerName = '',
  categories,
  defaultCity,
  defaultAreaName = '',
  defaultPostalCode = '',
  defaultLat = 0,
  defaultLng = 0,
  defaultHasCoords = false,
  defaultRadiusKm = 15,
  defaultIsOnline = true,
  kycVerifiedOrSubmitted,
  onLocationSaved,
  onAccepted,
  onNotify,
}: VendorNearbyAlertsPanelProps) {
  const [location, setLocation] = useState<VendorLocationProfile | null>(null);
  const [city, setCity] = useState(defaultCity);
  const [areaName, setAreaName] = useState(defaultAreaName);
  const [postalCode, setPostalCode] = useState(defaultPostalCode);
  const [baseRadiusKm, setBaseRadiusKm] = useState(defaultRadiusKm);
  const [isOnline, setIsOnline] = useState(defaultIsOnline);
  const [lat, setLat] = useState(defaultLat);
  const [lng, setLng] = useState(defaultLng);
  const [hasCoords, setHasCoords] = useState(defaultHasCoords);
  const [savingLoc, setSavingLoc] = useState(false);
  const [lockingGps, setLockingGps] = useState(false);

  const [broadcasts, setBroadcasts] = useState<GeoVendorBroadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const broadcastType = vendorType === 'service_provider' ? 'service' : 'order';

  const loadAlerts = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await fetchGeoBroadcasts('vendor', broadcastType);
        setBroadcasts(list);
      } catch {
        // Ignore transient poll errors
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [broadcastType]
  );

  // Sync vendor location on mount & hydrate saved coordinates
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const existing = await fetchMyVendorLocation(vendorType);
        if (!active) return;
        if (existing) {
          setLocation(existing);
          setCity(existing.city || defaultCity);
          setPostalCode(existing.postalCode || defaultPostalCode);
          setBaseRadiusKm(existing.baseRadiusKm || defaultRadiusKm);
          setIsOnline(existing.isOnline);
          setLat(existing.lat);
          setLng(existing.lng);
          setHasCoords(existing.hasCoords);
        } else if (businessName && defaultCity) {
          const created = await upsertVendorLocation({
            vendorType,
            businessName,
            ownerName,
            categories,
            city: defaultCity,
            areaName: defaultAreaName,
            postalCode: defaultPostalCode,
            lat: defaultLat,
            lng: defaultLng,
            hasCoords: defaultHasCoords,
            baseRadiusKm: defaultRadiusKm,
            isOnline: defaultIsOnline,
          });
          if (active) setLocation(created);
        }
      } catch {
        // Non-blocking
      }
    })();
    return () => {
      active = false;
    };
  }, [
    vendorType,
    businessName,
    ownerName,
    defaultCity,
    defaultAreaName,
    defaultPostalCode,
    defaultLat,
    defaultLng,
    defaultHasCoords,
    defaultRadiusKm,
    defaultIsOnline,
    categories,
  ]);

  useEffect(() => {
    void loadAlerts(false);
    const poll = window.setInterval(() => {
      void loadAlerts(true);
    }, 6000);
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [loadAlerts]);

  const clearStaleCoords = () => {
    if (hasCoords) {
      setHasCoords(false);
      setLat(0);
      setLng(0);
    }
  };

  const handlePinTypedCity = async () => {
    if (!city.trim() && !areaName.trim() && !postalCode.trim()) {
      onNotify('Enter your shop City, Area, or PIN code first (e.g. Rajahmundry, 533101).');
      return;
    }
    setLockingGps(true);
    try {
      const geo = await geocodeLocationInput({
        city: city.trim(),
        areaName: areaName.trim(),
        postalCode: postalCode.trim(),
      });
      if (geo && (Math.abs(geo.lat) > 0.001 || Math.abs(geo.lng) > 0.001)) {
        setLat(geo.lat);
        setLng(geo.lng);
        setHasCoords(true);
        if (!city.trim() && geo.city) setCity(geo.city);
        if (!areaName.trim() && geo.areaName) setAreaName(geo.areaName);
        if (!postalCode.trim() && geo.postalCode) setPostalCode(geo.postalCode);
        onNotify(
          `Pinned ${[areaName.trim() || geo.areaName, city.trim() || geo.city, postalCode.trim() || geo.postalCode]
            .filter(Boolean)
            .join(', ')} (${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)}). Click Save to apply.`
        );
      } else {
        onNotify('Click Save to apply your entered City, Area & PIN.');
      }
    } catch {
      onNotify('Click Save to apply your entered City, Area & PIN.');
    } finally {
      setLockingGps(false);
    }
  };

  const handleLockGps = async () => {
    setLockingGps(true);
    try {
      const loc = await detectBrowserGps({
        city,
        postalCode,
        areaName,
      });
      setLat(loc.lat);
      setLng(loc.lng);
      setHasCoords(true);
      if (loc.city) setCity(loc.city);
      if (loc.areaName) setAreaName(loc.areaName);
      if (loc.postalCode) setPostalCode(loc.postalCode);
      onNotify(`${loc.message} Save location to apply.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to lock location.');
    } finally {
      setLockingGps(false);
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLoc(true);
    try {
      const saved = await upsertVendorLocation({
        vendorType,
        businessName,
        ownerName,
        categories,
        city: city.trim() || defaultCity || 'Hyderabad',
        areaName: areaName.trim() || defaultAreaName,
        postalCode: postalCode.trim(),
        lat,
        lng,
        hasCoords,
        baseRadiusKm,
        isOnline,
      });
      setLocation(saved);
      setLat(saved.lat);
      setLng(saved.lng);
      setHasCoords(saved.hasCoords);
      if (saved.areaName && !areaName.trim()) setAreaName(saved.areaName);
      if (onLocationSaved) {
        await onLocationSaved(saved);
      }
      onNotify(
        `Location updated (${saved.city || 'India'}${saved.postalCode ? ` · PIN ${saved.postalCode}` : ''}${
          saved.hasCoords ? ` · ${saved.lat.toFixed(4)}, ${saved.lng.toFixed(4)}` : ''
        }). Customers nearby can now find you on the live map.`
      );
      void loadAlerts(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save vendor location.');
    } finally {
      setSavingLoc(false);
    }
  };

  const handleRespond = async (broadcast: GeoVendorBroadcast, action: 'accept' | 'decline') => {
    if (action === 'accept' && !kycVerifiedOrSubmitted) {
      onNotify('Please submit your Government Proof (KYC) first before accepting nearby dispatches.');
      return;
    }
    setRespondingId(broadcast.broadcastId);
    try {
      const updated = await respondToGeoBroadcast(
        broadcast.broadcastId,
        action,
        action === 'decline' ? 'Currently unavailable — escalating to next nearest vendor' : undefined
      );
      setBroadcasts((prev) =>
        prev.map((b) => (b.broadcastId === updated.broadcastId ? updated : b))
      );
      if (action === 'accept') {
        if (onAccepted) {
          await onAccepted(updated);
        }
        onNotify(`Accepted ${updated.referenceNumber}! Customer delivery details unlocked.`);
      } else {
        onNotify(
          `Declined ${updated.referenceNumber}. Request automatically escalated to the next nearest vendor.`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to respond to nearby alert.');
    } finally {
      setRespondingId(null);
    }
  };

  const pendingBroadcasts = broadcasts.filter((b) => {
    const myPing = b.pings.find((p) => p.vendorId === vendorId);
    return b.status === 'searching' && myPing?.status === 'pending';
  });

  const acceptedBroadcasts = broadcasts.filter((b) => b.acceptedByVendorId === vendorId);

  return (
    <div className="space-y-5">
      {/* Location & Radius Configuration Bar */}
      <form
        onSubmit={handleSaveLocation}
        className="bg-white border border-[#E7E3DC] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
              Location-Based Proximity Dispatch
            </p>
            <h3 className="text-base font-semibold text-[#171514]">
              {vendorType === 'seller'
                ? 'Store Location & Nearby Order Radar'
                : 'Live Expanding-Radius Service Radar'}
            </h3>
            <p className="text-xs text-[#6A625A] mt-0.5">
              Closest online vendors are notified first (5 km → 15 km → 40 km → 100 km → Extended).
              If no one responds or everyone declines, requests automatically go further.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#171514] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={isOnline}
              onChange={(e) => setIsOnline(e.target.checked)}
              className="w-4 h-4 accent-[#9E1B32]"
            />
            <span>{isOnline ? 'Online for Nearby Pings' : 'Paused (Offline)'}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#4A453F] mb-1">Shop City *</label>
            <input
              type="text"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                clearStaleCoords();
              }}
              placeholder="e.g. Rajahmundry, Kakinada"
              className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A453F] mb-1">
              Area / Locality
            </label>
            <input
              type="text"
              value={areaName}
              onChange={(e) => {
                setAreaName(e.target.value);
                clearStaleCoords();
              }}
              placeholder="e.g. Danavaipeta, Main Road"
              className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A453F] mb-1">PIN Code</label>
            <input
              type="text"
              value={postalCode}
              onChange={(e) => {
                setPostalCode(e.target.value);
                clearStaleCoords();
              }}
              placeholder="e.g. 533101"
              className="w-full min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A453F] mb-1">
              Preferred Radius (km)
            </label>
            <input
              type="number"
              min={2}
              max={200}
              value={baseRadiusKm}
              onChange={(e) => setBaseRadiusKm(Number(e.target.value) || 15)}
              className="w-full min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
            />
          </div>
          <div className="flex items-end gap-1.5">
            <button
              type="button"
              disabled={lockingGps || (!city.trim() && !areaName.trim() && !postalCode.trim())}
              onClick={() => void handlePinTypedCity()}
              title="Pin the City / Area / PIN you typed (works from any city)"
              className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1 px-2.5 bg-white border border-[#171514] hover:bg-[#171514] hover:text-white text-xs font-medium text-[#171514] disabled:opacity-50 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Pin City</span>
            </button>
            <button
              type="button"
              disabled={lockingGps}
              onClick={() => void handleLockGps()}
              title="Use current device GPS"
              className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2.5 bg-[#FAF9F7] border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-[#9E1B32]" />
              <span>GPS</span>
            </button>
            <button
              type="submit"
              disabled={savingLoc}
              className="min-h-[40px] px-3.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {savingLoc ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>

        {location && (
          <p className="text-[11px] font-mono text-[#6A625A]">
            Registered coordinates: {location.lat.toFixed(4)}, {location.lng.toFixed(4)} (
            {location.coordsSource === 'gps'
              ? 'Exact GPS'
              : location.coordsSource === 'google_maps'
                ? 'Google Maps Geocode'
                : 'City/PIN Geocode'}
            )
          </p>
        )}
      </form>

      {/* Live Incoming Pending Pings */}
      <div className="bg-white border border-[#E7E3DC] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-[#9E1B32]" />
            <h4 className="text-sm font-semibold text-[#171514]">
              Incoming Nearby {broadcastType === 'order' ? 'Order' : 'Service'} Pings (
              <span className="font-mono tabular-nums">{pendingBroadcasts.length}</span>)
            </h4>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAlerts(false)}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {pendingBroadcasts.length === 0 ? (
          <p className="text-xs text-[#6A625A] py-4 text-center">
            No pending nearby {broadcastType === 'order' ? 'order' : 'service'} alerts right now.
            Stay online with your location saved to receive immediate pings when nearby customers
            place orders.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingBroadcasts.map((b) => {
              const myPing = b.pings.find((p) => p.vendorId === vendorId);
              const secsLeft = b.nextEscalateAt
                ? Math.max(0, Math.ceil((Date.parse(b.nextEscalateAt) - nowMs) / 1000))
                : null;
              return (
                <div
                  key={b.broadcastId}
                  className="p-4 border border-[#9E1B32]/40 bg-[#FAF9F7] space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                        <span className="font-semibold text-[#9E1B32]">{b.referenceNumber}</span>
                        <span className="text-[#DCD5CA]">|</span>
                        <span className="text-[#171514] font-semibold">
                          {myPing ? `${myPing.distanceKm.toFixed(1)} km away` : 'Nearby'}
                        </span>
                        <span className="text-[#DCD5CA]">|</span>
                        <span className="text-[#6A625A]">
                          Ring {(myPing?.ringIndex ?? b.currentRingIndex) + 1} (
                          {b.currentRadiusKm >= 5000 ? 'Extended' : `${b.currentRadiusKm} km`})
                        </span>
                      </div>
                      <h5 className="text-sm font-semibold text-[#171514] mt-1">{b.title}</h5>
                      <p className="text-xs text-[#57524C] mt-0.5">
                        {b.itemSummary || b.category} ·{' '}
                        <span className="font-mono font-semibold text-[#171514]">
                          {formatINR(b.amount)}
                        </span>{' '}
                        ({b.paymentMethod})
                      </p>
                      <p className="text-[11px] text-[#6A625A] flex items-center gap-1 mt-1">
                        <MapPin className="w-3 h-3" />
                        <span>
                          {b.buyerAddress} · Full address &amp; phone unlock after acceptance
                        </span>
                      </p>
                    </div>

                    {secsLeft !== null && (
                      <div className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-amber-800 bg-white border border-[#E7E3DC] px-2.5 py-1 shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Escalates further in {secsLeft}s</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E7E3DC]">
                    <button
                      type="button"
                      disabled={respondingId === b.broadcastId}
                      onClick={() => void handleRespond(b, 'decline')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-4 bg-white border border-[#DCD5CA] hover:border-[#9E1B32] text-xs font-medium text-[#57524C] hover:text-[#9E1B32] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Decline (Pass Further)</span>
                    </button>
                    <button
                      type="button"
                      disabled={respondingId === b.broadcastId}
                      onClick={() => void handleRespond(b, 'accept')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-5 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {respondingId === b.broadcastId
                          ? 'Confirming...'
                          : broadcastType === 'order'
                            ? 'Accept Nearby Order'
                            : 'Accept Nearby Job'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {acceptedBroadcasts.length > 0 && (
          <div className="pt-4 border-t border-[#EFECE6] space-y-2.5">
            <h5 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#6A625A]">
              Recently Accepted Nearby Dispatches ({acceptedBroadcasts.length})
            </h5>
            {acceptedBroadcasts.slice(0, 5).map((b) => (
              <div
                key={b.broadcastId}
                className="p-3 bg-emerald-50/60 border border-emerald-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="font-semibold text-[#171514]">
                    {b.referenceNumber} · {b.title}
                  </p>
                  <p className="text-[#4A453F] mt-0.5">
                    Customer: {b.buyerName} · {b.buyerPhone} · {b.buyerAddress}, {b.buyerCity}{' '}
                    {b.buyerPostalCode}
                  </p>
                </div>
                <span className="font-mono text-emerald-700 font-semibold shrink-0">
                  {b.acceptedDistanceKm !== null ? `${b.acceptedDistanceKm.toFixed(1)} km` : 'Accepted'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
