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
  source: 'gps' | 'nominatim' | 'network_ip' | 'city_lookup' | 'pin_lookup' | 'default';
  message: string;
}

export async function detectLocationSmart(hint?: {
  city?: string;
  postalCode?: string;
  areaName?: string;
}): Promise<SmartDetectedLocation> {
  const hintCity = (hint?.city || '').trim();
  const hintPin = (hint?.postalCode || '').trim();
  const hintArea = (hint?.areaName || '').trim();

  // 1. Try native browser GPS first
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
          { enableHighAccuracy: true, timeout: 5500, maximumAge: 60000 }
        );
      });
      return {
        lat: gps.lat,
        lng: gps.lng,
        city: hintCity,
        postalCode: hintPin,
        areaName: hintArea,
        source: 'gps',
        message: `Live GPS coordinates locked (${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}).`,
      };
    } catch {
      // Browser GPS blocked (common inside embedded iframes) or denied — fall back smoothly!
    }
  }

  // 2. Fallback: Resolve exact coordinates via server-side City/PIN or Network IP locator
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
    source?: SmartDetectedLocation['source'];
    label?: string;
    error?: string;
  };

  if (!res.ok || typeof data.lat !== 'number' || typeof data.lng !== 'number') {
    throw new Error(data.error || 'Enter your City & PIN code to lock your location.');
  }

  const resolvedCity = data.city || hintCity;
  const resolvedPin = data.postalCode || hintPin;
  const placeLabel =
    data.label ||
    [resolvedCity, resolvedPin ? `PIN ${resolvedPin}` : ''].filter(Boolean).join(', ') ||
    'your area';

  const source = data.source || 'city_lookup';
  const message =
    source === 'network_ip'
      ? `Location detected via network (${placeLabel}) · Coordinates locked (${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}).`
      : `Location coordinates locked for ${placeLabel} (${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}).`;

  return {
    lat: data.lat,
    lng: data.lng,
    city: resolvedCity,
    postalCode: resolvedPin,
    areaName: data.areaName || hintArea,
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
    throw new Error(data.error || 'Unable to check nearby vendors.');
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
