import React from 'react';
import {
  ArrowLeftRight,
  LogIn,
  LogOut,
  X,
} from 'lucide-react';

export interface RoleSidebarItem {
  id: string;
  label: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  active: boolean;
  onClick: () => void;
}

export interface RoleSidebarSection {
  title: string;
  items: RoleSidebarItem[];
}

interface RoleSidebarLayoutProps {
  roleTitle: string;
  roleCategory: string;
  accountLabel: string;
  isSignedIn: boolean;
  sections: RoleSidebarSection[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSwitchRole: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const RoleSidebarLayout: React.FC<RoleSidebarLayoutProps> = ({
  roleTitle,
  roleCategory,
  accountLabel,
  isSignedIn,
  sections,
  mobileOpen,
  onCloseMobile,
  onSwitchRole,
  onSignIn,
  onSignOut,
  children,
}) => {
  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E8E3DA]">
      {/* Active Role Header */}
      <div className="px-5 py-5 border-b border-[#EFEAE1]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#9E1B32]">
              {roleCategory}
            </p>
            <h2 className="mt-1 font-serif text-lg font-medium text-[#171514] truncate">
              {roleTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-[#6E675F] hover:text-[#171514] rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onSwitchRole();
          }}
          className="mt-3.5 w-full h-9 px-3 rounded-md border border-[#E0D9CE] bg-[#FAF9F7] text-xs font-medium text-[#171514] hover:border-[#171514] transition-colors inline-flex items-center justify-center gap-1.5"
        >
          <ArrowLeftRight className="w-3.5 h-3.5 text-[#9E1B32]" />
          Change Role
        </button>
      </div>

      {/* Role-Scoped Navigation Features */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label={`${roleTitle} features`}>
        {sections.map((section) => (
          <div key={section.title}>
            <p className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B8379]">
              {section.title}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.onClick();
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors ${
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
                        className={`min-w-[20px] h-5 px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center shrink-0 ${
                          item.active
                            ? 'bg-[#9E1B32] text-white'
                            : 'bg-[#F8EAEB] text-[#9E1B32]'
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
      </nav>

      {/* Account Footer */}
      <div className="px-4 py-4 border-t border-[#EFEAE1] bg-[#FCFBF9]">
        <p className="text-xs text-[#6E675F] truncate">{accountLabel}</p>
        <div className="mt-2.5 flex items-center gap-2">
          {isSignedIn ? (
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onSignOut();
              }}
              className="w-full h-9 px-3 rounded-md border border-[#E5D3D5] bg-white text-xs font-medium text-[#7A202E] hover:bg-[#FDF4F5] transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onSignIn();
              }}
              className="w-full h-9 px-3 rounded-md bg-[#171514] text-xs font-medium text-white hover:bg-[#9E1B32] transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In with Google
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-4rem)] flex bg-[#FAF9F7]">
      {/* Desktop Sticky Left Navigation Rail */}
      <aside className="hidden lg:block w-64 xl:w-72 shrink-0 sticky top-16 h-[calc(100vh-4rem)]">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Focused Workspace Content */}
      <div className="flex-1 min-w-0">
        {children}
      </div>
    </div>
  );
};
