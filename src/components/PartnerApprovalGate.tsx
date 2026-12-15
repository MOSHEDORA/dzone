import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Wrench,
} from 'lucide-react';
import type { KycVendorRole, VendorKycRecord } from '../types';
import { GovernmentProofSection } from './GovernmentProofSection';

interface PartnerApprovalGateProps {
  role: KycVendorRole;
  businessName: string;
  legalName: string;
  city?: string;
  categoriesLabel?: string;
  accountEmail?: string;
  kycRecord: VendorKycRecord | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onKycUpdated: (record: VendorKycRecord) => void;
  onEditDetails?: () => void;
  onOpenRolePicker?: () => void;
  onSignOut?: () => void;
  onNotify: (message: string) => void;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Just now';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Just now';
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PartnerApprovalGate({
  role,
  businessName,
  legalName,
  city,
  categoriesLabel,
  accountEmail,
  kycRecord,
  loading,
  onRefresh,
  onKycUpdated,
  onEditDetails,
  onOpenRolePicker,
  onSignOut,
  onNotify,
}: PartnerApprovalGateProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [showUpdateForm, setShowUpdateForm] = useState(false);

  const isSeller = role === 'seller';
  const roleLabel = isSeller ? 'Seller Store' : 'Service Supplier';
  const hubLabel = isSeller ? 'Seller Hub' : 'Service Supplier Hub';
  const RoleIcon = isSeller ? Store : Wrench;

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="bg-white border border-[#E7E3DC] p-8 sm:p-10 text-center space-y-3">
          <RefreshCw className="w-7 h-7 text-[#9E1B32] animate-spin mx-auto" />
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
            Checking Admin Approval Status
          </p>
          <h2 className="font-editorial text-2xl font-semibold text-[#171514]">
            Verifying your {roleLabel} access...
          </h2>
          <p className="text-xs text-[#6A625A]">
            Please wait a moment while we confirm your Admin verification status.
          </p>
        </div>
      </main>
    );
  }

  const isPending = kycRecord?.status === 'pending_review';
  const isRejected = kycRecord?.status === 'rejected';
  const isMissing = !kycRecord;

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      {/* Main Status Card */}
      <section className="bg-white border border-[#E7E3DC] overflow-hidden shadow-sm">
        {/* Top Accent Banner */}
        <div
          className={`px-6 sm:px-8 py-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isPending
              ? 'bg-amber-50/90 border-amber-200'
              : isRejected
                ? 'bg-[#9E1B32]/8 border-[#9E1B32]/25'
                : 'bg-[#FAF9F7] border-[#E7E3DC]'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 shrink-0 flex items-center justify-center border ${
                isPending
                  ? 'bg-amber-100 border-amber-300 text-amber-800'
                  : isRejected
                    ? 'bg-[#9E1B32]/15 border-[#9E1B32]/30 text-[#9E1B32]'
                    : 'bg-white border-[#DCD5CA] text-[#9E1B32]'
              }`}
            >
              {isPending ? (
                <Clock className="w-5 h-5" />
              ) : isRejected ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <p
                className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${
                  isPending
                    ? 'text-amber-800'
                    : isRejected
                      ? 'text-[#9E1B32]'
                      : 'text-[#6A625A]'
                }`}
              >
                {isPending
                  ? 'Access Is Waiting · Admin Approval Pending'
                  : isRejected
                    ? 'Approval Rejected · Resubmission Needed'
                    : `${roleLabel} Verification Required`}
              </p>
              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514] leading-tight mt-0.5">
                {isPending
                  ? 'Access is waiting for Admin approval'
                  : isRejected
                    ? 'Your approval request needs an update'
                    : `Submit Government Proof to request ${hubLabel} access`}
              </h1>
            </div>
          </div>

          <div className="shrink-0 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleManualRefresh()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Checking...' : 'Check Status'}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Plain explanation */}
          <div className="space-y-2 text-sm text-[#4A453F] leading-relaxed">
            {isPending ? (
              <>
                <p>
                  Your <strong>{roleLabel}</strong> details and Government Proof have been sent to
                  the <strong>D-Zone Admin Team</strong>. Until an Admin approves your request,
                  access to the {hubLabel} remains locked.
                </p>
                <p className="text-xs text-[#6A625A]">
                  This page listens live — as soon as the Admin clicks{' '}
                  <strong className="text-[#171514]">Approve &amp; Grant Access</strong>, your{' '}
                  {hubLabel} will unlock automatically without needing to re-register.
                </p>
              </>
            ) : isRejected ? (
              <>
                <p>
                  The Admin team could not approve your previous {roleLabel} request. Please review
                  the note below and upload a clearer or updated Government Proof to re-send your
                  request for approval.
                </p>
                {kycRecord?.reviewNote && (
                  <div className="mt-3 p-4 bg-[#9E1B32]/8 border border-[#9E1B32]/25 text-xs text-[#7D1427] flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#9E1B32]" />
                    <div>
                      <p className="font-semibold uppercase tracking-[0.08em] text-[11px]">
                        Admin Rejection Note
                      </p>
                      <p className="mt-1 text-sm text-[#171514]">{kycRecord.reviewNote}</p>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p>
                Every <strong>{roleLabel}</strong> must submit Government ID Proof for Admin
                verification before accessing the {hubLabel}. Upload your ID below to send your
                approval request to Admin.
              </p>
            )}
          </div>

          {/* 3-Step Approval Progress */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 border border-emerald-200 bg-emerald-50/60">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>1. Details Submitted</span>
              </div>
              <p className="text-[11px] text-emerald-900/80 mt-1">
                {businessName || roleLabel} profile saved securely.
              </p>
            </div>

            <div
              className={`p-3.5 border ${
                isPending
                  ? 'border-amber-300 bg-amber-50/70'
                  : isRejected
                    ? 'border-[#9E1B32]/30 bg-[#9E1B32]/5'
                    : 'border-[#E7E3DC] bg-[#FAF9F7]'
              }`}
            >
              <div
                className={`flex items-center gap-2 text-xs font-semibold ${
                  isPending
                    ? 'text-amber-900'
                    : isRejected
                      ? 'text-[#9E1B32]'
                      : 'text-[#57524C]'
                }`}
              >
                {isPending ? (
                  <Clock className="w-4 h-4 shrink-0" />
                ) : isRejected ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <FileCheck2 className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isPending
                    ? '2. Waiting for Admin Approval'
                    : isRejected
                      ? '2. Action Required (Rejected)'
                      : '2. Upload Gov Proof'}
                </span>
              </div>
              <p className="text-[11px] text-[#57524C] mt-1">
                {isPending
                  ? 'Request is in the Admin review queue.'
                  : isRejected
                    ? 'Re-upload your ID proof below.'
                    : 'Required to notify Admin for approval.'}
              </p>
            </div>

            <div className="p-3.5 border border-[#E7E3DC] bg-[#FAF9F7] opacity-80">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#57524C]">
                <Lock className="w-4 h-4 shrink-0" />
                <span>3. {hubLabel} Unlocked</span>
              </div>
              <p className="text-[11px] text-[#6A625A] mt-1">
                Unlocks live immediately once Admin approves.
              </p>
            </div>
          </div>

          {/* Submitted Application Summary */}
          <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E7E3DC]">
              <div className="flex items-center gap-2">
                <RoleIcon className="w-4 h-4 text-[#9E1B32]" />
                <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#171514]">
                  Submitted {roleLabel} Request Summary
                </h2>
              </div>
              {kycRecord && (
                <span className="text-[11px] font-mono text-[#6A625A]">
                  Sent {formatDateTime(kycRecord.submittedAt)}
                </span>
              )}
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-3 text-xs">
              <div>
                <dt className="text-[11px] text-[#6A625A]">
                  {isSeller ? 'Store Name' : 'Business / Partner Name'}
                </dt>
                <dd className="font-semibold text-[#171514] mt-0.5">{businessName || '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#6A625A]">Applicant Name</dt>
                <dd className="font-medium text-[#171514] mt-0.5">
                  {kycRecord?.legalName || legalName || '—'}
                </dd>
              </div>
              {city && (
                <div>
                  <dt className="text-[11px] text-[#6A625A]">City / Coverage</dt>
                  <dd className="font-medium text-[#171514] mt-0.5">{city}</dd>
                </div>
              )}
              {categoriesLabel && (
                <div className="sm:col-span-2 lg:col-span-1">
                  <dt className="text-[11px] text-[#6A625A]">Categories</dt>
                  <dd className="font-medium text-[#171514] mt-0.5">{categoriesLabel}</dd>
                </div>
              )}
              {accountEmail && (
                <div>
                  <dt className="text-[11px] text-[#6A625A]">Account Email</dt>
                  <dd className="font-medium text-[#171514] mt-0.5 break-all">{accountEmail}</dd>
                </div>
              )}
              {kycRecord && (
                <div>
                  <dt className="text-[11px] text-[#6A625A]">Government ID Submitted</dt>
                  <dd className="font-mono font-semibold text-[#171514] mt-0.5">
                    {kycRecord.proofType} ({kycRecord.proofNumberMasked})
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Actions Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFECE6]">
            <div className="flex flex-wrap items-center gap-2.5">
              {onOpenRolePicker && (
                <button
                  type="button"
                  onClick={onOpenRolePicker}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Switch Role / Browse Storefront</span>
                </button>
              )}
              {onEditDetails && (
                <button
                  type="button"
                  onClick={onEditDetails}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Update Store Details</span>
                </button>
              )}
              {isPending && (
                <button
                  type="button"
                  onClick={() => setShowUpdateForm((v) => !v)}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#57524C] hover:text-[#171514] cursor-pointer"
                >
                  <span>{showUpdateForm ? 'Hide Proof Re-Upload' : 'Replace Gov Proof Document'}</span>
                </button>
              )}
            </div>

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 border border-[#E7E3DC] hover:border-[#9E1B32] text-xs font-medium text-[#57524C] hover:text-[#9E1B32] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Embedded Government Proof Uploader when missing, rejected, or explicitly expanded */}
      {(isMissing || isRejected || showUpdateForm) && (
        <GovernmentProofSection
          vendorRole={role}
          businessName={businessName || roleLabel}
          defaultLegalName={legalName}
          kycRecord={kycRecord}
          onSubmitted={(rec) => {
            onKycUpdated(rec);
            setShowUpdateForm(false);
          }}
          onNotify={onNotify}
        />
      )}
    </main>
  );
}
