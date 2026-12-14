import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Droplets,
  Hammer,
  KeyRound,
  LocateFixed,
  MapPin,
  Paintbrush,
  Radio,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  SprayCan,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import acSpotlightImg from '../assets/images/service_ac_repair_1797174903051.jpg';
import heroHomeImg from '../assets/images/service_hero_home_1797174901513.jpg';
import salonSpotlightImg from '../assets/images/service_salon_spa_1797174903031.jpg';
import { formatAuthError } from '../lib/firebase';
import { formatINR, formatTimestamp, getDiscountPercent } from '../lib/format';
import {
  createGeoBroadcast,
  detectLocationSmart,
  fetchGeoBroadcasts,
} from '../lib/geoDispatchClient';
import {
  cancelServiceBookingByBuyer,
  createServiceBookingWithAlerts,
  matchSurroundingProvidersFromList,
} from '../lib/serviceEngine';
import {
  getServiceOfferingStock,
  SERVICE_CATEGORY_TILES,
  SERVICE_TIME_SLOTS,
  type GeoVendorBroadcast,
  type PaymentMethod,
  type ServiceBooking,
  type ServiceCategory,
  type ServiceOffering,
  type ServiceProviderProfile,
  type UserProfile,
} from '../types';
import { GeoBroadcastRadarCard } from './GeoBroadcastRadarCard';

interface ServiceBuyerViewProps {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  onlineProviders: ServiceProviderProfile[];
  liveOfferings: ServiceOffering[];
  loadingServices: boolean;
  buyerBookings: ServiceBooking[];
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
};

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
  onOpenAuth,
  onOpenSupplierTab,
  onNotify,
}: ServiceBuyerViewProps) {
  const [subTab, setSubTab] = useState<'browse' | 'bookings'>('browse');
  const [activeCategory, setActiveCategory] = useState<'All' | ServiceCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Buyer location populated only from real user profile or direct user input
  const [city, setCity] = useState(userProfile?.city || '');
  const [postalCode, setPostalCode] = useState(userProfile?.postalCode || '');
  const [coords, setCoords] = useState<{ lat: number; lng: number; hasCoords: boolean }>({
    lat: 0,
    lng: 0,
    hasCoords: false,
  });
  const [locatingGps, setLocatingGps] = useState(false);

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
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [serviceBroadcasts, setServiceBroadcasts] = useState<GeoVendorBroadcast[]>([]);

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
    if (userProfile?.city) setCity(userProfile.city);
    if (userProfile?.postalCode) setPostalCode(userProfile.postalCode);
    if (userProfile?.displayName) setBuyerName(userProfile.displayName);
    if (userProfile?.phone) setBuyerPhone(userProfile.phone);
    if (userProfile?.addressLine) setServiceAddress(userProfile.addressLine);
  }, [userProfile]);

  const handleDetectGps = async () => {
    setLocatingGps(true);
    try {
      const loc = await detectLocationSmart({ city, postalCode });
      setCoords({
        lat: loc.lat,
        lng: loc.lng,
        hasCoords: true,
      });
      if (!city.trim() && loc.city) setCity(loc.city);
      if (!postalCode.trim() && loc.postalCode) setPostalCode(loc.postalCode);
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

  // Real live offering counts & real lowest price per category (zero hardcoded numbers)
  const categoryStats = useMemo(() => {
    const stats: Record<string, { count: number; minPrice: number | null }> = {};
    for (const tile of SERVICE_CATEGORY_TILES) {
      stats[tile.id] = { count: 0, minPrice: null };
    }
    for (const off of liveOfferings) {
      const entry = stats[off.category];
      if (entry) {
        entry.count += 1;
        entry.minPrice = entry.minPrice === null ? off.price : Math.min(entry.minPrice, off.price);
      }
    }
    return stats;
  }, [liveOfferings]);

  // Count surrounding online service providers per category for current city/PIN/GPS
  const nearbyCountByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tile of SERVICE_CATEGORY_TILES) {
      counts[tile.id] = matchSurroundingProvidersFromList(onlineProviders, {
        category: tile.id,
        city,
        postalCode,
        lat: coords.lat,
        lng: coords.lng,
        hasCoords: coords.hasCoords,
      }).length;
    }
    return counts;
  }, [onlineProviders, city, postalCode, coords]);

  const totalUniqueNearbyPros = useMemo(() => {
    if (!city.trim() && !postalCode.trim() && !coords.hasCoords) {
      return onlineProviders.length;
    }
    const ids = new Set<string>();
    for (const tile of SERVICE_CATEGORY_TILES) {
      const matched = matchSurroundingProvidersFromList(onlineProviders, {
        category: tile.id,
        city,
        postalCode,
        lat: coords.lat,
        lng: coords.lng,
        hasCoords: coords.hasCoords,
      });
      for (const m of matched) ids.add(m.provider.providerId);
    }
    return ids.size;
  }, [onlineProviders, city, postalCode, coords]);

  const filteredOfferings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return liveOfferings.filter((svc) => {
      if (activeCategory !== 'All' && svc.category !== activeCategory) return false;
      if (!q) return true;
      return (
        svc.title.toLowerCase().includes(q) ||
        svc.category.toLowerCase().includes(q) ||
        svc.description.toLowerCase().includes(q) ||
        svc.businessName.toLowerCase().includes(q) ||
        svc.city.toLowerCase().includes(q)
      );
    });
  }, [liveOfferings, activeCategory, searchQuery]);

  const selectedMatchedPros = useMemo(() => {
    if (!selectedOffering) return [];
    const matched = matchSurroundingProvidersFromList(onlineProviders, {
      category: selectedOffering.category,
      city,
      postalCode,
      lat: coords.lat,
      lng: coords.lng,
      hasCoords: coords.hasCoords,
    });
    if (!matched.some((m) => m.provider.providerId === selectedOffering.providerId)) {
      const ownerOnline = onlineProviders.find(
        (p) => p.providerId === selectedOffering.providerId && p.isOnline
      );
      if (ownerOnline) {
        return [{ provider: ownerOnline, distanceKm: -1, matchReason: 'Same City' as const }, ...matched];
      }
    }
    return matched;
  }, [selectedOffering, onlineProviders, city, postalCode, coords]);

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
    setServiceAddress(userProfile?.addressLine || '');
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

      // Also launch server-side progressive expanding-radius dispatch (5 km -> 15 km -> 40 km -> 100 km -> Extended)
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
      setSubTab('bookings');
      if (result.notifiedCount > 0) {
        onNotify(
          `Booked ${result.bookingNumber}! Notified ${result.notifiedCount} nearest service ${
            result.notifiedCount === 1 ? 'owner' : 'owners'
          } — auto-expands further if none respond.`
        );
      } else {
        onNotify(
          `Booked ${result.bookingNumber}! Expanding-radius nearby search started from ${city} (${postalCode}).`
        );
      }
    } catch (err) {
      setBookingError(formatAuthError(err));
    } finally {
      setSubmitting(false);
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

  const activeBookingsCount = buyerBookings.filter(
    (b) => b.status !== 'completed' && b.status !== 'cancelled'
  ).length;

  const salonStat = categoryStats["Women's Salon & Spa"];
  const acStat = categoryStats['AC & Appliance Repair'];

  return (
    <main className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {/* Editorial Hero Banner */}
      <section className="relative overflow-hidden border border-[#E7E3DC] bg-[#171514] text-white mb-8">
        <img
          src={heroHomeImg}
          alt="Sunlit modern living room ready for on-demand home services"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#171514]/92 via-[#171514]/75 to-[#171514]/25"
        />

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F4B8C2] mb-2.5">
            D-Zone Home Services · Instant Nearby Dispatch
          </p>
          <h1 className="font-editorial text-3xl sm:text-5xl font-semibold leading-[1.08] tracking-tight text-balance">
            Home services at your doorstep.
          </h1>
          <p className="text-sm sm:text-base text-white/80 mt-3 max-w-xl leading-relaxed">
            Book live services published by verified local Service Suppliers. Every booking
            instantly notifies surrounding online service owners in your area.
          </p>

          {/* Compact Location & Live Radar Strip */}
          <div className="mt-6 bg-white/95 backdrop-blur-md text-[#171514] p-3 border border-white/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <div className="sm:col-span-5 flex items-center gap-2 px-2.5 min-h-[42px] bg-[#FAF9F7] border border-[#E7E3DC]">
              <MapPin className="w-4 h-4 text-[#9E1B32] shrink-0" />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Enter your city"
                aria-label="Service City"
                className="w-full bg-transparent text-sm text-[#171514] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex items-center px-2.5 min-h-[42px] bg-[#FAF9F7] border border-[#E7E3DC]">
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="PIN code"
                aria-label="Service PIN Code"
                className="w-full bg-transparent text-sm font-mono tabular-nums text-[#171514] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="button"
                onClick={handleDetectGps}
                disabled={locatingGps}
                className="w-full min-h-[42px] px-3 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {locatingGps ? 'Locating...' : coords.hasCoords ? 'GPS Locked' : 'Use GPS Radar'}
                </span>
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-white/85">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="tabular-nums">
                {totalUniqueNearbyPros} online service{' '}
                {totalUniqueNearbyPros === 1 ? 'owner' : 'owners'}
                {city.trim() ? ` near ${city.trim()}` : ' active'}
              </span>
            </span>
            <span className="text-white/40">·</span>
            <span className="tabular-nums">
              {liveOfferings.length} live {liveOfferings.length === 1 ? 'service' : 'services'}
            </span>
            <span className="text-white/40">·</span>
            <button
              type="button"
              onClick={onOpenSupplierTab}
              className="underline underline-offset-4 hover:text-white cursor-pointer"
            >
              Offer services? Switch to Service Supplier
            </button>
          </div>
        </div>
      </section>

      {/* Sub-view Switcher: Browse vs My Service Bookings */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-[#E7E3DC]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('browse')}
            className={`min-h-[42px] px-4 text-sm font-medium border transition-colors cursor-pointer ${
              subTab === 'browse'
                ? 'bg-[#171514] text-white border-[#171514]'
                : 'bg-white text-[#4A453F] border-[#E7E3DC] hover:border-[#171514]'
            }`}
          >
            Book Home Services
          </button>
          <button
            type="button"
            onClick={() => setSubTab('bookings')}
            className={`min-h-[42px] px-4 text-sm font-medium border transition-colors inline-flex items-center gap-2 cursor-pointer ${
              subTab === 'bookings'
                ? 'bg-[#9E1B32] text-white border-[#9E1B32]'
                : 'bg-white text-[#4A453F] border-[#E7E3DC] hover:border-[#171514]'
            }`}
          >
            <span>My Service Bookings</span>
            <span className="font-mono text-xs tabular-nums">
              ({activeBookingsCount > 0 ? `${activeBookingsCount} live` : buyerBookings.length})
            </span>
          </button>
        </div>

        {subTab === 'browse' && (
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#6A625A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search live services, partner, or city..."
              className="w-full min-h-[42px] pl-9 pr-3 bg-white border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
            />
          </div>
        )}
      </div>

      {subTab === 'browse' ? (
        <>
          {/* 8 Bubbly Glossy Service Category Tiles */}
          <section className="mb-10">
            <div className="flex items-end justify-between gap-4 mb-4">
              <div>
                <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514]">
                  What are you looking for?
                </h2>
                <p className="text-xs sm:text-sm text-[#57524C] mt-1">
                  Select a category to filter real services published by registered Service
                  Suppliers.
                </p>
              </div>
              {activeCategory !== 'All' && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('All')}
                  className="text-xs font-medium text-[#9E1B32] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Show all 8 categories
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
              {SERVICE_CATEGORY_TILES.map((tile, idx) => {
                const Icon = SERVICE_ICONS[tile.id];
                const selected = activeCategory === tile.id;
                const nearbyPros = nearbyCountByCategory[tile.id] ?? 0;
                const stat = categoryStats[tile.id] ?? { count: 0, minPrice: null };

                return (
                  <motion.button
                    key={tile.id}
                    type="button"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, delay: idx * 0.03 }}
                    whileHover={{ y: -3, scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setActiveCategory(selected ? 'All' : tile.id)}
                    className={`bubble-tile text-left p-4 sm:p-5 border transition-colors flex flex-col justify-between min-h-[158px] cursor-pointer ${
                      selected
                        ? 'border-[#9E1B32] ring-1 ring-[#9E1B32]/25'
                        : 'border-[#E7E3DC] hover:border-[#171514]'
                    }`}
                    style={{
                      background:
                        'linear-gradient(155deg, rgba(255,255,255,0.97) 0%, rgba(250,249,247,0.92) 100%)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="bubble-orb-a"
                      style={{ background: tile.bubbleTint }}
                    />
                    <span
                      aria-hidden="true"
                      className="bubble-orb-b"
                      style={{ background: tile.bubbleTint }}
                    />

                    <div className="relative z-10">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div
                          className="bubble-icon-orb w-10 h-10 rounded-xl flex items-center justify-center text-white"
                          style={{ background: tile.orbGradient }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#57524C]">
                          {stat.count} {stat.count === 1 ? 'service' : 'services'}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-semibold text-[#171514] leading-snug">
                        {tile.shortTitle}
                      </h3>
                      <p className="text-xs text-[#6A625A] mt-0.5 line-clamp-2">{tile.subtitle}</p>
                    </div>

                    <div className="relative z-10 pt-3 mt-3 border-t border-[#EFECE6] flex items-center justify-between text-[11px]">
                      <span
                        className={`font-medium tabular-nums ${
                          nearbyPros > 0 ? 'text-emerald-700' : 'text-[#6A625A]'
                        }`}
                      >
                        {nearbyPros > 0
                          ? `${nearbyPros} nearby online`
                          : stat.minPrice !== null
                            ? `From ${formatINR(stat.minPrice)}`
                            : tile.warrantyNote}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </section>

          {/* Editorial Two-Column Feature Spotlights (Driven by Real Live Counts Only) */}
          {activeCategory === 'All' && !searchQuery.trim() && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 mb-10">
              <button
                type="button"
                onClick={() => setActiveCategory("Women's Salon & Spa")}
                className="group relative overflow-hidden border border-[#E7E3DC] aspect-[16/9] text-left cursor-pointer"
              >
                <img
                  src={salonSpotlightImg}
                  alt="At-home salon and botanical spa category"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#171514]/85 via-[#171514]/25 to-transparent p-6 flex flex-col justify-end text-white">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-[#F4B8C2] font-medium">
                    Salon at Home
                  </span>
                  <h3 className="font-editorial text-2xl font-semibold mt-1">
                    Women&apos;s Salon &amp; Spa
                  </h3>
                  <p className="text-xs text-white/80 mt-1 tabular-nums">
                    {salonStat && salonStat.count > 0
                      ? `${salonStat.count} live ${salonStat.count === 1 ? 'service' : 'services'}${
                          salonStat.minPrice !== null ? ` · From ${formatINR(salonStat.minPrice)}` : ''
                        }`
                      : 'Browse verified salon professionals in your area'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveCategory('AC & Appliance Repair')}
                className="group relative overflow-hidden border border-[#E7E3DC] aspect-[16/9] text-left cursor-pointer"
              >
                <img
                  src={acSpotlightImg}
                  alt="AC and home appliance repair category"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#171514]/85 via-[#171514]/25 to-transparent p-6 flex flex-col justify-end text-white">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-sky-300 font-medium">
                    Appliance Care
                  </span>
                  <h3 className="font-editorial text-2xl font-semibold mt-1">
                    AC &amp; Appliance Repair
                  </h3>
                  <p className="text-xs text-white/80 mt-1 tabular-nums">
                    {acStat && acStat.count > 0
                      ? `${acStat.count} live ${acStat.count === 1 ? 'service' : 'services'}${
                          acStat.minPrice !== null ? ` · From ${formatINR(acStat.minPrice)}` : ''
                        }`
                      : 'Browse verified appliance technicians in your area'}
                  </p>
                </div>
              </button>
            </section>
          )}

          {/* Live Supplier-Published Services Grid (Zero Dummy Data) */}
          <section id="dzone-services-catalog">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#171514]">
                  {activeCategory === 'All' ? 'Live Home Services' : activeCategory}
                </h2>
                <p className="text-xs text-[#6A625A] mt-0.5 tabular-nums">
                  {filteredOfferings.length} live{' '}
                  {filteredOfferings.length === 1 ? 'service' : 'services'} published by verified
                  Service Suppliers
                </p>
              </div>
            </div>

            {loadingServices ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-[#E7E3DC] p-5 space-y-3 animate-pulse"
                  >
                    <div className="h-3 w-28 bg-[#EFECE6]" />
                    <div className="h-5 w-3/4 bg-[#EFECE6]" />
                    <div className="h-12 w-full bg-[#EFECE6]" />
                    <div className="h-9 w-28 bg-[#EFECE6] ml-auto" />
                  </div>
                ))}
              </div>
            ) : liveOfferings.length === 0 ? (
              <div className="bg-white border border-[#E7E3DC] p-10 sm:p-14 text-center">
                <Wrench className="w-8 h-8 text-[#9E1B32] mx-auto mb-3 stroke-[1.5]" />
                <h3 className="font-editorial text-2xl font-semibold text-[#171514]">
                  No live services published yet
                </h3>
                <p className="text-sm text-[#57524C] mt-2 max-w-md mx-auto leading-relaxed">
                  Only real services published by verified D-Zone Service Suppliers appear here.
                  Register as a Service Supplier to publish your first service and receive live
                  nearby booking alerts.
                </p>
                <button
                  type="button"
                  onClick={onOpenSupplierTab}
                  className="mt-5 gloss-btn px-6 min-h-[44px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs sm:text-sm font-medium cursor-pointer"
                >
                  Open Service Supplier &amp; Publish Service
                </button>
              </div>
            ) : filteredOfferings.length === 0 ? (
              <div className="bg-white border border-[#E7E3DC] p-10 text-center">
                <Wrench className="w-7 h-7 text-[#6A625A] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#171514]">
                  No live services found
                  {activeCategory !== 'All' ? ` in ${activeCategory}` : ''}
                  {searchQuery.trim() ? ` matching "${searchQuery.trim()}"` : ''} yet.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory('All');
                  }}
                  className="mt-3 text-xs font-medium text-[#9E1B32] underline cursor-pointer"
                >
                  Show all live services ({liveOfferings.length})
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {filteredOfferings.map((svc) => {
                  const discount = getDiscountPercent(svc.price, svc.mrp);
                  const matchedPros = nearbyCountByCategory[svc.category] ?? 0;
                  const stockCount = getServiceOfferingStock(svc);
                  const outOfStock = stockCount <= 0;

                  return (
                    <article
                      key={svc.offeringId}
                      className={`bg-white border transition-colors p-5 flex flex-col justify-between ${
                        outOfStock
                          ? 'border-[#E7E3DC] opacity-85'
                          : 'border-[#E7E3DC] hover:border-[#171514]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6A625A] mb-2">
                          <span className="font-medium text-[#9E1B32] truncate">{svc.category}</span>
                          <div className="inline-flex items-center gap-2 shrink-0">
                            {outOfStock ? (
                              <span className="px-2 py-0.5 bg-[#9E1B32]/10 text-[#9E1B32] font-semibold uppercase tracking-wide text-[10px]">
                                Out of Stock
                              </span>
                            ) : (
                              <span className="font-mono text-emerald-700 font-medium tabular-nums">
                                {stockCount} {stockCount === 1 ? 'slot' : 'slots'}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                              <Clock className="w-3 h-3" />
                              {svc.durationMins} min
                            </span>
                          </div>
                        </div>

                        <h3 className="text-base sm:text-lg font-semibold text-[#171514] leading-snug">
                          {svc.title}
                        </h3>
                        <p className="text-xs text-[#57524C] mt-1.5 leading-relaxed">
                          {svc.description}
                        </p>

                        <ul className="mt-4 space-y-1.5 border-t border-[#F2EFE9] pt-3">
                          <li className="flex items-start gap-2 text-xs text-[#4A453F]">
                            <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                            <span>
                              Provider: <strong>{svc.businessName}</strong> ({svc.city})
                            </span>
                          </li>
                          {svc.warrantyDays > 0 && (
                            <li className="flex items-start gap-2 text-xs text-[#4A453F]">
                              <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                              <span>{svc.warrantyDays}-day partner service warranty</span>
                            </li>
                          )}
                          <li className="flex items-start gap-2 text-xs text-[#4A453F]">
                            <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                            <span>Instant alert sent to surrounding online service owners</span>
                          </li>
                        </ul>
                      </div>

                      <div className="mt-5 pt-4 border-t border-[#EFECE6] flex items-end justify-between gap-3">
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span className="text-lg font-semibold font-mono tabular-nums text-[#171514]">
                              {formatINR(svc.price)}
                            </span>
                            {svc.mrp > svc.price && (
                              <span className="text-xs font-mono tabular-nums text-[#8A8178] line-through">
                                {formatINR(svc.mrp)}
                              </span>
                            )}
                            {discount > 0 && (
                              <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                                {discount}% off
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#6A625A] mt-0.5 tabular-nums">
                            {outOfStock
                              ? 'Currently unavailable — restocks when supplier adds stock'
                              : matchedPros > 0
                                ? `${matchedPros} nearby ${matchedPros === 1 ? 'pro' : 'pros'} online`
                                : svc.city}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => openBookingModal(svc)}
                          className={`px-4 min-h-[40px] text-xs font-medium whitespace-nowrap ${
                            outOfStock
                              ? 'bg-[#EFECE6] text-[#8A8178] border border-[#DCD5CA] cursor-not-allowed'
                              : 'gloss-btn bg-[#171514] hover:bg-[#9E1B32] text-white cursor-pointer'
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
        </>
      ) : (
        /* My Service Bookings Live Tracker */
        <section>
          {!firebaseUser ? (
            <div className="bg-white border border-[#E7E3DC] p-10 text-center">
              <p className="text-sm text-[#4A453F] mb-4">
                Sign in with Google to view and track your live home service bookings.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="gloss-btn px-5 min-h-[42px] bg-[#9E1B32] text-white text-sm font-medium cursor-pointer"
              >
                Sign In with Google
              </button>
            </div>
          ) : buyerBookings.length === 0 ? (
            <div className="bg-white border border-[#E7E3DC] p-10 text-center">
              <BellRing className="w-7 h-7 text-[#6A625A] mx-auto mb-2.5" />
              <h3 className="text-base font-semibold text-[#171514]">No service bookings yet</h3>
              <p className="text-xs text-[#57524C] mt-1">
                Book a live service to notify surrounding specialists in your PIN code and track
                their arrival in real time.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('browse')}
                className="mt-4 gloss-btn px-5 min-h-[40px] bg-[#171514] text-white text-xs font-medium cursor-pointer"
              >
                Explore Services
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
                    className="bg-white border border-[#E7E3DC] p-5 sm:p-6"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#F2EFE9]">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6A625A]">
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
                        <p className="text-xs text-[#57524C] mt-1">
                          {b.scheduledDate} · {b.scheduledSlot} · {b.serviceAddress}, {b.city} -{' '}
                          {b.postalCode}
                        </p>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <p className="text-lg font-semibold font-mono tabular-nums text-[#171514]">
                          {formatINR(b.price)}
                        </p>
                        <p className="text-xs text-[#6A625A]">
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
                                className={`h-1.5 mb-2 transition-colors ${
                                  done ? 'bg-[#9E1B32]' : 'bg-[#EFECE6]'
                                }`}
                              />
                              <span
                                className={`text-[11px] font-medium block truncate ${
                                  done ? 'text-[#171514]' : 'text-[#8A8178]'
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
                      <div className="space-y-1">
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
                              Ordered · Routed directly to{' '}
                              <strong>D-Zone Employee Support &amp; App Team</strong> for
                              fulfillment
                            </span>
                          </p>
                        ) : !isCancelled ? (
                          <p className="text-[#57524C] inline-flex items-center gap-1.5">
                            <Radio className="w-4 h-4 text-[#9E1B32] shrink-0" />
                            <span>
                              <strong>Ordered</strong> · Alerting nearby specialists (first partner
                              to accept gets it; auto-routes to App Team if unaccepted)
                            </span>
                          </p>
                        ) : (
                          <p className="text-red-700">This service booking was cancelled.</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {!isCancelled && b.status !== 'completed' && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF9F7] border border-[#E7E3DC] text-[#171514]">
                            <KeyRound className="w-3.5 h-3.5 text-[#9E1B32]" />
                            <span className="text-[11px] text-[#57524C]">Completion OTP:</span>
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
                            className="min-h-[36px] px-3 border border-[#DCD5CA] hover:border-red-700 text-xs font-medium text-[#57524C] hover:text-red-700 transition-colors cursor-pointer disabled:opacity-50"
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
              className="w-full sm:max-w-xl bg-white border border-[#E7E3DC] max-h-[92dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#EFECE6]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
                    {selectedOffering.category}
                  </p>
                  <h3 className="text-lg sm:text-xl font-semibold text-[#171514] mt-0.5">
                    {selectedOffering.title}
                  </h3>
                  <p className="text-xs text-[#57524C] mt-1 font-mono tabular-nums">
                    {formatINR(selectedOffering.price)} · {selectedOffering.durationMins} mins ·{' '}
                    {selectedOffering.businessName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !submitting && setSelectedOffering(null)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#57524C] hover:text-[#171514] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="my-4 p-3.5 bg-[#FAF9F7] border border-[#E7E3DC] flex items-start gap-2.5 text-xs">
                <BellRing className="w-4 h-4 text-[#9E1B32] shrink-0 mt-0.5" />
                <div>
                  {selectedMatchedPros.length > 0 ? (
                    <p className="text-[#171514]">
                      <strong className="tabular-nums">{selectedMatchedPros.length}</strong>{' '}
                      surrounding online{' '}
                      {selectedMatchedPros.length === 1 ? 'service owner' : 'service owners'} will
                      receive a live alert the moment you book.
                    </p>
                  ) : (
                    <p className="text-[#57524C]">
                      Enter your city and PIN code below to match online surrounding service owners.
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
                      className="w-full min-h-[42px] px-3 border border-[#DCD5CA] text-sm focus:outline-none focus:border-[#171514]"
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
                      className="w-full min-h-[42px] px-3 border border-[#DCD5CA] text-sm focus:outline-none focus:border-[#171514]"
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
                    className="w-full min-h-[42px] px-3 border border-[#DCD5CA] text-sm focus:outline-none focus:border-[#171514]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">City</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Enter city"
                      className="w-full min-h-[42px] px-3 border border-[#DCD5CA] text-sm focus:outline-none focus:border-[#171514]"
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
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="Enter PIN code"
                      className="w-full min-h-[42px] px-3 border border-[#DCD5CA] text-sm font-mono tabular-nums focus:outline-none focus:border-[#171514]"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={handleDetectGps}
                      disabled={locatingGps}
                      className="w-full min-h-[42px] px-3 border border-[#171514] text-xs font-medium text-[#171514] hover:bg-[#FAF9F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LocateFixed className="w-3.5 h-3.5" />
                      <span>{coords.hasCoords ? 'GPS Ready' : 'Attach GPS'}</span>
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
                      className="w-full min-h-[42px] px-3 border border-[#DCD5CA] text-sm focus:outline-none focus:border-[#171514]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1">
                      Time Slot
                    </label>
                    <select
                      value={scheduledSlot}
                      onChange={(e) => setScheduledSlot(e.target.value)}
                      className="w-full min-h-[42px] px-3 border border-[#DCD5CA] bg-white text-sm focus:outline-none focus:border-[#171514]"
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
                        className={`min-h-[40px] text-xs font-medium border transition-colors cursor-pointer ${
                          paymentMethod === m
                            ? 'bg-[#171514] text-white border-[#171514]'
                            : 'bg-white text-[#4A453F] border-[#DCD5CA]'
                        }`}
                      >
                        {m === 'COD' ? 'Pay After Service' : m}
                      </button>
                    ))}
                  </div>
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
                    placeholder="Add entry or service instructions if needed"
                    className="w-full px-3 py-2 border border-[#DCD5CA] text-sm focus:outline-none focus:border-[#171514]"
                  />
                </div>

                {bookingError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-3">
                    {bookingError}
                  </p>
                )}

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setSelectedOffering(null)}
                    className="min-h-[44px] px-4 text-xs font-medium border border-[#DCD5CA] text-[#4A453F] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="gloss-btn min-h-[44px] px-6 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-sm font-medium cursor-pointer disabled:opacity-60"
                  >
                    {submitting
                      ? 'Notifying Nearby Pros...'
                      : `Confirm & Alert Pros · ${formatINR(selectedOffering.price)}`}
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
