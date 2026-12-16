import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Bike,
  Briefcase,
  Check,
  Cpu,
  Download,
  Edit3,
  Landmark,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchDeliveryDispatches } from '../lib/commerceOpsClient';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatAuthError } from '../lib/firebase';
import { downloadCsv, formatINR, formatShortDate, formatTimestamp } from '../lib/format';
import { subscribePendingKycCount } from '../lib/kycClient';
import {
  advancePayoutStatusByAdmin,
  createEmployee,
  createFinanceEntry,
  deleteEmployee,
  deleteFinanceEntry,
  updateEmployee,
  updateUserAccountModeByAdmin,
  type EmployeeFormInput,
  type FinanceEntryFormInput,
} from '../lib/storeService';
import {
  isAdminEmail,
  VALID_EMPLOYEE_DEPARTMENTS,
  VALID_EMPLOYEE_STATUSES,
  VALID_FINANCE_ACCOUNTS,
  VALID_FINANCE_CATEGORIES,
  VALID_FINANCE_TYPES,
  type AccountMode,
  type DeliveryDispatchRecord,
  type Employee,
  type EmployeeDepartment,
  type EmployeeStatus,
  type FinanceAccount,
  type FinanceCategory,
  type FinanceEntry,
  type FinanceEntryType,
  type Order,
  type Payout,
  type Product,
  type SellerStore,
  type UserProfile,
} from '../types';
import type { EmployeeAgentDraft, FinanceAgentDraft } from '../lib/agentClient';
import {
  grantAdminEmailAccess,
  revokeAdminEmailAccess,
  syncEmployeesToAccessRegistry,
} from '../lib/pyModelClient';
import { AddWithAgentModal } from './AddWithAgentModal';
import { AdminKycReviewPanel } from './AdminKycReviewPanel';
import { EmployeeDeliveryDesk } from './EmployeeDeliveryDesk';
import { GlossySurface, GlossyViewTransition } from './GlossySurface';
import { InternalPythonModelPanel } from './InternalPythonModelPanel';
import {
  readPersistedWorkspaceTab,
  writePersistedWorkspaceTab,
} from '../lib/sessionState';

type AdminTab =
  | 'overview'
  | 'earnings'
  | 'ledger'
  | 'users'
  | 'kyc'
  | 'employees'
  | 'delivery'
  | 'pymodel';

const VALID_ADMIN_TABS: readonly AdminTab[] = [
  'overview',
  'earnings',
  'ledger',
  'users',
  'kyc',
  'employees',
  'delivery',
  'pymodel',
];

interface AdminDashboardProps {
  firebaseUser: User;
  allUsers: UserProfile[];
  allSellers: SellerStore[];
  allProducts: Product[];
  allOrders: Order[];
  allPayouts: Payout[];
  employees: Employee[];
  financeLedger: FinanceEntry[];
  adminEmails: string[];
  onAdminEmailsChanged: (emails: string[]) => void;
  onOpenEmployeePortal: () => void;
  onOpenRolePicker: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (message: string) => void;
}

const FINANCE_TYPE_LABELS: Record<FinanceEntryType, string> = {
  income: 'Income',
  loss: 'Loss',
  refund: 'Refund Loss',
  expense: 'Expense',
  salary: 'Salary / Payroll',
};

const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: 'Active',
  on_leave: 'On Leave',
  inactive: 'Inactive',
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function createInitialEmployeeForm(): EmployeeFormInput {
  return {
    fullName: '',
    email: '',
    phone: '',
    roleTitle: '',
    department: 'Operations',
    monthlySalary: 0,
    status: 'active',
    joinedDate: todayIso(),
    notes: '',
  };
}

function createInitialFinanceForm(): FinanceEntryFormInput {
  return {
    type: 'loss',
    category: 'Refund / Return Loss',
    amount: 0,
    accountName: 'Bank',
    counterparty: '',
    relatedUserId: '',
    entryDate: todayIso(),
    notes: '',
  };
}

export function AdminDashboard({
  firebaseUser,
  allUsers,
  allSellers,
  allProducts,
  allOrders,
  allPayouts,
  employees,
  financeLedger,
  adminEmails,
  onAdminEmailsChanged,
  onOpenEmployeePortal,
  onOpenRolePicker,
  onSwitchAccount,
  onSignOut,
  onNotify,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const saved = readPersistedWorkspaceTab('adminTab');
    return saved && VALID_ADMIN_TABS.includes(saved as AdminTab)
      ? (saved as AdminTab)
      : 'overview';
  });
  useEffect(() => {
    writePersistedWorkspaceTab('adminTab', activeTab);
  }, [activeTab]);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [pendingKycCount, setPendingKycCount] = useState(0);
  const [adminDispatches, setAdminDispatches] = useState<DeliveryDispatchRecord[]>([]);
  const [loadingAdminDispatches, setLoadingAdminDispatches] = useState(false);

  const loadAdminDispatches = useCallback(async (silent = false) => {
    if (!silent) setLoadingAdminDispatches(true);
    try {
      const list = await fetchDeliveryDispatches('all');
      setAdminDispatches(list);
    } catch (err) {
      if (!silent) {
        onNotify(err instanceof Error ? err.message : 'Unable to load delivery queue.');
      }
    } finally {
      if (!silent) setLoadingAdminDispatches(false);
    }
  }, [onNotify]);

  useEffect(() => {
    const unsub = subscribePendingKycCount((count) => setPendingKycCount(count));
    return unsub;
  }, []);

  useEffect(() => {
    void loadAdminDispatches();
    const timer = window.setInterval(() => {
      void loadAdminDispatches(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [loadAdminDispatches]);

  // Admin email access grant state
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [updatingAdminAccess, setUpdatingAdminAccess] = useState(false);

  // Earnings tab search
  const [earningsSearch, setEarningsSearch] = useState('');

  // Ledger state
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'income' | 'losses' | 'expenses'>('all');
  const [showLedgerForm, setShowLedgerForm] = useState(false);
  const [ledgerForm, setLedgerForm] = useState<FinanceEntryFormInput>(() =>
    createInitialFinanceForm()
  );
  const [savingLedger, setSavingLedger] = useState(false);
  const [deletingLedgerId, setDeletingLedgerId] = useState<string | null>(null);
  const [updatingPayoutId, setUpdatingPayoutId] = useState<string | null>(null);

  // Users directory state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'buyer' | 'seller' | 'admin'>('all');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  // Employee management state
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [employeeForm, setEmployeeForm] = useState<EmployeeFormInput>(() =>
    createInitialEmployeeForm()
  );
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [agentModalMode, setAgentModalMode] = useState<'employee' | 'finance' | null>(null);
  const [empSearch, setEmpSearch] = useState('');
  const [empDeptFilter, setEmpDeptFilter] = useState<'all' | EmployeeDepartment>('all');
  const [empStatusFilter, setEmpStatusFilter] = useState<'all' | EmployeeStatus>('all');
  const [confirmDeleteEmpId, setConfirmDeleteEmpId] = useState<string | null>(null);
  const [recordingPayrollId, setRecordingPayrollId] = useState<string | null>(null);

  // Sync registered employees to the server-side access gate so active employees can unlock the Employee Portal tab
  useEffect(() => {
    void syncEmployeesToAccessRegistry(employees).catch(() => {});
  }, [employees]);

  const handleGrantAdminEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAdminEmail.trim().toLowerCase();
    if (!clean || updatingAdminAccess) return;
    setUpdatingAdminAccess(true);
    try {
      const updated = await grantAdminEmailAccess(clean);
      onAdminEmailsChanged(updated);
      setNewAdminEmail('');
      onNotify(`Granted Admin Console access to ${clean}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to grant Admin access.');
    } finally {
      setUpdatingAdminAccess(false);
    }
  };

  const handleRevokeAdminEmail = async (email: string) => {
    if (updatingAdminAccess) return;
    setUpdatingAdminAccess(true);
    try {
      const updated = await revokeAdminEmailAccess(email);
      onAdminEmailsChanged(updated);
      onNotify(`Revoked Admin Console access from ${email}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to revoke Admin access.');
    } finally {
      setUpdatingAdminAccess(false);
    }
  };

  // Lookup maps
  const usersById = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of allUsers) map[u.uid] = u;
    return map;
  }, [allUsers]);

  const sellersById = useMemo(() => {
    const map: Record<string, SellerStore> = {};
    for (const s of allSellers) map[s.sellerId] = s;
    return map;
  }, [allSellers]);

  // Core Platform Financial Analytics (100% live Firestore records)
  const analytics = useMemo(() => {
    const validOrders = allOrders.filter((o) => o.status !== 'cancelled');
    const cancelledOrders = allOrders.filter((o) => o.status === 'cancelled');
    const deliveredOrders = allOrders.filter((o) => o.status === 'delivered');

    const totalGMV = validOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const commissionEarned = validOrders.reduce((sum, o) => sum + o.platformFee, 0);
    const sellerNetPayable = validOrders.reduce((sum, o) => sum + o.sellerNetAmount, 0);
    const totalUnitsSold = validOrders.reduce((sum, o) => sum + o.quantity, 0);

    const cancelledGMV = cancelledOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const cancelledCommissionLost = cancelledOrders.reduce((sum, o) => sum + o.platformFee, 0);

    const ledgerIncome = financeLedger
      .filter((e) => e.type === 'income')
      .reduce((sum, e) => sum + e.amount, 0);
    const ledgerLosses = financeLedger
      .filter((e) => e.type === 'loss' || e.type === 'refund')
      .reduce((sum, e) => sum + e.amount, 0);
    const ledgerExpenses = financeLedger
      .filter((e) => e.type === 'expense')
      .reduce((sum, e) => sum + e.amount, 0);
    const ledgerSalaries = financeLedger
      .filter((e) => e.type === 'salary')
      .reduce((sum, e) => sum + e.amount, 0);

    const totalPlatformRevenue = commissionEarned + ledgerIncome;
    const totalRecordedOutflows = ledgerLosses + ledgerExpenses + ledgerSalaries;
    const netProfitLoss = totalPlatformRevenue - totalRecordedOutflows;
    const profitMargin =
      totalPlatformRevenue > 0 ? Math.round((netProfitLoss / totalPlatformRevenue) * 100) : 0;

    const settledPayouts = allPayouts
      .filter((p) => p.status === 'settled')
      .reduce((sum, p) => sum + p.amount, 0);
    const pendingPayouts = allPayouts
      .filter((p) => p.status !== 'settled')
      .reduce((sum, p) => sum + p.amount, 0);
    const pendingPayoutCount = allPayouts.filter((p) => p.status !== 'settled').length;

    const activeEmployees = employees.filter((e) => e.status === 'active');
    const monthlyPayrollCommitment = activeEmployees.reduce(
      (sum, e) => sum + e.monthlySalary,
      0
    );

    // Per-Buyer Earnings Breakdown
    interface BuyerSummary {
      buyerId: string;
      name: string;
      email: string;
      city: string;
      activeOrders: number;
      cancelledOrders: number;
      totalSpend: number;
      platformEarned: number;
      cancelledValue: number;
      lostCommission: number;
      ledgerLossesLinked: number;
    }
    const buyerMap = new Map<string, BuyerSummary>();
    for (const o of allOrders) {
      const profile = usersById[o.buyerId];
      const curr = buyerMap.get(o.buyerId) || {
        buyerId: o.buyerId,
        name: profile?.displayName || o.buyerName || 'Registered Buyer',
        email: profile?.email || '—',
        city: profile?.city || o.shippingCity || '—',
        activeOrders: 0,
        cancelledOrders: 0,
        totalSpend: 0,
        platformEarned: 0,
        cancelledValue: 0,
        lostCommission: 0,
        ledgerLossesLinked: 0,
      };
      if (o.status === 'cancelled') {
        curr.cancelledOrders += 1;
        curr.cancelledValue += o.totalAmount;
        curr.lostCommission += o.platformFee;
      } else {
        curr.activeOrders += 1;
        curr.totalSpend += o.totalAmount;
        curr.platformEarned += o.platformFee;
      }
      buyerMap.set(o.buyerId, curr);
    }
    for (const entry of financeLedger) {
      if (
        entry.relatedUserId &&
        (entry.type === 'loss' || entry.type === 'refund') &&
        buyerMap.has(entry.relatedUserId)
      ) {
        const b = buyerMap.get(entry.relatedUserId)!;
        b.ledgerLossesLinked += entry.amount;
      }
    }
    const buyerBreakdown = Array.from(buyerMap.values()).sort(
      (a, b) => b.platformEarned - a.platformEarned
    );

    // Per-Seller Earnings Breakdown
    interface SellerSummary {
      sellerId: string;
      storeName: string;
      ownerName: string;
      ownerEmail: string;
      city: string;
      activeOrders: number;
      cancelledOrders: number;
      unitsSold: number;
      grossSales: number;
      platformEarned: number;
      sellerNet: number;
      cancelledValue: number;
      settledPayouts: number;
      pendingPayouts: number;
      liveProducts: number;
    }
    const sellerMap = new Map<string, SellerSummary>();
    for (const s of allSellers) {
      const owner = usersById[s.sellerId];
      sellerMap.set(s.sellerId, {
        sellerId: s.sellerId,
        storeName: s.storeName,
        ownerName: owner?.displayName || 'Registered Seller',
        ownerEmail: owner?.email || '—',
        city: s.city,
        activeOrders: 0,
        cancelledOrders: 0,
        unitsSold: 0,
        grossSales: 0,
        platformEarned: 0,
        sellerNet: 0,
        cancelledValue: 0,
        settledPayouts: 0,
        pendingPayouts: 0,
        liveProducts: 0,
      });
    }
    for (const p of allProducts) {
      const curr = sellerMap.get(p.sellerId);
      if (curr && p.status === 'active') curr.liveProducts += 1;
    }
    for (const o of allOrders) {
      const store = sellersById[o.sellerId];
      const owner = usersById[o.sellerId];
      const curr = sellerMap.get(o.sellerId) || {
        sellerId: o.sellerId,
        storeName: store?.storeName || o.storeName,
        ownerName: owner?.displayName || 'Registered Seller',
        ownerEmail: owner?.email || '—',
        city: store?.city || '—',
        activeOrders: 0,
        cancelledOrders: 0,
        unitsSold: 0,
        grossSales: 0,
        platformEarned: 0,
        sellerNet: 0,
        cancelledValue: 0,
        settledPayouts: 0,
        pendingPayouts: 0,
        liveProducts: 0,
      };
      if (o.status === 'cancelled') {
        curr.cancelledOrders += 1;
        curr.cancelledValue += o.totalAmount;
      } else {
        curr.activeOrders += 1;
        curr.unitsSold += o.quantity;
        curr.grossSales += o.totalAmount;
        curr.platformEarned += o.platformFee;
        curr.sellerNet += o.sellerNetAmount;
      }
      sellerMap.set(o.sellerId, curr);
    }
    for (const pay of allPayouts) {
      const curr = sellerMap.get(pay.sellerId);
      if (!curr) continue;
      if (pay.status === 'settled') {
        curr.settledPayouts += pay.amount;
      } else {
        curr.pendingPayouts += pay.amount;
      }
    }
    const sellerBreakdown = Array.from(sellerMap.values()).sort(
      (a, b) => b.platformEarned - a.platformEarned
    );

    // Chart 1: Daily Earnings vs Losses & Expenses
    const timelineMap = new Map<string, { day: string; earnings: number; outflows: number }>();
    for (const o of [...validOrders].reverse()) {
      const day = formatShortDate(o.createdAt);
      const curr = timelineMap.get(day) || { day, earnings: 0, outflows: 0 };
      curr.earnings += o.platformFee;
      timelineMap.set(day, curr);
    }
    for (const e of [...financeLedger].reverse()) {
      const day = e.entryDate ? e.entryDate.slice(5) : formatShortDate(e.createdAt);
      const curr = timelineMap.get(day) || { day, earnings: 0, outflows: 0 };
      if (e.type === 'income') {
        curr.earnings += e.amount;
      } else {
        curr.outflows += e.amount;
      }
      timelineMap.set(day, curr);
    }
    const dailyCashflowSeries = Array.from(timelineMap.values());

    // Chart 2: Top Sellers by Platform Commission Earned
    const sellerChartSeries = sellerBreakdown
      .filter((s) => s.platformEarned > 0 || s.grossSales > 0)
      .slice(0, 6)
      .map((s) => ({
        name: s.storeName.slice(0, 18),
        commission: s.platformEarned,
        gmv: s.grossSales,
      }));

    return {
      totalGMV,
      commissionEarned,
      sellerNetPayable,
      totalUnitsSold,
      validOrdersCount: validOrders.length,
      deliveredOrdersCount: deliveredOrders.length,
      cancelledOrdersCount: cancelledOrders.length,
      cancelledGMV,
      cancelledCommissionLost,
      ledgerIncome,
      ledgerLosses,
      ledgerExpenses,
      ledgerSalaries,
      totalPlatformRevenue,
      totalRecordedOutflows,
      netProfitLoss,
      profitMargin,
      settledPayouts,
      pendingPayouts,
      pendingPayoutCount,
      activeEmployeesCount: activeEmployees.length,
      monthlyPayrollCommitment,
      buyerBreakdown,
      sellerBreakdown,
      dailyCashflowSeries,
      sellerChartSeries,
    };
  }, [allOrders, allPayouts, allProducts, allSellers, employees, financeLedger, sellersById, usersById]);

  const filteredBuyers = useMemo(() => {
    const q = earningsSearch.trim().toLowerCase();
    if (!q) return analytics.buyerBreakdown;
    return analytics.buyerBreakdown.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q)
    );
  }, [analytics.buyerBreakdown, earningsSearch]);

  const filteredSellers = useMemo(() => {
    const q = earningsSearch.trim().toLowerCase();
    if (!q) return analytics.sellerBreakdown;
    return analytics.sellerBreakdown.filter(
      (s) =>
        s.storeName.toLowerCase().includes(q) ||
        s.ownerName.toLowerCase().includes(q) ||
        s.ownerEmail.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q)
    );
  }, [analytics.sellerBreakdown, earningsSearch]);

  const filteredLedger = useMemo(() => {
    return financeLedger.filter((entry) => {
      if (ledgerFilter === 'income') return entry.type === 'income';
      if (ledgerFilter === 'losses') return entry.type === 'loss' || entry.type === 'refund';
      if (ledgerFilter === 'expenses') return entry.type === 'expense' || entry.type === 'salary';
      return true;
    });
  }, [financeLedger, ledgerFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      const userIsAdmin = isAdminEmail(u.email);
      const effectiveRole = userIsAdmin
        ? 'admin'
        : u.accountMode === 'seller' || Boolean(sellersById[u.uid])
          ? 'seller'
          : 'buyer';
      if (userRoleFilter !== 'all' && effectiveRole !== userRoleFilter) return false;
      if (!q) return true;
      const store = sellersById[u.uid];
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q) ||
        (store?.storeName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allUsers, sellersById, userRoleFilter, userSearch]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (empDeptFilter !== 'all' && e.department !== empDeptFilter) return false;
      if (empStatusFilter !== 'all' && e.status !== empStatusFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.roleTitle.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
      );
    });
  }, [employees, empDeptFilter, empStatusFilter, empSearch]);

  // Handlers
  const handleSwitchAccount = async () => {
    setSwitchingAccount(true);
    try {
      await onSwitchAccount();
    } finally {
      setSwitchingAccount(false);
    }
  };

  const handleSaveFinanceEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLedger(true);
    try {
      const linkedUser = ledgerForm.relatedUserId ? usersById[ledgerForm.relatedUserId] : null;
      const counterparty =
        ledgerForm.counterparty.trim() || linkedUser?.displayName || '';
      await createFinanceEntry({
        ...ledgerForm,
        counterparty,
      });
      setLedgerForm(createInitialFinanceForm());
      setShowLedgerForm(false);
      onNotify('Finance entry recorded and synced to Firebase.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save finance entry.');
    } finally {
      setSavingLedger(false);
    }
  };

  const handleDeleteLedger = async (entryId: string) => {
    setDeletingLedgerId(entryId);
    try {
      await deleteFinanceEntry(entryId);
      onNotify('Finance ledger entry deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete ledger entry.');
    } finally {
      setDeletingLedgerId(null);
    }
  };

  const handleAdvancePayout = async (payoutId: string, status: 'processing' | 'settled') => {
    setUpdatingPayoutId(payoutId);
    try {
      await advancePayoutStatusByAdmin(payoutId, status);
      onNotify(
        status === 'settled'
          ? 'Seller payout marked as settled.'
          : 'Seller payout moved to processing.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update payout status.');
    } finally {
      setUpdatingPayoutId(null);
    }
  };

  const handleToggleUserMode = async (user: UserProfile, nextMode: AccountMode) => {
    setUpdatingUserId(user.uid);
    try {
      await updateUserAccountModeByAdmin(user.uid, nextMode);
      onNotify(`${user.displayName} switched to ${nextMode} access.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update user role.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleOpenNewEmployee = () => {
    setEditingEmployeeId(null);
    setEmployeeForm(createInitialEmployeeForm());
    setShowEmployeeForm(true);
  };

  const handleEditEmployee = (emp: Employee) => {
    setEditingEmployeeId(emp.employeeId);
    setEmployeeForm({
      fullName: emp.fullName,
      email: emp.email,
      phone: emp.phone,
      roleTitle: emp.roleTitle,
      department: emp.department,
      monthlySalary: emp.monthlySalary,
      status: emp.status,
      joinedDate: emp.joinedDate,
      notes: emp.notes,
    });
    setShowEmployeeForm(true);
  };

  const handleApplyEmployeeAgentDraft = (draft: EmployeeAgentDraft) => {
    setEditingEmployeeId(null);
    setEmployeeForm((prev) => ({
      ...prev,
      fullName: draft.fullName ?? prev.fullName,
      email: draft.email ?? prev.email,
      phone: draft.phone ?? prev.phone,
      roleTitle: draft.roleTitle ?? prev.roleTitle,
      department: draft.department ?? prev.department,
      monthlySalary: draft.monthlySalary ?? prev.monthlySalary,
      status: draft.status ?? prev.status,
      joinedDate: draft.joinedDate ?? prev.joinedDate,
      notes: draft.notes ?? prev.notes,
    }));
    setActiveTab('employees');
    setShowEmployeeForm(true);
    onNotify('Agent filled the employee details — review and click Add Employee.');
  };

  const handleApplyFinanceAgentDraft = (draft: FinanceAgentDraft) => {
    setLedgerForm((prev) => ({
      ...prev,
      type: draft.type ?? prev.type,
      category: draft.category ?? prev.category,
      amount: draft.amount ?? prev.amount,
      accountName: draft.accountName ?? prev.accountName,
      counterparty: draft.counterparty ?? prev.counterparty,
      entryDate: draft.entryDate ?? prev.entryDate,
      notes: draft.notes ?? prev.notes,
    }));
    setActiveTab('ledger');
    setShowLedgerForm(true);
    onNotify('Agent classified your ledger entry — review and save.');
  };

  const handlePublishEmployeeAgentDraft = async (draft: EmployeeAgentDraft) => {
    const base = createInitialEmployeeForm();
    const fullName = (draft.fullName || '').trim();
    const roleTitle = (draft.roleTitle || '').trim();
    const email = (draft.email || '').trim();
    const monthlySalary = Number(draft.monthlySalary);

    if (!fullName || !roleTitle || !email) {
      throw new Error('Employee full name, role title, and email are required.');
    }
    if (!Number.isFinite(monthlySalary) || monthlySalary < 0) {
      throw new Error('Enter a valid monthly salary.');
    }

    await createEmployee({
      ...base,
      fullName,
      email,
      phone: (draft.phone || '').trim(),
      roleTitle,
      department: draft.department || base.department,
      monthlySalary,
      status: draft.status || base.status,
      joinedDate: draft.joinedDate || base.joinedDate,
      notes: (draft.notes || '').trim(),
    });
    setActiveTab('employees');
    setShowEmployeeForm(false);
    setEditingEmployeeId(null);
    onNotify(`Added ${fullName} to the employee directory.`);
  };

  const handlePublishFinanceAgentDraft = async (draft: FinanceAgentDraft) => {
    const base = createInitialFinanceForm();
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Enter a valid transaction amount greater than 0.');
    }

    await createFinanceEntry({
      ...base,
      type: draft.type || base.type,
      category: draft.category || base.category,
      amount,
      accountName: draft.accountName || base.accountName,
      counterparty: (draft.counterparty || '').trim(),
      entryDate: draft.entryDate || base.entryDate,
      notes: (draft.notes || '').trim(),
    });
    setActiveTab('ledger');
    setShowLedgerForm(false);
    onNotify('Finance entry recorded and synced to Firebase.');
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmployee(true);
    try {
      if (editingEmployeeId) {
        await updateEmployee(editingEmployeeId, employeeForm);
        onNotify('Employee profile updated.');
      } else {
        await createEmployee(employeeForm);
        onNotify('New employee added to directory.');
      }
      setShowEmployeeForm(false);
      setEditingEmployeeId(null);
      setEmployeeForm(createInitialEmployeeForm());
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save employee.');
    } finally {
      setSavingEmployee(false);
    }
  };

  const handleDeleteEmployee = async (employeeId: string) => {
    try {
      await deleteEmployee(employeeId);
      setConfirmDeleteEmpId(null);
      onNotify('Employee removed from directory.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove employee.');
    }
  };

  const handleRecordSalaryToLedger = async (emp: Employee) => {
    if (emp.monthlySalary <= 0) {
      onNotify(`Set a monthly salary above ₹0 for ${emp.fullName} before recording payroll.`);
      return;
    }
    setRecordingPayrollId(emp.employeeId);
    try {
      const monthLabel = new Date().toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      });
      await createFinanceEntry({
        type: 'salary',
        category: 'Employee Payroll',
        amount: emp.monthlySalary,
        accountName: 'Bank',
        counterparty: emp.fullName,
        relatedUserId: '',
        entryDate: todayIso(),
        notes: `${monthLabel} salary · ${emp.roleTitle} (${emp.department})`,
      });
      onNotify(`Recorded ${formatINR(emp.monthlySalary)} payroll for ${emp.fullName} in Finance Ledger.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to record payroll.');
    } finally {
      setRecordingPayrollId(null);
    }
  };

  const handleExportPnLCsv = () => {
    downloadCsv('d-zone-admin-pnl.csv', [
      { Metric: 'Gross Merchandise Value (GMV)', Amount_INR: analytics.totalGMV },
      { Metric: 'Platform Commission Earned (8%)', Amount_INR: analytics.commissionEarned },
      { Metric: 'Other Recorded Income', Amount_INR: analytics.ledgerIncome },
      { Metric: 'Total Platform Revenue', Amount_INR: analytics.totalPlatformRevenue },
      { Metric: 'Recorded Losses & Refunds', Amount_INR: analytics.ledgerLosses },
      { Metric: 'Operating Expenses', Amount_INR: analytics.ledgerExpenses },
      { Metric: 'Salaries Paid (Ledger)', Amount_INR: analytics.ledgerSalaries },
      { Metric: 'Total Recorded Outflows', Amount_INR: analytics.totalRecordedOutflows },
      { Metric: 'Net Profit / Loss', Amount_INR: analytics.netProfitLoss },
      { Metric: 'Cancelled Orders Lost GMV', Amount_INR: analytics.cancelledGMV },
      { Metric: 'Cancelled Orders Lost Commission', Amount_INR: analytics.cancelledCommissionLost },
      { Metric: 'Seller Net Payable', Amount_INR: analytics.sellerNetPayable },
      { Metric: 'Seller Settled Payouts', Amount_INR: analytics.settledPayouts },
      { Metric: 'Seller Pending Payouts', Amount_INR: analytics.pendingPayouts },
      { Metric: 'Active Monthly Payroll Commitment', Amount_INR: analytics.monthlyPayrollCommitment },
    ]);
  };

  const handleExportEarningsCsv = () => {
    const rows = [
      ...analytics.buyerBreakdown.map((b) => ({
        EntityType: 'Buyer',
        Name: b.name,
        Email: b.email,
        City: b.city,
        ActiveOrders: b.activeOrders,
        CancelledOrders: b.cancelledOrders,
        TotalVolume_INR: b.totalSpend,
        PlatformEarned_INR: b.platformEarned,
        CancelledValue_INR: b.cancelledValue,
        LinkedLosses_INR: b.ledgerLossesLinked,
      })),
      ...analytics.sellerBreakdown.map((s) => ({
        EntityType: 'Seller',
        Name: `${s.storeName} (${s.ownerName})`,
        Email: s.ownerEmail,
        City: s.city,
        ActiveOrders: s.activeOrders,
        CancelledOrders: s.cancelledOrders,
        TotalVolume_INR: s.grossSales,
        PlatformEarned_INR: s.platformEarned,
        CancelledValue_INR: s.cancelledValue,
        LinkedLosses_INR: 0,
      })),
    ];
    downloadCsv('d-zone-user-buyer-earnings.csv', rows);
  };

  const handleExportLedgerCsv = () => {
    downloadCsv(
      'd-zone-finance-ledger.csv',
      financeLedger.map((e) => ({
        Date: e.entryDate,
        Type: FINANCE_TYPE_LABELS[e.type],
        Category: e.category,
        Account: e.accountName,
        Counterparty: e.counterparty || '—',
        Amount_INR: e.type === 'income' ? e.amount : -e.amount,
        Notes: e.notes || '',
      }))
    );
  };

  const handleExportEmployeesCsv = () => {
    downloadCsv(
      'd-zone-employees-payroll.csv',
      employees.map((e) => ({
        FullName: e.fullName,
        Email: e.email,
        Phone: e.phone || '—',
        Role: e.roleTitle,
        Department: e.department,
        MonthlySalary_INR: e.monthlySalary,
        Status: EMPLOYEE_STATUS_LABELS[e.status],
        JoinedDate: e.joinedDate,
        Notes: e.notes || '',
      }))
    );
  };

  const navItems: { id: AdminTab; label: string; icon: typeof BarChart3; count?: number }[] = [
    { id: 'overview', label: 'Finance & P&L', icon: BarChart3 },
    { id: 'earnings', label: 'User & Buyer Earnings', icon: TrendingUp },
    {
      id: 'ledger',
      label: 'Accounts & Losses',
      icon: Wallet,
      count: financeLedger.length + analytics.pendingPayoutCount,
    },
    { id: 'users', label: 'Users & Sellers', icon: Users, count: allUsers.length },
    {
      id: 'kyc',
      label: 'Partner Approvals (KYC)',
      icon: ShieldCheck,
      count: pendingKycCount,
    },
    {
      id: 'employees',
      label: 'Employees & Payroll',
      icon: Briefcase,
      count: analytics.activeEmployeesCount,
    },
    {
      id: 'delivery',
      label: 'Delivery Boy Page',
      icon: Bike,
      count: adminDispatches.filter((d) => d.stage !== 'delivered').length,
    },
    {
      id: 'pymodel',
      label: 'Python AI Engine',
      icon: Cpu,
    },
  ];

  const activeTabLabel = navItems.find((i) => i.id === activeTab)?.label || 'Admin Console';

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 lg:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 lg:gap-8 items-start">
        {/* Admin Navigation Rail (Desktop Sidebar / Mobile-Tablet Glossy Strip) */}
        <aside className="bg-white border border-[#E7E3DC] p-4 sm:p-5 lg:sticky lg:top-24">
          <div className="pb-4 mb-4 border-b border-[#EFECE6]">
            <div className="flex items-center gap-2 text-[#9E1B32] mb-1">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <p className="text-[11px] uppercase tracking-[0.14em] font-semibold">
                Admin Console Only
              </p>
            </div>
            <h1 className="font-editorial text-xl sm:text-2xl font-semibold text-[#171514] leading-tight">
              Executive Control
            </h1>
            <p className="text-xs text-[#6A625A] mt-1 truncate">
              {firebaseUser.email || firebaseUser.displayName}
            </p>
          </div>

          <nav
            aria-label="Admin sections"
            className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar pb-1 lg:pb-0 -mx-1 px-1 lg:mx-0 lg:px-0"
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
                    active ? 'text-white' : 'text-[#4A453F] hover:bg-[#F3EFEA] hover:text-[#171514]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="admin-tab-gloss"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#171514]"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </span>
                  {typeof tab.count === 'number' && tab.count > 0 && (
                    <span
                      className={`relative z-10 text-xs font-mono tabular-nums ${
                        active ? 'text-[#E8D5B0]' : 'text-[#8A8178]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </nav>

          {/* Admin Account & Role Controls */}
          <div className="pt-3 mt-3 border-t border-[#EFECE6] flex flex-wrap lg:flex-col gap-1.5">
            <button
              type="button"
              onClick={onOpenEmployeePortal}
              className="min-h-[38px] px-3 border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] inline-flex items-center gap-2 cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5 shrink-0 text-[#9E1B32]" />
              <span>Open Employee Portal</span>
            </button>
            <button
              type="button"
              onClick={onOpenRolePicker}
              className="min-h-[42px] flex-1 lg:flex-initial inline-flex items-center justify-center lg:justify-start gap-2 px-3 text-xs font-medium text-[#171514] hover:text-[#9E1B32] hover:bg-[#F3EFEA] border border-[#DCD5CA] transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>Switch Role</span>
            </button>
            <button
              type="button"
              disabled={switchingAccount}
              onClick={() => void handleSwitchAccount()}
              className="min-h-[42px] flex-1 lg:flex-initial inline-flex items-center justify-center lg:justify-start gap-2 px-3 text-xs font-medium text-[#4A453F] hover:text-[#171514] hover:bg-[#F3EFEA] border border-[#E7E3DC] transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>{switchingAccount ? 'Switching...' : 'Switch Account'}</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[42px] inline-flex items-center justify-center lg:justify-start gap-2 px-3 text-xs font-medium text-[#6A625A] hover:text-[#9E1B32] hover:bg-[#FAF9F7] transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Admin Workspace */}
        <section className="min-w-0 space-y-5 sm:space-y-6">
          {/* Header Bar */}
          <div className="bg-white border border-[#E7E3DC] px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div>
              <p className="text-xs text-[#6A625A]">
                D-Zone Admin · Live Firestore Accounting
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#171514]">
                {activeTabLabel}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {activeTab === 'overview' && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={handleExportPnLCsv}
                  className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Export P&amp;L CSV</span>
                </motion.button>
              )}

              {activeTab === 'earnings' && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={handleExportEarningsCsv}
                  className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Export Earnings CSV</span>
                </motion.button>
              )}

              {activeTab === 'ledger' && (
                <>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={handleExportLedgerCsv}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 bg-white border border-[#DCD5CA] hover:border-[#171514] text-[#171514] text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Ledger</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setAgentModalMode('finance')}
                    className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-4 bg-[#171514] hover:bg-[#2F2A27] text-white text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-[#F4B8C2]" />
                    <span>Add with Agent</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setShowLedgerForm((v) => !v)}
                    className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-4 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{showLedgerForm ? 'Close Form' : 'Record Entry / Loss'}</span>
                  </motion.button>
                </>
              )}

              {activeTab === 'employees' && (
                <>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={handleExportEmployeesCsv}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 bg-white border border-[#DCD5CA] hover:border-[#171514] text-[#171514] text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Payroll</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setAgentModalMode('employee')}
                    className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-4 bg-[#171514] hover:bg-[#2F2A27] text-white text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-[#F4B8C2]" />
                    <span>Add with Agent</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={handleOpenNewEmployee}
                    className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-4 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs sm:text-sm font-medium cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Employee</span>
                  </motion.button>
                </>
              )}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {/* ==================== TAB 1: FINANCE & P&L ==================== */}
            {activeTab === 'overview' && (
              <GlossyViewTransition key="admin-overview" sweep={false} className="space-y-6">
                {/* 4 Executive Financial KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <GlossySurface lift className="bg-white border border-[#E7E3DC] p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6A625A] mb-2">
                      <span>Platform Earnings</span>
                      <TrendingUp className="w-4 h-4 text-[#16A34A]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-[#171514]">
                      {formatINR(analytics.totalPlatformRevenue)}
                    </p>
                    <p className="text-xs text-[#6A625A] mt-2 leading-relaxed tabular-nums">
                      Commission {formatINR(analytics.commissionEarned)} · Other Income{' '}
                      {formatINR(analytics.ledgerIncome)}
                    </p>
                  </GlossySurface>

                  <GlossySurface lift className="bg-white border border-[#E7E3DC] p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6A625A] mb-2">
                      <span>Total Losses &amp; Expenses</span>
                      <TrendingDown className="w-4 h-4 text-[#DC2626]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-[#DC2626]">
                      {formatINR(analytics.totalRecordedOutflows)}
                    </p>
                    <p className="text-xs text-[#6A625A] mt-2 leading-relaxed tabular-nums">
                      Losses/Refunds {formatINR(analytics.ledgerLosses)} · Ops &amp; Payroll{' '}
                      {formatINR(analytics.ledgerExpenses + analytics.ledgerSalaries)}
                    </p>
                  </GlossySurface>

                  <GlossySurface lift className="bg-[#171514] text-white border border-[#2B2624] p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#E8D5B0] mb-2">
                      <span>Net Profit / Loss</span>
                      <Landmark className="w-4 h-4 text-[#E8D5B0]" />
                    </div>
                    <p
                      className={`text-2xl sm:text-3xl font-semibold font-mono tabular-nums ${
                        analytics.netProfitLoss < 0 ? 'text-[#F87171]' : 'text-white'
                      }`}
                    >
                      {analytics.netProfitLoss < 0 ? '-' : ''}
                      {formatINR(Math.abs(analytics.netProfitLoss))}
                    </p>
                    <p className="text-xs text-white/70 mt-2 tabular-nums">
                      Margin {analytics.profitMargin}% · Cancelled Loss{' '}
                      {formatINR(analytics.cancelledCommissionLost)}
                    </p>
                  </GlossySurface>

                  <GlossySurface lift className="bg-white border border-[#E7E3DC] p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6A625A] mb-2">
                      <span>Gross Order Volume (GMV)</span>
                      <Store className="w-4 h-4 text-[#9E1B32]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-[#171514]">
                      {formatINR(analytics.totalGMV)}
                    </p>
                    <p className="text-xs text-[#6A625A] mt-2 tabular-nums">
                      {analytics.validOrdersCount} active/delivered · {analytics.cancelledOrdersCount}{' '}
                      cancelled ({formatINR(analytics.cancelledGMV)})
                    </p>
                  </GlossySurface>
                </div>

                {/* Secondary Operations & Accounts Strip */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white border border-[#E7E3DC] p-5">
                    <p className="text-xs font-medium text-[#6A625A] mb-1">
                      Seller Payouts &amp; Liabilities
                    </p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-[#171514]">
                      {formatINR(analytics.sellerNetPayable)}
                    </p>
                    <p className="text-xs text-[#6A625A] mt-1.5 tabular-nums">
                      Settled {formatINR(analytics.settledPayouts)} · Pending Requests{' '}
                      {formatINR(analytics.pendingPayouts)} ({analytics.pendingPayoutCount})
                    </p>
                  </div>

                  <div className="bg-white border border-[#E7E3DC] p-5">
                    <p className="text-xs font-medium text-[#6A625A] mb-1">
                      Monthly Staff Payroll Commitment
                    </p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-[#171514]">
                      {formatINR(analytics.monthlyPayrollCommitment)}
                    </p>
                    <p className="text-xs text-[#6A625A] mt-1.5 tabular-nums">
                      {analytics.activeEmployeesCount} active staff · Paid in Ledger{' '}
                      {formatINR(analytics.ledgerSalaries)}
                    </p>
                  </div>

                  <div className="bg-white border border-[#E7E3DC] p-5">
                    <p className="text-xs font-medium text-[#6A625A] mb-1">
                      Platform Footprint
                    </p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-[#171514]">
                      {allUsers.length} Users · {allSellers.length} Stores
                    </p>
                    <p className="text-xs text-[#6A625A] mt-1.5 tabular-nums">
                      {allProducts.length} listed products · {analytics.totalUnitsSold} units sold
                    </p>
                  </div>
                </div>

                {/* Live Financial Charts */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <div className="bg-white border border-[#E7E3DC] p-5">
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div>
                        <h3 className="text-base font-semibold text-[#171514]">
                          Earnings vs Losses &amp; Outflows
                        </h3>
                        <p className="text-xs text-[#6A625A]">
                          Real platform commission + income against recorded losses &amp; expenses
                        </p>
                      </div>
                    </div>

                    {analytics.dailyCashflowSeries.length === 0 ? (
                      <div className="h-60 flex items-center justify-center text-center px-6 border border-dashed border-[#E7E3DC] text-xs text-[#6A625A]">
                        No order earnings or ledger transactions recorded yet. Real charts appear
                        automatically as orders and entries sync.
                      </div>
                    ) : (
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={analytics.dailyCashflowSeries}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" />
                            <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6A625A' }} />
                            <YAxis tick={{ fontSize: 11, fill: '#6A625A' }} />
                            <Tooltip
                              formatter={(value) => formatINR(Number(value) || 0)}
                              contentStyle={{
                                backgroundColor: '#171514',
                                border: 'none',
                                color: '#FAF9F7',
                                fontSize: '12px',
                              }}
                            />
                            <Bar dataKey="earnings" name="Platform Earnings" fill="#171514" />
                            <Bar dataKey="outflows" name="Losses & Expenses" fill="#9E1B32" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-[#E7E3DC] p-5">
                    <div className="mb-4">
                      <h3 className="text-base font-semibold text-[#171514]">
                        Commission Earned by Seller Store
                      </h3>
                      <p className="text-xs text-[#6A625A]">
                        Top stores ranked by real platform commission generated
                      </p>
                    </div>

                    {analytics.sellerChartSeries.length === 0 ? (
                      <div className="h-60 flex items-center justify-center text-center px-6 border border-dashed border-[#E7E3DC] text-xs text-[#6A625A]">
                        No seller orders completed yet. Store commission breakdowns populate in real
                        time once buyers place orders.
                      </div>
                    ) : (
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={analytics.sellerChartSeries} layout="vertical">
                            <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" />
                            <XAxis type="number" tick={{ fontSize: 11, fill: '#6A625A' }} />
                            <YAxis
                              type="category"
                              dataKey="name"
                              width={110}
                              tick={{ fontSize: 11, fill: '#171514' }}
                            />
                            <Tooltip
                              formatter={(value) => formatINR(Number(value) || 0)}
                              contentStyle={{
                                backgroundColor: '#171514',
                                border: 'none',
                                color: '#FAF9F7',
                                fontSize: '12px',
                              }}
                            />
                            <Bar dataKey="commission" name="Platform Earned" fill="#9E1B32" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                </div>
              </GlossyViewTransition>
            )}

            {/* ==================== TAB 2: EARNINGS BY USER & BUYER ==================== */}
            {activeTab === 'earnings' && (
              <GlossyViewTransition key="admin-earnings" sweep={false} className="space-y-6">
                <div className="bg-white border border-[#E7E3DC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-[#8A8178] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={earningsSearch}
                      onChange={(e) => setEarningsSearch(e.target.value)}
                      placeholder="Filter by buyer, seller store, email, or city..."
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-[#FAF9F7] border border-[#DCD5CA] focus:border-[#171514] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <p className="text-xs text-[#6A625A] tabular-nums">
                    {filteredBuyers.length} Buyers · {filteredSellers.length} Sellers
                  </p>
                </div>

                {/* Buyer-Wise Earnings Section */}
                <div className="bg-white border border-[#E7E3DC]">
                  <div className="px-5 py-4 border-b border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-semibold text-[#171514]">
                        Earnings by Buyer
                      </h3>
                      <p className="text-xs text-[#6A625A]">
                        Exact platform commission earned and cancelled/refund losses per buyer
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#16A34A]">
                      Total Earned: {formatINR(analytics.commissionEarned)}
                    </span>
                  </div>

                  {filteredBuyers.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#6A625A]">
                      No buyer orders recorded yet. Every buyer&apos;s order spend and your platform
                      earnings from them will appear here automatically.
                    </div>
                  ) : (
                    <>
                      {/* Desktop Table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-[#FAF9F7] border-b border-[#EFECE6] text-xs text-[#6A625A]">
                            <tr>
                              <th className="py-3 px-4 font-medium">Buyer</th>
                              <th className="py-3 px-4 font-medium">City</th>
                              <th className="py-3 px-4 font-medium text-right">Orders</th>
                              <th className="py-3 px-4 font-medium text-right">Buyer Spend</th>
                              <th className="py-3 px-4 font-medium text-right">Your Earnings</th>
                              <th className="py-3 px-4 font-medium text-right">Cancelled / Losses</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F2EFE9]">
                            {filteredBuyers.map((b) => (
                              <tr key={b.buyerId} className="hover:bg-[#FAF9F7]/70">
                                <td className="py-3.5 px-4">
                                  <p className="font-medium text-[#171514]">{b.name}</p>
                                  <p className="text-xs text-[#6A625A]">{b.email}</p>
                                </td>
                                <td className="py-3.5 px-4 text-xs text-[#57524C]">{b.city}</td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                                  <span className="text-[#171514] font-medium">
                                    {b.activeOrders} active
                                  </span>
                                  {b.cancelledOrders > 0 && (
                                    <span className="block text-[#DC2626]">
                                      {b.cancelledOrders} cancelled
                                    </span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                  {formatINR(b.totalSpend)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#16A34A]">
                                  {formatINR(b.platformEarned)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                                  {b.cancelledValue + b.ledgerLossesLinked > 0 ? (
                                    <span className="text-[#DC2626] font-medium">
                                      {formatINR(b.lostCommission + b.ledgerLossesLinked)} lost
                                      {b.cancelledValue > 0 && (
                                        <span className="block text-[#8A8178] font-normal">
                                          ({formatINR(b.cancelledValue)} cancelled)
                                        </span>
                                      )}
                                    </span>
                                  ) : (
                                    <span className="text-[#8A8178]">₹0</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Cards */}
                      <div className="md:hidden divide-y divide-[#EFECE6]">
                        {filteredBuyers.map((b) => (
                          <div key={b.buyerId} className="p-4 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#171514] truncate">
                                  {b.name}
                                </p>
                                <p className="text-xs text-[#6A625A] truncate">
                                  {b.email} · {b.city}
                                </p>
                              </div>
                              <span className="font-mono tabular-nums text-sm font-semibold text-[#16A34A] shrink-0">
                                +{formatINR(b.platformEarned)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57524C] font-mono tabular-nums">
                              <span>
                                Spend {formatINR(b.totalSpend)} ({b.activeOrders} orders)
                              </span>
                              <span className="text-[#DC2626]">
                                Losses {formatINR(b.lostCommission + b.ledgerLossesLinked)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Seller-Wise Earnings Section */}
                <div className="bg-white border border-[#E7E3DC]">
                  <div className="px-5 py-4 border-b border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-semibold text-[#171514]">
                        Earnings by Seller Store
                      </h3>
                      <p className="text-xs text-[#6A625A]">
                        Gross sales, platform commission earned, seller net payable, and payout status
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#57524C]">
                      {filteredSellers.length} Registered Stores
                    </span>
                  </div>

                  {filteredSellers.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#6A625A]">
                      No seller stores registered yet.
                    </div>
                  ) : (
                    <>
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-[#FAF9F7] border-b border-[#EFECE6] text-xs text-[#6A625A]">
                            <tr>
                              <th className="py-3 px-4 font-medium">Seller Store</th>
                              <th className="py-3 px-4 font-medium text-right">Orders / Units</th>
                              <th className="py-3 px-4 font-medium text-right">Gross Sales</th>
                              <th className="py-3 px-4 font-medium text-right">Your Commission</th>
                              <th className="py-3 px-4 font-medium text-right">Seller Net</th>
                              <th className="py-3 px-4 font-medium text-right">Payouts Settled</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F2EFE9]">
                            {filteredSellers.map((s) => (
                              <tr key={s.sellerId} className="hover:bg-[#FAF9F7]/70">
                                <td className="py-3.5 px-4">
                                  <p className="font-medium text-[#171514]">{s.storeName}</p>
                                  <p className="text-xs text-[#6A625A]">
                                    {s.ownerName} · {s.ownerEmail} · {s.city}
                                  </p>
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                                  {s.activeOrders} ord · {s.unitsSold} units
                                  {s.cancelledOrders > 0 && (
                                    <span className="block text-[#DC2626]">
                                      {s.cancelledOrders} cancelled
                                    </span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                  {formatINR(s.grossSales)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#16A34A]">
                                  {formatINR(s.platformEarned)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#171514]">
                                  {formatINR(s.sellerNet)}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                                  <span className="text-[#171514] font-medium">
                                    {formatINR(s.settledPayouts)}
                                  </span>
                                  {s.pendingPayouts > 0 && (
                                    <span className="block text-[#9E1B32]">
                                      {formatINR(s.pendingPayouts)} pending
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="md:hidden divide-y divide-[#EFECE6]">
                        {filteredSellers.map((s) => (
                          <div key={s.sellerId} className="p-4 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#171514] truncate">
                                  {s.storeName}
                                </p>
                                <p className="text-xs text-[#6A625A] truncate">
                                  {s.ownerName} · {s.city}
                                </p>
                              </div>
                              <span className="font-mono tabular-nums text-sm font-semibold text-[#16A34A] shrink-0">
                                +{formatINR(s.platformEarned)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57524C] font-mono tabular-nums">
                              <span>GMV {formatINR(s.grossSales)}</span>
                              <span>Net {formatINR(s.sellerNet)}</span>
                              <span>Settled {formatINR(s.settledPayouts)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </GlossyViewTransition>
            )}

            {/* ==================== TAB 3: ACCOUNTS, LOSSES & PAYOUTS ==================== */}
            {activeTab === 'ledger' && (
              <GlossyViewTransition key="admin-ledger" sweep={false} className="space-y-6">
                {/* Summary Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white border border-[#E7E3DC] p-4">
                    <p className="text-xs text-[#6A625A]">Recorded Other Income</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-[#16A34A] mt-1">
                      +{formatINR(analytics.ledgerIncome)}
                    </p>
                  </div>
                  <div className="bg-white border border-[#E7E3DC] p-4">
                    <p className="text-xs text-[#6A625A]">Recorded Losses &amp; Refunds</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-[#DC2626] mt-1">
                      -{formatINR(analytics.ledgerLosses)}
                    </p>
                  </div>
                  <div className="bg-white border border-[#E7E3DC] p-4">
                    <p className="text-xs text-[#6A625A]">Operating Expenses &amp; Payroll</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-[#171514] mt-1">
                      -{formatINR(analytics.ledgerExpenses + analytics.ledgerSalaries)}
                    </p>
                  </div>
                </div>

                {/* Add Ledger Entry Form */}
                <AnimatePresence>
                  {showLedgerForm && (
                    <motion.form
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.22 }}
                      onSubmit={handleSaveFinanceEntry}
                      className="bg-white border border-[#171514] p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                        <h3 className="text-lg font-semibold text-[#171514]">
                          Record Account Transaction, Loss, Refund or Expense
                        </h3>
                        <button
                          type="button"
                          onClick={() => setShowLedgerForm(false)}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#57524C] hover:text-[#171514] cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Entry Type *
                          </label>
                          <select
                            value={ledgerForm.type}
                            onChange={(e) =>
                              setLedgerForm((f) => ({
                                ...f,
                                type: e.target.value as FinanceEntryType,
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          >
                            {VALID_FINANCE_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {FINANCE_TYPE_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Category *
                          </label>
                          <select
                            value={ledgerForm.category}
                            onChange={(e) =>
                              setLedgerForm((f) => ({
                                ...f,
                                category: e.target.value as FinanceCategory,
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          >
                            {VALID_FINANCE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Amount (INR) *
                          </label>
                          <input
                            type="number"
                            required
                            min={1}
                            max={50000000}
                            value={ledgerForm.amount || ''}
                            onChange={(e) =>
                              setLedgerForm((f) => ({ ...f, amount: Number(e.target.value) }))
                            }
                            placeholder="0"
                            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Account *
                          </label>
                          <select
                            value={ledgerForm.accountName}
                            onChange={(e) =>
                              setLedgerForm((f) => ({
                                ...f,
                                accountName: e.target.value as FinanceAccount,
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          >
                            {VALID_FINANCE_ACCOUNTS.map((a) => (
                              <option key={a} value={a}>
                                {a}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Date *
                          </label>
                          <input
                            type="date"
                            required
                            value={ledgerForm.entryDate}
                            onChange={(e) =>
                              setLedgerForm((f) => ({ ...f, entryDate: e.target.value }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Link Registered User (Optional)
                          </label>
                          <select
                            value={ledgerForm.relatedUserId}
                            onChange={(e) => {
                              const selectedUid = e.target.value;
                              const u = usersById[selectedUid];
                              setLedgerForm((f) => ({
                                ...f,
                                relatedUserId: selectedUid,
                                counterparty: u ? u.displayName : f.counterparty,
                              }));
                            }}
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          >
                            <option value="">None (General Business Entry)</option>
                            {allUsers.map((u) => (
                              <option key={u.uid} value={u.uid}>
                                {u.displayName} ({u.email})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Party / Vendor / Description
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            value={ledgerForm.counterparty}
                            onChange={(e) =>
                              setLedgerForm((f) => ({ ...f, counterparty: e.target.value }))
                            }
                            placeholder="Courier, vendor, buyer, or staff name"
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                          Accounting Notes
                        </label>
                        <input
                          type="text"
                          maxLength={240}
                          value={ledgerForm.notes}
                          onChange={(e) =>
                            setLedgerForm((f) => ({ ...f, notes: e.target.value }))
                          }
                          placeholder="Invoice number, order ref, reason for loss or refund..."
                          className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                        />
                      </div>

                      <div className="flex justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowLedgerForm(false)}
                          className="min-h-[44px] px-4 text-sm text-[#57524C] hover:text-[#171514] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <motion.button
                          type="submit"
                          whileTap={{ scale: 0.98 }}
                          disabled={savingLedger}
                          className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-5 bg-[#171514] hover:bg-[#9E1B32] text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          <span>{savingLedger ? 'Saving...' : 'Save to Ledger'}</span>
                        </motion.button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                {/* Ledger Entries Table */}
                <div className="bg-white border border-[#E7E3DC]">
                  <div className="px-5 py-4 border-b border-[#EFECE6] flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold text-[#171514]">
                      Finance &amp; Loss Ledger ({filteredLedger.length})
                    </h3>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'income', label: 'Income' },
                          { id: 'losses', label: 'Losses & Refunds' },
                          { id: 'expenses', label: 'Expenses & Payroll' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setLedgerFilter(f.id)}
                          className={`min-h-[36px] px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            ledgerFilter === f.id
                              ? 'bg-[#171514] text-white'
                              : 'bg-[#F2EFE9] text-[#4A453F] hover:text-[#171514]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredLedger.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#6A625A]">
                      No finance or loss entries recorded yet. Click &ldquo;Record Entry / Loss&rdquo;
                      above to track real refunds, damages, shipping subsidies, rent, or salaries.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F2EFE9]">
                      {filteredLedger.map((entry) => {
                        const isCredit = entry.type === 'income';
                        return (
                          <div
                            key={entry.entryId}
                            className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F7]/70"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6A625A]">
                                <span className="font-mono text-[#171514] font-medium">
                                  {entry.entryDate}
                                </span>
                                <span>·</span>
                                <span
                                  className={`font-semibold ${
                                    isCredit
                                      ? 'text-[#16A34A]'
                                      : entry.type === 'loss' || entry.type === 'refund'
                                        ? 'text-[#DC2626]'
                                        : 'text-[#9E1B32]'
                                  }`}
                                >
                                  {FINANCE_TYPE_LABELS[entry.type]}
                                </span>
                                <span>·</span>
                                <span>{entry.category}</span>
                                <span>·</span>
                                <span>{entry.accountName}</span>
                              </div>
                              <p className="text-sm font-medium text-[#171514] mt-1">
                                {entry.counterparty || entry.category}
                              </p>
                              {entry.notes && (
                                <p className="text-xs text-[#6A625A] mt-0.5">{entry.notes}</p>
                              )}
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                              <span
                                className={`text-base font-mono font-semibold tabular-nums ${
                                  isCredit ? 'text-[#16A34A]' : 'text-[#DC2626]'
                                }`}
                              >
                                {isCredit ? '+' : '-'}
                                {formatINR(entry.amount)}
                              </span>
                              <button
                                type="button"
                                disabled={deletingLedgerId === entry.entryId}
                                onClick={() => void handleDeleteLedger(entry.entryId)}
                                aria-label="Delete finance entry"
                                className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#8A8178] hover:text-[#DC2626] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Seller Payout Requests & Approvals */}
                <div className="bg-white border border-[#E7E3DC]">
                  <div className="px-5 py-4 border-b border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-semibold text-[#171514]">
                        Seller Payout Settlements ({allPayouts.length})
                      </h3>
                      <p className="text-xs text-[#6A625A]">
                        Approve and mark seller withdrawal requests as processing or settled
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#9E1B32] font-semibold">
                      Pending: {formatINR(analytics.pendingPayouts)}
                    </span>
                  </div>

                  {allPayouts.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#6A625A]">
                      No seller payout withdrawals requested yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F2EFE9]">
                      {allPayouts.map((pay) => {
                        const store = sellersById[pay.sellerId];
                        return (
                          <div
                            key={pay.payoutId}
                            className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#6A625A]">
                                <span className="font-mono font-semibold text-[#171514]">
                                  {pay.referenceNo}
                                </span>
                                <span>·</span>
                                <span>{store?.storeName || pay.sellerId}</span>
                                <span>·</span>
                                <span>{pay.method}</span>
                                <span>·</span>
                                <span>{formatTimestamp(pay.createdAt)}</span>
                              </div>
                              <p className="text-xs text-[#57524C] mt-1">
                                Destination: {pay.destinationMasked}
                                {pay.note ? ` · ${pay.note}` : ''}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 shrink-0">
                              <span className="text-base font-mono font-semibold tabular-nums text-[#171514]">
                                {formatINR(pay.amount)}
                              </span>
                              <span
                                className={`text-xs font-semibold capitalize ${
                                  pay.status === 'settled'
                                    ? 'text-[#16A34A]'
                                    : pay.status === 'processing'
                                      ? 'text-[#B45309]'
                                      : 'text-[#9E1B32]'
                                }`}
                              >
                                {pay.status}
                              </span>
                              {pay.status === 'requested' && (
                                <button
                                  type="button"
                                  disabled={updatingPayoutId === pay.payoutId}
                                  onClick={() => void handleAdvancePayout(pay.payoutId, 'processing')}
                                  className="min-h-[36px] px-3 text-xs font-medium bg-[#F2EFE9] hover:bg-[#171514] hover:text-white text-[#171514] transition-colors cursor-pointer"
                                >
                                  Mark Processing
                                </button>
                              )}
                              {pay.status !== 'settled' && (
                                <button
                                  type="button"
                                  disabled={updatingPayoutId === pay.payoutId}
                                  onClick={() => void handleAdvancePayout(pay.payoutId, 'settled')}
                                  className="gloss-btn min-h-[36px] px-3 text-xs font-medium bg-[#171514] hover:bg-[#16A34A] text-white cursor-pointer"
                                >
                                  Mark Settled
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </GlossyViewTransition>
            )}

            {/* ==================== TAB 4: USERS & SELLERS DIRECTORY ==================== */}
            {activeTab === 'users' && (
              <GlossyViewTransition key="admin-users" sweep={false} className="space-y-6">
                {/* Admin Email Access Control */}
                <div className="bg-white border border-[#E7E3DC] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#9E1B32] inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Restricted Access Control</span>
                      </p>
                      <h3 className="text-base font-semibold text-[#171514] mt-0.5">
                        Authorized Admin Emails
                      </h3>
                      <p className="text-xs text-[#6A625A] mt-0.5">
                        Grant Admin tab access to another verified Google email. Normal customers and
                        sellers never see the Admin or Employee tabs.
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => void handleGrantAdminEmail(e)}
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <input
                      type="email"
                      required
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      placeholder="Enter email address to grant Admin access..."
                      className="flex-1 min-h-[42px] px-3.5 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514]"
                    />
                    <button
                      type="submit"
                      disabled={updatingAdminAccess || !newAdminEmail.trim()}
                      className="gloss-btn min-h-[42px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{updatingAdminAccess ? 'Updating...' : 'Grant Admin Access'}</span>
                    </button>
                  </form>

                  <div className="divide-y divide-[#EFECE6] border-t border-[#EFECE6]">
                    {adminEmails.map((email) => {
                      const isOwnerAdmin = isAdminEmail(email);
                      return (
                        <div
                          key={email}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[#171514] break-all">{email}</span>
                            <span className="ml-2 text-xs text-[#6A625A]">
                              · {isOwnerAdmin ? 'Primary Owner Admin' : 'Granted Admin'}
                            </span>
                          </div>
                          {!isOwnerAdmin && (
                            <button
                              type="button"
                              disabled={updatingAdminAccess}
                              onClick={() => void handleRevokeAdminEmail(email)}
                              className="min-h-[32px] px-2.5 border border-[#E7E3DC] hover:border-[#DC2626] text-xs text-[#57524C] hover:text-[#DC2626] cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white border border-[#E7E3DC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-[#8A8178] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search user name, email, city, or store..."
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-[#FAF9F7] border border-[#DCD5CA] focus:border-[#171514] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(['all', 'buyer', 'seller', 'admin'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setUserRoleFilter(r)}
                        className={`min-h-[38px] px-3.5 text-xs font-medium capitalize transition-colors whitespace-nowrap cursor-pointer ${
                          userRoleFilter === r
                            ? 'bg-[#171514] text-white'
                            : 'bg-[#F2EFE9] text-[#4A453F] hover:text-[#171514]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#E7E3DC]">
                  <div className="px-5 py-4 border-b border-[#EFECE6] flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-[#171514]">
                      Registered Accounts ({filteredUsers.length})
                    </h3>
                  </div>

                  {filteredUsers.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#6A625A]">
                      No registered users match your filter.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F2EFE9]">
                      {filteredUsers.map((user) => {
                        const userIsAdmin = isAdminEmail(user.email);
                        const store = sellersById[user.uid];
                        const buyerStat = analytics.buyerBreakdown.find(
                          (b) => b.buyerId === user.uid
                        );
                        const sellerStat = analytics.sellerBreakdown.find(
                          (s) => s.sellerId === user.uid
                        );
                        const roleLabel = userIsAdmin
                          ? 'Admin'
                          : user.accountMode === 'seller'
                            ? 'Seller'
                            : 'Buyer';

                        return (
                          <div
                            key={user.uid}
                            className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F7]/70"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="text-sm font-semibold text-[#171514]">
                                  {user.displayName}
                                </span>
                                <span className="text-[#C5BCB0]">·</span>
                                <span
                                  className={`text-xs font-semibold ${
                                    userIsAdmin
                                      ? 'text-[#9E1B32]'
                                      : user.accountMode === 'seller'
                                        ? 'text-[#171514]'
                                        : 'text-[#57524C]'
                                  }`}
                                >
                                  {roleLabel}
                                </span>
                                {store && (
                                  <>
                                    <span className="text-[#C5BCB0]">·</span>
                                    <span className="text-xs text-[#9E1B32] font-medium">
                                      Store: {store.storeName}
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="text-xs text-[#6A625A]">
                                {user.email}
                                {user.phone ? ` · ${user.phone}` : ''}
                                {user.createdAt ? ` · Joined ${formatShortDate(user.createdAt)}` : ''}
                                {' · '}
                                <span className="font-mono text-[11px] text-[#857D74]">
                                  UID: {user.uid}
                                </span>
                              </p>
                              {(user.addressLine || user.city || user.postalCode) && (
                                <p className="text-xs text-[#57524C]">
                                  <span className="font-medium text-[#171514]">Address:</span>{' '}
                                  {[user.addressLine, user.city, user.postalCode]
                                    .filter(Boolean)
                                    .join(', ')}
                                </p>
                              )}
                              {store && (
                                <div className="text-xs text-[#4A453F] bg-[#FAF9F7] border border-[#EAE5DD] px-3 py-2 mt-1.5 space-y-0.5">
                                  <p>
                                    <span className="font-semibold text-[#171514]">
                                      {store.storeName}
                                    </span>
                                    {store.registeredCategories && store.registeredCategories.length > 0
                                      ? ` · ${store.registeredCategories.join(', ')}`
                                      : store.categoryFocus
                                        ? ` · ${store.categoryFocus}`
                                        : ''}
                                    {store.city ? ` · ${store.city}` : ''}
                                    {' · '}
                                    <span
                                      className={
                                        store.gstVerified
                                          ? 'text-emerald-700 font-semibold'
                                          : 'text-[#6A625A]'
                                      }
                                    >
                                      {store.gstVerified ? 'GST Verified' : 'Standard (Non-GST)'}
                                    </span>
                                  </p>
                                  {store.tagline && (
                                    <p className="text-[11px] text-[#6A625A]">{store.tagline}</p>
                                  )}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#57524C] pt-1">
                                <span>
                                  Buyer Orders: {buyerStat?.activeOrders || 0} (Earned{' '}
                                  {formatINR(buyerStat?.platformEarned || 0)})
                                </span>
                                {sellerStat && (
                                  <span>
                                    Seller Sales: {formatINR(sellerStat.grossSales)} (Commission{' '}
                                    {formatINR(sellerStat.platformEarned)})
                                  </span>
                                )}
                                {store && (
                                  <span>
                                    Listings:{' '}
                                    {allProducts.filter((p) => p.sellerId === user.uid).length}
                                  </span>
                                )}
                              </div>
                            </div>

                            {!userIsAdmin && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={updatingUserId === user.uid}
                                  onClick={() =>
                                    void handleToggleUserMode(
                                      user,
                                      user.accountMode === 'seller' ? 'buyer' : 'seller'
                                    )
                                  }
                                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium bg-white border border-[#DCD5CA] hover:border-[#171514] text-[#171514] transition-colors disabled:opacity-60 cursor-pointer"
                                >
                                  <UserCheck className="w-3.5 h-3.5 text-[#9E1B32]" />
                                  <span>
                                    {updatingUserId === user.uid
                                      ? 'Updating...'
                                      : user.accountMode === 'seller'
                                        ? 'Set as Buyer'
                                        : 'Set as Seller'}
                                  </span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </GlossyViewTransition>
            )}

            {/* ==================== TAB 5: EMPLOYEES & PAYROLL ==================== */}
            {activeTab === 'employees' && (
              <GlossyViewTransition key="admin-employees" sweep={false} className="space-y-6">
                {/* Payroll KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white border border-[#E7E3DC] p-4">
                    <p className="text-xs text-[#6A625A]">Active Employees</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#171514] mt-1">
                      {analytics.activeEmployeesCount} / {employees.length}
                    </p>
                  </div>
                  <div className="bg-white border border-[#E7E3DC] p-4">
                    <p className="text-xs text-[#6A625A]">Monthly Payroll Obligation</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#171514] mt-1">
                      {formatINR(analytics.monthlyPayrollCommitment)}
                    </p>
                  </div>
                  <div className="bg-white border border-[#E7E3DC] p-4">
                    <p className="text-xs text-[#6A625A]">Total Salaries Recorded in Ledger</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#9E1B32] mt-1">
                      {formatINR(analytics.ledgerSalaries)}
                    </p>
                  </div>
                </div>

                {/* Add / Edit Employee Form */}
                <AnimatePresence>
                  {showEmployeeForm && (
                    <motion.form
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.22 }}
                      onSubmit={handleSaveEmployee}
                      className="bg-white border border-[#171514] p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                        <h3 className="text-lg font-semibold text-[#171514]">
                          {editingEmployeeId ? 'Edit Employee Record' : 'Add New Employee'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setShowEmployeeForm(false);
                            setEditingEmployeeId(null);
                          }}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#57524C] hover:text-[#171514] cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Full Name *
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={80}
                            value={employeeForm.fullName}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({ ...f, fullName: e.target.value }))
                            }
                            placeholder="Employee full name"
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Work Email *
                          </label>
                          <input
                            type="email"
                            required
                            maxLength={160}
                            value={employeeForm.email}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({ ...f, email: e.target.value }))
                            }
                            placeholder="name@company.com"
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Phone Number
                          </label>
                          <input
                            type="tel"
                            maxLength={24}
                            value={employeeForm.phone}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({ ...f, phone: e.target.value }))
                            }
                            placeholder="+91 ..."
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Role / Job Title *
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={80}
                            value={employeeForm.roleTitle}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({ ...f, roleTitle: e.target.value }))
                            }
                            placeholder="e.g. Operations Manager, Accountant"
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Department *
                          </label>
                          <select
                            value={employeeForm.department}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({
                                ...f,
                                department: e.target.value as EmployeeDepartment,
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          >
                            {VALID_EMPLOYEE_DEPARTMENTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Monthly Salary (INR) *
                          </label>
                          <input
                            type="number"
                            required
                            min={0}
                            max={10000000}
                            value={employeeForm.monthlySalary}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({
                                ...f,
                                monthlySalary: Number(e.target.value),
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Status
                          </label>
                          <select
                            value={employeeForm.status}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({
                                ...f,
                                status: e.target.value as EmployeeStatus,
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          >
                            {VALID_EMPLOYEE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {EMPLOYEE_STATUS_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Joining Date *
                          </label>
                          <input
                            type="date"
                            required
                            value={employeeForm.joinedDate}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({ ...f, joinedDate: e.target.value }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Notes
                          </label>
                          <input
                            type="text"
                            maxLength={240}
                            value={employeeForm.notes}
                            onChange={(e) =>
                              setEmployeeForm((f) => ({ ...f, notes: e.target.value }))
                            }
                            placeholder="Shift, bank ref, or branch"
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowEmployeeForm(false);
                            setEditingEmployeeId(null);
                          }}
                          className="min-h-[44px] px-4 text-sm text-[#57524C] hover:text-[#171514] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <motion.button
                          type="submit"
                          whileTap={{ scale: 0.98 }}
                          disabled={savingEmployee}
                          className="gloss-btn min-h-[44px] inline-flex items-center gap-2 px-5 bg-[#171514] hover:bg-[#9E1B32] text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          <span>
                            {savingEmployee
                              ? 'Saving...'
                              : editingEmployeeId
                                ? 'Update Employee'
                                : 'Save Employee'}
                          </span>
                        </motion.button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                {/* Filter Bar */}
                <div className="bg-white border border-[#E7E3DC] p-4 flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#8A8178] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={empSearch}
                      onChange={(e) => setEmpSearch(e.target.value)}
                      placeholder="Search employee name, title, or email..."
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-[#FAF9F7] border border-[#DCD5CA] focus:border-[#171514] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <select
                    value={empDeptFilter}
                    onChange={(e) =>
                      setEmpDeptFilter(e.target.value as 'all' | EmployeeDepartment)
                    }
                    className="min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  >
                    <option value="all">All Departments</option>
                    {VALID_EMPLOYEE_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={empStatusFilter}
                    onChange={(e) =>
                      setEmpStatusFilter(e.target.value as 'all' | EmployeeStatus)
                    }
                    className="min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                  >
                    <option value="all">All Statuses</option>
                    {VALID_EMPLOYEE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {EMPLOYEE_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Employee List */}
                <div className="bg-white border border-[#E7E3DC]">
                  {filteredEmployees.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#6A625A]">
                      No employees added yet. Click &ldquo;Add Employee&rdquo; to register your team
                      and manage monthly payroll.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F2EFE9]">
                      {filteredEmployees.map((emp) => (
                        <div
                          key={emp.employeeId}
                          className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F7]/70"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-[#171514]">
                                {emp.fullName}
                              </span>
                              <span className="text-[#C5BCB0]">·</span>
                              <span className="text-xs font-medium text-[#4A453F]">
                                {emp.roleTitle}
                              </span>
                              <span className="text-[#C5BCB0]">·</span>
                              <span className="text-xs text-[#6A625A]">{emp.department}</span>
                              <span className="text-[#C5BCB0]">·</span>
                              <span
                                className={`text-xs font-semibold ${
                                  emp.status === 'active'
                                    ? 'text-[#16A34A]'
                                    : emp.status === 'on_leave'
                                      ? 'text-[#B45309]'
                                      : 'text-[#8A8178]'
                                }`}
                              >
                                {EMPLOYEE_STATUS_LABELS[emp.status]}
                              </span>
                            </div>
                            <p className="text-xs text-[#6A625A]">
                              {emp.email}
                              {emp.phone ? ` · ${emp.phone}` : ''} · Joined {emp.joinedDate}
                            </p>
                            {emp.notes && (
                              <p className="text-xs text-[#787067]">{emp.notes}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <span className="text-sm font-mono font-semibold tabular-nums text-[#171514] mr-1">
                              {formatINR(emp.monthlySalary)}/mo
                            </span>

                            {emp.status === 'active' && emp.monthlySalary > 0 && (
                              <button
                                type="button"
                                disabled={recordingPayrollId === emp.employeeId}
                                onClick={() => void handleRecordSalaryToLedger(emp)}
                                className="min-h-[38px] px-3 text-xs font-medium bg-[#F2EFE9] hover:bg-[#171514] hover:text-white text-[#171514] transition-colors cursor-pointer"
                              >
                                {recordingPayrollId === emp.employeeId
                                  ? 'Recording...'
                                  : 'Record Payroll'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleEditEmployee(emp)}
                              aria-label="Edit employee"
                              className="min-w-[38px] min-h-[38px] flex items-center justify-center border border-[#DCD5CA] hover:border-[#171514] text-[#4A453F] hover:text-[#171514] cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>

                            {confirmDeleteEmpId === emp.employeeId ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEmployee(emp.employeeId)}
                                  className="min-h-[38px] px-2.5 text-xs font-medium bg-[#DC2626] text-white cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEmpId(null)}
                                  className="min-h-[38px] px-2 text-xs text-[#6A625A] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEmpId(emp.employeeId)}
                                aria-label="Remove employee"
                                className="min-w-[38px] min-h-[38px] flex items-center justify-center border border-[#E7E3DC] hover:border-[#DC2626] text-[#8A8178] hover:text-[#DC2626] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Notice */}
                <div className="flex items-start gap-2.5 p-4 bg-[#FAF9F7] border border-[#E7E3DC] text-xs text-[#6A625A]">
                  <AlertTriangle className="w-4 h-4 text-[#9E1B32] shrink-0 mt-0.5" />
                  <span>
                    Clicking &ldquo;Record Payroll&rdquo; creates a real salary disbursement record
                    in your Finance &amp; Loss Ledger and updates your live Net Profit / Loss
                    automatically.
                  </span>
                </div>
              </GlossyViewTransition>
            )}

            {/* ==================== TAB: VENDOR GOVERNMENT PROOFS (KYC) ==================== */}
            {activeTab === 'kyc' && (
              <GlossyViewTransition key="admin-kyc" sweep={false}>
                <AdminKycReviewPanel
                  allUsers={allUsers}
                  allSellers={allSellers}
                  allProducts={allProducts}
                  allOrders={allOrders}
                  onNotify={onNotify}
                />
              </GlossyViewTransition>
            )}

            {/* ==================== TAB: DELIVERY BOY PAGE ==================== */}
            {activeTab === 'delivery' && (
              <GlossyViewTransition key="admin-delivery" sweep={false}>
                <EmployeeDeliveryDesk
                  dispatches={adminDispatches}
                  marketplaceOrders={allOrders}
                  loading={loadingAdminDispatches}
                  onRefresh={() => loadAdminDispatches(false)}
                  onDispatchUpdated={(updated) =>
                    setAdminDispatches((prev) =>
                      prev.map((d) => (d.dispatchId === updated.dispatchId ? updated : d))
                    )
                  }
                  onNotify={onNotify}
                />
              </GlossyViewTransition>
            )}

            {/* ==================== TAB 6: INTERNAL PYTHON AI ENGINE ==================== */}
            {activeTab === 'pymodel' && (
              <GlossyViewTransition key="admin-pymodel" sweep={false}>
                <InternalPythonModelPanel
                  products={allProducts}
                  orders={allOrders}
                  canUpdateProducts={true}
                  onNotify={onNotify}
                />
              </GlossyViewTransition>
            )}
          </AnimatePresence>
        </section>
      </div>

      <AddWithAgentModal
        open={agentModalMode !== null}
        mode={agentModalMode || 'finance'}
        onClose={() => setAgentModalMode(null)}
        onApplyDraft={(draft) => {
          if (agentModalMode === 'employee') {
            handleApplyEmployeeAgentDraft(draft as EmployeeAgentDraft);
          } else {
            handleApplyFinanceAgentDraft(draft as FinanceAgentDraft);
          }
        }}
        onPublishDraft={async (draft) => {
          if (agentModalMode === 'employee') {
            await handlePublishEmployeeAgentDraft(draft as EmployeeAgentDraft);
          } else {
            await handlePublishFinanceAgentDraft(draft as FinanceAgentDraft);
          }
        }}
      />
    </main>
  );
}
