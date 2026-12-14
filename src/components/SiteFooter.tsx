import type { User } from 'firebase/auth';
import {
  Bike,
  Briefcase,
  Lock,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface SiteFooterProps {
  firebaseUser: User | null;
  isAdmin: boolean;
  isEmployee: boolean;
  onRequestPortal: (portal: 'admin' | 'employee' | 'service_supplier' | 'seller') => void;
  onOpenSupport: () => void;
}

export function SiteFooter({
  firebaseUser,
  isAdmin,
  isEmployee,
  onRequestPortal,
  onOpenSupport,
}: SiteFooterProps) {
  return (
    <footer className="mt-16 border-t border-[#E7E3DC] bg-white">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-8 border-b border-[#EFECE6]">
          <div className="space-y-2.5">
            <p className="text-lg font-editorial font-semibold tracking-tight text-[#171514]">
              D-Zone
            </p>
            <p className="text-xs text-[#6A625A] leading-relaxed">
              Multi-category marketplace, doorstep home services, verified delivery partners, and
              assisted medicine &amp; kirana fulfillment across India.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6A625A]">
              Partner Workspaces
            </p>
            <div className="flex flex-col items-start gap-2 pt-1">
              <button
                type="button"
                onClick={() => onRequestPortal('seller')}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#171514] hover:text-[#9E1B32] transition-colors cursor-pointer"
              >
                <Store className="w-3.5 h-3.5 text-[#9E1B32]" />
                <span>Seller Store Hub (Gov ID KYC)</span>
              </button>
              <button
                type="button"
                onClick={() => onRequestPortal('service_supplier')}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#171514] hover:text-[#9E1B32] transition-colors cursor-pointer"
              >
                <Bike className="w-3.5 h-3.5 text-[#9E1B32]" />
                <span>Service Supplier &amp; Delivery Boy Hub</span>
              </button>
              <button
                type="button"
                onClick={onOpenSupport}
                className="text-xs font-medium text-[#57524C] hover:text-[#171514] transition-colors cursor-pointer"
              >
                Customer Support &amp; SLA Desk
              </button>
            </div>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#9E1B32]" />
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
                Restricted Internal &amp; Staff Access
              </p>
            </div>
            <p className="text-xs text-[#6A625A] leading-relaxed">
              Authorized D-Zone personnel can open the Admin Console or Employee Portal below.
              Customers and unauthorized accounts are blocked automatically.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onRequestPortal('admin')}
                className="min-h-[38px] inline-flex items-center gap-2 px-3.5 border border-[#171514] bg-[#171514] hover:bg-[#9E1B32] hover:border-[#9E1B32] text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Console</span>
                {isAdmin && (
                  <span className="text-[10px] font-mono uppercase tracking-wider text-white/80">
                    · Authorized
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onRequestPortal('employee')}
                className="min-h-[38px] inline-flex items-center gap-2 px-3.5 border border-[#DCD5CA] bg-[#FAF9F7] hover:border-[#171514] text-[#171514] text-xs font-medium transition-colors cursor-pointer"
              >
                <Briefcase className="w-3.5 h-3.5 text-[#9E1B32]" />
                <span>Employee Portal</span>
                {isEmployee && (
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-700">
                    · Authorized
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#6A625A]">
          <p>© {new Date().getFullYear()} D-Zone Commerce &amp; Services. Government ID verified partners.</p>
          <p className="font-mono">
            {firebaseUser?.email
              ? `Signed in: ${firebaseUser.email}`
              : 'Guest Session · Sign in to access partner or staff workspaces'}
          </p>
        </div>
      </div>
    </footer>
  );
}

interface PortalAccessDeniedModalProps {
  portal: 'admin' | 'employee' | null;
  firebaseUser: User | null;
  adminEmail: string;
  onClose: () => void;
  onSignIn: (requestedPortal: 'admin' | 'employee') => void;
  onSwitchAccount: (requestedPortal: 'admin' | 'employee') => Promise<void>;
  onNotify?: (msg: string) => void;
}

export function PortalAccessDeniedModal({
  portal,
  firebaseUser,
  adminEmail,
  onClose,
  onSignIn,
  onSwitchAccount,
  onNotify,
}: PortalAccessDeniedModalProps) {
  const portalName = portal === 'admin' ? 'Admin Console' : 'Employee Portal';
  const contactEmail = adminEmail || 'jpavisualsmedia@gmail.com';
  const mailtoSubject = encodeURIComponent(`D-Zone ${portalName} Access Authorization Request`);
  const mailtoBody = encodeURIComponent(
    `Hello D-Zone Admin Team,\n\nI tried accessing the ${portalName} and would like to request authorization for my account${
      firebaseUser?.email ? ` (${firebaseUser.email})` : ''
    }.\n\nThank you.`
  );

  const handleCopyAdminEmail = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(contactEmail);
        onNotify?.(`Admin email copied: ${contactEmail}`);
      }
    } catch {
      onNotify?.(`Admin Team email: ${contactEmail}`);
    }
  };

  return (
    <AnimatePresence>
      {portal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#171514]/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md bg-white border border-[#E7E3DC] shadow-2xl p-6 sm:p-7"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 bg-[#9E1B32]/10 border border-[#9E1B32]/25 flex items-center justify-center text-[#9E1B32] shrink-0">
                  {firebaseUser ? <ShieldAlert className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32]">
                    {firebaseUser ? 'Access Denied' : 'Authorized Staff Only'}
                  </p>
                  <h2 className="text-lg font-semibold text-[#171514]">{portalName}</h2>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="p-1.5 text-[#6A625A] hover:text-[#171514] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {firebaseUser ? (
              <div className="space-y-4">
                <p className="text-sm font-semibold text-[#171514] leading-relaxed">
                  You are not allowed to access the {portalName}.
                </p>
                <p className="text-xs sm:text-sm text-[#4A453F] leading-relaxed">
                  Please take authorization from the{' '}
                  <span className="font-semibold text-[#171514]">D-Zone Admin Team</span> before
                  logging in to this portal.
                </p>

                <div className="p-3.5 bg-[#FAF9F7] border border-[#E7E3DC] text-xs space-y-2.5">
                  <div>
                    <p className="text-[#6A625A]">Your signed-in account (Not Authorized)</p>
                    <p className="font-mono font-medium text-[#9E1B32] break-all mt-0.5">
                      {firebaseUser.email || firebaseUser.uid}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#E7E3DC]">
                    <p className="text-[#6A625A]">Contact Admin Team for Authorization</p>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={`mailto:${contactEmail}?subject=${mailtoSubject}&body=${mailtoBody}`}
                        className="font-mono font-semibold text-[#171514] hover:text-[#9E1B32] underline break-all"
                      >
                        {contactEmail}
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyAdminEmail()}
                        className="px-2.5 py-1 bg-white border border-[#DCD5CA] hover:border-[#171514] text-[11px] font-medium text-[#171514] cursor-pointer"
                      >
                        Copy Email
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = portal;
                      onClose();
                      if (target) void onSwitchAccount(target);
                    }}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Switch Account</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[42px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium cursor-pointer"
                  >
                    Return to Storefront
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-[#4A453F] leading-relaxed">
                  Sign in with an authorized D-Zone{' '}
                  {portal === 'admin' ? 'Admin' : 'Employee or Admin'} Google account to enter the{' '}
                  <span className="font-semibold text-[#171514]">{portalName}</span>. If you do not
                  have access, you will not be allowed to enter and must take authorization from
                  the Admin Team.
                </p>

                <div className="p-3.5 bg-[#FAF9F7] border border-[#E7E3DC] text-xs space-y-1">
                  <p className="text-[#6A625A]">Need authorization? Contact Admin Team</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <a
                      href={`mailto:${contactEmail}?subject=${mailtoSubject}&body=${mailtoBody}`}
                      className="font-mono font-semibold text-[#171514] hover:text-[#9E1B32] underline break-all"
                    >
                      {contactEmail}
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyAdminEmail()}
                      className="px-2.5 py-1 bg-white border border-[#DCD5CA] hover:border-[#171514] text-[11px] font-medium text-[#171514] cursor-pointer"
                    >
                      Copy Email
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[42px] px-4 text-xs font-medium text-[#57524C] hover:text-[#171514] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = portal;
                      onClose();
                      if (target) onSignIn(target);
                    }}
                    className="min-h-[42px] inline-flex items-center gap-2 px-5 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In with Google</span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
