import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  fetchKycDocumentBlobUrl,
  readFileAsBase64,
  submitVendorKyc,
} from '../lib/kycClient';
import {
  VALID_KYC_PROOF_TYPES,
  type KycProofType,
  type KycVendorRole,
  type VendorKycRecord,
} from '../types';

interface GovernmentProofSectionProps {
  vendorRole: KycVendorRole;
  businessName: string;
  defaultLegalName?: string;
  kycRecord: VendorKycRecord | null;
  loading?: boolean;
  onSubmitted: (record: VendorKycRecord) => void;
  onNotify: (msg: string) => void;
  compact?: boolean;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export function GovernmentProofSection({
  vendorRole,
  businessName,
  defaultLegalName = '',
  kycRecord,
  loading = false,
  onSubmitted,
  onNotify,
  compact = false,
}: GovernmentProofSectionProps) {
  const [editing, setEditing] = useState(!kycRecord || kycRecord.status === 'rejected');
  const [legalName, setLegalName] = useState(kycRecord?.legalName || defaultLegalName);
  const [proofType, setProofType] = useState<KycProofType>(
    kycRecord?.proofType || (vendorRole === 'service_supplier' ? 'Aadhaar Card' : 'PAN Card')
  );
  const [proofNumber, setProofNumber] = useState('');
  const [secondaryProofType, setSecondaryProofType] = useState<KycProofType | ''>(
    kycRecord?.secondaryProofType || (vendorRole === 'service_supplier' ? 'Driving Licence' : '')
  );
  const [secondaryProofNumber, setSecondaryProofNumber] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!kycRecord) {
      setEditing(true);
      if (defaultLegalName && !legalName) setLegalName(defaultLegalName);
    } else if (kycRecord.status === 'rejected') {
      setEditing(true);
      setLegalName(kycRecord.legalName || defaultLegalName);
      setProofType(kycRecord.proofType);
    } else {
      setEditing(false);
      setLegalName(kycRecord.legalName || defaultLegalName);
      setProofType(kycRecord.proofType);
    }
  }, [kycRecord, defaultLegalName]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const roleLabel =
    vendorRole === 'seller' ? 'Seller Store' : 'Service Supplier & Delivery Partner';

  const handleFileChange = (file: File | null) => {
    setErrorMsg('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setErrorMsg('Please upload a JPG, PNG, WEBP image or PDF document.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg('Government Proof file must be under 6 MB.');
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (legalName.trim().length < 2) {
      setErrorMsg('Enter your Legal Name exactly as printed on your Government ID.');
      return;
    }
    if (proofNumber.replace(/[^a-zA-Z0-9]/g, '').length < 6) {
      setErrorMsg('Enter a valid Government ID number (minimum 6 characters).');
      return;
    }
    if (!selectedFile) {
      setErrorMsg('Attach a clear photo or PDF scan of your Government ID proof.');
      return;
    }

    setSubmitting(true);
    try {
      const base64Data = await readFileAsBase64(selectedFile);
      const saved = await submitVendorKyc({
        vendorRole,
        businessName: businessName || legalName.trim(),
        legalName: legalName.trim(),
        proofType,
        proofNumber: proofNumber.trim(),
        secondaryProofType,
        secondaryProofNumber: secondaryProofNumber.trim(),
        fileName: selectedFile.name,
        mimeType: selectedFile.type,
        base64Data,
      });
      setSelectedFile(null);
      setProofNumber('');
      setSecondaryProofNumber('');
      setEditing(false);
      onSubmitted(saved);
      onNotify(
        `Government Proof (${saved.proofType}) submitted for ${roleLabel}. Sent to D-Zone verification desk.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload Government Proof.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewDocument = async () => {
    if (!kycRecord) return;
    setLoadingDoc(true);
    try {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = await fetchKycDocumentBlobUrl(kycRecord.documentId);
      setPreviewUrl(url);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to open proof document.');
    } finally {
      setLoadingDoc(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#E7E3DC] p-5 text-xs text-[#6A625A]">
        Checking Government Proof (KYC) verification status...
      </div>
    );
  }

  return (
    <section className={`bg-white border border-[#E7E3DC] ${compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'} space-y-4`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[#EFECE6]">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#9E1B32]" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
              Mandatory Government Proof (KYC)
            </p>
          </div>
          <h3 className="text-base sm:text-lg font-semibold text-[#171514] mt-1">
            {roleLabel} Identity Verification
          </h3>
          <p className="text-xs text-[#6A625A] mt-0.5">
            {vendorRole === 'seller'
              ? 'All D-Zone Sellers must submit a valid Government ID (PAN, Aadhaar, GST/Udyam, or Passport) to verify their store.'
              : 'All Service Suppliers & Delivery Boys must submit a valid Government ID (Aadhaar, PAN, or Driving Licence) to accept nearby services and delivery dispatches.'}
          </p>
        </div>

        {kycRecord && (
          <div className="shrink-0 flex items-center gap-2">
            {kycRecord.status === 'verified' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Verified by Admin
              </span>
            ) : kycRecord.status === 'rejected' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E1B32]">
                <AlertTriangle className="w-4 h-4" />
                Action Required
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                <Clock className="w-4 h-4" />
                Submitted · Under Review
              </span>
            )}
          </div>
        )}
      </div>

      {kycRecord && !editing ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 text-xs">
            <div>
              <p className="text-[11px] text-[#6A625A]">Legal Name on ID</p>
              <p className="font-semibold text-[#171514] mt-0.5">{kycRecord.legalName}</p>
            </div>
            <div>
              <p className="text-[11px] text-[#6A625A]">Primary Proof</p>
              <p className="font-semibold text-[#171514] mt-0.5">
                {kycRecord.proofType}{' '}
                <span className="font-mono text-[#57524C]">({kycRecord.proofNumberMasked})</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#6A625A]">Uploaded Document</p>
              <p className="font-medium text-[#171514] mt-0.5 truncate">
                {kycRecord.documentFileName}
              </p>
            </div>
            {kycRecord.secondaryProofType && kycRecord.secondaryProofNumberMasked && (
              <div className="sm:col-span-3 pt-2 border-t border-[#E7E3DC]">
                <p className="text-[11px] text-[#6A625A]">
                  Secondary Proof:{' '}
                  <span className="font-medium text-[#171514]">
                    {kycRecord.secondaryProofType} ({kycRecord.secondaryProofNumberMasked})
                  </span>
                </p>
              </div>
            )}
          </div>

          {kycRecord.reviewNote && (
            <p className="text-xs text-[#4A453F] bg-[#FAF9F7] border border-[#E7E3DC] px-3.5 py-2.5">
              <span className="font-semibold text-[#171514]">Reviewer Note:</span>{' '}
              {kycRecord.reviewNote}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={loadingDoc}
              onClick={() => void handleViewDocument()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{loadingDoc ? 'Loading proof...' : 'Preview Uploaded Proof'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 bg-[#FAF9F7] border border-[#E7E3DC] hover:border-[#171514] text-xs font-medium text-[#57524C] hover:text-[#171514] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Update / Re-upload Proof</span>
            </button>
          </div>

          {previewUrl && (
            <div className="border border-[#E7E3DC] bg-[#FAF9F7] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#171514]">
                  Uploaded Proof Preview ({kycRecord.documentFileName})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                  }}
                  className="text-[#9E1B32] font-medium cursor-pointer"
                >
                  Hide
                </button>
              </div>
              {kycRecord.documentMimeType === 'application/pdf' ? (
                <iframe
                  src={previewUrl}
                  title="Government Proof PDF"
                  className="w-full h-72 border border-[#E7E3DC] bg-white"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt="Uploaded Government Proof"
                  className="max-h-72 object-contain border border-[#E7E3DC] bg-white"
                />
              )}
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {kycRecord?.status === 'rejected' && kycRecord.reviewNote && (
            <div className="p-3 bg-[#9E1B32]/8 border border-[#9E1B32]/25 text-xs text-[#881327]">
              <strong>Previous submission rejected:</strong> {kycRecord.reviewNote} — please upload
              a clear, valid Government ID below.
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-[#9E1B32]/8 border border-[#9E1B32]/25 text-xs text-[#881327]">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                Legal Name (as on Gov ID) *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Full legal name"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                Primary Government Proof *
              </label>
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value as KycProofType)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
              >
                {VALID_KYC_PROOF_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                Government ID Number *
              </label>
              <input
                type="text"
                required
                minLength={6}
                maxLength={40}
                value={proofNumber}
                onChange={(e) => setProofNumber(e.target.value.toUpperCase())}
                placeholder={
                  proofType === 'Aadhaar Card'
                    ? '12-digit Aadhaar No.'
                    : proofType === 'PAN Card'
                      ? 'ABCDE1234F'
                      : proofType === 'Driving Licence'
                        ? 'DL / State Licence No.'
                        : 'Enter ID number'
                }
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                Secondary Proof (Optional — e.g. Driving Licence / GST)
              </label>
              <select
                value={secondaryProofType}
                onChange={(e) => setSecondaryProofType(e.target.value as KycProofType | '')}
                className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
              >
                <option value="">None</option>
                {VALID_KYC_PROOF_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {secondaryProofType && (
              <div>
                <label className="block text-xs font-medium text-[#4A453F] mb-1">
                  Secondary Proof Number
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={secondaryProofNumber}
                  onChange={(e) => setSecondaryProofNumber(e.target.value.toUpperCase())}
                  placeholder="Enter secondary ID number"
                  className="w-full min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
              Upload Government ID Photo / PDF * (JPG, PNG, WEBP, or PDF · max 6 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 bg-[#FAF9F7] border border-[#171514] hover:bg-[#171514] hover:text-white text-xs font-medium text-[#171514] transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{selectedFile ? 'Change Proof File' : 'Attach Government Proof File'}</span>
              </button>
              {selectedFile && (
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                  <FileCheck2 className="w-4 h-4" />
                  <span>
                    {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#EFECE6]">
            {kycRecord && kycRecord.status !== 'rejected' && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-[40px] px-4 text-xs font-medium text-[#57524C] hover:text-[#171514] cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Uploading Proof...' : 'Submit Government Proof'}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
