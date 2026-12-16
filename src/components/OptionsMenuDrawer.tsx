import React, { useEffect } from 'react';
import {
  ArrowRight,
  Briefcase,
  LayoutGrid,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Wrench,
  X,
} from 'lucide-react';
import type { UserRole } from '../types';
import type { RoleSidebarSection } from './RoleSidebarLayout';

interface RoleOptionMeta {
  role: UserRole;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const PRIMARY_FOUR_ROLES: RoleOptionMeta[] = [
  {
    role: 'buyer',
    title: 'Product Buyer',
    subtitle: 'Shop 12 departments, smart search & fast doorstep delivery',
    icon: ShoppingBag,
    accentClass: 'bg-[#9E1B32] text-white',
  },
  {
    role: 'service_buyer',
    title: 'Service Buyer',
    subtitle: 'Find nearby verified technicians & book live on radar map',
    icon: Sparkles,
    accentClass: 'bg-[#C25E00] text-white',
  },
  {
    role: 'seller',
    title: 'Product Seller',
    subtitle: 'List store products, manage stock & accept local orders',
    icon: Store,
    accentClass: 'bg-[#047857] text-white',
  },
  {
    role: 'service_supplier',
    title: 'Service Supplier',
    subtitle: 'Receive nearby service alerts & delivery dispatch jobs',
    icon: Wrench,
    accentClass: 'bg-[#0369A1] text-white',
  },
];

interface OptionsMenuDrawerProps {
  isOpen: boolean;
  currentRole: UserRole;
  accountLabel: string;
  isSignedIn: boolean;
  canAccessEmployee: boolean;
  canAccessAdmin: boolean;
  workspaceSections: RoleSidebarSection[];
  newServiceAlertCount?: number;
  onClose: () => void;
  onSelectRole: (role: UserRole) => void;
  onOpenAllRoles: () => void;
  onSignIn: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
}

export const OptionsMenuDrawer: React.FC<OptionsMenuDrawerProps> = ({
  isOpen,
  currentRole,
  accountLabel,
  isSignedIn,
  canAccessEmployee,
  canAccessAdmin,
  workspaceSections,
  newServiceAlertCount = 0,
  onClose,
  onSelectRole,
  onOpenAllRoles,
  onSignIn,
  onSwitchAccount,
  onSignOut,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeMeta =
    PRIMARY_FOUR_ROLES.find((r) => r.role === currentRole) ||
    ({
      role: currentRole,
      title: currentRole === 'admin' ? 'Admin Console' : 'Employee Portal',
      subtitle: 'D-Zone operations workspace',
      icon: currentRole === 'admin' ? ShieldCheck : Briefcase,
      accentClass: 'bg-[#171514] text-white',
    } satisfies RoleOptionMeta);

  // Show the other 3 primary modes (excluding current role; if staff mode, show first 3 or all 4)
  const otherThreeRoles = PRIMARY_FOUR_ROLES.filter((r) => r.role !== currentRole).slice(0, 3);

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="D-Zone Options Menu">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside className="relative z-10 w-[330px] max-w-[88vw] h-full bg-white border-r border-[#E7E3DC] shadow-2xl flex flex-col">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-[#EFEAE1] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E1B32]">
              Active Workspace
            </p>
            <h2 className="font-serif text-xl font-semibold text-[#171514] truncate">
              {activeMeta.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close options menu"
            className="h-9 w-9 rounded-lg border border-[#E5E0D8] text-[#4A453F] hover:text-[#171514] hover:border-[#171514] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Options */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
          {/* The Other Three Modes */}
          <section>
            <div className="flex items-center justify-between gap-2 px-1 mb-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#787168]">
                Switch Mode · Other 3 Options
              </p>
            </div>
            <div className="space-y-2">
              {otherThreeRoles.map((item) => {
                const Icon = item.icon;
                const showAlertBadge =
                  item.role === 'service_supplier' && newServiceAlertCount > 0;
                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectRole(item.role);
                    }}
                    className="group w-full flex items-center gap-3 p-3 rounded-xl border border-[#E7E3DC] bg-[#FAF9F7] hover:bg-white hover:border-[#171514] transition-all text-left cursor-pointer"
                  >
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${item.accentClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#171514] truncate">
                          {item.title}
                        </span>
                        {showAlertBadge && (
                          <span className="font-mono text-[11px] font-semibold text-[#9E1B32] tabular-nums">
                            · {newServiceAlertCount} live
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#6A625A] line-clamp-1 mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8B8379] group-hover:text-[#9E1B32] group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAllRoles();
              }}
              className="mt-2.5 w-full h-9 px-3 rounded-lg border border-dashed border-[#D8D0C4] hover:border-[#171514] text-xs font-medium text-[#5C564E] hover:text-[#171514] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>All Workspaces Overview</span>
            </button>
          </section>

          {/* Authorized Staff Portals (if Admin or Employee) */}
          {(canAccessEmployee || canAccessAdmin) && (
            <section className="pt-4 border-t border-[#EFEAE1]">
              <p className="px-1 mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#787168]">
                Staff Operations
              </p>
              <div className="space-y-1.5">
                {canAccessEmployee && currentRole !== 'employee' && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectRole('employee');
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-[#E7E3DC] bg-white hover:border-[#4338CA] text-left transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-medium text-[#171514]">
                      <Briefcase className="w-4 h-4 text-[#4338CA]" />
                      Employee Portal
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#8B8379]" />
                  </button>
                )}
                {canAccessAdmin && currentRole !== 'admin' && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectRole('admin');
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-[#E7E3DC] bg-white hover:border-[#7E22CE] text-left transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-sm font-medium text-[#171514]">
                      <ShieldCheck className="w-4 h-4 text-[#7E22CE]" />
                      Admin Console
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#8B8379]" />
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Current Workspace Quick Actions */}
          {workspaceSections.length > 0 && (
            <section className="pt-4 border-t border-[#EFEAE1] space-y-4">
              {workspaceSections.map((sec) => (
                <div key={sec.title}>
                  <p className="px-1 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B8379]">
                    {sec.title}
                  </p>
                  <div className="space-y-1">
                    {sec.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            item.onClick();
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                            item.active
                              ? 'bg-[#171514] text-white'
                              : 'text-[#3F3A34] hover:bg-[#F5F2EC] hover:text-[#171514]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                item.active ? 'text-[#F3D1D6]' : 'text-[#6E675F]'
                              }`}
                            />
                            <span className="text-sm font-medium truncate">{item.label}</span>
                          </span>
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span
                              className={`text-xs font-mono tabular-nums font-semibold ${
                                item.active ? 'text-[#F3D1D6]' : 'text-[#9E1B32]'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>

        {/* Account Footer */}
        <div className="px-4 py-4 border-t border-[#EFEAE1] bg-[#FCFBF9] space-y-2.5">
          <p className="text-xs text-[#6E675F] truncate">{accountLabel}</p>
          {isSignedIn ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchAccount();
                }}
                className="h-9 px-2.5 rounded-lg border border-[#DCD6CC] bg-white hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Switch</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
                className="h-9 px-2.5 rounded-lg border border-[#E5D3D5] bg-white text-xs font-medium text-[#7A202E] hover:bg-[#FDF4F5] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignIn();
              }}
              className="w-full h-10 px-3 rounded-lg bg-[#171514] text-xs font-medium text-white hover:bg-[#9E1B32] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};
