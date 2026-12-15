import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type {
  KycProofType,
  KycVendorRole,
  KycVerificationStatus,
  VendorKycRecord,
} from '../types';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MAX_DATA_URL_CHARS = 740_000; // safely below Firestore 1 MB document limit

function maskIdNumber(raw: string): string {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  if (clean.length <= 4) return clean;
  const visible = clean.slice(-4);
  return `${'X'.repeat(Math.min(10, clean.length - 4))}${visible}`;
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.max(1, Math.floor((b64.length * 3) / 4));
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+);base64/);
  const mime = mimeMatch?.[1] || 'application/octet-stream';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode Government Proof image.'));
    img.src = dataUrl;
  });
}

async function optimizeProofPayload(
  dataUrl: string,
  mimeType: string
): Promise<{ dataUrl: string; mimeType: string; sizeBytes: number }> {
  const normalizedMime = mimeType.toLowerCase().trim();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new Error('Please upload a JPG, PNG, WEBP image or PDF document.');
  }

  if (normalizedMime === 'application/pdf') {
    if (!dataUrl.startsWith('data:application/pdf;base64,')) {
      throw new Error('Invalid PDF document format.');
    }
    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      throw new Error(
        'PDF is larger than 500 KB. Please upload a clear JPG/PNG photo of your Government ID (auto-optimized) or a smaller PDF under 500 KB.'
      );
    }
    return {
      dataUrl,
      mimeType: 'application/pdf',
      sizeBytes: estimateBase64Bytes(dataUrl),
    };
  }

  // Image file: compress via canvas so large phone camera photos (up to 6 MB)
  // upload reliably to Firestore from Vercel and mobile browsers.
  if (dataUrl.length <= 450_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
    return {
      dataUrl,
      mimeType: normalizedMime,
      sizeBytes: estimateBase64Bytes(dataUrl),
    };
  }

  const img = await loadImageFromDataUrl(dataUrl);
  const attempts = [
    { maxDim: 1500, quality: 0.84 },
    { maxDim: 1200, quality: 0.76 },
    { maxDim: 960, quality: 0.68 },
    { maxDim: 760, quality: 0.58 },
  ];

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 800) * scale));
    const height = Math.max(1, Math.round((img.height || 600) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to prepare Government Proof image for upload.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', quality);
    if (compressed.length <= MAX_DATA_URL_CHARS) {
      return {
        dataUrl: compressed,
        mimeType: 'image/jpeg',
        sizeBytes: estimateBase64Bytes(compressed),
      };
    }
  }

  throw new Error('Government Proof image is still too large after optimization. Please crop or choose a smaller photo.');
}

function mapDocToKycRecord(raw: Record<string, unknown>): VendorKycRecord {
  const reviewedAtStr = typeof raw.reviewedAt === 'string' && raw.reviewedAt.trim() ? raw.reviewedAt : null;
  return {
    kycId: String(raw.kycId || ''),
    userId: String(raw.userId || ''),
    userEmail: String(raw.userEmail || ''),
    vendorRole: raw.vendorRole === 'service_supplier' ? 'service_supplier' : 'seller',
    businessName: String(raw.businessName || ''),
    legalName: String(raw.legalName || ''),
    proofType: (raw.proofType as KycProofType) || 'Aadhaar Card',
    proofNumber: typeof raw.proofNumber === 'string' ? raw.proofNumber : '',
    proofNumberMasked: String(raw.proofNumberMasked || ''),
    secondaryProofType: (raw.secondaryProofType as KycProofType | '') || '',
    secondaryProofNumber: typeof raw.secondaryProofNumber === 'string' ? raw.secondaryProofNumber : '',
    secondaryProofNumberMasked: String(raw.secondaryProofNumberMasked || ''),
    documentId: String(raw.documentId || ''),
    documentFileName: String(raw.documentFileName || 'government-proof'),
    documentMimeType: String(raw.documentMimeType || 'image/jpeg'),
    documentSizeBytes: Number(raw.documentSizeBytes) || 0,
    status: (raw.status as KycVerificationStatus) || 'pending_review',
    reviewNote: String(raw.reviewNote || ''),
    reviewedByEmail: String(raw.reviewedByEmail || ''),
    reviewedAt: reviewedAtStr,
    submittedAt: toIsoString(raw.submittedAt),
    updatedAt: toIsoString(raw.updatedAt),
  };
}

function makeSafeIdSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 80) || 'user';
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read Government Proof file.'));
    reader.readAsDataURL(file);
  });
}

export async function submitVendorKyc(input: {
  vendorRole: KycVendorRole;
  businessName: string;
  legalName: string;
  proofType: KycProofType;
  proofNumber: string;
  secondaryProofType?: KycProofType | '';
  secondaryProofNumber?: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<VendorKycRecord> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first before uploading Government Proof.');
  }

  const cleanProofNumber = input.proofNumber.trim().toUpperCase().slice(0, 40);
  if (cleanProofNumber.replace(/[^A-Z0-9]/g, '').length < 4) {
    throw new Error('Enter a valid Government ID number.');
  }

  const cleanSecondaryType: KycProofType | '' = input.secondaryProofType || '';
  const cleanSecondaryNumber = cleanSecondaryType
    ? (input.secondaryProofNumber || '').trim().toUpperCase().slice(0, 40)
    : '';

  const optimized = await optimizeProofPayload(input.base64Data, input.mimeType);
  const safeUid = makeSafeIdSegment(user.uid);
  const kycId = `${safeUid}_${input.vendorRole}`;
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const documentId = `kycdoc_${safeUid.slice(0, 24)}_${Date.now()}_${randomSuffix}`;
  const safeFileName = (input.fileName || 'government-proof.jpg').trim().slice(0, 180) || 'government-proof.jpg';
  const cleanBusinessName = (input.businessName || input.legalName || 'D-Zone Partner').trim().slice(0, 120);
  const cleanLegalName = input.legalName.trim().slice(0, 100);
  const userEmail = (user.email || '').trim().slice(0, 160);

  // Step 1 & 2: Persist to Firestore (works natively on Vercel, localhost, and AI Studio)
  try {
    const docRef = doc(db, 'vendorKycDocuments', documentId);
    await setDoc(docRef, {
      documentId,
      userId: user.uid,
      vendorRole: input.vendorRole,
      fileName: safeFileName,
      mimeType: optimized.mimeType,
      dataUrl: optimized.dataUrl,
      sizeBytes: optimized.sizeBytes,
      uploadedAt: serverTimestamp(),
    });

    const kycRef = doc(db, 'vendorKyc', kycId);
    const existingSnap = await getDoc(kycRef);

    const mutablePayload = {
      userEmail,
      businessName: cleanBusinessName,
      legalName: cleanLegalName,
      proofType: input.proofType,
      proofNumber: cleanProofNumber,
      proofNumberMasked: maskIdNumber(cleanProofNumber),
      secondaryProofType: cleanSecondaryType,
      secondaryProofNumber: cleanSecondaryNumber,
      secondaryProofNumberMasked: cleanSecondaryNumber ? maskIdNumber(cleanSecondaryNumber) : '',
      documentId,
      documentFileName: safeFileName,
      documentMimeType: optimized.mimeType,
      documentSizeBytes: optimized.sizeBytes,
      status: 'pending_review' as KycVerificationStatus,
      reviewNote: '',
      reviewedByEmail: '',
      reviewedAt: '',
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(kycRef, mutablePayload);
    } else {
      await setDoc(kycRef, {
        kycId,
        userId: user.uid,
        vendorRole: input.vendorRole,
        ...mutablePayload,
      });
    }

    const nowIso = new Date().toISOString();
    return {
      kycId,
      userId: user.uid,
      userEmail,
      vendorRole: input.vendorRole,
      businessName: cleanBusinessName,
      legalName: cleanLegalName,
      proofType: input.proofType,
      proofNumber: cleanProofNumber,
      proofNumberMasked: maskIdNumber(cleanProofNumber),
      secondaryProofType: cleanSecondaryType,
      secondaryProofNumber: cleanSecondaryNumber,
      secondaryProofNumberMasked: cleanSecondaryNumber ? maskIdNumber(cleanSecondaryNumber) : '',
      documentId,
      documentFileName: safeFileName,
      documentMimeType: optimized.mimeType,
      documentSizeBytes: optimized.sizeBytes,
      status: 'pending_review',
      reviewNote: '',
      reviewedByEmail: '',
      reviewedAt: null,
      submittedAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (firestoreErr) {
    // Fallback to backend /api/kyc/submit if Firestore rules for vendorKyc are not yet published
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/kyc/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...input,
          mimeType: optimized.mimeType,
          base64Data: optimized.dataUrl,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as { kyc?: VendorKycRecord };
        if (data.kyc) return data.kyc;
      }
    } catch {
      // Static host (e.g. Vercel) has no Express /api/kyc/submit
    }

    const code = (firestoreErr as { code?: string })?.code || '';
    if (code === 'permission-denied') {
      throw new Error(
        'Firestore security rules need to be updated in Firebase Console (dzone-777) with the latest firestore.rules file to allow Government Proof uploads on Vercel.'
      );
    }
    throw firestoreErr instanceof Error
      ? firestoreErr
      : new Error('Unable to upload Government Proof.');
  }
}

async function tryFetchLegacyApi<T>(path: string): Promise<T | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    const token = await user.getIdToken();
    const res = await fetch(path, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchMyVendorKyc(): Promise<{
  seller: VendorKycRecord | null;
  serviceSupplier: VendorKycRecord | null;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { seller: null, serviceSupplier: null };
  }

  let seller: VendorKycRecord | null = null;
  let serviceSupplier: VendorKycRecord | null = null;

  try {
    const snap = await getDocs(
      query(collection(db, 'vendorKyc'), where('userId', '==', user.uid))
    );
    for (const d of snap.docs) {
      const rec = mapDocToKycRecord(d.data() as Record<string, unknown>);
      if (rec.vendorRole === 'seller') seller = rec;
      if (rec.vendorRole === 'service_supplier') serviceSupplier = rec;
    }
  } catch {
    // Fallback to direct doc lookup by deterministic ID
    const safeUid = makeSafeIdSegment(user.uid);
    const [sellerSnap, supplierSnap] = await Promise.all([
      getDoc(doc(db, 'vendorKyc', `${safeUid}_seller`)).catch(() => null),
      getDoc(doc(db, 'vendorKyc', `${safeUid}_service_supplier`)).catch(() => null),
    ]);
    if (sellerSnap?.exists()) {
      seller = mapDocToKycRecord(sellerSnap.data() as Record<string, unknown>);
    }
    if (supplierSnap?.exists()) {
      serviceSupplier = mapDocToKycRecord(supplierSnap.data() as Record<string, unknown>);
    }
  }

  // Optional merge with local Express records if present (never fails on Vercel)
  if (!seller || !serviceSupplier) {
    const legacy = await tryFetchLegacyApi<{
      seller?: VendorKycRecord | null;
      serviceSupplier?: VendorKycRecord | null;
    }>('/api/kyc/me');
    if (legacy) {
      if (!seller && legacy.seller) seller = legacy.seller;
      if (!serviceSupplier && legacy.serviceSupplier) serviceSupplier = legacy.serviceSupplier;
    }
  }

  return { seller, serviceSupplier };
}

export function subscribeVendorKycByRole(
  uid: string,
  vendorRole: KycVendorRole,
  onUpdate: (record: VendorKycRecord | null) => void,
  onLoaded?: () => void
): () => void {
  const safeUid = makeSafeIdSegment(uid);
  const kycRef = doc(db, 'vendorKyc', `${safeUid}_${vendorRole}`);
  let settled = false;

  const markLoaded = () => {
    if (!settled) {
      settled = true;
      onLoaded?.();
    }
  };

  const unsub = onSnapshot(
    kycRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(mapDocToKycRecord(snap.data() as Record<string, unknown>));
      } else {
        onUpdate(null);
      }
      markLoaded();
    },
    () => {
      void fetchMyVendorKyc()
        .then((res) => {
          onUpdate(vendorRole === 'seller' ? res.seller : res.serviceSupplier);
        })
        .catch(() => {
          onUpdate(null);
        })
        .finally(markLoaded);
    }
  );

  return unsub;
}

export function subscribePendingKycCount(onUpdate: (count: number) => void): () => void {
  const pendingQuery = query(
    collection(db, 'vendorKyc'),
    where('status', '==', 'pending_review')
  );
  return onSnapshot(
    pendingQuery,
    (snap) => {
      onUpdate(snap.size);
    },
    () => {
      onUpdate(0);
    }
  );
}

export async function fetchAllKycSubmissions(): Promise<VendorKycRecord[]> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Admin first.');
  }

  const byKey = new Map<string, VendorKycRecord>();
  let firestoreError: unknown = null;

  // Primary source: Firestore (works on Vercel, localhost, and AI Studio)
  try {
    const snap = await getDocs(collection(db, 'vendorKyc'));
    for (const d of snap.docs) {
      const rec = mapDocToKycRecord(d.data() as Record<string, unknown>);
      byKey.set(rec.kycId || d.id, rec);
    }
  } catch (err) {
    firestoreError = err;
  }

  // Optional merge with any legacy local Express submissions (never blocks Vercel)
  const legacy = await tryFetchLegacyApi<{ submissions?: VendorKycRecord[] }>('/api/kyc/submissions');
  if (legacy?.submissions) {
    for (const item of legacy.submissions) {
      if (!byKey.has(item.kycId)) {
        byKey.set(item.kycId, item);
      }
    }
  } else if (firestoreError && byKey.size === 0) {
    const code = (firestoreError as { code?: string })?.code || '';
    if (code === 'permission-denied') {
      throw new Error(
        'Publish the updated firestore.rules in Firebase Console (dzone-777) to load Government Proof submissions on Vercel.'
      );
    }
    throw firestoreError instanceof Error
      ? firestoreError
      : new Error('Unable to load KYC submissions.');
  }

  return Array.from(byKey.values()).sort(
    (a, b) => Date.parse(b.updatedAt || b.submittedAt) - Date.parse(a.updatedAt || a.submittedAt)
  );
}

export async function reviewVendorKyc(
  kycId: string,
  status: Extract<KycVerificationStatus, 'verified' | 'rejected'>,
  reviewNote: string
): Promise<VendorKycRecord> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Admin first.');
  }

  const kycRef = doc(db, 'vendorKyc', kycId);
  const snap = await getDoc(kycRef);

  if (snap.exists()) {
    const reviewedAtIso = new Date().toISOString();
    const reviewerEmail = (user.email || '').trim().slice(0, 160);
    const cleanNote = reviewNote.trim().slice(0, 500);

    await updateDoc(kycRef, {
      status,
      reviewNote: cleanNote,
      reviewedByEmail: reviewerEmail,
      reviewedAt: reviewedAtIso,
      updatedAt: serverTimestamp(),
    });

    const current = mapDocToKycRecord(snap.data() as Record<string, unknown>);
    return {
      ...current,
      status,
      reviewNote: cleanNote,
      reviewedByEmail: reviewerEmail,
      reviewedAt: reviewedAtIso,
      updatedAt: reviewedAtIso,
    };
  }

  // Fallback for legacy Express-only record
  const token = await user.getIdToken();
  const res = await fetch(`/api/kyc/${encodeURIComponent(kycId)}/review`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ status, reviewNote }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    kyc?: VendorKycRecord;
    error?: string;
  };
  if (!res.ok || !data.kyc) {
    throw new Error(data.error || 'Unable to update verification decision.');
  }
  return data.kyc;
}

export async function fetchKycDocumentBlobUrl(documentId: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }

  // Primary source: Firestore vendorKycDocuments
  try {
    const docSnap = await getDoc(doc(db, 'vendorKycDocuments', documentId));
    if (docSnap.exists()) {
      const dataUrl = String(docSnap.data().dataUrl || '');
      if (dataUrl.startsWith('data:')) {
        const blob = dataUrlToBlob(dataUrl);
        return URL.createObjectURL(blob);
      }
    }
  } catch (err) {
    // Only fall through if document wasn't in Firestore; rethrow permission errors if legacy also fails
    console.warn('Firestore KYC document lookup fallback:', err);
  }

  // Fallback for legacy local Express uploads
  const token = await user.getIdToken();
  const res = await fetch(`/api/kyc/document/${encodeURIComponent(documentId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Unable to load Government Proof document.');
  }
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Government Proof document not found. Please ask the vendor to re-upload.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
