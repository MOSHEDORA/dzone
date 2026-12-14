import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  getServiceOfferingStock,
  PLATFORM_FEE_RATE,
  type PaymentMethod,
  type ServiceAlert,
  type ServiceBooking,
  type ServiceBookingStatus,
  type ServiceCategory,
  type ServiceMatchReason,
  type ServiceOffering,
  type ServiceProviderProfile,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { generateSafeId } from './format';

export function normalizeCityKey(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPinPrefix(postalCode: string): string {
  const digits = postalCode.replace(/\D/g, '');
  if (digits.length >= 3) return digits.slice(0, 3);
  return '000';
}

export function generateServiceBookingNumber(): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const tail = String(Date.now()).slice(-4);
  return `SRV-${tail}${rand}`;
}

export function generateCompletionOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/**
 * Great-circle Haversine distance in kilometers rounded to 1 decimal place.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface MatchedSurroundingProvider {
  provider: ServiceProviderProfile;
  distanceKm: number; // -1 when matched via PIN/City without GPS
  matchReason: ServiceMatchReason;
}

const CITY_ALIAS_GROUPS: string[][] = [
  ['bengaluru', 'bangalore'],
  ['mumbai', 'bombay'],
  ['chennai', 'madras'],
  ['kolkata', 'calcutta'],
  ['visakhapatnam', 'vizag', 'vishakhapatnam'],
  ['rajahmundry', 'rajamahendravaram'],
  ['hyderabad', 'secunderabad', 'cyberabad'],
  ['gurugram', 'gurgaon'],
  ['mysuru', 'mysore'],
  ['mangaluru', 'mangalore'],
  ['prayagraj', 'allahabad'],
  ['vadodara', 'baroda'],
  ['thiruvananthapuram', 'trivandrum'],
  ['kochi', 'cochin'],
  ['pune', 'poona'],
];

function canonicalCityAlias(cityKey: string): string {
  for (const group of CITY_ALIAS_GROUPS) {
    if (group.some((alias) => cityKey === alias || cityKey.includes(alias))) {
      return group[0];
    }
  }
  return cityKey;
}

function cityOrAreaMatches(targetKey: string, providerCity: string, providerArea: string): boolean {
  if (!targetKey) return false;
  const targetCanon = canonicalCityAlias(targetKey);
  const candidates = [normalizeCityKey(providerCity), normalizeCityKey(providerArea)].filter(Boolean);
  for (const cand of candidates) {
    if (cand === targetKey) return true;
    if (cand.length >= 3 && targetKey.length >= 3) {
      if (cand.includes(targetKey) || targetKey.includes(cand)) return true;
    }
    const candCanon = canonicalCityAlias(cand);
    if (candCanon === targetCanon) return true;
  }
  return false;
}

/**
 * Match online service owners in the surrounding area for a requested category.
 * Matches via:
 *  1) GPS Haversine distance within provider's configured radiusKm (when both have valid coords)
 *  2) Exact PIN code or same 3-digit postal PIN prefix
 *  3) Normalized city OR locality/area name (including Indian city aliases)
 */
export function matchSurroundingProvidersFromList(
  providers: ServiceProviderProfile[],
  params: {
    category: 'All' | ServiceCategory;
    city: string;
    postalCode: string;
    lat: number;
    lng: number;
    hasCoords: boolean;
  }
): MatchedSurroundingProvider[] {
  const targetCityKey = normalizeCityKey(params.city);
  const cleanTargetPin = params.postalCode.replace(/\D/g, '');
  const targetPinPrefix = extractPinPrefix(params.postalCode);
  const buyerHasValidCoords =
    params.hasCoords &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lng) &&
    (Math.abs(params.lat) > 0.001 || Math.abs(params.lng) > 0.001);

  const matched: MatchedSurroundingProvider[] = [];

  for (const p of providers) {
    if (!p.isOnline) continue;
    if (
      params.category !== 'All' &&
      (!Array.isArray(p.categories) || !p.categories.includes(params.category))
    ) {
      continue;
    }

    const providerHasValidCoords =
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lng) &&
      (Math.abs(p.lat) > 0.001 || Math.abs(p.lng) > 0.001) &&
      (p.hasCoords || Math.abs(p.lat) > 0.001);

    const computedKm =
      buyerHasValidCoords && providerHasValidCoords
        ? haversineKm(params.lat, params.lng, p.lat, p.lng)
        : -1;

    if (computedKm >= 0) {
      const maxRadius = Math.max(5, Math.min(120, p.radiusKm || 15));
      if (computedKm <= maxRadius) {
        matched.push({ provider: p, distanceKm: computedKm, matchReason: 'GPS Nearby' });
        continue;
      }
    }

    const providerCleanPin = String(p.postalCode || '').replace(/\D/g, '');
    const providerPinPrefix =
      p.pinPrefix && p.pinPrefix !== '000'
        ? p.pinPrefix
        : extractPinPrefix(p.postalCode || '');

    if (
      (cleanTargetPin.length >= 4 &&
        providerCleanPin.length >= 4 &&
        providerCleanPin === cleanTargetPin) ||
      (targetPinPrefix !== '000' &&
        providerPinPrefix !== '000' &&
        providerPinPrefix === targetPinPrefix)
    ) {
      matched.push({
        provider: p,
        distanceKm: computedKm,
        matchReason: 'Same PIN Zone',
      });
      continue;
    }

    if (cityOrAreaMatches(targetCityKey, p.cityKey || p.city || '', p.areaName || '')) {
      matched.push({
        provider: p,
        distanceKm: computedKm,
        matchReason: 'Same City',
      });
    }
  }

  return matched
    .sort((a, b) => {
      if (a.distanceKm >= 0 && b.distanceKm >= 0 && a.distanceKm !== b.distanceKm) {
        return a.distanceKm - b.distanceKm;
      }
      const rank = (m: MatchedSurroundingProvider) =>
        m.matchReason === 'GPS Nearby' ? 0 : m.matchReason === 'Same PIN Zone' ? 1 : 2;
      const rDiff = rank(a) - rank(b);
      if (rDiff !== 0) return rDiff;
      return (b.provider.completedJobs || 0) - (a.provider.completedJobs || 0);
    })
    .slice(0, 30);
}

/**
 * Synthesizes a crisp two-tone chime via Web Audio API when a nearby job alert arrives.
 */
export function playServiceAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66]; // A5 -> D6 chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.34);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Browser autoplay policy may block sound before interaction
  }
}

export async function requestBrowserNotificationAccess(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function dispatchBrowserAlertNotification(alert: ServiceAlert): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const distLabel =
      alert.distanceKm >= 0 ? `${alert.distanceKm.toFixed(1)} km away` : alert.matchReason;
    new Notification(`New ${alert.category} Request · ${distLabel}`, {
      body: `${alert.serviceTitle} in ${alert.areaLabel} (${alert.scheduledSlot}) · Earn ₹${Math.round(alert.providerNetAmount)}`,
    });
  } catch {
    // Ignore browser notification errors in sandboxed iframes
  }
}

export async function saveServiceProviderProfile(
  uid: string,
  existing: ServiceProviderProfile | null,
  input: {
    businessName: string;
    ownerName: string;
    categories: ServiceCategory[];
    city: string;
    areaName: string;
    postalCode: string;
    lat: number;
    lng: number;
    hasCoords: boolean;
    radiusKm: number;
    experienceYears: number;
    isOnline: boolean;
  }
): Promise<void> {
  const path = `serviceProviders/${uid}`;
  const cleanCity = input.city.trim().slice(0, 80);
  const cleanPin = input.postalCode.trim().slice(0, 16);
  const uniqueCategories = Array.from(new Set(input.categories)).slice(0, 10);
  if (uniqueCategories.length === 0) {
    throw new Error('Select at least one service category.');
  }

  const payload = {
    providerId: uid,
    businessName: input.businessName.trim().slice(0, 80),
    ownerName: input.ownerName.trim().slice(0, 80),
    categories: uniqueCategories,
    city: cleanCity,
    cityKey: normalizeCityKey(cleanCity) || 'india',
    areaName: input.areaName.trim().slice(0, 80),
    postalCode: cleanPin,
    pinPrefix: extractPinPrefix(cleanPin),
    lat: input.hasCoords ? Number(input.lat.toFixed(5)) : 0,
    lng: input.hasCoords ? Number(input.lng.toFixed(5)) : 0,
    hasCoords: Boolean(input.hasCoords),
    radiusKm: Math.max(2, Math.min(100, Math.round(input.radiusKm))),
    experienceYears: Math.max(0, Math.min(60, Math.round(input.experienceYears))),
    isOnline: Boolean(input.isOnline),
    completedJobs: existing?.completedJobs ?? 0,
    createdAt: existing?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existing) {
      await updateDoc(doc(db, 'serviceProviders', uid), {
        businessName: payload.businessName,
        ownerName: payload.ownerName,
        categories: payload.categories,
        city: payload.city,
        cityKey: payload.cityKey,
        areaName: payload.areaName,
        postalCode: payload.postalCode,
        pinPrefix: payload.pinPrefix,
        lat: payload.lat,
        lng: payload.lng,
        hasCoords: payload.hasCoords,
        radiusKm: payload.radiusKm,
        experienceYears: payload.experienceYears,
        isOnline: payload.isOnline,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'serviceProviders', uid), payload);
    }
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleServiceProviderOnline(uid: string, isOnline: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'serviceProviders', uid), {
      isOnline: Boolean(isOnline),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceProviders/${uid}`);
  }
}

export interface CreateServiceOfferingResult {
  offeringId: string;
  restocked: boolean;
  newStock: number;
}

export async function createServiceOffering(
  provider: ServiceProviderProfile,
  input: {
    category: ServiceCategory;
    title: string;
    description: string;
    durationMins: number;
    price: number;
    mrp: number;
    warrantyDays: number;
    stock: number;
  }
): Promise<CreateServiceOfferingResult> {
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanDescription = input.description.trim().slice(0, 500);
  const durationMins = Math.max(15, Math.min(480, Math.round(input.durationMins)));
  const price = Math.max(1, Math.round(input.price));
  const mrp = Math.max(price, Math.round(input.mrp));
  const warrantyDays = Math.max(0, Math.min(365, Math.round(input.warrantyDays)));
  const addedStock = Math.max(1, Math.min(100000, Math.floor(Number(input.stock) || 1)));

  // Check if this provider already has a service with the same title + category (including Out-of-Stock).
  // If found, increase its stock instead of creating a duplicate document.
  const normalizedTitle = cleanTitle.toLowerCase();
  let matchingExisting: ServiceOffering | null = null;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'serviceOfferings'),
        where('providerId', '==', provider.providerId),
        limit(100)
      )
    );
    for (const d of snap.docs) {
      const candidate = d.data() as ServiceOffering;
      if (
        candidate.title.trim().toLowerCase() === normalizedTitle &&
        candidate.category === input.category
      ) {
        matchingExisting = candidate;
        break;
      }
    }
  } catch {
    // Proceed to create if lookup fails transiently
  }

  if (matchingExisting) {
    const prevStock = getServiceOfferingStock(matchingExisting);
    const nextStock = Math.min(100000, prevStock + addedStock);
    try {
      await updateDoc(doc(db, 'serviceOfferings', matchingExisting.offeringId), {
        businessName: provider.businessName,
        title: cleanTitle,
        description: cleanDescription,
        durationMins,
        price,
        mrp,
        warrantyDays,
        city: provider.city,
        stock: nextStock,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      return {
        offeringId: matchingExisting.offeringId,
        restocked: true,
        newStock: nextStock,
      };
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `serviceOfferings/${matchingExisting.offeringId}`
      );
    }
  }

  const offeringId = generateSafeId('svco');
  try {
    await setDoc(doc(db, 'serviceOfferings', offeringId), {
      offeringId,
      providerId: provider.providerId,
      businessName: provider.businessName,
      category: input.category,
      title: cleanTitle,
      description: cleanDescription,
      durationMins,
      price,
      mrp,
      warrantyDays,
      city: provider.city,
      stock: addedStock,
      lastBookingId: '',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      offeringId,
      restocked: false,
      newStock: addedStock,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `serviceOfferings/${offeringId}`);
  }
}

export async function toggleServiceOfferingStatus(offering: ServiceOffering): Promise<void> {
  const nextStatus = offering.status === 'active' ? 'paused' : 'active';
  try {
    await updateDoc(doc(db, 'serviceOfferings', offering.offeringId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `serviceOfferings/${offering.offeringId}`
    );
  }
}

/**
 * Never hard-deletes a service offering; marks stock as 0 ("Out of Stock") so it stays visible
 * and increases stock when added again.
 */
export async function markServiceOfferingOutOfStock(offeringId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'serviceOfferings', offeringId), {
      stock: 0,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceOfferings/${offeringId}`);
  }
}

export async function increaseServiceOfferingStock(
  offering: ServiceOffering,
  addQty = 1
): Promise<number> {
  const nextStock = Math.min(
    100000,
    getServiceOfferingStock(offering) + Math.max(1, Math.floor(addQty))
  );
  try {
    await updateDoc(doc(db, 'serviceOfferings', offering.offeringId), {
      stock: nextStock,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    return nextStock;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceOfferings/${offering.offeringId}`);
  }
}

export interface CreateServiceBookingResult {
  bookingId: string;
  bookingNumber: string;
  completionOtp: string;
  notifiedCount: number;
  notifiedBusinesses: string[];
}

/**
 * Creates a ServiceBooking and atomically dispatches live ServiceAlerts
 * to all surrounding online Service Suppliers matching the category and zone.
 */
export async function createServiceBookingWithAlerts(input: {
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  serviceAddress: string;
  city: string;
  postalCode: string;
  lat: number;
  lng: number;
  hasCoords: boolean;
  category: ServiceCategory;
  serviceTitle: string;
  packageId: string;
  offeringProviderId?: string;
  durationMins: number;
  price: number;
  paymentMethod: PaymentMethod;
  scheduledDate: string;
  scheduledSlot: string;
  notes: string;
}): Promise<CreateServiceBookingResult> {
  const bookingId = generateSafeId('srv');
  const bookingNumber = generateServiceBookingNumber();
  const completionOtp = generateCompletionOtp();
  const cleanCity = input.city.trim().slice(0, 80);
  const cleanPin = input.postalCode.trim().slice(0, 16);
  const cityKey = normalizeCityKey(cleanCity);
  const pinPrefix = extractPinPrefix(cleanPin);
  const price = Math.max(1, Math.round(input.price));
  const platformFee = Math.round(price * PLATFORM_FEE_RATE);
  const providerNetAmount = price - platformFee;

  // Verify live offering stock before creating the booking (skip for direct map requests)
  const offeringRef = doc(db, 'serviceOfferings', input.packageId);
  let offeringStockToDecrement: number | null = null;
  if (input.packageId && input.packageId !== 'direct_request') {
    try {
      const offSnap = await getDoc(offeringRef);
      if (offSnap.exists()) {
        const offData = offSnap.data() as ServiceOffering;
        const currentStock = getServiceOfferingStock(offData);
        if (currentStock <= 0) {
          throw new Error('This service is currently out of stock.');
        }
        offeringStockToDecrement = currentStock;
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('out of stock')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, `serviceOfferings/${input.packageId}`);
    }
  }

  // Query live online service providers to find all surrounding service owners
  let onlineProviders: ServiceProviderProfile[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, 'serviceProviders'), where('isOnline', '==', true), limit(100))
    );
    onlineProviders = snap.docs.map((d) => d.data() as ServiceProviderProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'serviceProviders');
  }

  const matched = matchSurroundingProvidersFromList(onlineProviders, {
    category: input.category,
    city: cleanCity,
    postalCode: cleanPin,
    lat: input.lat,
    lng: input.lng,
    hasCoords: input.hasCoords,
  });

  // Also ensure the service offering's own online supplier receives the alert if not already matched
  if (
    input.offeringProviderId &&
    !matched.some((m) => m.provider.providerId === input.offeringProviderId)
  ) {
    const ownerProvider = onlineProviders.find(
      (p) => p.providerId === input.offeringProviderId && p.isOnline
    );
    if (ownerProvider) {
      const dist =
        input.hasCoords && ownerProvider.hasCoords
          ? haversineKm(input.lat, input.lng, ownerProvider.lat, ownerProvider.lng)
          : -1;
      matched.unshift({
        provider: ownerProvider,
        distanceKm: dist,
        matchReason: dist >= 0 ? 'GPS Nearby' : 'Same City',
      });
    }
  }

  const areaLabel = `${cleanCity} · PIN ${cleanPin}`.slice(0, 120);

  const batch = writeBatch(db);
  const bookingRef = doc(db, 'serviceBookings', bookingId);
  batch.set(bookingRef, {
    bookingId,
    bookingNumber,
    buyerId: input.buyerId,
    buyerName: input.buyerName.trim().slice(0, 80),
    buyerPhone: input.buyerPhone.trim().slice(0, 24),
    serviceAddress: input.serviceAddress.trim().slice(0, 200),
    city: cleanCity,
    cityKey,
    postalCode: cleanPin,
    pinPrefix,
    lat: input.hasCoords ? Number(input.lat.toFixed(5)) : 0,
    lng: input.hasCoords ? Number(input.lng.toFixed(5)) : 0,
    hasCoords: Boolean(input.hasCoords),
    category: input.category,
    serviceTitle: input.serviceTitle.trim().slice(0, 120),
    packageId: input.packageId.trim().slice(0, 128),
    durationMins: Math.max(15, Math.min(480, Math.round(input.durationMins))),
    price,
    platformFee,
    providerNetAmount,
    paymentMethod: input.paymentMethod,
    scheduledDate: input.scheduledDate.trim().slice(0, 20),
    scheduledSlot: input.scheduledSlot.trim().slice(0, 40),
    notes: input.notes.trim().slice(0, 240),
    status: 'searching',
    assignedProviderId: '',
    assignedBusinessName: '',
    completionOtp,
    notifiedCount: matched.length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (offeringStockToDecrement !== null) {
    batch.update(offeringRef, {
      stock: Math.max(0, offeringStockToDecrement - 1),
      lastBookingId: bookingId,
      updatedAt: serverTimestamp(),
    });
  }

  for (const m of matched) {
    const alertId = generateSafeId('alrt');
    const alertRef = doc(db, 'serviceAlerts', alertId);
    batch.set(alertRef, {
      alertId,
      bookingId,
      bookingNumber,
      providerId: m.provider.providerId,
      buyerId: input.buyerId,
      category: input.category,
      serviceTitle: input.serviceTitle.trim().slice(0, 120),
      areaLabel,
      distanceKm: m.distanceKm,
      matchReason: m.matchReason,
      price,
      providerNetAmount,
      scheduledDate: input.scheduledDate.trim().slice(0, 20),
      scheduledSlot: input.scheduledSlot.trim().slice(0, 40),
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `serviceBookings/${bookingId}`);
  }

  return {
    bookingId,
    bookingNumber,
    completionOtp,
    notifiedCount: matched.length,
    notifiedBusinesses: matched.map((m) => m.provider.businessName),
  };
}

export async function markServiceAlertSeen(alertId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'serviceAlerts', alertId), {
      status: 'seen',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceAlerts/${alertId}`);
  }
}

export async function declineServiceAlert(alertId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'serviceAlerts', alertId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceAlerts/${alertId}`);
  }
}

/**
 * First-come atomic transaction so only one surrounding service owner claims the booking.
 */
export async function acceptServiceBookingAtomic(
  alert: ServiceAlert,
  provider: ServiceProviderProfile
): Promise<{ accepted: boolean; reason: string }> {
  const bookingRef = doc(db, 'serviceBookings', alert.bookingId);
  const alertRef = doc(db, 'serviceAlerts', alert.alertId);

  try {
    return await runTransaction(db, async (tx) => {
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists()) {
        tx.update(alertRef, { status: 'expired', updatedAt: serverTimestamp() });
        return { accepted: false, reason: 'This service request is no longer available.' };
      }

      const booking = bookingSnap.data() as ServiceBooking;
      if (booking.status !== 'searching') {
        tx.update(alertRef, { status: 'expired', updatedAt: serverTimestamp() });
        return {
          accepted: false,
          reason:
            booking.status === 'cancelled'
              ? 'The customer cancelled this request.'
              : 'Another nearby specialist already accepted this job.',
        };
      }

      tx.update(bookingRef, {
        status: 'accepted',
        assignedProviderId: provider.providerId,
        assignedBusinessName: provider.businessName,
        updatedAt: serverTimestamp(),
      });
      tx.update(alertRef, {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });

      return {
        accepted: true,
        reason: `Booking ${booking.bookingNumber} confirmed! Full customer address unlocked.`,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceBookings/${alert.bookingId}`);
  }
}

export async function advanceServiceBookingStatus(
  booking: ServiceBooking,
  nextStatus: ServiceBookingStatus,
  provider?: ServiceProviderProfile | null
): Promise<void> {
  const bookingRef = doc(db, 'serviceBookings', booking.bookingId);
  try {
    const batch = writeBatch(db);
    batch.update(bookingRef, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    if (nextStatus === 'completed' && provider) {
      batch.update(doc(db, 'serviceProviders', provider.providerId), {
        completedJobs: (provider.completedJobs || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceBookings/${booking.bookingId}`);
  }
}

export async function cancelServiceBookingByBuyer(booking: ServiceBooking): Promise<void> {
  try {
    await updateDoc(doc(db, 'serviceBookings', booking.bookingId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `serviceBookings/${booking.bookingId}`);
  }
}

export function sortByTimestampDesc<T extends { createdAt?: Timestamp | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const am = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const bm = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return bm - am;
  });
}
