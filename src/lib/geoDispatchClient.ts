import { auth } from './firebase';
import type {
  GeoBroadcastType,
  GeoVendorBroadcast,
  GeoVendorType,
  NearbyVendorPreview,
  VendorLocationProfile,
} from '../types';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export interface SmartDetectedLocation {
  lat: number;
  lng: number;
  city: string;
  postalCode: string;
  areaName: string;
  formattedAddress: string;
  source:
    | 'gps'
    | 'google_maps'
    | 'nominatim'
    | 'network_ip'
    | 'city_lookup'
    | 'pin_lookup'
    | 'default';
  message: string;
}

function notifyGmpQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

function extractGeoErrorMessage(raw: unknown, fallback: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed && trimmed !== '[object Object]') return trimmed;
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const candidate =
      (typeof rec.message === 'string' && rec.message.trim()) ||
      (typeof rec.error === 'string' && rec.error.trim()) ||
      (typeof rec.code === 'string' && rec.code.trim()) ||
      '';
    if (candidate && candidate !== '[object Object]') return candidate;
  }
  return fallback;
}

export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number
): Promise<{
  city: string;
  postalCode: string;
  areaName: string;
  formattedAddress: string;
  source: SmartDetectedLocation['source'];
}> {
  const qs = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
  });
  const res = await fetch(`/api/geo-dispatch/reverse-geocode?${qs.toString()}`);
  const data = (await res.json().catch(() => ({}))) as {
    city?: string;
    postalCode?: string;
    areaName?: string;
    formattedAddress?: string;
    source?: SmartDetectedLocation['source'];
    quotaExceeded?: boolean;
  };
  if (res.status === 429 || data.quotaExceeded) {
    notifyGmpQuotaExceeded();
  }
  return {
    city: String(data.city || '').trim(),
    postalCode: String(data.postalCode || '').trim(),
    areaName: String(data.areaName || '').trim(),
    formattedAddress: String(data.formattedAddress || '').trim(),
    source: data.source || 'google_maps',
  };
}

export async function detectLocationSmart(hint?: {
  city?: string;
  postalCode?: string;
  areaName?: string;
}): Promise<SmartDetectedLocation> {
  const hintCity = (hint?.city || '').trim();
  const hintPin = (hint?.postalCode || '').trim();
  const hintArea = (hint?.areaName || '').trim();

  // 1. Try native browser GPS first, then reverse-geocode lat/lng via Google Maps Geocoding API to fill Pincode, City & Area
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      const gps = await new Promise<{ lat: number; lng: number }>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              lat: Number(pos.coords.latitude.toFixed(5)),
              lng: Number(pos.coords.longitude.toFixed(5)),
            }),
          (err) => reject(err),
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
        );
      });

      let resolvedCity = hintCity;
      let resolvedPin = hintPin;
      let resolvedArea = hintArea;
      let formattedAddress = '';

      try {
        const rev = await reverseGeocodeCoordinates(gps.lat, gps.lng);
        if (rev.city) resolvedCity = rev.city;
        if (rev.postalCode) resolvedPin = rev.postalCode;
        if (rev.areaName) resolvedArea = rev.areaName;
        if (rev.formattedAddress) formattedAddress = rev.formattedAddress;
      } catch {
        // Keep GPS coordinates even if reverse-geocode fails
      }

      const placeParts = [resolvedArea, resolvedCity, resolvedPin ? `PIN ${resolvedPin}` : ''].filter(
        Boolean
      );
      return {
        lat: gps.lat,
        lng: gps.lng,
        city: resolvedCity,
        postalCode: resolvedPin,
        areaName: resolvedArea,
        formattedAddress,
        source: 'gps',
        message:
          placeParts.length > 0
            ? `GPS locked: ${placeParts.join(', ')} (${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}).`
            : `Live GPS coordinates locked (${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}).`,
      };
    } catch {
      // Browser GPS blocked (common inside embedded iframes) or denied — fall back smoothly!
    }
  }

  // 2. Fallback: Resolve exact coordinates + official City & Pincode via server-side Google Maps Geocoding / IP locator
  const qs = new URLSearchParams();
  if (hintCity) qs.set('city', hintCity);
  if (hintPin) qs.set('postalCode', hintPin);
  if (hintArea) qs.set('areaName', hintArea);

  const res = await fetch(`/api/geo-dispatch/locate?${qs.toString()}`);
  const data = (await res.json().catch(() => ({}))) as {
    lat?: number;
    lng?: number;
    city?: string;
    postalCode?: string;
    areaName?: string;
    formattedAddress?: string;
    source?: SmartDetectedLocation['source'];
    label?: string;
    quotaExceeded?: boolean;
    error?: string;
  };

  if (res.status === 429 || data.quotaExceeded) {
    notifyGmpQuotaExceeded();
  }

  if (!res.ok || typeof data.lat !== 'number' || typeof data.lng !== 'number') {
    throw new Error(
      extractGeoErrorMessage(data.error, 'Enter your City & PIN code to lock your location.')
    );
  }

  const resolvedCity = data.city || hintCity;
  const resolvedPin = data.postalCode || hintPin;
  const resolvedArea = data.areaName || hintArea;
  const placeLabel =
    [resolvedArea, resolvedCity, resolvedPin ? `PIN ${resolvedPin}` : ''].filter(Boolean).join(', ') ||
    data.label ||
    'your area';

  const source = data.source || 'city_lookup';
  const message =
    source === 'google_maps'
      ? `Location pinned via Google Maps: ${placeLabel} (${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}).`
      : source === 'network_ip'
        ? `Location detected via network: ${placeLabel} (${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}).`
        : `Location locked: ${placeLabel} (${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}).`;

  return {
    lat: data.lat,
    lng: data.lng,
    city: resolvedCity,
    postalCode: resolvedPin,
    areaName: resolvedArea,
    formattedAddress: data.formattedAddress || '',
    source,
    message,
  };
}

export async function detectBrowserGps(hint?: {
  city?: string;
  postalCode?: string;
  areaName?: string;
}): Promise<SmartDetectedLocation> {
  return detectLocationSmart(hint);
}

export async function upsertVendorLocation(input: {
  vendorType: GeoVendorType;
  businessName: string;
  ownerName?: string;
  categories: string[];
  city: string;
  areaName?: string;
  postalCode?: string;
  lat?: number;
  lng?: number;
  hasCoords?: boolean;
  baseRadiusKm?: number;
  isOnline?: boolean;
}): Promise<VendorLocationProfile> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/geo-dispatch/vendor-location', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    location?: VendorLocationProfile;
    error?: string;
  };
  if (!res.ok || !data.location) {
    throw new Error(data.error || 'Unable to save vendor location.');
  }
  return data.location;
}

export async function fetchMyVendorLocation(
  vendorType: GeoVendorType
): Promise<VendorLocationProfile | null> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/geo-dispatch/vendor-location?vendorType=${encodeURIComponent(vendorType)}`,
    { headers }
  );
  const data = (await res.json().catch(() => ({}))) as {
    location?: VendorLocationProfile | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load vendor location.');
  }
  return data.location || null;
}

export async function fetchOnlineGeoVendors(
  vendorType: GeoVendorType = 'service_provider'
): Promise<VendorLocationProfile[]> {
  const res = await fetch(
    `/api/geo-dispatch/online-vendors?vendorType=${encodeURIComponent(vendorType)}`
  );
  const data = (await res.json().catch(() => ({}))) as {
    vendors?: VendorLocationProfile[];
    quotaExceeded?: boolean;
    error?: string;
  };
  if (res.status === 429 || data.quotaExceeded) {
    notifyGmpQuotaExceeded();
  }
  if (!res.ok) {
    throw new Error(extractGeoErrorMessage(data.error, 'Unable to load nearby online vendors.'));
  }
  return Array.isArray(data.vendors) ? data.vendors : [];
}

export async function geocodeLocationInput(input: {
  city?: string;
  postalCode?: string;
  areaName?: string;
}): Promise<SmartDetectedLocation | null> {
  const qs = new URLSearchParams();
  if (input.city?.trim()) qs.set('city', input.city.trim());
  if (input.postalCode?.trim()) qs.set('postalCode', input.postalCode.trim());
  if (input.areaName?.trim()) qs.set('areaName', input.areaName.trim());
  if (!qs.toString()) return null;

  const res = await fetch(`/api/geo-dispatch/locate?${qs.toString()}`);
  const data = (await res.json().catch(() => ({}))) as {
    lat?: number;
    lng?: number;
    city?: string;
    postalCode?: string;
    areaName?: string;
    formattedAddress?: string;
    source?: SmartDetectedLocation['source'];
    quotaExceeded?: boolean;
  };
  if (res.status === 429 || data.quotaExceeded) {
    notifyGmpQuotaExceeded();
  }
  if (!res.ok || typeof data.lat !== 'number' || typeof data.lng !== 'number') {
    return null;
  }
  return {
    lat: data.lat,
    lng: data.lng,
    city: data.city || input.city?.trim() || '',
    postalCode: data.postalCode || input.postalCode?.trim() || '',
    areaName: data.areaName || input.areaName?.trim() || '',
    formattedAddress: data.formattedAddress || '',
    source: data.source || 'google_maps',
    message: `Pinned ${data.city || input.city || ''} ${data.postalCode || input.postalCode || ''}`.trim(),
  };
}

export async function fetchNearbyVendorPreview(params: {
  type: GeoBroadcastType;
  category?: string;
  city?: string;
  postalCode?: string;
  lat?: number;
  lng?: number;
}): Promise<NearbyVendorPreview> {
  const qs = new URLSearchParams();
  qs.set('type', params.type);
  if (params.category) qs.set('category', params.category);
  if (params.city) qs.set('city', params.city);
  if (params.postalCode) qs.set('postalCode', params.postalCode);
  if (typeof params.lat === 'number' && Math.abs(params.lat) > 0.001) {
    qs.set('lat', String(params.lat));
  }
  if (typeof params.lng === 'number' && Math.abs(params.lng) > 0.001) {
    qs.set('lng', String(params.lng));
  }
  const res = await fetch(`/api/geo-dispatch/nearby-preview?${qs.toString()}`);
  const data = (await res.json().catch(() => ({}))) as NearbyVendorPreview & { error?: string };
  if (!res.ok) {
    throw new Error(extractGeoErrorMessage(data.error, 'Unable to check nearby vendors.'));
  }
  return data;
}

export async function createGeoBroadcast(input: {
  broadcastType: GeoBroadcastType;
  referenceId: string;
  referenceNumber: string;
  category: string;
  title: string;
  itemSummary?: string;
  amount: number;
  paymentMethod?: string;
  preferredVendorId?: string;
  buyerName: string;
  buyerPhone: string;
  buyerAddress: string;
  buyerCity: string;
  buyerPostalCode: string;
  buyerLat?: number;
  buyerLng?: number;
  buyerHasGps?: boolean;
  ringTimeoutSeconds?: number;
}): Promise<GeoVendorBroadcast> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/geo-dispatch/broadcasts', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    broadcast?: GeoVendorBroadcast;
    error?: string;
  };
  if (!res.ok || !data.broadcast) {
    throw new Error(data.error || 'Unable to launch nearby vendor search.');
  }
  return data.broadcast;
}

export async function fetchGeoBroadcasts(
  scope: 'buyer' | 'vendor' | 'all',
  type?: GeoBroadcastType
): Promise<GeoVendorBroadcast[]> {
  const headers = await getAuthHeaders();
  const qs = new URLSearchParams({ scope });
  if (type) qs.set('type', type);
  const res = await fetch(`/api/geo-dispatch/broadcasts?${qs.toString()}`, { headers });
  const data = (await res.json().catch(() => ({}))) as {
    broadcasts?: GeoVendorBroadcast[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load nearby vendor broadcasts.');
  }
  return data.broadcasts || [];
}

export async function respondToGeoBroadcast(
  broadcastId: string,
  action: 'accept' | 'decline',
  declineReason?: string
): Promise<GeoVendorBroadcast> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/geo-dispatch/broadcasts/${encodeURIComponent(broadcastId)}/respond`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, declineReason }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    broadcast?: GeoVendorBroadcast;
    error?: string;
  };
  if (!res.ok || !data.broadcast) {
    throw new Error(data.error || 'Unable to respond to nearby alert.');
  }
  return data.broadcast;
}

export async function escalateGeoBroadcastNow(
  broadcastId: string,
  options?: { forceAppTeam?: boolean }
): Promise<GeoVendorBroadcast> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/geo-dispatch/broadcasts/${encodeURIComponent(broadcastId)}/escalate`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(options || {}),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    broadcast?: GeoVendorBroadcast;
    error?: string;
  };
  if (!res.ok || !data.broadcast) {
    throw new Error(data.error || 'Unable to expand search radius.');
  }
  return data.broadcast;
}

export async function updateAppTeamBroadcastStatus(
  broadcastId: string,
  appTeamStatus: 'claimed' | 'out_for_delivery' | 'delivered',
  note?: string
): Promise<GeoVendorBroadcast> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/geo-dispatch/broadcasts/${encodeURIComponent(broadcastId)}/app-team`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ appTeamStatus, note }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    broadcast?: GeoVendorBroadcast;
    error?: string;
  };
  if (!res.ok || !data.broadcast) {
    throw new Error(data.error || 'Unable to update App Team fulfillment status.');
  }
  return data.broadcast;
}

export async function cancelGeoBroadcast(broadcastId: string): Promise<GeoVendorBroadcast> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/geo-dispatch/broadcasts/${encodeURIComponent(broadcastId)}/cancel`,
    {
      method: 'POST',
      headers,
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    broadcast?: GeoVendorBroadcast;
    error?: string;
  };
  if (!res.ok || !data.broadcast) {
    throw new Error(data.error || 'Unable to cancel broadcast.');
  }
  return data.broadcast;
}
