import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Crosshair,
  MapPin,
  Navigation,
  Radio,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { appConfig } from '../config/appConfig';
import type { ServiceCategory, ServiceProviderProfile } from '../types';

export interface MapSupplierEntry {
  provider: ServiceProviderProfile;
  distanceKm: number; // -1 if unknown
  matchReason: 'GPS Nearby' | 'Same PIN Zone' | 'Same City' | 'Active Online';
  isNearbyMatch: boolean;
  offeringCount: number;
  startingPrice: number | null;
}

interface ServiceProvidersRapidoMapProps {
  buyerLat: number;
  buyerLng: number;
  buyerHasCoords: boolean;
  buyerLabel: string;
  activeCategory: 'All' | ServiceCategory;
  suppliers: MapSupplierEntry[];
  onBookProvider: (entry: MapSupplierEntry) => void;
  onRefreshGps: () => void;
  locatingGps: boolean;
}

const DEFAULT_INDIA_CENTER = appConfig.maps.defaultCenter;

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Computes camera bounds safely using only primitive dependencies to avoid loop issues.
 */
function RapidoCameraController({
  boundsKey,
  focusKey,
  focusLat,
  focusLng,
  points,
}: {
  boundsKey: string;
  focusKey: string;
  focusLat: number;
  focusLng: number;
  points: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();
  const pointsRef = useRef(points);
  pointsRef.current = points;

  useEffect(() => {
    if (!map || !boundsKey) return;
    const pts = pointsRef.current;
    if (pts.length === 0) return;

    if (pts.length === 1) {
      map.panTo(pts[0]);
      map.setZoom(13);
      return;
    }

    let north = -90;
    let south = 90;
    let east = -180;
    let west = 180;
    for (const pt of pts) {
      if (pt.lat > north) north = pt.lat;
      if (pt.lat < south) south = pt.lat;
      if (pt.lng > east) east = pt.lng;
      if (pt.lng < west) west = pt.lng;
    }
    map.fitBounds({ north, south, east, west }, 56);
  }, [map, boundsKey]);

  useEffect(() => {
    if (!map || !focusKey || !isValidCoord(focusLat, focusLng)) return;
    map.panTo({ lat: focusLat, lng: focusLng });
    const currentZoom = map.getZoom() ?? 12;
    if (currentZoom < 13) {
      map.setZoom(14);
    }
  }, [map, focusKey, focusLat, focusLng]);

  return null;
}

function SupplierMarkerWithInfoWindow({
  entry,
  selected,
  onSelect,
  onClose,
  onBook,
}: {
  entry: MapSupplierEntry;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onBook: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const { provider, distanceKm, matchReason, isNearbyMatch } = entry;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: provider.lat, lng: provider.lng }}
        onClick={onSelect}
        zIndex={selected ? 40 : isNearbyMatch ? 25 : 15}
        title={`${provider.businessName} (${provider.areaName || provider.city} · ${provider.postalCode})`}
      >
        <div
          className={`group flex flex-col items-center cursor-pointer transition-transform ${
            selected ? 'scale-110' : 'hover:scale-105'
          }`}
        >
          <div
            className={`px-2.5 py-1 border shadow-md flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold ${
              selected
                ? 'bg-[#9E1B32] text-white border-[#7D1427]'
                : isNearbyMatch
                  ? 'bg-[#171514] text-white border-emerald-400'
                  : 'bg-white text-[#171514] border-[#171514]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isNearbyMatch ? 'bg-emerald-400 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <Wrench className="w-3 h-3 shrink-0" />
            <span className="max-w-[120px] truncate">{provider.businessName}</span>
            {distanceKm >= 0 && (
              <span className="font-mono text-[10px] opacity-85 tabular-nums">
                · {distanceKm.toFixed(1)} km
              </span>
            )}
          </div>
          <div
            className={`w-2.5 h-2.5 rotate-45 -mt-1.5 border-r border-b ${
              selected
                ? 'bg-[#9E1B32] border-[#7D1427]'
                : isNearbyMatch
                  ? 'bg-[#171514] border-emerald-400'
                  : 'bg-white border-[#171514]'
            }`}
          />
        </div>
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={290} onCloseClick={onClose}>
          <div className="p-1 text-[#171514] space-y-2 min-w-[220px]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-700">
                  Online · {matchReason}
                </p>
                <h4 className="text-sm font-semibold text-[#171514] leading-snug mt-0.5">
                  {provider.businessName}
                </h4>
                <p className="text-[11px] text-[#57524C]">Specialist: {provider.ownerName}</p>
              </div>
              {distanceKm >= 0 && (
                <span className="text-[11px] font-mono font-semibold text-[#9E1B32] bg-[#FAF9F7] border border-[#E7E3DC] px-1.5 py-0.5 shrink-0 tabular-nums">
                  {distanceKm.toFixed(1)} km
                </span>
              )}
            </div>

            <div className="text-[11px] text-[#4A453F] space-y-0.5 border-t border-[#EFECE6] pt-1.5">
              <p className="flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#9E1B32] shrink-0" />
                <span>
                  {[provider.areaName, provider.city].filter(Boolean).join(', ')} · PIN{' '}
                  <strong className="font-mono">{provider.postalCode}</strong>
                </span>
              </p>
              <p className="text-[10px] text-[#6A625A]">
                Covers: {provider.categories.slice(0, 3).join(', ')}
                {provider.categories.length > 3 ? ` +${provider.categories.length - 3}` : ''}
              </p>
              <p className="text-[10px] font-mono text-[#6A625A] tabular-nums">
                Radius: {provider.radiusKm} km · Coords: {provider.lat.toFixed(4)},{' '}
                {provider.lng.toFixed(4)}
              </p>
            </div>

            <button
              type="button"
              onClick={onBook}
              className="w-full py-2 px-3 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Request / Book Specialist Now
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function ServiceProvidersRapidoMap({
  buyerLat,
  buyerLng,
  buyerHasCoords,
  buyerLabel,
  activeCategory,
  suppliers,
  onBookProvider,
  onRefreshGps,
  locatingGps,
}: ServiceProvidersRapidoMapProps) {
  const mapsApiKey = appConfig.maps.apiKey;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAllOnline, setShowAllOnline] = useState(true);
  const [recenterTick, setRecenterTick] = useState(0);
  const [focusState, setFocusState] = useState<{ key: string; lat: number; lng: number }>({
    key: '',
    lat: 0,
    lng: 0,
  });

  const nearbyCount = useMemo(
    () => suppliers.filter((s) => s.isNearbyMatch).length,
    [suppliers]
  );

  const visibleSuppliers = useMemo(() => {
    const base =
      showAllOnline || nearbyCount === 0
        ? suppliers
        : suppliers.filter((s) => s.isNearbyMatch);
    return base;
  }, [suppliers, showAllOnline, nearbyCount]);

  const mappableSuppliers = useMemo(
    () =>
      visibleSuppliers.filter((s) => isValidCoord(s.provider.lat, s.provider.lng)),
    [visibleSuppliers]
  );

  const buyerValid = buyerHasCoords && isValidCoord(buyerLat, buyerLng);

  const cameraPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (buyerValid) {
      pts.push({ lat: buyerLat, lng: buyerLng });
    }
    for (const s of mappableSuppliers) {
      pts.push({ lat: s.provider.lat, lng: s.provider.lng });
    }
    return pts;
  }, [buyerValid, buyerLat, buyerLng, mappableSuppliers]);

  const initialCenter = useMemo(() => {
    if (buyerValid) return { lat: buyerLat, lng: buyerLng };
    if (mappableSuppliers[0]) {
      return {
        lat: mappableSuppliers[0].provider.lat,
        lng: mappableSuppliers[0].provider.lng,
      };
    }
    return DEFAULT_INDIA_CENTER;
  }, [buyerValid, buyerLat, buyerLng, mappableSuppliers]);

  // Primitive bounds key so camera auto-fits cleanly when pins or buyer location change
  const boundsKey = useMemo(() => {
    const bPart = buyerValid ? `B:${buyerLat.toFixed(3)},${buyerLng.toFixed(3)}` : 'B:none';
    const sPart = mappableSuppliers
      .slice(0, 20)
      .map((s) => `${s.provider.providerId}:${s.provider.lat.toFixed(3)},${s.provider.lng.toFixed(3)}`)
      .join('|');
    return `${recenterTick}#${bPart}#${sPart}`;
  }, [recenterTick, buyerValid, buyerLat, buyerLng, mappableSuppliers]);

  const handleFocusSupplier = (entry: MapSupplierEntry) => {
    setSelectedId(entry.provider.providerId);
    if (isValidCoord(entry.provider.lat, entry.provider.lng)) {
      setFocusState({
        key: `${entry.provider.providerId}-${Date.now()}`,
        lat: entry.provider.lat,
        lng: entry.provider.lng,
      });
    }
  };

  return (
    <section className="mb-10 bg-white border border-[#E7E3DC]">
      {/* Header Bar */}
      <div className="p-4 sm:p-5 border-b border-[#EFECE6] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
            <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
            <span>Live Nearby Specialists Radar Map</span>
            {activeCategory !== 'All' && (
              <>
                <span className="text-[#DCD5CA]">·</span>
                <span className="text-[#171514]">{activeCategory}</span>
              </>
            )}
          </div>
          <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#171514] mt-0.5">
            See where available service partners are right now
          </h2>
          <p className="text-xs text-[#57524C] mt-0.5">
            {nearbyCount > 0 ? (
              <>
                <strong className="text-emerald-700 tabular-nums">{nearbyCount}</strong> online{' '}
                {nearbyCount === 1 ? 'partner matches' : 'partners match'} your area (
                {buyerLabel || 'current location'})
                {suppliers.length > nearbyCount
                  ? ` · ${suppliers.length} total active across map`
                  : ''}
              </>
            ) : suppliers.length > 0 ? (
              <>
                Showing <strong className="tabular-nums">{suppliers.length}</strong> online{' '}
                {suppliers.length === 1 ? 'service partner' : 'service partners'} on the live map —
                tap any pin to book or dispatch.
              </>
            ) : (
              'Online service suppliers appear here in real time once they save their location.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {nearbyCount > 0 && suppliers.length > nearbyCount && (
            <button
              type="button"
              onClick={() => setShowAllOnline((prev) => !prev)}
              className={`min-h-[36px] px-3 text-xs font-medium border cursor-pointer transition-colors ${
                showAllOnline
                  ? 'bg-[#171514] text-white border-[#171514]'
                  : 'bg-white text-[#171514] border-[#DCD5CA] hover:border-[#171514]'
              }`}
            >
              {showAllOnline
                ? `All Online (${suppliers.length})`
                : `Nearby Only (${nearbyCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setRecenterTick((t) => t + 1)}
            className="min-h-[36px] px-3 bg-[#FAF9F7] border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5 text-[#9E1B32]" />
            <span>Fit Pins</span>
          </button>
          <button
            type="button"
            disabled={locatingGps}
            onClick={onRefreshGps}
            className="min-h-[36px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{locatingGps ? 'Pinning...' : 'Pin My GPS'}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Interactive Google Map (Left/Top) + Rapido Live Partner Cards (Right/Bottom) */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 relative border-b lg:border-b-0 lg:border-r border-[#EFECE6]">
          <div className="h-[380px] sm:h-[450px] w-full bg-[#F5F3EE] relative">
            {mapsApiKey ? (
              <APIProvider
                apiKey={mapsApiKey}
                libraries={['marker']}
                language={appConfig.maps.language}
                region={appConfig.maps.region}
              >
                <GoogleMap
                  mapId={appConfig.maps.mapId}
                  internalUsageAttributionIds={[appConfig.maps.attributionId]}
                  defaultCenter={initialCenter}
                  defaultZoom={12}
                  gestureHandling="greedy"
                  streetViewControl={false}
                  mapTypeControl={false}
                  fullscreenControl={true}
                  className="w-full h-full"
                >
                  <RapidoCameraController
                    boundsKey={boundsKey}
                    focusKey={focusState.key}
                    focusLat={focusState.lat}
                    focusLng={focusState.lng}
                    points={cameraPoints}
                  />

                  {/* Buyer Live Location Radar Pin */}
                  {buyerValid && (
                    <AdvancedMarker
                      position={{ lat: buyerLat, lng: buyerLng }}
                      zIndex={50}
                      title={buyerLabel ? `Your location: ${buyerLabel}` : 'Your location'}
                    >
                      <div className="relative flex flex-col items-center">
                        <div className="px-2 py-0.5 bg-[#9E1B32] text-white text-[10px] font-semibold uppercase tracking-wider shadow-md mb-1 whitespace-nowrap">
                          You · {buyerLabel || 'Pinned'}
                        </div>
                        <div className="relative flex items-center justify-center">
                          <span className="absolute w-10 h-10 rounded-full bg-[#9E1B32]/25 animate-ping" />
                          <span className="w-4 h-4 rounded-full bg-[#9E1B32] border-2 border-white shadow-md" />
                        </div>
                      </div>
                    </AdvancedMarker>
                  )}

                  {/* Online Service Suppliers Live Pins */}
                  {mappableSuppliers.map((entry) => (
                    <SupplierMarkerWithInfoWindow
                      key={entry.provider.providerId}
                      entry={entry}
                      selected={selectedId === entry.provider.providerId}
                      onSelect={() => handleFocusSupplier(entry)}
                      onClose={() => setSelectedId(null)}
                      onBook={() => onBookProvider(entry)}
                    />
                  ))}
                </GoogleMap>
              </APIProvider>
            ) : (
              <div className="w-full h-full bg-[#141210] text-white relative overflow-hidden flex flex-col justify-between p-5 sm:p-6">
                <svg
                  viewBox="0 0 600 320"
                  className="absolute inset-0 w-full h-full object-cover opacity-45"
                  aria-hidden="true"
                >
                  <path
                    d="M -20 90 Q 170 115 300 160 T 620 210"
                    fill="none"
                    stroke="rgba(255,255,255,0.2)"
                    strokeWidth="4"
                  />
                  <path
                    d="M 110 -10 L 210 155 L 295 330"
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="3.5"
                  />
                  <path
                    d="M 460 -10 Q 380 120 300 160 T 140 330"
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="3.5"
                  />
                </svg>

                <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.14em] text-amber-300">
                    <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
                    Live Nearby Radar View
                  </span>
                  <span className="font-mono text-[11px] text-white/75 tabular-nums">
                    {visibleSuppliers.length} active partners
                  </span>
                </div>

                <div className="relative z-10 flex-1 flex items-center justify-center my-2">
                  <div className="relative w-48 h-48 flex items-center justify-center">
                    <span className="radar-ring-1 absolute inset-0 rounded-full border-2 border-amber-400/60 bg-amber-400/5" />
                    <span className="radar-ring-2 absolute inset-0 rounded-full border border-emerald-400/55" />
                    <div
                      className="radar-sweep absolute inset-0 rounded-full"
                      style={{
                        background:
                          'conic-gradient(from 0deg, rgba(245, 158, 11, 0.28) 0deg, rgba(16, 185, 129, 0.12) 55deg, transparent 105deg, transparent 360deg)',
                      }}
                    />
                    <div className="relative z-10 flex flex-col items-center">
                      <span className="px-2 py-0.5 bg-[#9E1B32] text-white text-[10px] font-semibold mb-1 whitespace-nowrap">
                        {buyerLabel || 'Your Location'}
                      </span>
                      <span className="w-4 h-4 rounded-full bg-[#9E1B32] border-2 border-white shadow-lg" />
                    </div>
                  </div>
                </div>

                <p className="relative z-10 text-xs text-white/75 text-center">
                  Tap any specialist in the live list to view distance &amp; dispatch immediately.
                </p>
              </div>
            )}

            {/* Compact Floating Legend */}
            <div className="absolute bottom-3 left-3 z-10 bg-white/95 backdrop-blur-sm border border-[#E7E3DC] px-3 py-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[#4A453F] shadow-sm pointer-events-none">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#9E1B32]" />
                <span>Your Location</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>Matched Nearby Pro</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <span>Extended Online Pro</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right Panel: Live Available Service Suppliers List */}
        <div className="lg:col-span-4 flex flex-col max-h-[450px]">
          <div className="px-4 py-3 bg-[#FAF9F7] border-b border-[#EFECE6] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#171514]">
              Available Specialists ({visibleSuppliers.length})
            </span>
            <span className="text-[11px] text-emerald-700 font-medium inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              Tap to locate
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#EFECE6]">
            {visibleSuppliers.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6A625A] space-y-2">
                <Radio className="w-6 h-6 text-[#9E1B32] mx-auto opacity-70" />
                <p className="font-medium text-[#171514]">
                  No online service suppliers registered yet
                  {activeCategory !== 'All' ? ` for ${activeCategory}` : ''}.
                </p>
                <p>
                  Suppliers who save their PIN code, City, or GPS in the Service Supplier hub will
                  appear here and on the map immediately.
                </p>
              </div>
            ) : (
              visibleSuppliers.map((entry) => {
                const { provider, distanceKm, matchReason, isNearbyMatch, offeringCount } = entry;
                const active = selectedId === provider.providerId;

                return (
                  <div
                    key={provider.providerId}
                    onClick={() => handleFocusSupplier(entry)}
                    className={`p-3.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#9E1B32]/5 border-l-2 border-l-[#9E1B32]'
                        : 'hover:bg-[#FAF9F7]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isNearbyMatch ? 'bg-emerald-600' : 'bg-amber-500'
                            }`}
                          />
                          <span className={isNearbyMatch ? 'text-emerald-700' : 'text-amber-700'}>
                            {matchReason}
                          </span>
                          <span className="text-[#DCD5CA]">·</span>
                          <span className="font-mono text-[#6A625A]">{provider.postalCode}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-[#171514] truncate mt-0.5">
                          {provider.businessName}
                        </h3>
                        <p className="text-[11px] text-[#57524C] truncate">
                          {[provider.areaName, provider.city].filter(Boolean).join(', ')} ·{' '}
                          {provider.ownerName}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        {distanceKm >= 0 ? (
                          <span className="text-xs font-mono font-semibold text-[#171514] tabular-nums block">
                            {distanceKm.toFixed(1)} km
                          </span>
                        ) : (
                          <span className="text-[11px] font-mono text-[#6A625A] block">
                            {provider.radiusKm} km zone
                          </span>
                        )}
                        <span className="text-[10px] text-[#6A625A] tabular-nums">
                          {offeringCount > 0
                            ? `${offeringCount} ${offeringCount === 1 ? 'package' : 'packages'}`
                            : 'Instant Dispatch'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1">
                      {provider.categories.slice(0, 2).map((cat) => (
                        <span
                          key={cat}
                          className="px-1.5 py-0.5 bg-[#FAF9F7] border border-[#E7E3DC] text-[10px] text-[#4A453F] truncate max-w-[160px]"
                        >
                          {cat}
                        </span>
                      ))}
                      {provider.categories.length > 2 && (
                        <span className="px-1.5 py-0.5 bg-[#FAF9F7] border border-[#E7E3DC] text-[10px] text-[#6A625A]">
                          +{provider.categories.length - 2} more
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[#6A625A] inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-700" />
                        {provider.experienceYears > 0
                          ? `${provider.experienceYears} yr exp`
                          : 'Verified Partner'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onBookProvider(entry);
                        }}
                        className="px-3 py-1.5 bg-[#171514] hover:bg-[#9E1B32] text-white text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        Request Service
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
