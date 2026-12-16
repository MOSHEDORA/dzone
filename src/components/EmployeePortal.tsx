import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  AlertOctagon,
  ArrowLeftRight,
  Bike,
  Briefcase,
  Cpu,
  FileBadge2,
  Headphones,
  LayoutDashboard,
  LogOut,
  Package,
  Radio,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchDeliveryDispatches } from '../lib/commerceOpsClient';
import { formatINR } from '../lib/format';
import { fetchGeoBroadcasts } from '../lib/geoDispatchClient';
import type { SyncedEmployeeRecord } from '../lib/pyModelClient';
import { fetchSupportTickets } from '../lib/supportClient';
import type {
  DeliveryDispatchRecord,
  GeoVendorBroadcast,
  Order,
  Product,
  SupportSlaSummary,
  SupportTicket,
} from '../types';
import { AdminKycReviewPanel } from './AdminKycReviewPanel';
import { EmployeeAppTeamDispatchPanel } from './EmployeeAppTeamDispatchPanel';
import { EmployeeDeliveryDesk } from './EmployeeDeliveryDesk';
import { EmployeeSupportDesk } from './EmployeeSupportDesk';
import { GlossyViewTransition } from './GlossySurface';
import { InternalPythonModelPanel } from './InternalPythonModelPanel';
import {
  readPersistedWorkspaceTab,
  writePersistedWorkspaceTab,
} from '../lib/sessionState';

type EmployeeTab = 'desk' | 'app_team' | 'delivery' | 'support' | 'kyc' | 'catalog' | 'pymodel';

const VALID_EMPLOYEE_TABS: readonly EmployeeTab[] = [
  'desk',
  'app_team',
  'delivery',
  'support',
  'kyc',
  'catalog',
  'pymodel',
];

const EMPTY_SLA_SUMMARY: SupportSlaSummary = {
  totalTickets: 0,
  openCount: 0,
  inProgressCount: 0,
  waitingCustomerCount: 0,
  escalatedCount: 0,
  resolvedCount: 0,
  closedCount: 0,
  activeBreachedCount: 0,
  totalViolationsCount: 0,
  firstResponseViolations: 0,
  resolutionViolations: 0,
  atRiskCount: 0,
  slaComplianceRate: 100,
  avgResolutionMinutes: 0,
};

interface EmployeePortalProps {
  firebaseUser: User;
  employeeRecord: SyncedEmployeeRecord | null;
  isAdmin: boolean;
  products: Product[];
  orders: Order[];
  onOpenAdminTab?: () => void;
  onOpenRolePicker: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function EmployeePortal({
  firebaseUser,
  employeeRecord,
  isAdmin,
  products,
  orders,
  onOpenAdminTab,
  onOpenRolePicker,
  onSwitchAccount,
  onSignOut,
  onNotify,
}: EmployeePortalProps) {
  const [activeTab, setActiveTab] = useState<EmployeeTab>(() => {
    const saved = readPersistedWorkspaceTab('employeeTab');
    return saved && VALID_EMPLOYEE_TABS.includes(saved as EmployeeTab)
      ? (saved as EmployeeTab)
      : 'desk';
  });
  useEffect(() => {
    writePersistedWorkspaceTab('employeeTab', activeTab);
  }, [activeTab]);
  const [stockFilter, setStockFilter] = useState<'all' | 'out_of_stock' | 'low_stock'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [switchingAccount, setSwitchingAccount] = useState(false);

  // Support Desk & SLA live state
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [slaSummary, setSlaSummary] = useState<SupportSlaSummary>(EMPTY_SLA_SUMMARY);
  const [staffRoster, setStaffRoster] = useState<
    Array<{ email: string; name: string; department: string }>
  >([]);
  const [loadingSupport, setLoadingSupport] = useState(false);

  // Delivery Boy dispatch live state
  const [dispatches, setDispatches] = useState<DeliveryDispatchRecord[]>([]);
  const [loadingDelivery, setLoadingDelivery] = useState(false);

  // App Team auto-escalated broadcasts (unaccepted Kirana & Service orders)
  const [geoBroadcasts, setGeoBroadcasts] = useState<GeoVendorBroadcast[]>([]);
  const [loadingAppTeam, setLoadingAppTeam] = useState(false);

  const loadSupportDesk = useCallback(async () => {
    setLoadingSupport(true);
    try {
      const data = await fetchSupportTickets('all');
      setSupportTickets(data.tickets);
      setSlaSummary(data.slaSummary);
      setStaffRoster(data.staffRoster);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load support desk.');
    } finally {
      setLoadingSupport(false);
    }
  }, [onNotify]);

  const loadDeliveryDesk = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingDelivery(true);
      try {
        const list = await fetchDeliveryDispatches('all');
        setDispatches(list);
      } catch (err) {
        if (!silent) {
          onNotify(err instanceof Error ? err.message : 'Unable to load delivery queue.');
        }
      } finally {
        if (!silent) setLoadingDelivery(false);
      }
    },
    [onNotify]
  );

  const loadAppTeamDispatch = useCallback(async () => {
    setLoadingAppTeam(true);
    try {
      const list = await fetchGeoBroadcasts('all');
      setGeoBroadcasts(list);
    } catch {
      // Non-blocking
    } finally {
      setLoadingAppTeam(false);
    }
  }, []);

  useEffect(() => {
    void loadSupportDesk();
    void loadDeliveryDesk();
    void loadAppTeamDispatch();
    const timer = window.setInterval(() => {
      void loadAppTeamDispatch();
      void loadDeliveryDesk(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [loadSupportDesk, loadDeliveryDesk, loadAppTeamDispatch]);

  const staffName =
    employeeRecord?.fullName ||
    firebaseUser.displayName ||
    firebaseUser.email?.split('@')[0] ||
    'Team Member';
  const staffRole = employeeRecord?.roleTitle || (isAdmin ? 'Platform Admin' : 'Staff Member');
  const staffDept = employeeRecord?.department || (isAdmin ? 'Executive Operations' : 'Operations');
  const staffStatus = employeeRecord?.status || 'active';

  const stats = useMemo(() => {
    const outOfStockCount = products.filter((p) => p.stock <= 0).length;
    const lowStockCount = products.filter((p) => p.stock > 0 && p.stock <= 3).length;
    const inStockCount = products.filter((p) => p.stock > 0).length;
    const activeOrdersCount = orders.filter(
      (o) => o.status !== 'delivered' && o.status !== 'cancelled'
    ).length;
    const activeSupportCount =
      slaSummary.openCount +
      slaSummary.inProgressCount +
      slaSummary.waitingCustomerCount +
      slaSummary.escalatedCount;
    const pendingDeliveriesCount = dispatches.filter((d) => d.stage !== 'delivered').length;
    const pendingAppTeamCount = geoBroadcasts.filter(
      (b) => b.status === 'escalated_to_app_team' && b.appTeamStatus !== 'delivered'
    ).length;
    return {
      totalProducts: products.length,
      inStockCount,
      outOfStockCount,
      lowStockCount,
      activeOrdersCount,
      activeSupportCount,
      pendingDeliveriesCount,
      pendingAppTeamCount,
    };
  }, [products, orders, slaSummary, dispatches, geoBroadcasts]);

  const filteredProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'out_of_stock' && p.stock > 0) return false;
      if (stockFilter === 'low_stock' && !(p.stock > 0 && p.stock <= 3)) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.brand.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [products, stockFilter, catalogSearch]);

  const navItems: { id: EmployeeTab; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'desk', label: 'My Desk & Overview', icon: LayoutDashboard },
    {
      id: 'app_team',
      label: 'App Team Dispatch',
      icon: Radio,
      count: stats.pendingAppTeamCount,
    },
    {
      id: 'delivery',
      label: 'Delivery Boy',
      icon: Bike,
      count: stats.pendingDeliveriesCount,
    },
    {
      id: 'support',
      label: 'Support & SLA Desk',
      icon: Headphones,
      count: stats.activeSupportCount,
    },
    { id: 'kyc', label: 'Gov Proofs (KYC)', icon: FileBadge2 },
    { id: 'catalog', label: 'Catalog Monitor', icon: Package, count: stats.outOfStockCount },
    { id: 'pymodel', label: 'Python AI Engine', icon: Cpu },
  ];

  const handleSwitch = async () => {
    setSwitchingAccount(true);
    try {
      await onSwitchAccount();
    } finally {
      setSwitchingAccount(false);
    }
  };

  const handleTicketUpdated = (updated: SupportTicket) => {
    setSupportTickets((prev) => prev.map((t) => (t.ticketId === updated.ticketId ? updated : t)));
    void loadSupportDesk();
  };

  const handleTicketCreated = (created: SupportTicket) => {
    setSupportTickets((prev) => [created, ...prev]);
    void loadSupportDesk();
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 lg:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 lg:gap-8 items-start">
        {/* Employee Portal Sidebar */}
        <aside className="bg-white border border-[#E7E3DC] p-4 sm:p-5 lg:sticky lg:top-24">
          <div className="pb-4 mb-4 border-b border-[#EFECE6]">
            <div className="flex items-center gap-2 text-[#9E1B32] mb-1">
              <Briefcase className="w-4 h-4 shrink-0" />
              <p className="text-xs font-semibold">Employee Portal Only</p>
            </div>
            <h1 className="font-editorial text-xl sm:text-2xl font-semibold text-[#171514] leading-tight">
              {staffName}
            </h1>
            <p className="text-xs text-[#57524C] mt-1">
              {staffRole} · {staffDept}
            </p>
            <p className="text-xs text-[#6A625A] mt-0.5 truncate">{firebaseUser.email}</p>
          </div>

          <nav
            aria-label="Employee Portal sections"
            className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar pb-1 lg:pb-0"
          >
            {navItems.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <motion.button
                  key={tab.id}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative min-h-[44px] flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#171514] text-white'
                      : 'text-[#4A453F] hover:bg-[#F3EFEA] hover:text-[#171514]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </span>
                  {typeof tab.count === 'number' && tab.count > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        active ? 'text-[#E8D5B0]' : 'text-[#9E1B32]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </nav>

          <div className="pt-3 mt-4 border-t border-[#EFECE6] flex flex-wrap lg:flex-col gap-1.5">
            {isAdmin && onOpenAdminTab && (
              <button
                type="button"
                onClick={onOpenAdminTab}
                className="min-h-[38px] px-3 border border-[#9E1B32] text-[#9E1B32] hover:bg-[#9E1B32] hover:text-white text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Open Admin Console</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenRolePicker}
              className="min-h-[38px] px-3 border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>Switch Workspace</span>
            </button>
            <button
              type="button"
              disabled={switchingAccount}
              onClick={() => void handleSwitch()}
              className="min-h-[38px] px-3 border border-[#E7E3DC] hover:border-[#171514] text-xs font-medium text-[#57524C] hover:text-[#171514] inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>{switchingAccount ? 'Switching...' : 'Switch Account'}</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[38px] px-3 border border-[#E7E3DC] hover:border-[#9E1B32] text-xs font-medium text-[#57524C] hover:text-[#9E1B32] inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <section className="min-w-0 space-y-6">
          {activeTab === 'desk' && (
            <GlossyViewTransition key="emp-desk" sweep={false} className="space-y-6">
              <div className="bg-white border border-[#E7E3DC] p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#EFECE6]">
                  <div>
                    <p className="text-xs font-medium text-[#9E1B32]">
                      Internal Staff Operations · Verified Access
                    </p>
                    <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514] mt-1">
                      Welcome back, {staffName}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#57524C] mt-1">
                      {staffRole} · {staffDept} · Status:{' '}
                      <span className="font-medium text-emerald-700">
                        {staffStatus === 'active' ? 'Active' : staffStatus}
                      </span>
                      {employeeRecord?.joinedDate ? ` · Joined ${employeeRecord.joinedDate}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('delivery')}
                      className="min-h-[42px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Bike className="w-4 h-4" />
                      <span>Delivery Boy ({stats.pendingDeliveriesCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('support')}
                      className="min-h-[42px] px-4 border border-[#171514] text-[#171514] hover:bg-[#171514] hover:text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Headphones className="w-4 h-4" />
                      <span>Support &amp; SLA</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('pymodel')}
                      className="gloss-btn min-h-[42px] px-4 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Cpu className="w-4 h-4" />
                      <span>Python AI</span>
                    </button>
                  </div>
                </div>

                {/* Operational KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5">
                  <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
                    <p className="text-xs text-[#6A625A]">Live Catalog Products</p>
                    <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
                      {stats.totalProducts}
                    </p>
                  </div>
                  <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
                    <p className="text-xs text-[#6A625A]">In Stock Items</p>
                    <p className="text-2xl font-mono font-semibold tabular-nums text-emerald-700 mt-1">
                      {stats.inStockCount}
                    </p>
                  </div>
                  <div className="border-r border-[#EFECE6] pr-3 last:border-r-0">
                    <p className="text-xs text-[#6A625A]">Out of Stock Items</p>
                    <p className="text-2xl font-mono font-semibold tabular-nums text-[#9E1B32] mt-1">
                      {stats.outOfStockCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6A625A]">Low Stock (≤ 3 units)</p>
                    <p className="text-2xl font-mono font-semibold tabular-nums text-amber-700 mt-1">
                      {stats.lowStockCount}
                    </p>
                  </div>
                </div>
              </div>

              {/* Customer Support & SLA Snapshot */}
              <div className="bg-white border border-[#E7E3DC] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
                  <div>
                    <h3 className="text-base font-semibold text-[#171514]">
                      Customer Support &amp; SLA Health
                    </h3>
                    <p className="text-xs text-[#57524C] mt-0.5">
                      Live ticket queue, SLA breaches, and first-response/resolution compliance.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('support')}
                    className="text-xs font-semibold text-[#9E1B32] hover:underline cursor-pointer"
                  >
                    Manage All Tickets →
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
                  <div className="border-r border-[#EFECE6] pr-3">
                    <p className="text-xs text-[#6A625A]">Active Support Tickets</p>
                    <p className="text-2xl font-mono font-semibold tabular-nums text-[#171514] mt-1">
                      {stats.activeSupportCount}
                    </p>
                  </div>
                  <div className="border-r border-[#EFECE6] pr-3">
                    <p className="text-xs text-[#DC2626] font-medium inline-flex items-center gap-1">
                      <AlertOctagon className="w-3.5 h-3.5" />
                      Active SLA Violations
                    </p>
                    <p className="text-2xl font-mono font-semibold tabular-nums text-[#DC2626] mt-1">
                      {slaSummary.activeBreachedCount}
                    </p>
                  </div>
                  <div className="border-r border-[#EFECE6] pr-3">
                    <p className="text-xs text-[#D97706] font-medium">At Risk (&lt;25% SLA)</p>
                    <p className="text-2xl font-mono font-semibold tabular-nums text-[#D97706] mt-1">
                      {slaSummary.atRiskCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6A625A]">SLA Compliance</p>
                    <p
                      className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
                        slaSummary.slaComplianceRate >= 90
                          ? 'text-emerald-700'
                          : slaSummary.slaComplianceRate >= 75
                            ? 'text-amber-700'
                            : 'text-[#DC2626]'
                      }`}
                    >
                      {slaSummary.slaComplianceRate}%
                    </p>
                  </div>
                </div>
              </div>

              {employeeRecord?.notes && (
                <div className="bg-white border border-[#E7E3DC] p-5">
                  <h3 className="text-sm font-semibold text-[#171514]">
                    Admin Assignment Notes
                  </h3>
                  <p className="text-sm text-[#4A453F] mt-1.5 leading-relaxed">
                    {employeeRecord.notes}
                  </p>
                </div>
              )}

              <div className="bg-white border border-[#E7E3DC] p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-[#171514]">
                    Quick Staff Actions
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('catalog')}
                    className="text-xs font-medium text-[#9E1B32] hover:underline cursor-pointer"
                  >
                    View Full Catalog
                  </button>
                </div>
                <p className="text-xs text-[#57524C]">
                  Use <strong>Support &amp; SLA Desk</strong> to raise customer tickets, update
                  statuses, reply or add internal notes, and resolve SLA violations. Use the{' '}
                  <strong>Python AI Engine</strong> to extract product URLs and train category rules.
                </p>
              </div>
            </GlossyViewTransition>
          )}

          {activeTab === 'app_team' && (
            <GlossyViewTransition key="emp-app-team" sweep={false}>
              <EmployeeAppTeamDispatchPanel
                broadcasts={geoBroadcasts}
                loading={loadingAppTeam}
                onRefresh={loadAppTeamDispatch}
                onUpdated={(updated) => {
                  setGeoBroadcasts((prev) =>
                    prev.map((b) => (b.broadcastId === updated.broadcastId ? updated : b))
                  );
                  void loadSupportDesk();
                  void loadDeliveryDesk();
                }}
                onNotify={onNotify}
              />
            </GlossyViewTransition>
          )}

          {activeTab === 'delivery' && (
            <GlossyViewTransition key="emp-delivery" sweep={false}>
              <EmployeeDeliveryDesk
                dispatches={dispatches}
                marketplaceOrders={orders}
                loading={loadingDelivery}
                onRefresh={loadDeliveryDesk}
                onDispatchUpdated={(updated) => {
                  setDispatches((prev) =>
                    prev.map((d) => (d.dispatchId === updated.dispatchId ? updated : d))
                  );
                }}
                onNotify={onNotify}
              />
            </GlossyViewTransition>
          )}

          {activeTab === 'kyc' && (
            <GlossyViewTransition key="emp-kyc" sweep={false}>
              <AdminKycReviewPanel onNotify={onNotify} />
            </GlossyViewTransition>
          )}

          {activeTab === 'support' && (
            <GlossyViewTransition key="emp-support" sweep={false}>
              <EmployeeSupportDesk
                firebaseUser={firebaseUser}
                staffName={staffName}
                tickets={supportTickets}
                slaSummary={slaSummary}
                staffRoster={staffRoster}
                orders={orders}
                products={products}
                loading={loadingSupport}
                onRefresh={loadSupportDesk}
                onTicketUpdated={handleTicketUpdated}
                onTicketCreated={handleTicketCreated}
                onNotify={onNotify}
              />
            </GlossyViewTransition>
          )}

          {activeTab === 'catalog' && (
            <GlossyViewTransition key="emp-catalog" sweep={false} className="space-y-4">
              <div className="bg-white border border-[#E7E3DC] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-editorial text-2xl font-semibold text-[#171514]">
                      Catalog &amp; Stock Monitor
                    </h2>
                    <p className="text-xs text-[#6A625A]">
                      Monitor live inventory across all sellers and flag out-of-stock listings.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-[#F3EFEA]">
                    {(
                      [
                        { id: 'all', label: `All (${stats.totalProducts})` },
                        { id: 'out_of_stock', label: `Out of Stock (${stats.outOfStockCount})` },
                        { id: 'low_stock', label: `Low Stock (${stats.lowStockCount})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStockFilter(f.id)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          stockFilter === f.id
                            ? 'bg-white text-[#171514] shadow-xs'
                            : 'text-[#57524C] hover:text-[#171514]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search catalog by title, brand, or category..."
                  className="w-full min-h-[42px] px-3.5 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
                />

                {filteredProducts.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#6A625A]">
                    No products match the current filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#E7E3DC] text-[#6A625A] text-xs">
                          <th className="py-2.5 pr-4 font-medium">Product</th>
                          <th className="py-2.5 pr-4 font-medium">Category</th>
                          <th className="py-2.5 pr-4 font-medium text-right">Price</th>
                          <th className="py-2.5 font-medium text-right">Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6]">
                        {filteredProducts.map((p) => (
                          <tr key={p.productId} className="hover:bg-[#FAF9F7]">
                            <td className="py-3 pr-4">
                              <p className="font-medium text-[#171514]">{p.title}</p>
                              <p className="text-xs text-[#6A625A]">
                                {p.brand} · {p.storeName}
                              </p>
                            </td>
                            <td className="py-3 pr-4 text-[#4A453F]">{p.category}</td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#171514]">
                              {formatINR(p.price)}
                            </td>
                            <td className="py-3 text-right font-mono tabular-nums">
                              <span
                                className={
                                  p.stock <= 0
                                    ? 'text-[#9E1B32] font-semibold'
                                    : p.stock <= 3
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-emerald-700 font-medium'
                                }
                              >
                                {p.stock <= 0 ? 'Out of Stock' : `${p.stock} units`}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </GlossyViewTransition>
          )}

          {activeTab === 'pymodel' && (
            <GlossyViewTransition key="emp-pymodel" sweep={false}>
              <InternalPythonModelPanel
                products={products}
                orders={orders}
                canUpdateProducts={isAdmin}
                onNotify={onNotify}
              />
            </GlossyViewTransition>
          )}
        </section>
      </div>
    </main>
  );
}
