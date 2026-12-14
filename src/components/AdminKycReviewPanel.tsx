import {
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  fetchAllKycSubmissions,
  fetchKycDocumentBlobUrl,
  reviewVendorKyc,
} from '../lib/kycClient';
import type { VendorKycRecord } from '../types';

interface AdminKycReviewPanelProps {
  onNotify: (msg: string) => void;
}

export function AdminKycReviewPanel({ onNotify }: AdminKycReviewPanelProps) {
  const [submissions, setSubmissions] = useState<VendorKycRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending_review' | 'verified' | 'rejected'>(
    'all'
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllKycSubmissions();
      setSubmissions(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Government Proof submissions.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      Object.values(previewMap).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewMap]);

  const handleTogglePreview = async (item: VendorKycRecord) => {
    if (previewMap[item.kycId]) {
      URL.revokeObjectURL(previewMap[item.kycId]);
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
        note || (status === 'verified' ? 'Government ID verified.' : '')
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
            Seller &amp; Service Supplier Government Proofs (KYC)
          </h2>
          <p className="text-xs text-[#6A625A] mt-1">
            Review Aadhaar, PAN, Driving Licence, and GST documents submitted by Sellers, Service
            Suppliers, and Delivery Partners.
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
          Loading submitted Government Proofs...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E7E3DC] p-8 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-[#9E1B32]/50 mx-auto" />
          <p className="text-sm font-medium text-[#171514]">No Government Proof submissions here</p>
          <p className="text-xs text-[#6A625A]">
            When Sellers or Service Suppliers / Delivery Boys upload their Aadhaar, PAN, or Driving
            Licence, they will appear here for inspection and approval.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const docUrl = previewMap[item.kycId];
            return (
              <div
                key={item.kycId}
                className="bg-white border border-[#E7E3DC] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono uppercase text-[11px] font-semibold text-[#9E1B32]">
                        {item.vendorRole === 'seller'
                          ? 'SELLER STORE'
                          : 'SERVICE SUPPLIER / DELIVERY'}
                      </span>
                      <span className="text-[#DCD5CA]">|</span>
                      <span className="font-semibold text-[#171514]">{item.businessName}</span>
                      <span className="text-[#6A625A]">({item.userEmail})</span>
                    </div>
                    <p className="text-xs text-[#4A453F]">
                      Legal Name: <strong className="text-[#171514]">{item.legalName}</strong> ·{' '}
                      {item.proofType}{' '}
                      <span className="font-mono text-[#171514]">{item.proofNumberMasked}</span>
                      {item.secondaryProofType && item.secondaryProofNumberMasked
                        ? ` · ${item.secondaryProofType} (${item.secondaryProofNumberMasked})`
                        : ''}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {item.status === 'verified' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        Verified
                      </span>
                    ) : item.status === 'rejected' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E1B32]">
                        <XCircle className="w-4 h-4" />
                        Rejected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                        <Clock className="w-4 h-4" />
                        Pending Review
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={loadingDocId === item.kycId}
                    onClick={() => void handleTogglePreview(item)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 bg-[#FAF9F7] border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      {loadingDocId === item.kycId
                        ? 'Loading...'
                        : docUrl
                          ? 'Hide Proof Document'
                          : `Inspect ${item.documentFileName}`}
                    </span>
                  </button>
                </div>

                {docUrl && (
                  <div className="border border-[#E7E3DC] bg-[#FAF9F7] p-3">
                    {item.documentMimeType === 'application/pdf' ? (
                      <iframe
                        src={docUrl}
                        title={`KYC Proof ${item.businessName}`}
                        className="w-full h-80 bg-white border border-[#E7E3DC]"
                      />
                    ) : (
                      <img
                        src={docUrl}
                        alt={`Government Proof for ${item.businessName}`}
                        className="max-h-80 object-contain bg-white border border-[#E7E3DC]"
                      />
                    )}
                  </div>
                )}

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
                      <span>Verify &amp; Approve</span>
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
