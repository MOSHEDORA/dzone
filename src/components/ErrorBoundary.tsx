import React from 'react';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isQuotaError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'An unexpected application error occurred.';
    const isQuotaError = raw.toLowerCase().includes('quota exceeded');
    let friendly = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error) {
        friendly = `${parsed.error}${parsed.path ? ` (${parsed.operationType} on ${parsed.path})` : ''}`;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      message: friendly,
      isQuotaError,
    };
  }

  render() {
    if (this.state.hasError) {
      const upgradeUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;
      return (
        <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E7E3DC] p-8 shadow-sm">
            <p className="text-xs tracking-wide text-[#9E1B32] font-medium mb-2">
              Divine Fashions · Sync Recovery
            </p>
            <h1 className="text-3xl font-semibold text-[#171514] mb-3">
              Unable to complete your request
            </h1>
            <p className="text-sm text-[#57524C] leading-relaxed mb-6">
              {this.state.isQuotaError
                ? 'Your Firestore free-tier daily quota has been reached. Quota resets daily at midnight Pacific.'
                : this.state.message}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="gloss-btn px-5 py-2.5 text-sm font-medium bg-[#171514] text-white hover:bg-[#2E2A27] transition-colors whitespace-nowrap"
              >
                Reload Storefront
              </button>
              {this.state.isQuotaError && (
                <a
                  href={upgradeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2.5 text-sm font-medium border border-[#D8D1C7] text-[#171514] hover:bg-[#F3EFEA] transition-colors whitespace-nowrap"
                >
                  Open Firebase Console
                </a>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
