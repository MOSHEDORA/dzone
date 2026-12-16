import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import {
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Landmark,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Store,
  User as UserIcon,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { db } from '../lib/firebase';
import { formatINR, formatShortDate } from '../lib/format';
import {
  fetchAllKycSubmissions,
  fetchKycDocumentBlobUrl,
  reviewVendorKyc,
} from '../lib/kycClient';
import type {
  Order,
  Product,
  SellerPayoutAccount,
  SellerStore,
  ServiceProviderProfile,
  UserProfile,
  VendorKycRecord,
} from '../types';

interface AdminKycReviewPanelProps {
  allUsers?: UserProfile[];
  allSellers?: SellerStore[];
  allProducts?: Product[];
  allOrders?: Order[];
  onNotify: (msg: string) => void;
}

function formatIsoDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminKycReviewPanel({
  allUsers = [],
  allSellers = [],
  allProducts = [],
  allOrders = [],
  onNotify,
}: AdminKycReviewPanelProps) {
  const [submissions, setSubmissions] = useState<VendorKycRecord[]>([]);
  const [payoutBySellerId, setPayoutBySellerId] = useState<Record<string, SellerPayoutAccount>>({});
  const [providerById, setProviderById] = useState<Record<string, ServiceProviderProfile>>({});
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending_review' | 'verified' | 'rejected'>(
    'all'
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);

  const usersById = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of allUsers) map[u.uid] = u;
    return map;
  }, [allUsers]);

  const sellersById = useMemo(() => {
    const map: Record<string, SellerStore> = {};
    for (const s of allSellers) map[s.sellerId] = s;
    return map;
  }, [allSellers]);

  const sellerStatsById = useMemo(() => {
    const map: Record<string, { products: number; orders: number; grossSales: number }> = {};
    for (const p of allProducts) {
      if (!map[p.sellerId]) map[p.sellerId] = { products: 0, orders: 0, grossSales: 0 };
      map[p.sellerId].products += 1;
    }
    for (const o of allOrders) {
      if (!map[o.sellerId]) map[o.sellerId] = { products: 0, orders: 0, grossSales: 0 };
      map[o.sellerId].orders += 1;
      if (o.status !== 'cancelled') {
        map[o.sellerId].grossSales += o.totalAmount || 0;
      }
    }
    return map;
  }, [allProducts, allOrders]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllKycSubmissions();
      setSubmissions(list);

      // Load service provider profiles so Admin sees full service partner details
      const providersPromise = getDocs(collection(db, 'serviceProviders'))
        .then((snap) => {
          const map: Record<string, ServiceProviderProfile> = {};
          for (const d of snap.docs) {
            const data = d.data() as ServiceProviderProfile;
            map[data.providerId || d.id] = data;
          }
          setProviderById(map);
        })
        .catch(() => {});

      // Load private payout / GST / bank profiles for every seller in KYC list or store directory
      const sellerUidSet = new Set<string>();
      for (const item of list) {
        if (item.userId) sellerUidSet.add(item.userId);
      }
      for (const s of allSellers) {
        if (s.sellerId) sellerUidSet.add(s.sellerId);
      }

      const payoutsPromise = Promise.all(
        Array.from(sellerUidSet).map(async (uid) => {
          try {
            const snap = await getDoc(doc(db, 'sellers', uid, 'payoutProfile', 'primary'));
            if (snap.exists()) {
              return [uid, snap.data() as SellerPayoutAccount] as const;
            }
          } catch {
            // Skip if profile doesn't exist or rules still propagating
          }
          return null;
        })
      ).then((entries) => {
        const map: Record<string, SellerPayoutAccount> = {};
        for (const entry of entries) {
          if (entry) map[entry[0]] = entry[1];
        }
        setPayoutBySellerId(map);
      });

      await Promise.all([providersPromise, payoutsPromise]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Government Proof submissions.');
    } finally {
      setLoading(false);
    }
  }, [allSellers, onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      Object.values(previewMap).forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      });
    };
  }, [previewMap]);

  const handleTogglePreview = async (item: VendorKycRecord) => {
    if (previewMap[item.kycId]) {
      const existingUrl = previewMap[item.kycId];
      if (existingUrl.startsWith('blob:')) URL.revokeObjectURL(existingUrl);
      setPreviewMap((prev) => {
        const next = { ...prev };
        delete next[item.kycId];
        return next;
      });
      return;
    }
    setLoadingDocId(item.kycId);
    try {
      const url = await fetchKycDocumentBlobUrl(item.documentId);
      setPreviewMap((prev) => ({ ...prev, [item.kycId]: url }));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load proof file.');
    } finally {
      setLoadingDocId(null);
    }
  };

  const handleDecision = async (item: VendorKycRecord, status: 'verified' | 'rejected') => {
    const note = (noteDrafts[item.kycId] || '').trim();
    if (status === 'rejected' && note.length < 3) {
      onNotify('Please enter a brief rejection reason before rejecting.');
      return;
    }
    setBusyId(item.kycId);
    try {
      const updated = await reviewVendorKyc(
        item.kycId,
        status,
        note || (status === 'verified' ? 'Government ID verified.' : ''),
        item
      );
      setSubmissions((prev) => prev.map((s) => (s.kycId === updated.kycId ? updated : s)));
      onNotify(
        status === 'verified'
          ? `Verified Government Proof for ${updated.businessName}.`
          : `Rejected Government Proof for ${updated.businessName}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update verification.');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = submissions.filter((s) =>
    filterStatus === 'all' ? true : s.status === filterStatus
  );

  const pendingCount = submissions.filter((s) => s.status === 'pending_review').length;
  const verifiedCount = submissions.filter((s) => s.status === 'verified').length;

  return (
    <section className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E7E3DC]">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
            Partner Compliance Desk
          </p>
          <h2 className="text-xl sm:text-2xl font-semibold text-[#171514] mt-1">
            Seller &amp; Service Supplier Requests &amp; Government Proofs (KYC)
          </h2>
          <p className="text-xs text-[#6A625A] mt-1">
            Full applicant profile, store/service info, bank/UPI/GST details, and Government ID
            proofs for every Seller and Service Partner request.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs font-mono tabular-nums text-[#57524C] px-3 py-1.5 bg-[#FAF9F7] border border-[#E7E3DC]">
            Pending: <strong className="text-[#171514]">{pendingCount}</strong> · Verified:{' '}
            <strong className="text-emerald-700">{verifiedCount}</strong>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All (${submissions.length})` },
            { id: 'pending_review', label: `Pending Review (${pendingCount})` },
            { id: 'verified', label: `Verified (${verifiedCount})` },
            {
              id: 'rejected',
              label: `Rejected (${submissions.filter((s) => s.status === 'rejected').length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterStatus(tab.id)}
            className={`min-h-[36px] px-3.5 text-xs font-medium border transition-colors cursor-pointer ${
              filterStatus === tab.id
                ? 'bg-[#171514] text-white border-[#171514]'
                : 'bg-white text-[#57524C] border-[#E7E3DC] hover:border-[#171514]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-[#E7E3DC] p-8 text-center text-xs text-[#6A625A]">
          Loading submitted Seller &amp; Partner details and Government Proofs...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E7E3DC] p-8 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-[#9E1B32]/50 mx-auto" />
          <p className="text-sm font-medium text-[#171514]">No Government Proof submissions here</p>
          <p className="text-xs text-[#6A625A]">
            When Sellers or Service Suppliers / Delivery Boys upload their Aadhaar, PAN, or Driving
            Licence, their complete account, store, banking, and ID details will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => {
            const docUrl = previewMap[item.kycId];
            const user = usersById[item.userId];
            const store = sellersById[item.userId];
            const payout = payoutBySellerId[item.userId];
            const provider = providerById[item.userId];
            const stats = sellerStatsById[item.userId];
            const fullAddress = [user?.addressLine, user?.city, user?.postalCode]
              .filter(Boolean)
              .join(', ');

            return (
              <div
                key={item.kycId}
                className="bg-white border border-[#E7E3DC] p-4 sm:p-5 space-y-4"
              >
                {/* Header bar */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[#EFECE6]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono uppercase text-[11px] font-semibold text-[#9E1B32]">
                        {item.vendorRole === 'seller'
                          ? 'SELLER STORE REQUEST'
                          : 'SERVICE SUPPLIER / DELIVERY REQUEST'}
                      </span>
                      <span className="text-[#DCD5CA]">|</span>
                      <span className="text-base font-semibold text-[#171514]">
                        {store?.storeName || provider?.businessName || item.businessName}
                      </span>
                    </div>
                    <p className="text-xs text-[#6A625A]">
                      Submitted: <span className="text-[#171514]">{formatIsoDateTime(item.submittedAt)}</span>
                      {' · '}User ID: <span className="font-mono text-[#171514]">{item.userId}</span>
                      {item.reviewedByEmail && (
                        <>
                          {' · '}Reviewed by <span className="text-[#171514]">{item.reviewedByEmail}</span>
                          {item.reviewedAt ? ` on ${formatIsoDateTime(item.reviewedAt)}` : ''}
                        </>
                      )}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {item.status === 'verified' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1">
                        <CheckCircle2 className="w-4 h-4" />
                        Verified
                      </span>
                    ) : item.status === 'rejected' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E1B32] bg-[#9E1B32]/8 border border-[#9E1B32]/25 px-2.5 py-1">
                        <XCircle className="w-4 h-4" />
                        Rejected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1">
                        <Clock className="w-4 h-4" />
                        Pending Review
                      </span>
                    )}
                  </div>
                </div>

                {/* Full Details Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 text-xs">
                  {/* 1. Personal & Contact Details */}
                  <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#171514] uppercase tracking-[0.08em] text-[11px] pb-1.5 border-b border-[#E7E3DC]">
                      <UserIcon className="w-3.5 h-3.5 text-[#9E1B32]" />
                      <span>Applicant Personal &amp; Contact Details</span>
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Account Full Name</dt>
                        <dd className="font-semibold text-[#171514] mt-0.5">
                          {user?.displayName || item.legalName || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Legal Name on Gov ID</dt>
                        <dd className="font-semibold text-[#171514] mt-0.5">{item.legalName}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Email Address</dt>
                        <dd className="font-medium text-[#171514] mt-0.5 break-all">
                          {item.userEmail || user?.email || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6A625A] flex items-center gap-1">
                          <Phone className="w-3 h-3" /> Mobile / Phone
                        </dt>
                        <dd className="font-mono font-medium text-[#171514] mt-0.5">
                          {user?.phone || 'Not provided'}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-[11px] text-[#6A625A] flex items-center gap-1">
                          <MapPin className="w-3 h-3" /> Full Address, City &amp; PIN
                        </dt>
                        <dd className="font-medium text-[#171514] mt-0.5">
                          {fullAddress || 'Address not entered in profile'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Account Mode</dt>
                        <dd className="font-medium text-[#171514] capitalize mt-0.5">
                          {user?.accountMode || item.vendorRole}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Account Joined</dt>
                        <dd className="font-medium text-[#171514] mt-0.5">
                          {user?.createdAt ? formatShortDate(user.createdAt) : '—'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* 2. Store or Service Partner Details */}
                  {item.vendorRole === 'seller' ? (
                    <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[#171514] uppercase tracking-[0.08em] text-[11px] pb-1.5 border-b border-[#E7E3DC]">
                        <Store className="w-3.5 h-3.5 text-[#9E1B32]" />
                        <span>Seller Store &amp; Catalog Details</span>
                      </div>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Store Name</dt>
                          <dd className="font-semibold text-[#171514] mt-0.5">
                            {store?.storeName || item.businessName || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Registered Categories</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {store?.registeredCategories && store.registeredCategories.length > 0
                              ? store.registeredCategories.join(', ')
                              : store?.categoryFocus || '—'}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-[11px] text-[#6A625A]">Store Tagline / Description</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {store?.tagline || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Store City</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {store?.city || user?.city || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">GST Verification Flag</dt>
                          <dd className="font-medium mt-0.5">
                            {store?.gstVerified ? (
                              <span className="text-emerald-700 font-semibold">GST Registered</span>
                            ) : (
                              <span className="text-[#57524C]">Non-GST / Standard</span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Listed Products</dt>
                          <dd className="font-mono font-semibold text-[#171514] mt-0.5">
                            {stats?.products ?? 0} listings
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Orders &amp; Sales</dt>
                          <dd className="font-mono font-semibold text-[#171514] mt-0.5">
                            {stats?.orders ?? 0} orders ({formatINR(stats?.grossSales ?? 0)})
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ) : (
                    <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[#171514] uppercase tracking-[0.08em] text-[11px] pb-1.5 border-b border-[#E7E3DC]">
                        <Wrench className="w-3.5 h-3.5 text-[#9E1B32]" />
                        <span>Service Supplier &amp; Coverage Details</span>
                      </div>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Business / Team Name</dt>
                          <dd className="font-semibold text-[#171514] mt-0.5">
                            {provider?.businessName || item.businessName || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Owner / Technician Name</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {provider?.ownerName || item.legalName || '—'}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-[11px] text-[#6A625A]">Service Categories</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {provider?.categories?.length
                              ? provider.categories.join(', ')
                              : 'Not selected yet'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Service Area / City / PIN</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {[provider?.areaName, provider?.city, provider?.postalCode]
                              .filter(Boolean)
                              .join(', ') || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Radius &amp; Experience</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {provider
                              ? `${provider.radiusKm} km radius · ${provider.experienceYears} yrs exp`
                              : '—'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}

                  {/* 3. Banking, UPI & GST Details */}
                  <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#171514] uppercase tracking-[0.08em] text-[11px] pb-1.5 border-b border-[#E7E3DC]">
                      <Landmark className="w-3.5 h-3.5 text-[#9E1B32]" />
                      <span>Banking, UPI &amp; Tax (GST) Details</span>
                    </div>
                    {payout ? (
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Beneficiary Name</dt>
                          <dd className="font-semibold text-[#171514] mt-0.5">
                            {payout.beneficiaryName || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Bank Name</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {payout.bankName || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">Account Number (Last 4)</dt>
                          <dd className="font-mono font-medium text-[#171514] mt-0.5">
                            {payout.accountLast4 ? `XXXX-XXXX-${payout.accountLast4}` : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">IFSC Code</dt>
                          <dd className="font-mono font-medium text-[#171514] mt-0.5">
                            {payout.ifscCode || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">UPI ID</dt>
                          <dd className="font-mono font-medium text-[#171514] mt-0.5">
                            {payout.upiId || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[#6A625A]">GST Number</dt>
                          <dd className="font-mono font-semibold text-[#171514] mt-0.5">
                            {payout.gstNumber || 'Not provided'}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-[11px] text-[#6A625A]">Settlement Cycle</dt>
                          <dd className="font-medium text-[#171514] mt-0.5">
                            {payout.settlementCycle || '—'}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="text-[#6A625A] py-1">
                        Bank / UPI / GST settlement profile has not been added by this partner yet.
                      </p>
                    )}
                  </div>

                  {/* 4. Government Proof (KYC) Document Details */}
                  <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#171514] uppercase tracking-[0.08em] text-[11px] pb-1.5 border-b border-[#E7E3DC]">
                      <FileText className="w-3.5 h-3.5 text-[#9E1B32]" />
                      <span>Government Proof (KYC) Details</span>
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Primary Proof Type</dt>
                        <dd className="font-semibold text-[#171514] mt-0.5">{item.proofType}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Primary Proof Number</dt>
                        <dd className="font-mono font-semibold text-[#171514] mt-0.5 break-all">
                          {item.proofNumber || item.proofNumberMasked}
                        </dd>
                      </div>
                      {item.secondaryProofType && (
                        <>
                          <div>
                            <dt className="text-[11px] text-[#6A625A]">Secondary Proof Type</dt>
                            <dd className="font-medium text-[#171514] mt-0.5">
                              {item.secondaryProofType}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-[#6A625A]">Secondary Proof Number</dt>
                            <dd className="font-mono font-medium text-[#171514] mt-0.5 break-all">
                              {item.secondaryProofNumber || item.secondaryProofNumberMasked || '—'}
                            </dd>
                          </div>
                        </>
                      )}
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">Uploaded File</dt>
                        <dd className="font-medium text-[#171514] mt-0.5 break-all">
                          {item.documentFileName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6A625A]">File Format &amp; Size</dt>
                        <dd className="font-mono text-[#171514] mt-0.5">
                          {item.documentMimeType}
                          {item.documentSizeBytes
                            ? ` · ${Math.max(1, Math.round(item.documentSizeBytes / 1024))} KB`
                            : ''}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {/* Proof Document Preview Action */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={loadingDocId === item.kycId}
                    onClick={() => void handleTogglePreview(item)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      {loadingDocId === item.kycId
                        ? 'Loading Proof Document...'
                        : docUrl
                          ? 'Hide Proof Document'
                          : `Inspect Uploaded Proof (${item.documentFileName})`}
                    </span>
                  </button>
                  {store && (
                    <span className="inline-flex items-center gap-1 text-xs text-[#6A625A]">
                      <Building2 className="w-3.5 h-3.5" />
                      Store Opened: {store.createdAt ? formatShortDate(store.createdAt) : '—'}
                    </span>
                  )}
                </div>

                {docUrl && (
                  <div className="border border-[#E7E3DC] bg-[#FAF9F7] p-3">
                    {item.documentMimeType === 'application/pdf' ? (
                      <iframe
                        src={docUrl}
                        title={`KYC Proof ${item.businessName}`}
                        className="w-full h-96 bg-white border border-[#E7E3DC]"
                      />
                    ) : (
                      <img
                        src={docUrl}
                        alt={`Government Proof for ${item.businessName}`}
                        className="max-h-96 object-contain bg-white border border-[#E7E3DC]"
                      />
                    )}
                  </div>
                )}

                {/* Decision Bar */}
                <div className="pt-3 border-t border-[#EFECE6] flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={noteDrafts[item.kycId] ?? item.reviewNote ?? ''}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [item.kycId]: e.target.value }))
                    }
                    placeholder="Verification note (required when rejecting)"
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === item.kycId}
                      onClick={() => void handleDecision(item, 'verified')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve &amp; Grant Access</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.kycId}
                      onClick={() => void handleDecision(item, 'rejected')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-4 bg-white border border-[#9E1B32] text-[#9E1B32] hover:bg-[#9E1B32] hover:text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
