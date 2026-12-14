import { auth } from './firebase';
import type {
  KycProofType,
  KycVendorRole,
  KycVerificationStatus,
  VendorKycRecord,
} from '../types';

async function getAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }
  const token = await user.getIdToken();
  return includeJson
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { Authorization: `Bearer ${token}` };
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
  const headers = await getAuthHeaders(true);
  const res = await fetch('/api/kyc/submit', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    kyc?: VendorKycRecord;
    error?: string;
  };
  if (!res.ok || !data.kyc) {
    throw new Error(data.error || 'Unable to submit Government Proof.');
  }
  return data.kyc;
}

export async function fetchMyVendorKyc(): Promise<{
  seller: VendorKycRecord | null;
  serviceSupplier: VendorKycRecord | null;
}> {
  const headers = await getAuthHeaders(false);
  const res = await fetch('/api/kyc/me', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    seller?: VendorKycRecord | null;
    serviceSupplier?: VendorKycRecord | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load verification status.');
  }
  return {
    seller: data.seller || null,
    serviceSupplier: data.serviceSupplier || null,
  };
}

export async function fetchAllKycSubmissions(): Promise<VendorKycRecord[]> {
  const headers = await getAuthHeaders(false);
  const res = await fetch('/api/kyc/submissions', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    submissions?: VendorKycRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load KYC submissions.');
  }
  return data.submissions || [];
}

export async function reviewVendorKyc(
  kycId: string,
  status: Extract<KycVerificationStatus, 'verified' | 'rejected'>,
  reviewNote: string
): Promise<VendorKycRecord> {
  const headers = await getAuthHeaders(true);
  const res = await fetch(`/api/kyc/${encodeURIComponent(kycId)}/review`, {
    method: 'PATCH',
    headers,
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
  const headers = await getAuthHeaders(false);
  const res = await fetch(`/api/kyc/document/${encodeURIComponent(documentId)}`, { headers });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Unable to load proof document.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
