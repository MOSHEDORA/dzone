import type { User } from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Bike,
  Bot,
  Calendar,
  Car,
  CarTaxiFront,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Droplets,
  Flame,
  Hammer,
  KeyRound,
  Laptop,
  Loader2,
  LocateFixed,
  MapPin,
  Package,
  Paintbrush,
  Radio,
  Scissors,
  Search,
  ShieldCheck,
  Shirt,
  Smartphone,
  Sparkles,
  SprayCan,
  Trees,
  Truck,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatAuthError } from '../lib/firebase';
import { formatINR, formatTimestamp, getDiscountPercent } from '../lib/format';
import {
  createGeoBroadcast,
  detectLocationSmart,
  fetchGeoBroadcasts,
  fetchOnlineGeoVendors,
  geocodeLocationInput,
} from '../lib/geoDispatchClient';
import {
  attachOrdersToPayment,
  fetchPaymentGatewayConfig,
  processRealtimePayment,
  type PaymentGatewayConfig,
  type VerifiedPaymentReceipt,
} from '../lib/paymentClient';
import {
  runPythonSmartSearch,
  type PythonSmartSearchResponse,
} from '../lib/pyModelClient';
import {
  cancelServiceBookingByBuyer,
  createServiceBookingWithAlerts,
  extractPinPrefix,
  haversineKm,
  matchSurroundingProvidersFromList,
  normalizeCityKey,
} from '../lib/serviceEngine';
import {
  getServiceOfferingStock,
  SERVICE_CATEGORY_TILES,
  SERVICE_TIME_SLOTS,
  VALID_SERVICE_CATEGORIES,
  type GeoVendorBroadcast,
  type PaymentMethod,
  type ServiceBooking,
  type ServiceCategory,
  type ServiceOffering,
  type ServiceProviderProfile,
  type UserProfile,
  type VendorLocationProfile,
} from '../types';
import { buildServiceSuggestionPools } from '../lib/suggestionCatalog';
import { AutocompleteInput } from './AutocompleteInput';
import { GeoBroadcastRadarCard } from './GeoBroadcastRadarCard';
import {
  ServiceProvidersRapidoMap,
  type MapSupplierEntry,
} from './ServiceProvidersRapidoMap';
import { SmartImage } from './SmartImage';
import { OlaRapidoSearchRadar } from './OlaRapidoSearchRadar';
import {
  readPersistedWorkspaceTab,
  writePersistedWorkspaceTab,
} from '../lib/sessionState';

export type ServiceBuyerSection = 'find' | 'bookings';

interface ServiceBuyerViewProps {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  onlineProviders: ServiceProviderProfile[];
  liveOfferings: ServiceOffering[];
  loadingServices: boolean;
  buyerBookings: ServiceBooking[];
  activeSection?: ServiceBuyerSection;
  onSectionChange?: (section: ServiceBuyerSection) => void;
  onOpenAuth: () => void;
  onOpenSupplierTab: () => void;
  onNotify: (msg: string) => void;
}

const SERVICE_ICONS: Record<ServiceCategory, typeof Sparkles> = {
  "Women's Salon & Spa": Sparkles,
  "Men's Salon & Grooming": Scissors,
  'AC & Appliance Repair': Wind,
  'Cleaning & Pest Control': SprayCan,
  'Electrician, Plumber & Carpenter': Hammer,
  'Home Painting & Waterproofing': Paintbrush,
  'RO & Water Purifier Care': Droplets,
  'Smart Locks & CCTV Install': ShieldCheck,
  'Mobile & Phone Technician': Smartphone,
  'Laptop & Computer Technician': Laptop,
  'Delivery Boy & Local Courier': Bike,
  'Kooli, Coolie & Daily Helper': Package,
  'Bike & Two-Wheeler Mechanic': Wrench,
  'Car Mechanic & Breakdown Help': Car,
  'Driver on Demand & Auto/Cab': CarTaxiFront,
  'Packers, Movers & Tempo Shifting': Truck,
  'Home Maid, Cook & Babysitter': ChefHat,
  'Laundry, Ironing & Dry Cleaning': Shirt,
  'Tailor & Alteration Specialist': Scissors,
  'Inverter, UPS & Solar Technician': Zap,
  'Welder, Mason & Civil Works': Flame,
  'Gardener, Catering & Event Helper': Trees,
};

const QUICK_PROMPTS = [
  'Broken phone screen repair',
  'Bike puncture or mechanic nearby',
  'Need kooli helper for shifting',
  'Laptop not turning on',
  'AC cooling issue or gas refill',
  'Local delivery boy needed',
];

const BOOKING_STEPS = [
  { key: 'searching', label: 'Pros Notified' },
  { key: 'accepted', label: 'Assigned' },
  { key: 'en_route', label: 'On the Way' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
] as const;

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ServiceBuyerView({
  firebaseUser,
  userProfile,
  onlineProviders,
  liveOfferings,
  loadingServices,
  buyerBookings,
  activeSection,
  onSectionChange,
  onOpenAuth,
  onOpenSupplierTab,
  onNotify,
}: ServiceBuyerViewProps) {
  const [internalSection, setInternalSection] = useState<ServiceBuyerSection>('find');
  const currentSection = activeSection ?? internalSection;
  const setCurrentSection = (sec: ServiceBuyerSection) => {
    setInternalSection(sec);
    onSectionChange?.(sec);
  };

  // Step-by-step guided discovery state:
  // 1 = Describe need / choose service
  // 2 = Enter location / GPS / PIN
  // 3 = Python-matched nearby results & live Rapido map
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(() => {
    const saved = readPersistedWorkspaceTab('serviceBuyerStep');
    return saved === 2 ? 2 : 1;
  });
  const [searchInput, setSearchInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ServiceCategory>(() => {
    const saved = readPersistedWorkspaceTab('serviceBuyerCategory');
    if (
      saved &&
      (saved === 'All' || (VALID_SERVICE_CATEGORIES as readonly string[]).includes(saved))
    ) {
      return saved as 'All' | ServiceCategory;
    }
    return 'All';
  });
  useEffect(() => {
    writePersistedWorkspaceTab('serviceBuyerStep', wizardStep === 3 ? 2 : wizardStep);
  }, [wizardStep]);
  useEffect(() => {
    writePersistedWorkspaceTab('serviceBuyerCategory', selectedCategory);
  }, [selectedCategory]);
  const [showAllCategories, setShowAllCategories] = useState(false);

  // Step 2: Location details
  const [city, setCity] = useState(userProfile?.city || '');
  const [areaName, setAreaName] = useState('');
  const [postalCode, setPostalCode] = useState(userProfile?.postalCode || '');
  const [coords, setCoords] = useState<{ lat: number; lng: number; hasCoords: boolean }>({
    lat: 0,
    lng: 0,
    hasCoords: false,
  });
  const [coordsText, setCoordsText] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);

  // Step 3: Python smart search result (only populated when user completes Step 1 & 2)
  const [searchingPython, setSearchingPython] = useState(false);
  const [pythonResult, setPythonResult] = useState<PythonSmartSearchResponse | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [serverOnlineVendors, setServerOnlineVendors] = useState<VendorLocationProfile[]>([]);

  // Booking modal state
  const [selectedOffering, setSelectedOffering] = useState<ServiceOffering | null>(null);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [serviceAddress, setServiceAddress] = useState('');
  const [scheduledDate, setScheduledDate] = useState(getTodayIso());
  const [scheduledSlot, setScheduledSlot] = useState<string>(SERVICE_TIME_SLOTS[1]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [paymentStageLabel, setPaymentStageLabel] = useState('');
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [serviceBroadcasts, setServiceBroadcasts] = useState<GeoVendorBroadcast[]>([]);

  useEffect(() => {
    if (selectedOffering) {
      void fetchPaymentGatewayConfig().then(setGatewayConfig);
    }
  }, [selectedOffering]);

  const serviceSuggestions = useMemo(
    () => buildServiceSuggestionPools(liveOfferings, onlineProviders, selectedCategory),
    [liveOfferings, onlineProviders, selectedCategory]
  );

  // Live online service providers synced from Geo-Dispatch server
  useEffect(() => {
    let active = true;
    const loadVendors = () => {
      void fetchOnlineGeoVendors('service_provider')
        .then((list) => {
          if (active) setServerOnlineVendors(list);
        })
        .catch(() => {});
    };
    loadVendors();
    const timer = window.setInterval(loadVendors, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setServiceBroadcasts([]);
      return;
    }
    void fetchGeoBroadcasts('buyer', 'service')
      .then((list) => setServiceBroadcasts(list))
      .catch(() => {});
  }, [firebaseUser, buyerBookings.length]);

  const hasSearchingServiceBroadcast = serviceBroadcasts.some((b) => b.status === 'searching');
  useEffect(() => {
    if (!firebaseUser || !hasSearchingServiceBroadcast) return;
    const timer = window.setInterval(() => {
      void fetchGeoBroadcasts('buyer', 'service')
        .then((list) => setServiceBroadcasts(list))
        .catch(() => {});
    }, 6000);
    return () => window.clearInterval(timer);
  }, [firebaseUser, hasSearchingServiceBroadcast]);

  const serviceBroadcastByBookingId = useMemo(() => {
    const map: Record<string, GeoVendorBroadcast> = {};
    for (const b of serviceBroadcasts) {
      map[b.referenceId] = b;
    }
    return map;
  }, [serviceBroadcasts]);

  useEffect(() => {
    if (userProfile?.city && !city) setCity(userProfile.city);
    if (userProfile?.postalCode && !postalCode) setPostalCode(userProfile.postalCode);
    if (userProfile?.displayName) setBuyerName(userProfile.displayName);
    if (userProfile?.phone) setBuyerPhone(userProfile.phone);
    if (userProfile?.addressLine) setServiceAddress(userProfile.addressLine);
  }, [userProfile, city, postalCode]);

  const handleDetectGps = async () => {
    setLocatingGps(true);
    setStepError(null);
    try {
      const loc = await detectLocationSmart({ city, postalCode, areaName });
      setCoords({
        lat: loc.lat,
        lng: loc.lng,
        hasCoords: true,
      });
      setCoordsText(`${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`);
      if (loc.city) setCity(loc.city);
      if (loc.areaName) setAreaName(loc.areaName);
      if (loc.postalCode) setPostalCode(loc.postalCode);
      if (!serviceAddress.trim() && loc.formattedAddress) {
        setServiceAddress(loc.formattedAddress.slice(0, 180));
      } else if (!serviceAddress.trim() && loc.areaName) {
        setServiceAddress(loc.areaName);
      }
      onNotify(loc.message);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Enter your City & PIN code to match nearby specialists.'
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const handlePinTypedLocation = async () => {
    const cleanCity = city.trim();
    const cleanArea = areaName.trim();
    const cleanPin = postalCode.trim();
    if (!cleanCity && !cleanArea && !cleanPin) {
      setStepError('Type a City, Area, or PIN code first (e.g. Rajahmundry, 533101).');
      return;
    }
    setStepError(null);
    setLocatingGps(true);
    try {
      const geo = await geocodeLocationInput({
        city: cleanCity,
        areaName: cleanArea,
        postalCode: cleanPin,
      });
      if (geo && (Math.abs(geo.lat) > 0.001 || Math.abs(geo.lng) > 0.001)) {
        setCoords({ lat: geo.lat, lng: geo.lng, hasCoords: true });
        setCoordsText(`${geo.lat.toFixed(5)}, ${geo.lng.toFixed(5)}`);
        if (!cleanCity && geo.city) setCity(geo.city);
        if (!cleanArea && geo.areaName) setAreaName(geo.areaName);
        if (!cleanPin && geo.postalCode) setPostalCode(geo.postalCode);
        onNotify(
          `Pinned location: ${[cleanArea || geo.areaName, cleanCity || geo.city, cleanPin || geo.postalCode]
            .filter(Boolean)
            .join(', ')}.`
        );
      } else {
        onNotify(
          `Using typed location: ${[cleanArea, cleanCity, cleanPin].filter(Boolean).join(', ')}.`
        );
      }
    } catch {
      onNotify(
        `Using typed location: ${[cleanArea, cleanCity, cleanPin].filter(Boolean).join(', ')}.`
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const clearStaleCoordsOnManualEdit = () => {
    if (coords.hasCoords || coordsText.trim()) {
      setCoords({ lat: 0, lng: 0, hasCoords: false });
      setCoordsText('');
    }
  };

  // Step 1 -> Step 2 transition
  const handleProceedToLocation = () => {
    setStepError(null);
    if (!searchInput.trim() && selectedCategory === 'All') {
      setStepError('Describe what you need in the search bar or choose a service category first.');
      return;
    }
    setWizardStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Step 2 -> Step 3: Run Python Smart Search + Geocoding ONLY after user submits all details
  const handleRunNearbyPythonSearch = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setStepError(null);

    let nextLat = coords.lat;
    let nextLng = coords.lng;
    let nextHasCoords = coords.hasCoords;

    // Parse manual "lat, lng" if typed
    const rawCoordsMatch = coordsText
      .trim()
      .match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (rawCoordsMatch) {
      const parsedLat = Number(rawCoordsMatch[1]);
      const parsedLng = Number(rawCoordsMatch[2]);
      if (parsedLat >= -90 && parsedLat <= 90 && parsedLng >= -180 && parsedLng <= 180) {
        nextLat = parsedLat;
        nextLng = parsedLng;
        nextHasCoords = true;
        setCoords({ lat: parsedLat, lng: parsedLng, hasCoords: true });
      }
    }

    if (!city.trim() && !postalCode.trim() && !areaName.trim() && !nextHasCoords) {
      setStepError('Enter your City, Area, PIN code, or tap Use My GPS so we can find specialists near you.');
      return;
    }

    const searchStartedAt = Date.now();
    setSearchingPython(true);
    try {
      // Geocode if coordinates are not yet locked
      let resolvedCity = city.trim();
      let resolvedArea = areaName.trim();
      let resolvedPin = postalCode.trim();

      if (!nextHasCoords && (resolvedCity || resolvedPin || resolvedArea)) {
        try {
          const geo = await geocodeLocationInput({
            city: resolvedCity,
            areaName: resolvedArea,
            postalCode: resolvedPin,
          });
          if (geo && (Math.abs(geo.lat) > 0.001 || Math.abs(geo.lng) > 0.001)) {
            nextLat = geo.lat;
            nextLng = geo.lng;
            nextHasCoords = true;
            if (!resolvedCity && geo.city) resolvedCity = geo.city;
            if (!resolvedArea && geo.areaName) resolvedArea = geo.areaName;
            if (!resolvedPin && geo.postalCode) resolvedPin = geo.postalCode;
          }
        } catch {
          // Non-blocking fallback handled by Python/server endpoint
        }
      }

      let pyRes: PythonSmartSearchResponse;
      try {
        pyRes = await runPythonSmartSearch({
          query: searchInput.trim(),
          mode: 'service',
          category: selectedCategory === 'All' ? '' : selectedCategory,
          city: resolvedCity,
          areaName: resolvedArea,
          postalCode: resolvedPin,
          lat: nextLat,
          lng: nextLng,
          hasCoords: nextHasCoords,
        });
      } catch {
        const cleanQ = searchInput.trim();
        const budgetMatch = cleanQ
          .toLowerCase()
          .match(/\b(?:under|below|within|max|upto|up\s*to|less\s*than)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})\b/);
        const parsedBudget = budgetMatch ? Number(budgetMatch[1]) : null;
        const primaryCat = selectedCategory === 'All' ? '' : selectedCategory;
        const keywords = Array.from(
          new Set(
            cleanQ
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter((w) => w.length >= 2 && !/^\d+$/.test(w))
          )
        ).slice(0, 8);
        pyRes = {
          ok: true,
          mode: 'service',
          query: cleanQ,
          primaryCategory: primaryCat,
          matchedCategories: primaryCat ? [{ category: primaryCat, confidence: 0.99 }] : [],
          extractedKeywords: keywords,
          detectedMaxPrice:
            parsedBudget && parsedBudget >= 20 && parsedBudget <= 500000 ? parsedBudget : null,
          summary: primaryCat
            ? `Showing nearby ${primaryCat} specialists near ${[resolvedArea, resolvedCity, resolvedPin].filter(Boolean).join(', ') || 'your location'}.`
            : `Showing nearby specialists near ${[resolvedArea, resolvedCity, resolvedPin].filter(Boolean).join(', ') || 'your location'}.`,
          resolvedLocation: {
            city: resolvedCity,
            areaName: resolvedArea,
            postalCode: resolvedPin,
            lat: nextHasCoords ? nextLat : 0,
            lng: nextHasCoords ? nextLng : 0,
            hasCoords: nextHasCoords,
            coordsSource: nextHasCoords ? 'gps' : 'default',
          },
          nearbyVendorMatches: [],
        };
      }

      setPythonResult(pyRes);

      if (pyRes.resolvedLocation) {
        if (pyRes.resolvedLocation.city && !city.trim()) setCity(pyRes.resolvedLocation.city);
        if (pyRes.resolvedLocation.areaName && !areaName.trim()) {
          setAreaName(pyRes.resolvedLocation.areaName);
        }
        if (pyRes.resolvedLocation.postalCode && !postalCode.trim()) {
          setPostalCode(pyRes.resolvedLocation.postalCode);
        }
        if (pyRes.resolvedLocation.hasCoords) {
          setCoords({
            lat: pyRes.resolvedLocation.lat,
            lng: pyRes.resolvedLocation.lng,
            hasCoords: true,
          });
          setCoordsText(
            `${pyRes.resolvedLocation.lat.toFixed(5)}, ${pyRes.resolvedLocation.lng.toFixed(5)}`
          );
        }
      }

      if (
        selectedCategory === 'All' &&
        pyRes.primaryCategory &&
        (VALID_SERVICE_CATEGORIES as readonly string[]).includes(pyRes.primaryCategory)
      ) {
        setSelectedCategory(pyRes.primaryCategory as ServiceCategory);
      }

      const elapsed = Date.now() - searchStartedAt;
      if (elapsed < 1250) {
        await new Promise((resolve) => window.setTimeout(resolve, 1250 - elapsed));
      }

      setWizardStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg =
        err instanceof Error && err.message && err.message !== '[object Object]'
          ? err.message
          : 'Unable to complete nearby search right now. Please try again.';
      setStepError(msg);
    } finally {
      setSearchingPython(false);
    }
  };

  // Merge Firestore onlineProviders + server geo-dispatch online vendors
  const mergedOnlineProviders = useMemo<ServiceProviderProfile[]>(() => {
    const byId: Record<string, ServiceProviderProfile> = {};

    for (const p of onlineProviders) {
      if (!p.isOnline) continue;
      byId[p.providerId] = {
        ...p,
        cityKey: p.cityKey || normalizeCityKey(p.city || ''),
        pinPrefix:
          p.pinPrefix && p.pinPrefix !== '000'
            ? p.pinPrefix
            : extractPinPrefix(p.postalCode || ''),
      };
    }

    for (const v of serverOnlineVendors) {
      if (!v.isOnline) continue;
      const validCategories = (v.categories || []).filter((c): c is ServiceCategory =>
        (VALID_SERVICE_CATEGORIES as readonly string[]).includes(c)
      );
      const existing = byId[v.vendorId];
      const serverHasRealCoords =
        Math.abs(v.lat) > 0.001 &&
        Math.abs(v.lng) > 0.001 &&
        (v.hasCoords ||
          v.coordsSource === 'gps' ||
          v.coordsSource === 'google_maps' ||
          v.coordsSource === 'city_lookup');

      if (existing) {
        const firestoreHasRealCoords =
          existing.hasCoords &&
          (Math.abs(existing.lat) > 0.001 || Math.abs(existing.lng) > 0.001);
        const useServerCoords =
          serverHasRealCoords &&
          (!firestoreHasRealCoords ||
            v.coordsSource === 'gps' ||
            v.coordsSource === 'google_maps');
        const nextCity = v.city || existing.city;
        const nextArea = v.areaName || existing.areaName;
        const nextPin = v.postalCode || existing.postalCode;
        byId[v.vendorId] = {
          ...existing,
          city: nextCity,
          cityKey: normalizeCityKey(nextCity || nextArea),
          areaName: nextArea,
          postalCode: nextPin,
          pinPrefix: extractPinPrefix(nextPin),
          lat: useServerCoords ? v.lat : existing.lat,
          lng: useServerCoords ? v.lng : existing.lng,
          hasCoords: useServerCoords ? true : existing.hasCoords,
          radiusKm: Math.max(existing.radiusKm || 15, v.baseRadiusKm || 15),
          categories:
            existing.categories.length > 0
              ? existing.categories
              : validCategories.length > 0
                ? validCategories
                : ['AC & Appliance Repair'],
        };
      } else {
        const nextCity = v.city || v.areaName || 'India';
        byId[v.vendorId] = {
          providerId: v.vendorId,
          businessName: v.businessName || 'Service Partner',
          ownerName: v.ownerName || v.businessName || 'Specialist',
          categories:
            validCategories.length > 0 ? validCategories : ['AC & Appliance Repair'],
          city: nextCity,
          cityKey: normalizeCityKey(nextCity),
          areaName: v.areaName || nextCity,
          postalCode: v.postalCode || '',
          pinPrefix: extractPinPrefix(v.postalCode || ''),
          lat: v.lat,
          lng: v.lng,
          hasCoords: serverHasRealCoords || Math.abs(v.lat) > 0.001,
          radiusKm: Math.max(5, Math.min(100, v.baseRadiusKm || 15)),
          experienceYears: 1,
          isOnline: true,
          completedJobs: 0,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        };
      }
    }

    return Object.values(byId);
  }, [onlineProviders, serverOnlineVendors]);

  // Categories matched by Python or explicitly chosen by user
  const effectiveMatchedCategories = useMemo<ServiceCategory[]>(() => {
    const out: ServiceCategory[] = [];
    if (selectedCategory !== 'All') out.push(selectedCategory);
    if (pythonResult?.matchedCategories) {
      for (const m of pythonResult.matchedCategories) {
        if (
          (VALID_SERVICE_CATEGORIES as readonly string[]).includes(m.category) &&
          !out.includes(m.category as ServiceCategory)
        ) {
          out.push(m.category as ServiceCategory);
        }
      }
    }
    return out;
  }, [selectedCategory, pythonResult]);

  // Step 3: Build ranked nearby map entries using Python categories + distance
  const mapSupplierEntries = useMemo<MapSupplierEntry[]>(() => {
    const hasFilterLocation = Boolean(city.trim() || postalCode.trim() || coords.hasCoords);
    const matchedById: Record<
      string,
      ReturnType<typeof matchSurroundingProvidersFromList>[number]
    > = {};

    const catsToQuery: Array<'All' | ServiceCategory> =
      effectiveMatchedCategories.length > 0 ? effectiveMatchedCategories : ['All'];

    if (hasFilterLocation) {
      for (const cat of catsToQuery) {
        const list = matchSurroundingProvidersFromList(mergedOnlineProviders, {
          category: cat,
          city,
          postalCode,
          lat: coords.lat,
          lng: coords.lng,
          hasCoords: coords.hasCoords,
        });
        for (const item of list) {
          if (!matchedById[item.provider.providerId]) {
            matchedById[item.provider.providerId] = item;
          }
        }
      }
    }

    const offeringsByProvider: Record<string, { count: number; minPrice: number | null }> = {};
    for (const off of liveOfferings) {
      const prev = offeringsByProvider[off.providerId] || { count: 0, minPrice: null };
      prev.count += 1;
      prev.minPrice = prev.minPrice === null ? off.price : Math.min(prev.minPrice, off.price);
      offeringsByProvider[off.providerId] = prev;
    }

    const categoryFilteredProviders = mergedOnlineProviders.filter((p) => {
      if (effectiveMatchedCategories.length === 0) return true;
      return (
        Array.isArray(p.categories) &&
        p.categories.some((c) => effectiveMatchedCategories.includes(c))
      );
    });

    const entries: MapSupplierEntry[] = categoryFilteredProviders.map((provider) => {
      const m = matchedById[provider.providerId];
      const offStat = offeringsByProvider[provider.providerId] || { count: 0, minPrice: null };
      const buyerValid =
        coords.hasCoords && (Math.abs(coords.lat) > 0.001 || Math.abs(coords.lng) > 0.001);
      const provValid = Math.abs(provider.lat) > 0.001 || Math.abs(provider.lng) > 0.001;
      const dist =
        m && m.distanceKm >= 0
          ? m.distanceKm
          : buyerValid && provValid
            ? haversineKm(coords.lat, coords.lng, provider.lat, provider.lng)
            : -1;

      return {
        provider,
        distanceKm: dist,
        matchReason: m ? m.matchReason : 'Active Online',
        isNearbyMatch: hasFilterLocation ? Boolean(m) : true,
        offeringCount: offStat.count,
        startingPrice: offStat.minPrice,
      };
    });

    return entries.sort((a, b) => {
      if (a.isNearbyMatch !== b.isNearbyMatch) return a.isNearbyMatch ? -1 : 1;
      if (a.distanceKm >= 0 && b.distanceKm >= 0 && a.distanceKm !== b.distanceKm) {
        return a.distanceKm - b.distanceKm;
      }
      return (b.provider.completedJobs || 0) - (a.provider.completedJobs || 0);
    });
  }, [mergedOnlineProviders, liveOfferings, effectiveMatchedCategories, city, postalCode, coords]);

  const distanceByProviderId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of mapSupplierEntries) {
      if (e.distanceKm >= 0) map[e.provider.providerId] = e.distanceKm;
    }
    if (pythonResult?.nearbyVendorMatches) {
      for (const m of pythonResult.nearbyVendorMatches) {
        if (map[m.vendorId] === undefined) map[m.vendorId] = m.distanceKm;
      }
    }
    return map;
  }, [mapSupplierEntries, pythonResult]);

  // Step 3: Filter & rank live service packages by Python categories, keywords, budget, and distance
  const matchedOfferings = useMemo(() => {
    const kws = pythonResult?.extractedKeywords || [];
    const maxPrice = pythonResult?.detectedMaxPrice ?? null;
    const cityNorm = normalizeCityKey(city);

    const scored = liveOfferings
      .filter((svc) => {
        if (maxPrice !== null && svc.price > maxPrice) return false;
        if (effectiveMatchedCategories.length === 0 && kws.length === 0) return true;
        const catMatch = effectiveMatchedCategories.includes(svc.category);
        const hay = `${svc.title} ${svc.description} ${svc.category} ${svc.businessName} ${svc.city}`.toLowerCase();
        const kwMatch = kws.some((k) => hay.includes(k.toLowerCase()));
        return catMatch || kwMatch;
      })
      .map((svc) => {
        const dist = distanceByProviderId[svc.providerId] ?? -1;
        const sameCity = cityNorm && normalizeCityKey(svc.city) === cityNorm;
        const primaryCatBonus =
          effectiveMatchedCategories[0] && svc.category === effectiveMatchedCategories[0] ? 2 : 0;
        const score = primaryCatBonus + (sameCity ? 1.5 : 0) + (dist >= 0 ? Math.max(0, 2 - dist / 20) : 0);
        return { svc, dist, score };
      });

    scored.sort((a, b) => {
      if (a.dist >= 0 && b.dist >= 0 && a.dist !== b.dist) return a.dist - b.dist;
      return b.score - a.score;
    });

    return scored;
  }, [liveOfferings, pythonResult, effectiveMatchedCategories, distanceByProviderId, city]);

  const handleBookFromMapProvider = (entry: MapSupplierEntry) => {
    const { provider } = entry;
    const providerOffering = liveOfferings.find(
      (o) =>
        o.providerId === provider.providerId &&
        getServiceOfferingStock(o) > 0 &&
        (effectiveMatchedCategories.length === 0 || effectiveMatchedCategories.includes(o.category))
    );
    if (providerOffering) {
      openBookingModal(providerOffering);
      return;
    }

    const chosenCategory: ServiceCategory =
      effectiveMatchedCategories.find((c) => provider.categories.includes(c)) ||
      provider.categories[0] ||
      'AC & Appliance Repair';

    const directDraftOffering: ServiceOffering = {
      offeringId: 'direct_request',
      providerId: provider.providerId,
      businessName: provider.businessName,
      category: chosenCategory,
      title: `${chosenCategory} — Direct Visit & Inspection`,
      description: `Direct doorstep service request dispatched to ${provider.businessName} (${
        [provider.areaName, provider.city].filter(Boolean).join(', ')
      } · PIN ${provider.postalCode}) and nearby online specialists.`,
      durationMins: 60,
      price: 499,
      mrp: 599,
      warrantyDays: 15,
      city: provider.city,
      stock: 10,
      lastBookingId: '',
      status: 'active',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    openBookingModal(directDraftOffering);
  };

  const selectedMatchedPros = useMemo(() => {
    if (!selectedOffering) return [];
    const matched = matchSurroundingProvidersFromList(mergedOnlineProviders, {
      category: selectedOffering.category,
      city,
      postalCode,
      lat: coords.lat,
      lng: coords.lng,
      hasCoords: coords.hasCoords,
    });
    if (!matched.some((m) => m.provider.providerId === selectedOffering.providerId)) {
      const ownerOnline = mergedOnlineProviders.find(
        (p) => p.providerId === selectedOffering.providerId && p.isOnline
      );
      if (ownerOnline) {
        return [{ provider: ownerOnline, distanceKm: -1, matchReason: 'Same City' as const }, ...matched];
      }
    }
    return matched;
  }, [selectedOffering, mergedOnlineProviders, city, postalCode, coords]);

  const openBookingModal = (offering: ServiceOffering) => {
    if (getServiceOfferingStock(offering) <= 0) {
      onNotify(`"${offering.title}" is currently out of stock.`);
      return;
    }
    if (!firebaseUser) {
      onOpenAuth();
      onNotify('Sign in with Google to book home services and alert nearby professionals.');
      return;
    }
    setBookingError(null);
    setBuyerName(userProfile?.displayName || firebaseUser.displayName || '');
    setBuyerPhone(userProfile?.phone || '');
    setServiceAddress(
      serviceAddress.trim() || userProfile?.addressLine || areaName.trim() || ''
    );
    setSelectedOffering(offering);
  };

  const handleConfirmBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedOffering) return;
    setBookingError(null);

    if (buyerName.trim().length < 2) {
      setBookingError('Enter your name.');
      return;
    }
    if (buyerPhone.trim().length < 6) {
      setBookingError('Enter a valid phone number so the assigned specialist can reach you.');
      return;
    }
    if (serviceAddress.trim().length < 4 || city.trim().length < 2 || postalCode.trim().length < 4) {
      setBookingError('Enter complete service address, city, and PIN code.');
      return;
    }

    setSubmitting(true);
    try {
      let verifiedReceipt: VerifiedPaymentReceipt | null = null;
      if (paymentMethod === 'UPI' || paymentMethod === 'CARD') {
        setPaymentStageLabel(
          paymentMethod === 'UPI'
            ? 'Opening Real-Time UPI Checkout...'
            : 'Opening Secure Card Checkout...'
        );
        verifiedReceipt = await processRealtimePayment({
          amountInr: selectedOffering.price,
          method: paymentMethod,
          purpose: 'service_booking',
          description: `${selectedOffering.title} (${scheduledDate})`,
          customerName: buyerName,
          customerEmail: userProfile?.email || firebaseUser.email || undefined,
          customerPhone: buyerPhone,
        });
      }

      setPaymentStageLabel('Notifying Nearby Pros...');
      const result = await createServiceBookingWithAlerts({
        buyerId: firebaseUser.uid,
        buyerName,
        buyerPhone,
        serviceAddress,
        city,
        postalCode,
        lat: coords.lat,
        lng: coords.lng,
        hasCoords: coords.hasCoords,
        category: selectedOffering.category,
        serviceTitle: selectedOffering.title,
        packageId: selectedOffering.offeringId,
        offeringProviderId: selectedOffering.providerId,
        durationMins: selectedOffering.durationMins,
        price: selectedOffering.price,
        paymentMethod,
        scheduledDate,
        scheduledSlot,
        notes,
      });

      if (verifiedReceipt) {
        void attachOrdersToPayment(verifiedReceipt.paymentId, [result.bookingNumber]);
      }

      void createGeoBroadcast({
        broadcastType: 'service',
        referenceId: result.bookingId,
        referenceNumber: result.bookingNumber,
        category: selectedOffering.category,
        title: selectedOffering.title,
        itemSummary: `${scheduledDate} · ${scheduledSlot}`,
        amount: selectedOffering.price,
        paymentMethod,
        preferredVendorId: selectedOffering.providerId,
        buyerName,
        buyerPhone,
        buyerAddress: serviceAddress,
        buyerCity: city,
        buyerPostalCode: postalCode,
        buyerLat: coords.lat,
        buyerLng: coords.lng,
        buyerHasGps: coords.hasCoords,
      })
        .then((created) => {
          setServiceBroadcasts((prev) => [
            created,
            ...prev.filter((b) => b.broadcastId !== created.broadcastId),
          ]);
        })
        .catch(() => {});

      setSelectedOffering(null);
      setNotes('');
      setCurrentSection('bookings');
      const paidPrefix = verifiedReceipt
        ? `Paid via ${verifiedReceipt.instrumentSummary} (${verifiedReceipt.paymentId}) · `
        : '';
      onNotify(
        result.notifiedCount > 0
          ? `${paidPrefix}Booked ${result.bookingNumber}! Notified ${result.notifiedCount} nearest service ${
              result.notifiedCount === 1 ? 'owner' : 'owners'
            }.`
          : `${paidPrefix}Booked ${result.bookingNumber}! Expanding-radius nearby search started from ${city} (${postalCode}).`
      );
    } catch (err) {
      setBookingError(formatAuthError(err));
    } finally {
      setSubmitting(false);
      setPaymentStageLabel('');
    }
  };

  const handleCancelBooking = async (booking: ServiceBooking) => {
    setCancellingId(booking.bookingId);
    try {
      await cancelServiceBookingByBuyer(booking);
      onNotify(`Booking ${booking.bookingNumber} cancelled.`);
    } catch (err) {
      onNotify(formatAuthError(err));
    } finally {
      setCancellingId(null);
    }
  };

  // Filtered category list in Step 1 based on what user typed
  const visibleCategoryTiles = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (q) {
      const direct = SERVICE_CATEGORY_TILES.filter(
        (t) =>
          t.id.toLowerCase().includes(q) ||
          t.shortTitle.toLowerCase().includes(q) ||
          t.subtitle.toLowerCase().includes(q)
      );
      if (direct.length > 0) return direct;
    }
    return showAllCategories ? SERVICE_CATEGORY_TILES : SERVICE_CATEGORY_TILES.slice(0, 12);
  }, [searchInput, showAllCategories]);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {currentSection === 'find' ? (
        <div>
          {/* Clean Step Progress Bar */}
          <div className="mb-6 pb-5 border-b border-[#E7E3DC]">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#9E1B32]">
                  Service Buyer · Guided Search
                </p>
                <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-medium text-[#171514]">
                  {wizardStep === 1 && 'Step 1: What service do you need?'}
                  {wizardStep === 2 && 'Step 2: Where do you need the service?'}
                  {wizardStep === 3 && 'Step 3: Matching Specialists Near You'}
                </h1>
              </div>
              <button
                type="button"
                onClick={onOpenSupplierTab}
                className="text-xs font-medium text-[#5C564E] hover:text-[#9E1B32] inline-flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Bot className="w-3.5 h-3.5 text-[#9E1B32]" />
                Want to offer services? Switch to Service Supplier
              </button>
            </div>

            <ol className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { step: 1 as const, label: 'Choose Service' },
                { step: 2 as const, label: 'Set Location' },
                { step: 3 as const, label: 'Nearby Results & Map' },
              ].map((item) => {
                const isActive = wizardStep === item.step;
                const isCompleted = wizardStep > item.step;
                const clickable = item.step < wizardStep || (item.step === 3 && pythonResult !== null);
                return (
                  <li key={item.step}>
                    <button
                      type="button"
                      disabled={!clickable}
                      onClick={() => clickable && setWizardStep(item.step)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-[#171514] text-white border-[#171514]'
                          : isCompleted
                            ? 'bg-white text-[#171514] border-[#DCD6CC] hover:border-[#171514]'
                            : 'bg-[#FAF9F7] text-[#8B8379] border-[#EBE6DD] cursor-default'
                      }`}
                    >
                      <span className="text-[11px] font-mono uppercase tracking-wider block opacity-75">
                        Step {item.step}
                      </span>
                      <span className="text-xs sm:text-sm font-medium block truncate mt-0.5">
                        {item.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {stepError && (
            <div className="mb-5 p-3.5 rounded-lg bg-[#FDF4F5] border border-[#ECCAD0] text-xs sm:text-sm text-[#8B1A2D]">
              {stepError}
            </div>
          )}

          {/* STEP 1: PYTHON SMART SEARCH + SERVICE SELECTION */}
          {wizardStep === 1 && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-[#E7E3DC] p-5 sm:p-6">
                <label
                  htmlFor="python-service-search"
                  className="block text-sm font-semibold text-[#171514]"
                >
                  Describe what you need (Python Smart Search)
                </label>
                <p className="text-xs text-[#6E675F] mt-1">
                  Type naturally in English or local terms — Python will match the right specialist
                  and budget before searching near you.
                </p>

                <div className="mt-3.5 flex flex-col sm:flex-row gap-2.5">
                  <AutocompleteInput
                    wrapperClassName="flex-1"
                    value={searchInput}
                    onChange={(val) => {
                      setSearchInput(val);
                      setStepError(null);
                    }}
                    onSelectOption={(opt) => {
                      if (opt.group === 'Service Category') {
                        setSelectedCategory(opt.value as ServiceCategory);
                        setSearchInput('');
                      } else {
                        setSearchInput(opt.value);
                      }
                      setStepError(null);
                    }}
                    suggestions={serviceSuggestions.universalServiceSearch}
                    maxVisible={12}
                    leftIcon={<Search className="w-4 h-4 text-[#787168]" />}
                    rightSlot={
                      searchInput ? (
                        <button
                          type="button"
                          onClick={() => setSearchInput('')}
                          aria-label="Clear search"
                          className="text-[#787168] hover:text-[#171514] p-1 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : undefined
                    }
                    placeholder="Type service, issue or category (e.g. broken phone screen, bike puncture, kooli, AC repair...)"
                    ariaLabel="Search services and categories"
                    className="w-full h-12 pl-10 pr-9 rounded-lg border border-[#DCD6CC] bg-[#FAF9F7] focus:bg-white text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
                  />
                  <button
                    type="button"
                    onClick={handleProceedToLocation}
                    className="h-12 px-6 rounded-lg bg-[#9E1B32] hover:bg-[#7D1427] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors shrink-0"
                  >
                    <span>Next: Location</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick example prompts */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[#787168] mr-1">Try:</span>
                  {QUICK_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setSearchInput(sample);
                        setStepError(null);
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#FAF9F7] border border-[#E7E3DC] hover:border-[#171514] text-xs text-[#4A453F] hover:text-[#171514] transition-colors"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Service Category Selection */}
              <div className="bg-white rounded-xl border border-[#E7E3DC] p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#171514]">
                      Or pick a service category ({SERVICE_CATEGORY_TILES.length} available)
                    </h2>
                    <p className="text-xs text-[#6E675F] mt-0.5">
                      {selectedCategory !== 'All'
                        ? `Selected: ${selectedCategory}`
                        : 'Optional if you already typed above — selecting a category sharpens nearby matching.'}
                    </p>
                  </div>
                  {selectedCategory !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('All')}
                      className="text-xs font-medium text-[#9E1B32] hover:underline self-start"
                    >
                      Clear selection
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleCategoryTiles.map((tile) => {
                    const Icon = SERVICE_ICONS[tile.id] || Wrench;
                    const active = selectedCategory === tile.id;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(active ? 'All' : tile.id);
                          setStepError(null);
                        }}
                        className={`group text-left p-2.5 rounded-xl border transition-all flex items-center gap-3 cursor-pointer ${
                          active
                            ? 'bg-[#171514] text-white border-[#171514] ring-2 ring-[#9E1B32]/35'
                            : 'bg-[#FAF9F7] text-[#171514] border-[#E7E3DC] hover:border-[#171514] hover:bg-white hover:shadow-sm'
                        }`}
                      >
                        <div className="relative w-16 h-16 rounded-lg overflow-hidden shrink-0 border border-black/10 bg-white">
                          <SmartImage
                            src={tile.thumbnailUrl}
                            fallbackSrc={tile.thumbnailFallbackUrl}
                            alt={tile.shortTitle}
                            fallbackLabel={tile.shortTitle}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <span
                            className="absolute bottom-1 left-1 w-5 h-5 rounded-md flex items-center justify-center text-white shadow-sm"
                            style={{ background: tile.orbGradient }}
                          >
                            <Icon className="w-3 h-3" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold truncate">{tile.shortTitle}</span>
                            {active && <Check className="w-4 h-4 text-[#F3D1D6] shrink-0" />}
                          </div>
                          <p
                            className={`text-xs mt-0.5 line-clamp-2 ${
                              active ? 'text-white/75' : 'text-[#6E675F]'
                            }`}
                          >
                            {tile.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {!searchInput.trim() && SERVICE_CATEGORY_TILES.length > 12 && (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllCategories((prev) => !prev)}
                      className="h-10 px-4 rounded-md border border-[#DCD6CC] bg-white hover:border-[#171514] text-xs font-medium text-[#171514]"
                    >
                      {showAllCategories
                        ? 'Show Fewer Categories'
                        : `View All ${SERVICE_CATEGORY_TILES.length} Categories (+${SERVICE_CATEGORY_TILES.length - 12} more)`}
                    </button>
                  </div>
                )}

                <div className="mt-6 pt-5 border-t border-[#EFEAE1] flex items-center justify-between gap-4">
                  <span className="text-xs text-[#6E675F]">
                    {selectedCategory !== 'All'
                      ? `Ready: ${selectedCategory}`
                      : searchInput.trim()
                        ? `Ready: "${searchInput.trim()}"`
                        : 'Select a service or type above to continue'}
                  </span>
                  <button
                    type="button"
                    onClick={handleProceedToLocation}
                    className="h-11 px-6 rounded-lg bg-[#171514] hover:bg-[#9E1B32] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <span>Continue to Location</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: ENTER LOCATION DETAILS (CITY / AREA / PIN / GPS) */}
          {wizardStep === 2 && (
            <form
              onSubmit={(e) => void handleRunNearbyPythonSearch(e)}
              className="bg-white rounded-xl border border-[#E7E3DC] p-5 sm:p-7 space-y-6"
            >
              {/* Selected Service Recap */}
              <div className="pb-4 border-b border-[#EFEAE1] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#787168]">
                    Your Request
                  </p>
                  <p className="text-sm sm:text-base font-medium text-[#171514] mt-0.5">
                    {selectedCategory !== 'All' ? selectedCategory : 'Smart Python Match'}
                    {searchInput.trim() ? ` · "${searchInput.trim()}"` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWizardStep(1)}
                  className="text-xs font-medium text-[#9E1B32] hover:underline inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Change Service
                </button>
              </div>

              {/* Flexible Location Entry: Any City/Area/PIN or Optional GPS */}
              <div className="p-4 rounded-lg bg-[#FAF9F7] border border-[#E7E3DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#171514]">
                    Search any City, Area or PIN (GPS is optional)
                  </p>
                  <p className="text-xs text-[#6E675F] mt-0.5">
                    {coords.hasCoords
                      ? `Location pinned (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}) — edit City/Area/PIN below anytime to search another city.`
                      : 'You can search any city (e.g. search Rajahmundry even while in Kakinada) by typing below, or use your current GPS.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handlePinTypedLocation()}
                    disabled={locatingGps || (!city.trim() && !areaName.trim() && !postalCode.trim())}
                    className="h-10 px-3.5 rounded-md bg-white border border-[#171514] hover:bg-[#171514] hover:text-white text-[#171514] text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Pin Entered City</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDetectGps()}
                    disabled={locatingGps}
                    className="h-10 px-3.5 rounded-md bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    <LocateFixed className="w-4 h-4" />
                    <span>{locatingGps ? 'Locating...' : 'Use Current GPS'}</span>
                  </button>
                </div>
              </div>

              {/* Clean Location Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                    City *
                  </label>
                  <AutocompleteInput
                    value={city}
                    onChange={(val) => {
                      setCity(val);
                      clearStaleCoordsOnManualEdit();
                    }}
                    suggestions={serviceSuggestions.cities}
                    maxVisible={10}
                    leftIcon={<MapPin className="w-4 h-4 text-[#9E1B32]" />}
                    placeholder="e.g. Rajahmundry, Kakinada, Hyderabad"
                    className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#DCD6CC] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                    Area / Locality
                  </label>
                  <AutocompleteInput
                    value={areaName}
                    onChange={(val) => {
                      setAreaName(val);
                      clearStaleCoordsOnManualEdit();
                    }}
                    suggestions={serviceSuggestions.areas}
                    maxVisible={10}
                    placeholder="e.g. Danavaipeta, Main Road"
                    className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                    PIN Code
                  </label>
                  <AutocompleteInput
                    value={postalCode}
                    onChange={(val) => {
                      setPostalCode(val);
                      clearStaleCoordsOnManualEdit();
                    }}
                    suggestions={serviceSuggestions.postalCodes}
                    maxVisible={8}
                    placeholder="e.g. 533101"
                    className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm font-mono tabular-nums text-[#171514] focus:outline-none focus:border-[#171514]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                  Exact Coordinates (Optional — auto-filled by GPS or PIN)
                </label>
                <input
                  type="text"
                  value={coordsText}
                  onChange={(e) => setCoordsText(e.target.value)}
                  placeholder="Lat, Lng (e.g. 17.4483, 78.3915)"
                  className="w-full sm:w-80 h-10 px-3 rounded-lg border border-[#DCD6CC] text-xs font-mono tabular-nums text-[#171514] focus:outline-none focus:border-[#171514]"
                />
              </div>

              {searchingPython && (
                <OlaRapidoSearchRadar
                  mode="service"
                  scanning={true}
                  query={
                    searchInput.trim() ||
                    (selectedCategory !== 'All' ? selectedCategory : 'Nearby Specialists')
                  }
                  locationLabel={
                    [areaName.trim(), city.trim(), postalCode.trim()]
                      .filter(Boolean)
                      .join(', ') || 'Your GPS Location'
                  }
                />
              )}

              <div className="pt-4 border-t border-[#EFEAE1] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setWizardStep(1)}
                  className="h-11 px-4 rounded-lg border border-[#DCD6CC] text-sm font-medium text-[#4A453F] hover:border-[#171514] inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={searchingPython}
                  className="h-11 px-6 rounded-lg bg-[#9E1B32] hover:bg-[#7D1427] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {searchingPython ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Scanning Nearby Pros...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>Search Nearby Specialists</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: PYTHON-MATCHED NEARBY RESULTS + RAPIDO LIVE MAP (ONLY AFTER DETAILS ARE GIVEN) */}
          {wizardStep === 3 && (
            <div className="space-y-6">
              {/* Compact Active Filter & Python Match Summary */}
              <div className="bg-white rounded-xl border border-[#E7E3DC] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6E675F]">
                    <span className="font-semibold text-[#9E1B32]">Python Match</span>
                    <span>·</span>
                    <span>
                      {[areaName.trim(), city.trim(), postalCode.trim()]
                        .filter(Boolean)
                        .join(', ') || 'GPS Location'}
                    </span>
                    {pythonResult?.detectedMaxPrice && (
                      <>
                        <span>·</span>
                        <span>Under {formatINR(pythonResult.detectedMaxPrice)}</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm font-medium text-[#171514]">
                    {pythonResult?.summary ||
                      `Showing nearby specialists for ${
                        selectedCategory !== 'All' ? selectedCategory : 'your search'
                      }.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setWizardStep(1)}
                    className="h-9 px-3.5 rounded-md border border-[#DCD6CC] bg-[#FAF9F7] text-xs font-medium text-[#171514] hover:border-[#171514]"
                  >
                    Edit Service
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardStep(2)}
                    className="h-9 px-3.5 rounded-md border border-[#DCD6CC] bg-[#FAF9F7] text-xs font-medium text-[#171514] hover:border-[#171514]"
                  >
                    Edit Location
                  </button>
                </div>
              </div>

              {/* Live Rapido-Style Map Showing Matched Nearby Specialists */}
              <ServiceProvidersRapidoMap
                buyerLat={coords.lat}
                buyerLng={coords.lng}
                buyerHasCoords={coords.hasCoords}
                buyerLabel={[areaName.trim(), city.trim(), postalCode.trim()]
                  .filter(Boolean)
                  .join(' · ')}
                activeCategory={selectedCategory}
                suppliers={mapSupplierEntries}
                onBookProvider={handleBookFromMapProvider}
                onRefreshGps={() => void handleDetectGps()}
                locatingGps={locatingGps}
              />

              {/* Matched Live Service Packages */}
              <section>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-4">
                  <div>
                    <h2 className="font-serif text-xl sm:text-2xl font-medium text-[#171514]">
                      Matching Live Service Packages
                    </h2>
                    <p className="text-xs text-[#6E675F] mt-0.5">
                      {matchedOfferings.length} live{' '}
                      {matchedOfferings.length === 1 ? 'package' : 'packages'} ranked nearest to
                      your location
                    </p>
                  </div>
                  {selectedCategory !== 'All' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('All');
                        setSearchInput('');
                        setPythonResult(null);
                      }}
                      className="text-xs font-medium text-[#9E1B32] hover:underline self-start"
                    >
                      Show all categories
                    </button>
                  )}
                </div>

                {loadingServices ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[1, 2].map((idx) => (
                      <div
                        key={idx}
                        className="bg-white rounded-xl border border-[#E7E3DC] p-5 space-y-3 animate-pulse"
                      >
                        <div className="h-3 w-28 bg-[#EFECE6]" />
                        <div className="h-5 w-3/4 bg-[#EFECE6]" />
                        <div className="h-12 w-full bg-[#EFECE6]" />
                      </div>
                    ))}
                  </div>
                ) : matchedOfferings.length === 0 ? (
                  <div className="bg-white rounded-xl border border-[#E7E3DC] p-8 text-center">
                    <Wrench className="w-7 h-7 text-[#6E675F] mx-auto mb-2.5" />
                    <h3 className="text-base font-semibold text-[#171514]">
                      No pre-listed packages matched this exact search yet
                    </h3>
                    <p className="text-xs sm:text-sm text-[#5C564E] mt-1 max-w-md mx-auto">
                      {mapSupplierEntries.length > 0
                        ? 'You can still book directly from any online specialist pinned on the map above.'
                        : 'Try editing your service or location, or check back as local suppliers come online.'}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setWizardStep(1)}
                        className="h-10 px-4 rounded-md border border-[#171514] text-xs font-medium text-[#171514]"
                      >
                        Try Another Search
                      </button>
                      <button
                        type="button"
                        onClick={onOpenSupplierTab}
                        className="h-10 px-4 rounded-md bg-[#9E1B32] text-white text-xs font-medium"
                      >
                        Offer This Service
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {matchedOfferings.map(({ svc, dist }) => {
                      const discount = getDiscountPercent(svc.price, svc.mrp);
                      const stockCount = getServiceOfferingStock(svc);
                      const outOfStock = stockCount <= 0;

                      return (
                        <article
                          key={svc.offeringId}
                          className={`bg-white rounded-xl border p-5 flex flex-col justify-between transition-colors ${
                            outOfStock
                              ? 'border-[#E7E3DC] opacity-80'
                              : 'border-[#E7E3DC] hover:border-[#171514]'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-xs text-[#6E675F] mb-2">
                              <span className="font-medium text-[#9E1B32] truncate">
                                {svc.category}
                              </span>
                              <span className="inline-flex items-center gap-2 shrink-0 tabular-nums">
                                {dist >= 0 && (
                                  <span className="font-mono font-medium text-emerald-700">
                                    {dist.toFixed(1)} km away
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {svc.durationMins}m
                                </span>
                              </span>
                            </div>

                            <h3 className="text-base font-semibold text-[#171514] leading-snug">
                              {svc.title}
                            </h3>
                            <p className="text-xs text-[#5C564E] mt-1.5 leading-relaxed">
                              {svc.description}
                            </p>

                            <p className="mt-3 pt-3 border-t border-[#F0ECE4] text-xs text-[#4A453F]">
                              Provider: <strong>{svc.businessName}</strong> · {svc.city}
                              {svc.warrantyDays > 0 ? ` · ${svc.warrantyDays}-day warranty` : ''}
                            </p>
                          </div>

                          <div className="mt-4 pt-3 border-t border-[#EFEAE1] flex items-center justify-between gap-3">
                            <div>
                              <div className="flex items-baseline gap-2">
                                <span className="text-lg font-semibold font-mono tabular-nums text-[#171514]">
                                  {formatINR(svc.price)}
                                </span>
                                {svc.mrp > svc.price && (
                                  <span className="text-xs font-mono tabular-nums text-[#8B8379] line-through">
                                    {formatINR(svc.mrp)}
                                  </span>
                                )}
                                {discount > 0 && (
                                  <span className="text-xs font-semibold text-emerald-700">
                                    {discount}% off
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#6E675F] tabular-nums">
                                {outOfStock
                                  ? 'Currently unavailable'
                                  : `${stockCount} ${stockCount === 1 ? 'slot' : 'slots'} available`}
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => openBookingModal(svc)}
                              className={`h-10 px-4 rounded-lg text-xs font-medium transition-colors ${
                                outOfStock
                                  ? 'bg-[#EFECE6] text-[#8B8379] cursor-not-allowed'
                                  : 'bg-[#171514] hover:bg-[#9E1B32] text-white'
                              }`}
                            >
                              {outOfStock ? 'Out of Stock' : 'Book Service'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      ) : (
        /* MY SERVICE BOOKINGS TRACKER */
        <section>
          <div className="mb-6 pb-4 border-b border-[#E7E3DC] flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#9E1B32]">
                Service Buyer · Live Tracking
              </p>
              <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-medium text-[#171514]">
                My Service Bookings
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setCurrentSection('find')}
              className="h-10 px-4 rounded-lg bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium"
            >
              Book New Service
            </button>
          </div>

          {!firebaseUser ? (
            <div className="bg-white rounded-xl border border-[#E7E3DC] p-10 text-center">
              <p className="text-sm text-[#4A453F] mb-4">
                Sign in with Google to view and track your live home service bookings.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-5 h-11 rounded-lg bg-[#9E1B32] text-white text-sm font-medium"
              >
                Sign In with Google
              </button>
            </div>
          ) : buyerBookings.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E7E3DC] p-10 text-center">
              <BellRing className="w-7 h-7 text-[#6E675F] mx-auto mb-2.5" />
              <h3 className="text-base font-semibold text-[#171514]">No service bookings yet</h3>
              <p className="text-xs text-[#5C564E] mt-1">
                Book a service to notify surrounding specialists in your PIN code and track their
                arrival live.
              </p>
              <button
                type="button"
                onClick={() => setCurrentSection('find')}
                className="mt-4 px-5 h-10 rounded-lg bg-[#171514] text-white text-xs font-medium"
              >
                Find a Specialist
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {buyerBookings.map((b) => {
                const currentStepIdx = BOOKING_STEPS.findIndex((s) => s.key === b.status);
                const isCancelled = b.status === 'cancelled';

                return (
                  <article
                    key={b.bookingId}
                    className="bg-white rounded-xl border border-[#E7E3DC] p-5 sm:p-6"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#F2EFE9]">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6E675F]">
                          <span className="font-mono font-semibold text-[#171514]">
                            {b.bookingNumber}
                          </span>
                          <span>·</span>
                          <span>{b.category}</span>
                          <span>·</span>
                          <span>Booked {formatTimestamp(b.createdAt)}</span>
                        </div>
                        <h3 className="text-lg font-semibold text-[#171514] mt-1">
                          {b.serviceTitle}
                        </h3>
                        <p className="text-xs text-[#5C564E] mt-1">
                          {b.scheduledDate} · {b.scheduledSlot} · {b.serviceAddress}, {b.city} -{' '}
                          {b.postalCode}
                        </p>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <p className="text-lg font-semibold font-mono tabular-nums text-[#171514]">
                          {formatINR(b.price)}
                        </p>
                        <p className="text-xs text-[#6E675F]">
                          {b.paymentMethod} ·{' '}
                          <span
                            className={`font-semibold uppercase ${
                              isCancelled
                                ? 'text-red-700'
                                : b.status === 'completed'
                                  ? 'text-emerald-700'
                                  : 'text-[#9E1B32]'
                            }`}
                          >
                            {b.status === 'searching'
                              ? serviceBroadcastByBookingId[b.bookingId]?.status ===
                                'escalated_to_app_team'
                                ? 'Ordered · App Team'
                                : serviceBroadcastByBookingId[b.bookingId]?.status === 'accepted'
                                  ? 'Ordered · Partner Accepted'
                                  : 'Ordered'
                              : b.status.replace('_', ' ')}
                          </span>
                        </p>
                      </div>
                    </div>

                    {!isCancelled && (
                      <div className="py-4 grid grid-cols-5 gap-2">
                        {BOOKING_STEPS.map((step, idx) => {
                          const done = currentStepIdx >= idx;
                          return (
                            <div key={step.key} className="text-center">
                              <div
                                className={`h-1.5 rounded-full mb-2 transition-colors ${
                                  done ? 'bg-[#9E1B32]' : 'bg-[#EFECE6]'
                                }`}
                              />
                              <span
                                className={`text-[11px] font-medium block truncate ${
                                  done ? 'text-[#171514]' : 'text-[#8B8379]'
                                }`}
                              >
                                {step.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {!isCancelled && serviceBroadcastByBookingId[b.bookingId] && (
                      <div className="mb-3">
                        <GeoBroadcastRadarCard
                          broadcast={serviceBroadcastByBookingId[b.bookingId]}
                          onUpdated={(updated) =>
                            setServiceBroadcasts((prev) =>
                              prev.map((item) =>
                                item.broadcastId === updated.broadcastId ? updated : item
                              )
                            )
                          }
                          onNotify={onNotify}
                        />
                      </div>
                    )}

                    <div className="pt-3 border-t border-[#F2EFE9] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div>
                        {b.assignedBusinessName ? (
                          <p className="text-[#171514] font-medium inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                            <span>
                              Assigned Specialist: <strong>{b.assignedBusinessName}</strong>
                            </span>
                          </p>
                        ) : serviceBroadcastByBookingId[b.bookingId]?.status ===
                          'escalated_to_app_team' ? (
                          <p className="text-[#171514] font-medium inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-[#9E1B32] shrink-0" />
                            <span>
                              Routed directly to <strong>D-Zone App Team</strong> for fulfillment
                            </span>
                          </p>
                        ) : !isCancelled ? (
                          <p className="text-[#5C564E] inline-flex items-center gap-1.5">
                            <Radio className="w-4 h-4 text-[#9E1B32] shrink-0" />
                            <span>Alerting nearby specialists in your area</span>
                          </p>
                        ) : (
                          <p className="text-red-700">This service booking was cancelled.</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {!isCancelled && b.status !== 'completed' && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#FAF9F7] border border-[#E7E3DC] text-[#171514]">
                            <KeyRound className="w-3.5 h-3.5 text-[#9E1B32]" />
                            <span className="text-[11px] text-[#5C564E]">Completion OTP:</span>
                            <span className="font-mono font-bold tracking-widest tabular-nums">
                              {b.completionOtp}
                            </span>
                          </div>
                        )}

                        {(b.status === 'searching' || b.status === 'accepted') && (
                          <button
                            type="button"
                            disabled={cancellingId === b.bookingId}
                            onClick={() => void handleCancelBooking(b)}
                            className="h-9 px-3 rounded-md border border-[#DCD6CC] hover:border-red-700 text-xs font-medium text-[#5C564E] hover:text-red-700 transition-colors disabled:opacity-50"
                          >
                            {cancellingId === b.bookingId ? 'Cancelling...' : 'Cancel Booking'}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Service Booking Modal */}
      <AnimatePresence>
        {selectedOffering && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => !submitting && setSelectedOffering(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-xl border border-[#E7E3DC] max-h-[92dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#EFECE6]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
                    {selectedOffering.category}
                  </p>
                  <h3 className="text-lg sm:text-xl font-semibold text-[#171514] mt-0.5">
                    {selectedOffering.title}
                  </h3>
                  <p className="text-xs text-[#5C564E] mt-1 font-mono tabular-nums">
                    {formatINR(selectedOffering.price)} · {selectedOffering.durationMins} mins ·{' '}
                    {selectedOffering.businessName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !submitting && setSelectedOffering(null)}
                  className="w-9 h-9 flex items-center justify-center text-[#5C564E] hover:text-[#171514]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="my-4 p-3.5 rounded-lg bg-[#FAF9F7] border border-[#E7E3DC] flex items-start gap-2.5 text-xs">
                <BellRing className="w-4 h-4 text-[#9E1B32] shrink-0 mt-0.5" />
                <div>
                  {selectedMatchedPros.length > 0 ? (
                    <p className="text-[#171514]">
                      <strong className="tabular-nums">{selectedMatchedPros.length}</strong>{' '}
                      surrounding online{' '}
                      {selectedMatchedPros.length === 1 ? 'specialist' : 'specialists'} will receive
                      a live alert when you confirm.
                    </p>
                  ) : (
                    <p className="text-[#5C564E]">
                      Confirm your address below — our dispatch radar will alert the closest
                      available specialist automatically.
                    </p>
                  )}
                </div>
              </div>

              <form onSubmit={(e) => void handleConfirmBooking(e)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">
                      Your Name
                    </label>
                    <input
                      type="text"
                      required
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm focus:outline-none focus:border-[#171514]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={buyerPhone}
                      onChange={(e) => setBuyerPhone(e.target.value)}
                      placeholder="Enter mobile number"
                      className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm focus:outline-none focus:border-[#171514]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1">
                    Flat / House No., Street &amp; Landmark
                  </label>
                  <input
                    type="text"
                    required
                    value={serviceAddress}
                    onChange={(e) => setServiceAddress(e.target.value)}
                    placeholder="Flat / House No., Street, Area"
                    className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm focus:outline-none focus:border-[#171514]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">City</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        clearStaleCoordsOnManualEdit();
                      }}
                      placeholder="e.g. Rajahmundry"
                      className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm focus:outline-none focus:border-[#171514]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">
                      PIN Code
                    </label>
                    <input
                      type="text"
                      required
                      value={postalCode}
                      onChange={(e) => {
                        setPostalCode(e.target.value);
                        clearStaleCoordsOnManualEdit();
                      }}
                      placeholder="e.g. 533101"
                      className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm font-mono tabular-nums focus:outline-none focus:border-[#171514]"
                    />
                  </div>
                  <div className="flex items-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handlePinTypedLocation()}
                      disabled={locatingGps || (!city.trim() && !postalCode.trim())}
                      className="flex-1 h-11 px-2.5 rounded-lg border border-[#171514] text-xs font-medium text-[#171514] hover:bg-[#FAF9F7] inline-flex items-center justify-center gap-1 disabled:opacity-50"
                      title="Resolve coordinates for entered City & PIN"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Pin City</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDetectGps()}
                      disabled={locatingGps}
                      className="h-11 px-2.5 rounded-lg border border-[#DCD6CC] text-xs font-medium text-[#4A453F] hover:border-[#171514] inline-flex items-center justify-center gap-1"
                      title="Use current device GPS"
                    >
                      <LocateFixed className="w-3.5 h-3.5" />
                      <span>GPS</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Preferred Date
                      </span>
                    </label>
                    <input
                      type="date"
                      required
                      min={getTodayIso()}
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] text-sm focus:outline-none focus:border-[#171514]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">
                      Time Slot
                    </label>
                    <select
                      value={scheduledSlot}
                      onChange={(e) => setScheduledSlot(e.target.value)}
                      className="w-full h-11 px-3 rounded-lg border border-[#DCD6CC] bg-white text-sm focus:outline-none focus:border-[#171514]"
                    >
                      {SERVICE_TIME_SLOTS.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['UPI', 'CARD', 'COD'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        className={`h-10 rounded-lg text-xs font-medium border transition-colors ${
                          paymentMethod === m
                            ? 'bg-[#171514] text-white border-[#171514]'
                            : 'bg-white text-[#4A453F] border-[#DCD6CC]'
                        }`}
                      >
                        {m === 'COD' ? 'Pay After Service' : m}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#6A625A] mt-1.5">
                    {paymentMethod === 'UPI'
                      ? 'Instant real-time UPI checkout (GPay, PhonePe, Paytm, QR).'
                      : paymentMethod === 'CARD'
                        ? 'Secure real-time Visa, Mastercard, and RuPay card payment.'
                        : 'Pay directly after the technician completes the service.'}
                  </p>
                  {(paymentMethod === 'UPI' || paymentMethod === 'CARD') &&
                    gatewayConfig &&
                    !gatewayConfig.configured && (
                      <p className="text-[11px] text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-2.5 py-2 mt-1.5">
                        Live UPI/Card keys are not configured yet on the server. Add{' '}
                        <span className="font-mono">RAZORPAY_KEY_ID</span> and{' '}
                        <span className="font-mono">RAZORPAY_KEY_SECRET</span> in Secrets / Vercel
                        Env Vars, or choose Pay After Service.
                      </p>
                    )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A453F] mb-1">
                    Special Instructions (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add gate or repair details if needed"
                    className="w-full px-3 py-2 rounded-lg border border-[#DCD6CC] text-sm focus:outline-none focus:border-[#171514]"
                  />
                </div>

                {bookingError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                    {bookingError}
                  </p>
                )}

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setSelectedOffering(null)}
                    className="h-11 px-4 rounded-lg text-xs font-medium border border-[#DCD6CC] text-[#4A453F]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-11 px-6 rounded-lg bg-[#9E1B32] hover:bg-[#7D1427] text-white text-sm font-medium disabled:opacity-60"
                  >
                    {submitting
                      ? paymentStageLabel || 'Notifying Nearby Pros...'
                      : paymentMethod === 'COD'
                        ? `Confirm & Alert Pros · ${formatINR(selectedOffering.price)}`
                        : `Pay ${formatINR(selectedOffering.price)} via ${paymentMethod} & Book`}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
