import type { User } from 'firebase/auth';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  createSupportTicket,
  postSupportTicketMessage,
  updateSupportTicket,
} from '../lib/supportClient';
import {
  evaluateTicketSla,
  formatSlaDuration,
  SUPPORT_SLA_POLICIES,
  VALID_SUPPORT_CATEGORIES,
  VALID_SUPPORT_PRIORITIES,
  VALID_SUPPORT_STATUSES,
  type Order,
  type SupportSlaSummary,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '../types';

interface EmployeeSupportDeskProps {
  firebaseUser: User;
  staffName: string;
  tickets: SupportTicket[];
  slaSummary: SupportSlaSummary;
  staffRoster: Array<{ email: string; name: string; department: string }>;
  orders: Order[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onTicketUpdated: (ticket: SupportTicket) => void;
  onTicketCreated: (ticket: SupportTicket) => void;
  onNotify: (message: string) => void;
}

const STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  waiting_customer: 'Waiting Customer',
  escalated: 'Escalated',
  resolved: 'Resolved',
  closed: 'Closed',
};

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function EmployeeSupportDesk({
  firebaseUser,
  staffName,
  tickets,
  slaSummary,
  staffRoster,
  orders,
  loading,
  onRefresh,
  onTicketUpdated,
  onTicketCreated,
  onNotify,
}: EmployeeSupportDeskProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [subMode, setSubMode] = useState<'queue' | 'violations'>('queue');
  const [statusFilter, setStatusFilter] = useState<'all' | SupportTicketStatus>('all');
  const [slaFilter, setSlaFilter] = useState<'all' | 'breached' | 'at_risk' | 'on_track'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | SupportTicketPriority>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    tickets[0]?.ticketId || null
  );

  // Staff Raise Ticket Modal
  const [showRaiseModal, setShowRaiseModal] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerEmail, setNewCustomerEmail] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCategory, setNewCategory] = useState<SupportTicketCategory>('Order Issue');
  const [newPriority, setNewPriority] = useState<SupportTicketPriority>('high');
  const [newOrderRef, setNewOrderRef] = useState('none');
  const [newSubject, setNewSubject] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);

  // Selected Ticket Action Drafts
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [breachReasonDraft, setBreachReasonDraft] = useState('');
  const [escalationDraft, setEscalationDraft] = useState('');
  const [replyText, setReplyText] = useState('');
  const [replyMode, setReplyMode] = useState<'public' | 'internal'>('public');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!selectedTicketId && tickets.length > 0) {
      setSelectedTicketId(tickets[0].ticketId);
    } else if (selectedTicketId && !tickets.some((t) => t.ticketId === selectedTicketId)) {
      setSelectedTicketId(tickets[0]?.ticketId || null);
    }
  }, [tickets, selectedTicketId]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.ticketId === selectedTicketId) || null,
    [tickets, selectedTicketId]
  );

  useEffect(() => {
    if (selectedTicket) {
      setResolutionDraft(selectedTicket.resolutionSummary || '');
      setBreachReasonDraft(selectedTicket.slaBreachReason || '');
      setEscalationDraft(selectedTicket.escalationReason || '');
    }
  }, [
    selectedTicket?.ticketId,
    selectedTicket?.resolutionSummary,
    selectedTicket?.slaBreachReason,
    selectedTicket?.escalationReason,
  ]);

  const ticketsWithSla = useMemo(
    () => tickets.map((t) => ({ ticket: t, sla: evaluateTicketSla(t, nowMs) })),
    [tickets, nowMs]
  );

  const activeViolations = useMemo(
    () =>
      ticketsWithSla
        .filter(
          ({ ticket, sla }) =>
            sla.anyBreached && ticket.status !== 'resolved' && ticket.status !== 'closed'
        )
        .sort((a, b) => b.sla.overdueMs - a.sla.overdueMs),
    [ticketsWithSla]
  );

  const allViolations = useMemo(
    () =>
      ticketsWithSla
        .filter(({ sla }) => sla.anyBreached)
        .sort((a, b) => b.sla.overdueMs - a.sla.overdueMs),
    [ticketsWithSla]
  );

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ticketsWithSla.filter(({ ticket, sla }) => {
      if (statusFilter !== 'all' && ticket.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && ticket.priority !== priorityFilter) return false;
      if (slaFilter === 'breached' && !sla.anyBreached) return false;
      if (slaFilter === 'at_risk' && sla.state !== 'at_risk') return false;
      if (slaFilter === 'on_track' && sla.state !== 'on_track' && sla.state !== 'met') return false;
      if (!q) return true;
      return (
        ticket.ticketNumber.toLowerCase().includes(q) ||
        ticket.customerName.toLowerCase().includes(q) ||
        ticket.customerEmail.toLowerCase().includes(q) ||
        ticket.subject.toLowerCase().includes(q) ||
        ticket.referenceLabel.toLowerCase().includes(q) ||
        ticket.category.toLowerCase().includes(q)
      );
    });
  }, [ticketsWithSla, statusFilter, priorityFilter, slaFilter, searchQuery]);

  const selectedSla = useMemo(
    () => (selectedTicket ? evaluateTicketSla(selectedTicket, nowMs) : null),
    [selectedTicket, nowMs]
  );

  const handlePatchTicket = async (
    ticketId: string,
    payload: Parameters<typeof updateSupportTicket>[1],
    successMsg: string
  ) => {
    setSavingUpdate(true);
    try {
      const updated = await updateSupportTicket(ticketId, payload);
      onTicketUpdated(updated);
      onNotify(successMsg);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update ticket.');
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setSendingMsg(true);
    try {
      const updated = await postSupportTicketMessage(
        selectedTicket.ticketId,
        replyText.trim(),
        replyMode === 'internal'
      );
      onTicketUpdated(updated);
      setReplyText('');
      onNotify(
        replyMode === 'internal'
          ? 'Internal staff note saved (hidden from customer).'
          : 'Public reply sent to customer.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleStaffRaiseTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      let referenceType: 'none' | 'order' = 'none';
      let referenceId = '';
      let referenceLabel = '';
      if (newOrderRef !== 'none') {
        const ord = orders.find((o) => o.orderId === newOrderRef);
        if (ord) {
          referenceType = 'order';
          referenceId = ord.orderId;
          referenceLabel = `${ord.orderNumber} · ${ord.productTitle}`;
        }
      }
      const created = await createSupportTicket({
        onBehalfOfCustomer: true,
        customerName: newCustomerName.trim(),
        customerEmail: newCustomerEmail.trim(),
        customerPhone: newCustomerPhone.trim(),
        category: newCategory,
        priority: newPriority,
        subject: newSubject.trim(),
        description: newDescription.trim(),
        referenceType,
        referenceId,
        referenceLabel,
      });
      onTicketCreated(created);
      setSelectedTicketId(created.ticketId);
      setShowRaiseModal(false);
      setNewCustomerName('');
      setNewCustomerEmail('');
      setNewCustomerPhone('');
      setNewOrderRef('none');
      setNewSubject('');
      setNewDescription('');
      onNotify(`Ticket ${created.ticketNumber} raised and assigned to you.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create ticket.');
    } finally {
      setCreating(false);
    }
  };

  const openQueueTotal =
    slaSummary.openCount +
    slaSummary.inProgressCount +
    slaSummary.waitingCustomerCount +
    slaSummary.escalatedCount;

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E1B32]">
            Customer Support Operations · SLA Monitor
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl text-[#171514] mt-0.5">
            Support Desk &amp; SLA Violations
          </h1>
          <p className="text-xs text-[#57524C] mt-1">
            Raise customer tickets, manage triage &amp; resolution status, and track First-Response
            and Resolution SLA compliance in real time.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="px-3.5 min-h-[38px] border border-[#D8D1C5] bg-white hover:bg-[#F5F2EC] text-xs font-semibold text-[#171514] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowRaiseModal(true)}
            className="px-4 min-h-[38px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Raise Ticket
          </button>
        </div>
      </div>

      {/* SLA & Support KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-[#E7E3DC] divide-y lg:divide-y-0 lg:divide-x divide-[#E7E3DC]">
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#57524C]">Active Queue</p>
          <p className="text-2xl font-mono tabular-nums font-bold text-[#171514] mt-1">
            {openQueueTotal}
          </p>
          <p className="text-[11px] text-[#78716A] mt-0.5 tabular-nums">
            Open {slaSummary.openCount} · Escalated {slaSummary.escalatedCount}
          </p>
        </div>

        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#DC2626] font-semibold">
            Active SLA Violations
          </p>
          <p className="text-2xl font-mono tabular-nums font-bold text-[#DC2626] mt-1">
            {activeViolations.length}
          </p>
          <p className="text-[11px] text-[#78716A] mt-0.5 tabular-nums">
            Total Breaches: {allViolations.length}
          </p>
        </div>

        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#D97706] font-semibold">
            At Risk (&lt;25% SLA)
          </p>
          <p className="text-2xl font-mono tabular-nums font-bold text-[#D97706] mt-1">
            {slaSummary.atRiskCount}
          </p>
          <p className="text-[11px] text-[#78716A] mt-0.5">Needs immediate response</p>
        </div>

        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#57524C]">SLA Compliance</p>
          <p
            className={`text-2xl font-mono tabular-nums font-bold mt-1 ${
              slaSummary.slaComplianceRate >= 90
                ? 'text-[#16A34A]'
                : slaSummary.slaComplianceRate >= 75
                  ? 'text-[#D97706]'
                  : 'text-[#DC2626]'
            }`}
          >
            {slaSummary.slaComplianceRate}%
          </p>
          <p className="text-[11px] text-[#78716A] mt-0.5 tabular-nums">
            1st Reply {slaSummary.firstResponseViolations} · Res {slaSummary.resolutionViolations}
          </p>
        </div>

        <div className="p-4 col-span-2 lg:col-span-1">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#57524C]">
            Resolved &amp; Avg Time
          </p>
          <p className="text-2xl font-mono tabular-nums font-bold text-[#171514] mt-1">
            {slaSummary.resolvedCount + slaSummary.closedCount}
          </p>
          <p className="text-[11px] text-[#78716A] mt-0.5 font-mono tabular-nums">
            Avg{' '}
            {slaSummary.avgResolutionMinutes > 0
              ? formatSlaDuration(slaSummary.avgResolutionMinutes * 60_000)
              : '—'}
          </p>
        </div>
      </div>

      {/* Active SLA Violations Alert Banner */}
      {activeViolations.length > 0 && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#991B1B]">
              <AlertOctagon className="w-4 h-4 shrink-0" />
              <p className="text-xs font-bold uppercase tracking-[0.1em]">
                {activeViolations.length} Active SLA Violation
                {activeViolations.length > 1 ? 's' : ''} Require Recovery
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubMode(subMode === 'violations' ? 'queue' : 'violations')}
              className="text-xs font-semibold text-[#991B1B] underline cursor-pointer"
            >
              {subMode === 'violations' ? 'Back to Ticket Workbench' : 'Open SLA Violations Ledger'}
            </button>
          </div>
          <div className="divide-y divide-[#FECACA]/70">
            {activeViolations.slice(0, 3).map(({ ticket, sla }) => (
              <div
                key={ticket.ticketId}
                className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-[#991B1B] tabular-nums">
                    {ticket.ticketNumber}
                  </span>
                  <span className="text-[#7F1D1D]"> · {ticket.subject}</span>
                  <span className="text-[#991B1B]/80">
                    {' '}
                    ·{' '}
                    {sla.violationType === 'both'
                      ? 'First Response & Resolution SLA Breached'
                      : sla.violationType === 'first_response'
                        ? 'First Response SLA Breached'
                        : 'Resolution SLA Breached'}{' '}
                    ({formatSlaDuration(sla.overdueMs)} overdue)
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSubMode('queue');
                      setSelectedTicketId(ticket.ticketId);
                    }}
                    className="px-2.5 py-1 bg-white border border-[#FCA5A5] text-[#991B1B] font-semibold text-[11px] hover:bg-[#FEE2E2] cursor-pointer"
                  >
                    Inspect
                  </button>
                  {ticket.status !== 'escalated' && (
                    <button
                      type="button"
                      disabled={savingUpdate}
                      onClick={() =>
                        void handlePatchTicket(
                          ticket.ticketId,
                          {
                            status: 'escalated',
                            escalationReason:
                              ticket.escalationReason || 'Auto-escalated due to SLA breach.',
                          },
                          `Ticket ${ticket.ticketNumber} escalated.`
                        )
                      }
                      className="px-2.5 py-1 bg-[#DC2626] text-white font-semibold text-[11px] hover:bg-[#B91C1C] cursor-pointer disabled:opacity-50"
                    >
                      Escalate
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-mode switcher + SLA Policy Reference */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-[#D8D1C5] bg-white">
          <button
            type="button"
            onClick={() => setSubMode('queue')}
            className={`px-4 py-2 text-xs font-semibold cursor-pointer ${
              subMode === 'queue'
                ? 'bg-[#171514] text-white'
                : 'text-[#57524C] hover:text-[#171514]'
            }`}
          >
            Ticket Workbench ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setSubMode('violations')}
            className={`px-4 py-2 text-xs font-semibold cursor-pointer ${
              subMode === 'violations'
                ? 'bg-[#9E1B32] text-white'
                : 'text-[#57524C] hover:text-[#171514]'
            }`}
          >
            SLA Violations Ledger ({allViolations.length})
          </button>
        </div>

        <p className="text-[11px] text-[#57524C] font-mono tabular-nums">
          SLA Targets: Urgent 15m/2h · High 1h/6h · Medium 4h/24h · Low 8h/48h
        </p>
      </div>

      {subMode === 'violations' ? (
        /* SLA Violations Audit Table */
        <section className="bg-white border border-[#E7E3DC] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E7E3DC] flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-sm text-[#171514]">
                SLA Violation &amp; Breach Audit Log
              </h2>
              <p className="text-xs text-[#57524C]">
                Every ticket that missed its First-Response or Resolution SLA target, with overdue
                duration and documented breach reason.
              </p>
            </div>
          </div>

          {allViolations.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-[#16A34A] mx-auto mb-2" />
              <p className="text-sm font-semibold text-[#171514]">Zero SLA Violations</p>
              <p className="text-xs text-[#57524C] mt-1">
                All support tickets are currently within their First Response and Resolution SLA
                windows.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F7] border-b border-[#E7E3DC] text-[10px] uppercase tracking-[0.12em] text-[#57524C]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Ticket</th>
                    <th className="px-4 py-3 font-semibold">Customer &amp; Subject</th>
                    <th className="px-4 py-3 font-semibold">Breach Type</th>
                    <th className="px-4 py-3 font-semibold text-right">Overdue By</th>
                    <th className="px-4 py-3 font-semibold">Status &amp; Assignee</th>
                    <th className="px-4 py-3 font-semibold">Root Cause / Reason</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {allViolations.map(({ ticket, sla }) => (
                    <tr key={ticket.ticketId} className="hover:bg-[#FAF9F7]">
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-[#9E1B32]">{ticket.ticketNumber}</p>
                        <p className="text-[10px] uppercase text-[#57524C]">{ticket.priority}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#171514]">{ticket.subject}</p>
                        <p className="text-[11px] text-[#57524C]">
                          {ticket.customerName} · {ticket.customerEmail || 'No email'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#DC2626] font-semibold whitespace-nowrap">
                        {sla.violationType === 'both'
                          ? '1st Response + Resolution'
                          : sla.violationType === 'first_response'
                            ? 'First Response SLA'
                            : 'Resolution SLA'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#DC2626] whitespace-nowrap">
                        +{formatSlaDuration(sla.overdueMs)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-[#171514]">{STATUS_LABELS[ticket.status]}</p>
                        <p className="text-[11px] text-[#57524C]">
                          {ticket.assignedToName || 'Unassigned'}
                        </p>
                      </td>
                      <td className="px-4 py-3 max-w-[220px] text-[#57524C]">
                        {ticket.slaBreachReason || (
                          <span className="italic text-[#8C847A]">Not documented yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSubMode('queue');
                            setSelectedTicketId(ticket.ticketId);
                          }}
                          className="px-3 py-1.5 border border-[#D8D1C5] bg-white hover:bg-[#171514] hover:text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Open Ticket
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        /* Master-Detail Support Workbench */
        <>
          {/* Filter Controls */}
          <div className="bg-white border border-[#E7E3DC] p-3.5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#8C847A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ticket #, customer, order ref, or subject..."
                className="w-full h-9 pl-9 pr-3 border border-[#D8D1C5] text-xs text-[#171514] focus:outline-none focus:border-[#9E1B32]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | SupportTicketStatus)}
                className="h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs text-[#171514]"
              >
                <option value="all">All Statuses</option>
                {VALID_SUPPORT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by SLA state"
                value={slaFilter}
                onChange={(e) =>
                  setSlaFilter(e.target.value as 'all' | 'breached' | 'at_risk' | 'on_track')
                }
                className="h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs text-[#171514]"
              >
                <option value="all">All SLA States</option>
                <option value="breached">SLA Violated</option>
                <option value="at_risk">At Risk (&lt;25%)</option>
                <option value="on_track">On Track / Met</option>
              </select>

              <select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) =>
                  setPriorityFilter(e.target.value as 'all' | SupportTicketPriority)
                }
                className="h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs text-[#171514]"
              >
                <option value="all">All Priorities</option>
                {VALID_SUPPORT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {SUPPORT_SLA_POLICIES[p].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Queue List */}
            <section className="xl:col-span-5 bg-white border border-[#E7E3DC]">
              <div className="px-4 py-2.5 border-b border-[#E7E3DC] flex items-center justify-between text-xs text-[#57524C]">
                <span className="font-semibold text-[#171514] tabular-nums">
                  Ticket Queue ({filteredQueue.length})
                </span>
                <span>Newest updated first</span>
              </div>

              {filteredQueue.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-semibold text-[#171514]">No matching tickets</p>
                  <p className="text-xs text-[#57524C] mt-1">
                    {tickets.length === 0
                      ? 'Customer tickets will appear here as soon as raised, or raise one on behalf of a customer.'
                      : 'Try clearing one of the active filters.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6] max-h-[720px] overflow-y-auto">
                  {filteredQueue.map(({ ticket, sla }) => {
                    const isSelected = ticket.ticketId === selectedTicketId;
                    return (
                      <button
                        key={ticket.ticketId}
                        type="button"
                        onClick={() => setSelectedTicketId(ticket.ticketId)}
                        className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#FAF6F0]' : 'bg-white hover:bg-[#FAF9F7]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#9E1B32] tabular-nums">
                            {ticket.ticketNumber} · {ticket.priority.toUpperCase()}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              ticket.status === 'escalated'
                                ? 'text-[#DC2626]'
                                : ticket.status === 'resolved' || ticket.status === 'closed'
                                  ? 'text-[#16A34A]'
                                  : ticket.status === 'waiting_customer'
                                    ? 'text-[#D97706]'
                                    : 'text-[#171514]'
                            }`}
                          >
                            {STATUS_LABELS[ticket.status]}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#171514] mt-1 line-clamp-1">
                          {ticket.subject}
                        </p>
                        <p className="text-[11px] text-[#57524C] mt-0.5 line-clamp-1">
                          {ticket.customerName} · {ticket.category}
                          {ticket.assignedToName ? ` · ${ticket.assignedToName}` : ' · Unassigned'}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-2 text-[11px] font-mono tabular-nums">
                          <span className="text-[#78716A]">{formatDateTime(ticket.createdAt)}</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              sla.state === 'breached'
                                ? 'text-[#DC2626]'
                                : sla.state === 'at_risk'
                                  ? 'text-[#D97706]'
                                  : sla.state === 'met'
                                    ? 'text-[#16A34A]'
                                    : 'text-[#57524C]'
                            }`}
                          >
                            {sla.state === 'breached' && <AlertTriangle className="w-3 h-3" />}
                            {sla.state === 'breached'
                              ? `SLA Violated (+${formatSlaDuration(sla.overdueMs)})`
                              : sla.state === 'met'
                                ? 'SLA Met'
                                : sla.state === 'at_risk'
                                  ? `At Risk (${formatSlaDuration(sla.activeRemainingMs)})`
                                  : `${formatSlaDuration(sla.activeRemainingMs)} left`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right Resolution & SLA Panel */}
            <section className="xl:col-span-7 bg-white border border-[#E7E3DC]">
              {!selectedTicket || !selectedSla ? (
                <div className="p-10 text-center text-sm text-[#57524C]">
                  Select a ticket from the queue to inspect SLA timers, assign staff, reply, or
                  resolve.
                </div>
              ) : (
                <div className="divide-y divide-[#E7E3DC]">
                  {/* Header + Customer Context */}
                  <div className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-[#9E1B32] font-bold tabular-nums">
                          {selectedTicket.ticketNumber} · {selectedTicket.category}
                          {selectedTicket.reopenCount > 0
                            ? ` · Reopened ${selectedTicket.reopenCount}x`
                            : ''}
                        </p>
                        <h2 className="font-editorial text-xl text-[#171514] mt-1">
                          {selectedTicket.subject}
                        </h2>
                        <p className="text-xs text-[#57524C] mt-1">
                          Customer: <strong className="text-[#171514]">{selectedTicket.customerName}</strong>
                          {selectedTicket.customerEmail ? ` · ${selectedTicket.customerEmail}` : ''}
                          {selectedTicket.customerPhone ? ` · ${selectedTicket.customerPhone}` : ''}
                        </p>
                        {selectedTicket.referenceLabel && (
                          <p className="text-xs text-[#57524C] mt-0.5 font-mono">
                            Linked Ref: {selectedTicket.referenceLabel}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {selectedTicket.assignedToEmail !== firebaseUser.email?.toLowerCase() && (
                          <button
                            type="button"
                            disabled={savingUpdate}
                            onClick={() =>
                              void handlePatchTicket(
                                selectedTicket.ticketId,
                                {
                                  assignedToEmail: firebaseUser.email || '',
                                  assignedToName: staffName,
                                  status:
                                    selectedTicket.status === 'open'
                                      ? 'in_progress'
                                      : selectedTicket.status,
                                },
                                `Ticket ${selectedTicket.ticketNumber} assigned to you.`
                              )
                            }
                            className="px-3 min-h-[34px] border border-[#171514] text-[#171514] hover:bg-[#171514] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Claim Ticket
                          </button>
                        )}
                        {selectedTicket.status !== 'resolved' &&
                          selectedTicket.status !== 'closed' && (
                            <button
                              type="button"
                              disabled={savingUpdate}
                              onClick={() =>
                                void handlePatchTicket(
                                  selectedTicket.ticketId,
                                  {
                                    status: 'resolved',
                                    resolutionSummary:
                                      resolutionDraft.trim() ||
                                      'Resolved by D-Zone Customer Support.',
                                  },
                                  `Ticket ${selectedTicket.ticketNumber} marked Resolved.`
                                )
                              }
                              className="px-3.5 min-h-[34px] bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Resolve
                            </button>
                          )}
                      </div>
                    </div>
                  </div>

                  {/* Live SLA Timers & Violation Tracking */}
                  <div className="p-5 bg-[#FAF9F7] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57524C]">
                        SLA Timers &amp; Violation Status
                      </p>
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1 ${
                          selectedSla.state === 'breached'
                            ? 'text-[#DC2626]'
                            : selectedSla.state === 'at_risk'
                              ? 'text-[#D97706]'
                              : 'text-[#16A34A]'
                        }`}
                      >
                        {selectedSla.state === 'breached' ? (
                          <>
                            <ShieldAlert className="w-3.5 h-3.5" /> SLA Violated
                          </>
                        ) : selectedSla.state === 'at_risk' ? (
                          <>
                            <Clock className="w-3.5 h-3.5" /> At Risk
                          </>
                        ) : selectedSla.state === 'met' ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> SLA Met
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> On Track
                          </>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-white border border-[#E7E3DC] p-3">
                        <p className="text-[11px] font-semibold text-[#57524C]">
                          First Response SLA ({SUPPORT_SLA_POLICIES[selectedTicket.priority].firstResponseMins}m)
                        </p>
                        <p className="font-mono tabular-nums text-xs text-[#171514] mt-1">
                          Due: {formatDateTime(selectedTicket.firstResponseDueAt)}
                        </p>
                        <p
                          className={`text-xs font-mono tabular-nums font-semibold mt-1 ${
                            selectedSla.firstResponseBreached
                              ? 'text-[#DC2626]'
                              : selectedTicket.firstRespondedAt
                                ? 'text-[#16A34A]'
                                : 'text-[#171514]'
                          }`}
                        >
                          {selectedTicket.firstRespondedAt
                            ? selectedSla.firstResponseBreached
                              ? `VIOLATED · Responded ${formatSlaDuration(selectedSla.firstResponseRemainingMs)} late`
                              : `MET · Responded ${formatDateTime(selectedTicket.firstRespondedAt)}`
                            : selectedSla.firstResponseBreached
                              ? `BREACHED by ${formatSlaDuration(selectedSla.firstResponseRemainingMs)}`
                              : `${formatSlaDuration(selectedSla.firstResponseRemainingMs)} remaining`}
                        </p>
                      </div>

                      <div className="bg-white border border-[#E7E3DC] p-3">
                        <p className="text-[11px] font-semibold text-[#57524C]">
                          Resolution SLA ({formatSlaDuration(SUPPORT_SLA_POLICIES[selectedTicket.priority].resolutionMins * 60_000)})
                        </p>
                        <p className="font-mono tabular-nums text-xs text-[#171514] mt-1">
                          Due: {formatDateTime(selectedTicket.resolutionDueAt)}
                        </p>
                        <p
                          className={`text-xs font-mono tabular-nums font-semibold mt-1 ${
                            selectedSla.resolutionBreached
                              ? 'text-[#DC2626]'
                              : selectedTicket.resolvedAt
                                ? 'text-[#16A34A]'
                                : 'text-[#171514]'
                          }`}
                        >
                          {selectedTicket.resolvedAt
                            ? selectedSla.resolutionBreached
                              ? `VIOLATED · Resolved ${formatSlaDuration(selectedSla.resolutionRemainingMs)} late`
                              : `MET · Resolved ${formatDateTime(selectedTicket.resolvedAt)}`
                            : selectedSla.resolutionBreached
                              ? `BREACHED by ${formatSlaDuration(selectedSla.resolutionRemainingMs)}`
                              : `${formatSlaDuration(selectedSla.resolutionRemainingMs)} remaining`}
                        </p>
                      </div>
                    </div>

                    {selectedSla.anyBreached && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={breachReasonDraft}
                          onChange={(e) => setBreachReasonDraft(e.target.value)}
                          placeholder="Document SLA violation root cause (e.g., Courier partner delay, high queue volume)..."
                          maxLength={400}
                          className="flex-1 h-9 px-3 border border-[#FCA5A5] bg-white text-xs text-[#171514]"
                        />
                        <button
                          type="button"
                          disabled={savingUpdate}
                          onClick={() =>
                            void handlePatchTicket(
                              selectedTicket.ticketId,
                              { slaBreachReason: breachReasonDraft.trim() },
                              'SLA breach reason documented.'
                            )
                          }
                          className="px-3.5 h-9 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          Save Breach Reason
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Triage Controls: Status, Priority, Assignee, Resolution Summary, Escalate */}
                  <div className="p-5 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1">
                          Ticket Status
                        </label>
                        <select
                          value={selectedTicket.status}
                          disabled={savingUpdate}
                          onChange={(e) =>
                            void handlePatchTicket(
                              selectedTicket.ticketId,
                              {
                                status: e.target.value as SupportTicketStatus,
                                resolutionSummary: resolutionDraft.trim(),
                              },
                              `Status updated to ${STATUS_LABELS[e.target.value as SupportTicketStatus]}.`
                            )
                          }
                          className="w-full h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs font-medium text-[#171514]"
                        >
                          {VALID_SUPPORT_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1">
                          Priority &amp; SLA Tier
                        </label>
                        <select
                          value={selectedTicket.priority}
                          disabled={savingUpdate}
                          onChange={(e) =>
                            void handlePatchTicket(
                              selectedTicket.ticketId,
                              { priority: e.target.value as SupportTicketPriority },
                              `Priority changed to ${e.target.value.toUpperCase()} (SLA recalculated).`
                            )
                          }
                          className="w-full h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs font-medium text-[#171514]"
                        >
                          {VALID_SUPPORT_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {SUPPORT_SLA_POLICIES[p].label} ({SUPPORT_SLA_POLICIES[p].firstResponseMins}m /{' '}
                              {formatSlaDuration(SUPPORT_SLA_POLICIES[p].resolutionMins * 60_000)})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1">
                          Assigned Specialist
                        </label>
                        <select
                          value={selectedTicket.assignedToEmail}
                          disabled={savingUpdate}
                          onChange={(e) => {
                            const email = e.target.value;
                            const match = staffRoster.find((s) => s.email === email);
                            void handlePatchTicket(
                              selectedTicket.ticketId,
                              {
                                assignedToEmail: email,
                                assignedToName: match ? match.name : email,
                              },
                              email ? `Assigned to ${match?.name || email}.` : 'Ticket unassigned.'
                            );
                          }}
                          className="w-full h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs font-medium text-[#171514]"
                        >
                          <option value="">Unassigned</option>
                          {staffRoster.map((s) => (
                            <option key={s.email} value={s.email}>
                              {s.name} ({s.department})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Resolution Summary + Escalation Bar */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1.5">
                        <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57524C]">
                          Resolution Summary (Visible to Customer)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={resolutionDraft}
                            onChange={(e) => setResolutionDraft(e.target.value)}
                            placeholder="Refund initiated / Replacement shipped..."
                            maxLength={1000}
                            className="flex-1 h-9 px-2.5 border border-[#D8D1C5] text-xs text-[#171514]"
                          />
                          <button
                            type="button"
                            disabled={savingUpdate}
                            onClick={() =>
                              void handlePatchTicket(
                                selectedTicket.ticketId,
                                { resolutionSummary: resolutionDraft.trim() },
                                'Resolution summary saved.'
                              )
                            }
                            className="px-3 h-9 border border-[#171514] text-[#171514] hover:bg-[#171514] hover:text-white text-xs font-semibold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57524C]">
                          Escalation Note
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={escalationDraft}
                            onChange={(e) => setEscalationDraft(e.target.value)}
                            placeholder="Reason for L2 / Manager escalation..."
                            maxLength={400}
                            className="flex-1 h-9 px-2.5 border border-[#D8D1C5] text-xs text-[#171514]"
                          />
                          <button
                            type="button"
                            disabled={savingUpdate}
                            onClick={() =>
                              void handlePatchTicket(
                                selectedTicket.ticketId,
                                {
                                  status: 'escalated',
                                  escalationReason:
                                    escalationDraft.trim() || 'Escalated for urgent intervention.',
                                },
                                `Ticket ${selectedTicket.ticketNumber} escalated.`
                              )
                            }
                            className="px-3 h-9 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Flame className="w-3.5 h-3.5" />
                            Escalate
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Conversation & Internal Notes */}
                  <div className="p-5 space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57524C]">
                      Conversation &amp; Internal Staff Notes ({selectedTicket.messages.length})
                    </p>
                    <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                      {selectedTicket.messages.map((msg) => {
                        const isStaff = msg.senderRole === 'employee' || msg.senderRole === 'admin';
                        return (
                          <div
                            key={msg.messageId}
                            className={`p-3 border text-xs ${
                              msg.isInternal
                                ? 'bg-[#FFFBEB] border-[#FDE68A]'
                                : isStaff
                                  ? 'bg-[#FAF9F7] border-[#D8D1C5]'
                                  : 'bg-white border-[#E7E3DC]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#171514] inline-flex items-center gap-1.5">
                                {msg.isInternal && <Lock className="w-3 h-3 text-[#B45309]" />}
                                {msg.senderName}
                                <span
                                  className={
                                    msg.isInternal
                                      ? 'text-[#B45309]'
                                      : isStaff
                                        ? 'text-[#9E1B32]'
                                        : 'text-[#57524C]'
                                  }
                                >
                                  ·{' '}
                                  {msg.isInternal
                                    ? 'Internal Staff Note'
                                    : isStaff
                                      ? 'Support Reply'
                                      : 'Customer'}
                                </span>
                              </span>
                              <span className="font-mono tabular-nums text-[10px] text-[#78716A]">
                                {formatDateTime(msg.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1.5 text-[#171514] whitespace-pre-wrap">{msg.body}</p>
                          </div>
                        );
                      })}
                    </div>

                    <form onSubmit={handleSendMessage} className="space-y-2 pt-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReplyMode('public')}
                          className={`px-3 py-1 text-[11px] font-semibold border cursor-pointer ${
                            replyMode === 'public'
                              ? 'bg-[#171514] text-white border-[#171514]'
                              : 'bg-white text-[#57524C] border-[#D8D1C5]'
                          }`}
                        >
                          Public Customer Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyMode('internal')}
                          className={`px-3 py-1 text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                            replyMode === 'internal'
                              ? 'bg-[#B45309] text-white border-[#B45309]'
                              : 'bg-white text-[#57524C] border-[#D8D1C5]'
                          }`}
                        >
                          <Lock className="w-3 h-3" />
                          Internal Note (Hidden)
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={
                          replyMode === 'internal'
                            ? 'Add an internal handover note visible only to D-Zone employees & admins...'
                            : 'Reply directly to the customer (records First Response SLA automatically)...'
                        }
                        maxLength={2000}
                        className="w-full p-2.5 border border-[#D8D1C5] text-xs text-[#171514] focus:outline-none focus:border-[#9E1B32]"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={sendingMsg || replyText.trim().length < 2}
                          className={`px-4 min-h-[36px] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                            replyMode === 'internal'
                              ? 'bg-[#B45309] hover:bg-[#92400E]'
                              : 'bg-[#171514] hover:bg-[#9E1B32]'
                          }`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          {sendingMsg
                            ? 'Saving...'
                            : replyMode === 'internal'
                              ? 'Save Internal Note'
                              : 'Send Public Reply'}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Audit Trail */}
                  <div className="p-5 bg-[#FAF9F7]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57524C] mb-2">
                      Ticket &amp; SLA Audit Log ({selectedTicket.auditLog.length})
                    </p>
                    <div className="space-y-1.5 max-h-[160px] overflow-y-auto text-[11px]">
                      {[...selectedTicket.auditLog].reverse().map((ev, idx) => (
                        <div
                          key={`${ev.at}-${idx}`}
                          className="flex items-start justify-between gap-3 py-1 border-b border-[#EFECE6] last:border-b-0"
                        >
                          <div className="text-[#171514]">
                            <span className="font-semibold">{ev.action}</span>
                            <span className="text-[#57524C]"> · {ev.actorName}</span>
                            {ev.note && <p className="text-[#78716A]">{ev.note}</p>}
                          </div>
                          <span className="font-mono tabular-nums text-[10px] text-[#78716A] whitespace-nowrap">
                            {formatDateTime(ev.at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Staff Raise Ticket on Behalf of Customer Modal */}
      {showRaiseModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E7E3DC] w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3 mb-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9E1B32]">
                  Staff Ticket Creation
                </p>
                <h2 className="font-editorial text-xl text-[#171514]">
                  Raise Ticket on Behalf of Customer
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowRaiseModal(false)}
                className="p-1.5 text-[#57524C] hover:text-[#171514] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStaffRaiseTicket} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="Full name"
                  className="w-full h-9 px-3 border border-[#D8D1C5] text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Customer Email
                </label>
                <input
                  type="email"
                  maxLength={160}
                  value={newCustomerEmail}
                  onChange={(e) => setNewCustomerEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full h-9 px-3 border border-[#D8D1C5] text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Customer Phone
                </label>
                <input
                  type="tel"
                  maxLength={24}
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                  placeholder="+91 ..."
                  className="w-full h-9 px-3 border border-[#D8D1C5] text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Linked Order (Optional)
                </label>
                <select
                  value={newOrderRef}
                  onChange={(e) => setNewOrderRef(e.target.value)}
                  className="w-full h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs"
                >
                  <option value="none">None</option>
                  {orders.slice(0, 40).map((ord) => (
                    <option key={ord.orderId} value={ord.orderId}>
                      {ord.orderNumber} · {ord.buyerName} ({ord.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Category
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as SupportTicketCategory)}
                  className="w-full h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs"
                >
                  {VALID_SUPPORT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Priority &amp; SLA
                </label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as SupportTicketPriority)}
                  className="w-full h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs"
                >
                  <option value="urgent">Urgent (15m / 2h SLA)</option>
                  <option value="high">High (1h / 6h SLA)</option>
                  <option value="medium">Medium (4h / 24h SLA)</option>
                  <option value="low">Low (8h / 48h SLA)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={140}
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Summary of customer complaint or request"
                  className="w-full h-9 px-3 border border-[#D8D1C5] text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Issue Description *
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={4}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Capture details from customer call/chat/email..."
                  className="w-full p-2.5 border border-[#D8D1C5] text-xs"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRaiseModal(false)}
                  className="px-4 h-9 border border-[#D8D1C5] text-xs text-[#57524C] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 h-9 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create & Assign to Me'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
