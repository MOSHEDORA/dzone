import type { User } from 'firebase/auth';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  HeartPulse,
  Lock,
  PackageCheck,
  Paperclip,
  PhoneCall,
  PhoneOff,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShoppingBasket,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatINR } from '../lib/format';
import {
  createSupportTicket,
  placeAssistedOrderFromSupport,
  postSupportTicketMessage,
  updateAssistedOrderStatus,
  updateCallConfirmation,
  updateSupportTicket,
} from '../lib/supportClient';
import {
  evaluateTicketSla,
  formatSlaDuration,
  SUPPORT_SLA_POLICIES,
  VALID_ASSISTED_ORDER_STATUSES,
  VALID_SUPPORT_CATEGORIES,
  VALID_SUPPORT_PRIORITIES,
  VALID_SUPPORT_STATUSES,
  type AssistedOrderStatus,
  type Order,
  type PaymentMethod,
  type Product,
  type SupportOrderDesk,
  type SupportSlaSummary,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '../types';
import { SupportAttachmentViewer } from './SupportAttachmentViewer';

interface EmployeeSupportDeskProps {
  firebaseUser: User;
  staffName: string;
  tickets: SupportTicket[];
  slaSummary: SupportSlaSummary;
  staffRoster: Array<{ email: string; name: string; department: string }>;
  orders: Order[];
  products: Product[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onTicketUpdated: (ticket: SupportTicket) => void;
  onTicketCreated: (ticket: SupportTicket) => void;
  onNotify: (message: string) => void;
}

interface DraftOrderLine {
  key: string;
  productId?: string;
  title: string;
  brandOrPack: string;
  quantity: number;
  unitPrice: number;
}

const STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  waiting_customer: 'Waiting Customer',
  escalated: 'Escalated',
  resolved: 'Resolved',
  closed: 'Closed',
};

const ASSISTED_STATUS_LABELS: Record<AssistedOrderStatus, string> = {
  placed: 'Order Placed',
  confirmed: 'Confirmed',
  packed: 'Packed & Checked',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

function formatDateTime(iso: string | null | undefined): string {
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
  products,
  loading,
  onRefresh,
  onTicketUpdated,
  onTicketCreated,
  onNotify,
}: EmployeeSupportDeskProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [subMode, setSubMode] = useState<'queue' | 'violations'>('queue');
  const [deskFilter, setDeskFilter] = useState<'all' | SupportOrderDesk>('all');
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

  // Medicine / Kirana Call Confirmation & Support Order Builder Drafts
  const [callNotesDraft, setCallNotesDraft] = useState('');
  const [orderLines, setOrderLines] = useState<DraftOrderLine[]>([
    { key: 'line-1', title: '', brandOrPack: 'Standard', quantity: 1, unitPrice: 0 },
  ]);
  const [catalogPickId, setCatalogPickId] = useState('');
  const [orderDeliveryFee, setOrderDeliveryFee] = useState('0');
  const [orderPhone, setOrderPhone] = useState('');
  const [orderAddress, setOrderAddress] = useState('');
  const [orderCity, setOrderCity] = useState('');
  const [orderPin, setOrderPin] = useState('');
  const [orderPayment, setOrderPayment] = useState<PaymentMethod>('COD');
  const [orderNotes, setOrderNotes] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  // Fulfillment update drafts for placed assisted orders
  const [fulfillmentStatusDraft, setFulfillmentStatusDraft] =
    useState<AssistedOrderStatus>('confirmed');
  const [trackingDraft, setTrackingDraft] = useState('');
  const [fulfillmentNoteDraft, setFulfillmentNoteDraft] = useState('');
  const [updatingFulfillment, setUpdatingFulfillment] = useState(false);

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
      setCallNotesDraft(selectedTicket.callConfirmation?.callNotes || '');
      setOrderPhone(selectedTicket.deliveryDetails?.phone || selectedTicket.customerPhone || '');
      setOrderAddress(selectedTicket.deliveryDetails?.addressLine || '');
      setOrderCity(selectedTicket.deliveryDetails?.city || '');
      setOrderPin(selectedTicket.deliveryDetails?.postalCode || '');
      setOrderPayment(selectedTicket.deliveryDetails?.preferredPayment || 'COD');
      setOrderLines([
        { key: `line-${Date.now()}`, title: '', brandOrPack: 'Standard', quantity: 1, unitPrice: 0 },
      ]);
      setOrderDeliveryFee('0');
      setOrderNotes('');
      if (selectedTicket.assistedOrder) {
        setFulfillmentStatusDraft(selectedTicket.assistedOrder.status);
        setTrackingDraft(selectedTicket.assistedOrder.trackingCode || '');
        setFulfillmentNoteDraft(selectedTicket.assistedOrder.fulfillmentNotes || '');
      }
    }
  }, [
    selectedTicket?.ticketId,
    selectedTicket?.resolutionSummary,
    selectedTicket?.slaBreachReason,
    selectedTicket?.escalationReason,
    selectedTicket?.assistedOrder?.status,
    selectedTicket?.assistedOrder?.trackingCode,
  ]);

  const ticketsWithSla = useMemo(
    () => tickets.map((t) => ({ ticket: t, sla: evaluateTicketSla(t, nowMs) })),
    [tickets, nowMs]
  );

  const deskCounts = useMemo(() => {
    let medicines = 0;
    let kirana = 0;
    let general = 0;
    for (const t of tickets) {
      const d =
        t.orderDesk ||
        (t.category === 'Medicine Prescription Order'
          ? 'medicines'
          : t.category === 'Kirana Item List Order'
            ? 'kirana'
            : 'general');
      if (d === 'medicines') medicines += 1;
      else if (d === 'kirana') kirana += 1;
      else general += 1;
    }
    return { medicines, kirana, general };
  }, [tickets]);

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
      const ticketDesk: SupportOrderDesk =
        ticket.orderDesk ||
        (ticket.category === 'Medicine Prescription Order'
          ? 'medicines'
          : ticket.category === 'Kirana Item List Order'
            ? 'kirana'
            : 'general');
      if (deskFilter !== 'all' && ticketDesk !== deskFilter) return false;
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
  }, [ticketsWithSla, deskFilter, statusFilter, priorityFilter, slaFilter, searchQuery]);

  const selectedSla = useMemo(
    () => (selectedTicket ? evaluateTicketSla(selectedTicket, nowMs) : null),
    [selectedTicket, nowMs]
  );

  const isSelectedAssistedDesk =
    selectedTicket &&
    (selectedTicket.orderDesk === 'medicines' ||
      selectedTicket.orderDesk === 'kirana' ||
      selectedTicket.category === 'Medicine Prescription Order' ||
      selectedTicket.category === 'Kirana Item List Order' ||
      (selectedTicket.attachments && selectedTicket.attachments.length > 0));

  const orderSubtotal = useMemo(
    () =>
      orderLines.reduce(
        (sum, line) =>
          sum + Math.max(0, Number(line.quantity) || 0) * Math.max(0, Number(line.unitPrice) || 0),
        0
      ),
    [orderLines]
  );

  const orderGrandTotal = useMemo(
    () => orderSubtotal + Math.max(0, Number(orderDeliveryFee) || 0),
    [orderSubtotal, orderDeliveryFee]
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

  const handleCallConfirmationAction = async (
    nextStatus: 'called_no_answer' | 'confirmed' | 'cancelled_by_customer'
  ) => {
    if (!selectedTicket) return;
    setSavingUpdate(true);
    try {
      const updated = await updateCallConfirmation(selectedTicket.ticketId, {
        status: nextStatus,
        callNotes: callNotesDraft.trim(),
      });
      onTicketUpdated(updated);
      onNotify(
        nextStatus === 'confirmed'
          ? 'Customer call confirmed! You can now place the order below.'
          : nextStatus === 'called_no_answer'
            ? 'Logged no-answer call attempt and notified customer.'
            : 'Marked cancelled per customer phone call.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update call confirmation.');
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleAddCatalogProductLine = () => {
    if (!catalogPickId) return;
    const prod = products.find((p) => p.productId === catalogPickId);
    if (!prod) return;
    setOrderLines((prev) => {
      const nonEmpty = prev.filter((l) => l.title.trim().length > 0 || l.unitPrice > 0);
      return [
        ...nonEmpty,
        {
          key: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          productId: prod.productId,
          title: prod.title,
          brandOrPack: prod.brand || 'Standard',
          quantity: 1,
          unitPrice: prod.price,
        },
      ];
    });
    setCatalogPickId('');
  };

  const handlePlaceOrderFromSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    const validLines = orderLines.filter(
      (l) => l.title.trim().length >= 2 && Number(l.quantity) >= 1 && Number(l.unitPrice) > 0
    );
    if (validLines.length === 0) {
      onNotify('Add at least one confirmed item with name, quantity, and unit price.');
      return;
    }
    setPlacingOrder(true);
    try {
      const { ticket, order } = await placeAssistedOrderFromSupport(selectedTicket.ticketId, {
        items: validLines.map((l) => ({
          productId: l.productId,
          title: l.title.trim(),
          brandOrPack: l.brandOrPack.trim() || 'Standard',
          quantity: Math.round(Number(l.quantity)),
          unitPrice: Number(l.unitPrice),
        })),
        deliveryFee: Math.max(0, Number(orderDeliveryFee) || 0),
        shippingAddress: orderAddress.trim(),
        shippingCity: orderCity.trim(),
        shippingPostalCode: orderPin.trim(),
        customerPhone: orderPhone.trim(),
        paymentMethod: orderPayment,
        fulfillmentNotes: orderNotes.trim(),
      });
      onTicketUpdated(ticket);
      onNotify(
        `Order ${order.orderNumber} placed for ${ticket.customerName} (${formatINR(order.totalAmount)}) and sent to fulfillment!`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleUpdateFulfillment = async () => {
    if (!selectedTicket?.assistedOrder) return;
    setUpdatingFulfillment(true);
    try {
      const { order, ticket } = await updateAssistedOrderStatus(
        selectedTicket.assistedOrder.orderId,
        {
          status: fulfillmentStatusDraft,
          trackingCode: trackingDraft.trim(),
          fulfillmentNotes: fulfillmentNoteDraft.trim(),
        }
      );
      if (ticket) {
        onTicketUpdated(ticket);
      }
      onNotify(
        `Order ${order.orderNumber} updated to ${ASSISTED_STATUS_LABELS[order.status]}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update fulfillment status.');
    } finally {
      setUpdatingFulfillment(false);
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
            Customer Support Operations · Assisted Orders &amp; SLA Monitor
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl text-[#171514] mt-0.5">
            Support Desk, Medicine/Kirana Orders &amp; SLA
          </h1>
          <p className="text-xs text-[#57524C] mt-1">
            Review attached prescriptions &amp; kirana lists, call to confirm with customers, place
            confirmed orders from support, and monitor SLA compliance.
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
            Med {deskCounts.medicines} · Kirana {deskCounts.kirana}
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

      {/* Mode Switcher + Specialist Desk Routing Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex border border-[#D8D1C5] bg-white">
            <button
              type="button"
              onClick={() => setSubMode('queue')}
              className={`px-3.5 py-2 text-xs font-semibold cursor-pointer ${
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
              className={`px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                subMode === 'violations'
                  ? 'bg-[#9E1B32] text-white'
                  : 'text-[#57524C] hover:text-[#171514]'
              }`}
            >
              SLA Violations ({allViolations.length})
            </button>
          </div>

          {subMode === 'queue' && (
            <div className="inline-flex border border-[#D8D1C5] bg-white overflow-x-auto">
              {(
                [
                  { id: 'all', label: `All Desks (${tickets.length})` },
                  { id: 'medicines', label: `Medicines (${deskCounts.medicines})` },
                  { id: 'kirana', label: `Kirana (${deskCounts.kirana})` },
                  { id: 'general', label: `General (${deskCounts.general})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDeskFilter(tab.id)}
                  className={`px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    deskFilter === tab.id
                      ? 'bg-[#9E1B32] text-white'
                      : 'text-[#57524C] hover:text-[#171514]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="text-[11px] text-[#57524C] font-mono tabular-nums">
          SLA: Urgent 15m/2h · High 1h/6h · Med 4h/24h · Low 8h/48h
        </p>
      </div>

      {subMode === 'violations' ? (
        /* SLA Violations Audit Table */
        <section className="bg-white border border-[#E7E3DC] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E7E3DC]">
            <h2 className="font-semibold text-sm text-[#171514]">
              SLA Violation &amp; Breach Audit Log
            </h2>
            <p className="text-xs text-[#57524C]">
              Every ticket that missed its First-Response or Resolution SLA target, with overdue
              duration and documented breach reason.
            </p>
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
                      ? 'Customer tickets and Medicine/Kirana list uploads appear here immediately.'
                      : 'Try clearing one of the active filters.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6] max-h-[820px] overflow-y-auto">
                  {filteredQueue.map(({ ticket, sla }) => {
                    const isSelected = ticket.ticketId === selectedTicketId;
                    const attCount = ticket.attachments?.length || 0;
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
                          <span className="font-mono text-[11px] font-bold text-[#9E1B32] tabular-nums inline-flex items-center gap-1.5">
                            {ticket.orderDesk === 'medicines' && (
                              <HeartPulse className="w-3.5 h-3.5 text-[#9E1B32]" />
                            )}
                            {ticket.orderDesk === 'kirana' && (
                              <ShoppingBasket className="w-3.5 h-3.5 text-[#9E1B32]" />
                            )}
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
                          {ticket.customerName} · {ticket.routedDeskLabel || ticket.category}
                          {attCount > 0 ? ` · ${attCount} file${attCount > 1 ? 's' : ''}` : ''}
                        </p>
                        {ticket.assistedOrder ? (
                          <p className="text-[11px] font-mono text-[#16A34A] font-semibold mt-1">
                            Order {ticket.assistedOrder.orderNumber} ·{' '}
                            {ASSISTED_STATUS_LABELS[ticket.assistedOrder.status]}
                          </p>
                        ) : ticket.callConfirmation?.status === 'pending_call' ? (
                          <p className="text-[11px] text-[#D97706] font-semibold mt-1">
                            Awaiting Phone Confirmation Call
                          </p>
                        ) : ticket.callConfirmation?.status === 'confirmed' ? (
                          <p className="text-[11px] text-[#16A34A] font-semibold mt-1">
                            Call Confirmed · Ready to Place Order
                          </p>
                        ) : null}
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

            {/* Right Resolution, Attachment Order Placement & SLA Panel */}
            <section className="xl:col-span-7 bg-white border border-[#E7E3DC]">
              {!selectedTicket || !selectedSla ? (
                <div className="p-10 text-center text-sm text-[#57524C]">
                  Select a ticket from the queue to inspect attachments, call customer, place
                  orders, or manage SLA timers.
                </div>
              ) : (
                <div className="divide-y divide-[#E7E3DC]">
                  {/* Header + Customer Context */}
                  <div className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-[#9E1B32] font-bold tabular-nums">
                          {selectedTicket.ticketNumber} ·{' '}
                          {selectedTicket.routedDeskLabel || selectedTicket.category}
                          {selectedTicket.reopenCount > 0
                            ? ` · Reopened ${selectedTicket.reopenCount}x`
                            : ''}
                        </p>
                        <h2 className="font-editorial text-xl text-[#171514] mt-1">
                          {selectedTicket.subject}
                        </h2>
                        <p className="text-xs text-[#57524C] mt-1">
                          Customer:{' '}
                          <strong className="text-[#171514]">{selectedTicket.customerName}</strong>
                          {selectedTicket.customerEmail ? ` · ${selectedTicket.customerEmail}` : ''}
                          {selectedTicket.customerPhone ? (
                            <>
                              {' · '}
                              <a
                                href={`tel:${selectedTicket.customerPhone.replace(/[^\d+]/g, '')}`}
                                className="font-mono font-semibold text-[#9E1B32] hover:underline"
                              >
                                {selectedTicket.customerPhone}
                              </a>
                            </>
                          ) : null}
                        </p>
                        {selectedTicket.deliveryDetails?.addressLine && (
                          <p className="text-xs text-[#57524C] mt-0.5">
                            Delivery: {selectedTicket.deliveryDetails.addressLine},{' '}
                            {selectedTicket.deliveryDetails.city}{' '}
                            {selectedTicket.deliveryDetails.postalCode} · Preferred:{' '}
                            {selectedTicket.deliveryDetails.preferredPayment}
                          </p>
                        )}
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
                            Claim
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

                  {/* MEDICINE / KIRANA ATTACHMENT + CALL CONFIRMATION + SUPPORT ORDER PLACEMENT */}
                  {isSelectedAssistedDesk && (
                    <div className="p-5 bg-[#FAF6F0] space-y-5">
                      {/* 1. Attached Item List / Prescription */}
                      {selectedTicket.attachments && selectedTicket.attachments.length > 0 && (
                        <SupportAttachmentViewer attachments={selectedTicket.attachments} />
                      )}

                      {/* 2. Customer Phone Confirmation Step */}
                      <div className="bg-white border border-[#E7E3DC] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#171514] inline-flex items-center gap-1.5">
                            <PhoneCall className="w-3.5 h-3.5 text-[#9E1B32]" />
                            Step 1 · Call &amp; Confirm with Customer
                          </p>
                          <span
                            className={`text-xs font-semibold ${
                              selectedTicket.callConfirmation?.status === 'confirmed'
                                ? 'text-[#16A34A]'
                                : selectedTicket.callConfirmation?.status === 'cancelled_by_customer'
                                  ? 'text-[#DC2626]'
                                  : 'text-[#D97706]'
                            }`}
                          >
                            {selectedTicket.callConfirmation?.status === 'confirmed'
                              ? `Confirmed by ${selectedTicket.callConfirmation.confirmedByName} (${formatDateTime(selectedTicket.callConfirmation.confirmedAt)})`
                              : selectedTicket.callConfirmation?.status === 'called_no_answer'
                                ? `No Answer (${selectedTicket.callConfirmation.attemptCount} attempt${selectedTicket.callConfirmation.attemptCount > 1 ? 's' : ''})`
                                : selectedTicket.callConfirmation?.status === 'cancelled_by_customer'
                                  ? 'Cancelled by Customer on Call'
                                  : 'Pending Confirmation Call'}
                          </span>
                        </div>

                        <input
                          type="text"
                          value={callNotesDraft}
                          onChange={(e) => setCallNotesDraft(e.target.value)}
                          placeholder="Call notes (e.g., Confirmed 2 strips Dolo 650 + 5kg Atta, customer approved ₹480 COD)..."
                          maxLength={600}
                          className="w-full h-9 px-3 border border-[#D8D1C5] text-xs text-[#171514]"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          {selectedTicket.customerPhone && (
                            <a
                              href={`tel:${selectedTicket.customerPhone.replace(/[^\d+]/g, '')}`}
                              className="px-3 h-8 border border-[#171514] text-[#171514] hover:bg-[#171514] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                              Call {selectedTicket.customerPhone}
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={savingUpdate}
                            onClick={() => void handleCallConfirmationAction('confirmed')}
                            className="px-3.5 h-8 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirm Order with Customer
                          </button>
                          <button
                            type="button"
                            disabled={savingUpdate}
                            onClick={() => void handleCallConfirmationAction('called_no_answer')}
                            className="px-3 h-8 border border-[#D97706] text-[#B45309] hover:bg-[#FFFBEB] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <PhoneOff className="w-3.5 h-3.5" />
                            No Answer
                          </button>
                          <button
                            type="button"
                            disabled={savingUpdate}
                            onClick={() => void handleCallConfirmationAction('cancelled_by_customer')}
                            className="px-3 h-8 border border-[#E7E3DC] text-[#57524C] hover:text-[#DC2626] text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Customer Cancelled
                          </button>
                        </div>
                      </div>

                      {/* 3. Place Order from Support Side OR Manage Placed Order Fulfillment */}
                      {selectedTicket.assistedOrder ? (
                        <div className="bg-white border border-[#BBF7D0] p-4 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] pb-3">
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#16A34A] inline-flex items-center gap-1.5">
                                <PackageCheck className="w-4 h-4" />
                                Support Order Placed · {selectedTicket.assistedOrder.orderNumber}
                              </p>
                              <p className="text-xs text-[#57524C] mt-0.5">
                                Placed by {selectedTicket.assistedOrder.placedByName} ·{' '}
                                {formatDateTime(selectedTicket.assistedOrder.createdAt)} ·{' '}
                                {selectedTicket.assistedOrder.paymentMethod}
                              </p>
                            </div>
                            <span className="font-mono text-base font-bold tabular-nums text-[#171514]">
                              {formatINR(selectedTicket.assistedOrder.totalAmount)}
                            </span>
                          </div>

                          {/* Confirmed Items Table */}
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left">
                              <thead className="text-[10px] uppercase text-[#57524C] border-b border-[#EFECE6]">
                                <tr>
                                  <th className="py-1.5 pr-3">Item</th>
                                  <th className="py-1.5 pr-3">Pack/Brand</th>
                                  <th className="py-1.5 pr-3 text-right">Qty</th>
                                  <th className="py-1.5 pr-3 text-right">Price</th>
                                  <th className="py-1.5 text-right">Total</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#F4F0EA]">
                                {selectedTicket.assistedOrder.items.map((it) => (
                                  <tr key={it.itemId}>
                                    <td className="py-1.5 pr-3 font-medium text-[#171514]">
                                      {it.title}
                                    </td>
                                    <td className="py-1.5 pr-3 text-[#57524C]">{it.brandOrPack}</td>
                                    <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                      {it.quantity}
                                    </td>
                                    <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                      {formatINR(it.unitPrice)}
                                    </td>
                                    <td className="py-1.5 text-right font-mono tabular-nums font-semibold">
                                      {formatINR(it.lineTotal)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Step 3: Proceed Fulfillment Pipeline */}
                          <div className="pt-3 border-t border-[#EFECE6] space-y-2.5">
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#171514] inline-flex items-center gap-1.5">
                              <Truck className="w-3.5 h-3.5 text-[#9E1B32]" />
                              Step 3 · Fulfillment &amp; Delivery Progression
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <select
                                value={fulfillmentStatusDraft}
                                onChange={(e) =>
                                  setFulfillmentStatusDraft(e.target.value as AssistedOrderStatus)
                                }
                                className="h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs font-semibold"
                              >
                                {VALID_ASSISTED_ORDER_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {ASSISTED_STATUS_LABELS[st]}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={trackingDraft}
                                onChange={(e) => setTrackingDraft(e.target.value)}
                                placeholder="Delivery partner / AWB / Rider ref"
                                maxLength={48}
                                className="h-9 px-2.5 border border-[#D8D1C5] text-xs font-mono"
                              />
                              <button
                                type="button"
                                disabled={updatingFulfillment}
                                onClick={() => void handleUpdateFulfillment()}
                                className="h-9 px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {updatingFulfillment ? 'Updating...' : 'Update Fulfillment'}
                              </button>
                            </div>
                            <input
                              type="text"
                              value={fulfillmentNoteDraft}
                              onChange={(e) => setFulfillmentNoteDraft(e.target.value)}
                              placeholder="Optional dispatch note (e.g., Packed by Apollo Pharmacy partner, ETA 35 mins)..."
                              maxLength={400}
                              className="w-full h-9 px-2.5 border border-[#D8D1C5] text-xs"
                            />
                          </div>
                        </div>
                      ) : selectedTicket.callConfirmation?.status === 'confirmed' ? (
                        <form
                          onSubmit={handlePlaceOrderFromSupport}
                          className="bg-white border border-[#9E1B32]/40 p-4 space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] pb-2.5">
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9E1B32]">
                                Step 2 · Place Confirmed Order from Support Side
                              </p>
                              <p className="text-xs text-[#57524C] mt-0.5">
                                Enter the items confirmed on call (or pick from D-Zone catalog) to
                                create the customer&apos;s order and trigger fulfillment.
                              </p>
                            </div>
                          </div>

                          {/* Optional Quick Pick from Live Catalog */}
                          {products.length > 0 && (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <select
                                value={catalogPickId}
                                onChange={(e) => setCatalogPickId(e.target.value)}
                                className="flex-1 h-9 px-2.5 border border-[#D8D1C5] bg-[#FAF9F7] text-xs"
                              >
                                <option value="">+ Quick add from live D-Zone catalog (optional)</option>
                                {products.slice(0, 60).map((p) => (
                                  <option key={p.productId} value={p.productId}>
                                    {p.title} ({p.brand}) — {formatINR(p.price)}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!catalogPickId}
                                onClick={handleAddCatalogProductLine}
                                className="px-3 h-9 border border-[#171514] text-xs font-semibold text-[#171514] hover:bg-[#171514] hover:text-white cursor-pointer disabled:opacity-40 whitespace-nowrap"
                              >
                                Add Catalog Item
                              </button>
                            </div>
                          )}

                          {/* Confirmed Line Items */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57524C]">
                                Confirmed Items ({orderLines.length})
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setOrderLines((prev) => [
                                    ...prev,
                                    {
                                      key: `line-${Date.now()}-${prev.length}`,
                                      title: '',
                                      brandOrPack: 'Standard',
                                      quantity: 1,
                                      unitPrice: 0,
                                    },
                                  ])
                                }
                                className="text-xs font-semibold text-[#9E1B32] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add Line Item
                              </button>
                            </div>

                            {orderLines.map((line, idx) => (
                              <div
                                key={line.key}
                                className="grid grid-cols-12 gap-2 items-center"
                              >
                                <input
                                  type="text"
                                  required
                                  placeholder="Medicine / Kirana item name"
                                  value={line.title}
                                  onChange={(e) =>
                                    setOrderLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx ? { ...l, title: e.target.value } : l
                                      )
                                    )
                                  }
                                  className="col-span-12 sm:col-span-5 h-9 px-2.5 border border-[#D8D1C5] text-xs"
                                />
                                <input
                                  type="text"
                                  placeholder="Pack / Dose"
                                  value={line.brandOrPack}
                                  onChange={(e) =>
                                    setOrderLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx ? { ...l, brandOrPack: e.target.value } : l
                                      )
                                    )
                                  }
                                  className="col-span-5 sm:col-span-3 h-9 px-2.5 border border-[#D8D1C5] text-xs"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  required
                                  aria-label="Quantity"
                                  value={line.quantity}
                                  onChange={(e) =>
                                    setOrderLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx
                                          ? { ...l, quantity: Math.max(1, Number(e.target.value) || 1) }
                                          : l
                                      )
                                    )
                                  }
                                  className="col-span-3 sm:col-span-1 h-9 px-2 border border-[#D8D1C5] text-xs font-mono tabular-nums"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  step="0.01"
                                  required
                                  placeholder="₹ Price"
                                  aria-label="Unit price"
                                  value={line.unitPrice || ''}
                                  onChange={(e) =>
                                    setOrderLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx
                                          ? { ...l, unitPrice: Math.max(0, Number(e.target.value) || 0) }
                                          : l
                                      )
                                    )
                                  }
                                  className="col-span-3 sm:col-span-2 h-9 px-2 border border-[#D8D1C5] text-xs font-mono tabular-nums"
                                />
                                <button
                                  type="button"
                                  disabled={orderLines.length === 1}
                                  onClick={() =>
                                    setOrderLines((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="col-span-1 h-9 flex items-center justify-center text-[#78716A] hover:text-[#DC2626] disabled:opacity-30 cursor-pointer"
                                  aria-label="Remove line"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>

                          {/* Confirmed Delivery & Billing Summary */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                            <input
                              type="text"
                              required
                              value={orderAddress}
                              onChange={(e) => setOrderAddress(e.target.value)}
                              placeholder="Delivery address *"
                              className="sm:col-span-2 h-9 px-2.5 border border-[#D8D1C5] text-xs"
                            />
                            <input
                              type="text"
                              required
                              value={orderCity}
                              onChange={(e) => setOrderCity(e.target.value)}
                              placeholder="City *"
                              className="h-9 px-2.5 border border-[#D8D1C5] text-xs"
                            />
                            <input
                              type="text"
                              value={orderPin}
                              onChange={(e) => setOrderPin(e.target.value)}
                              placeholder="PIN Code"
                              className="h-9 px-2.5 border border-[#D8D1C5] text-xs font-mono"
                            />
                            <input
                              type="tel"
                              value={orderPhone}
                              onChange={(e) => setOrderPhone(e.target.value)}
                              placeholder="Customer phone"
                              className="h-9 px-2.5 border border-[#D8D1C5] text-xs"
                            />
                            <select
                              value={orderPayment}
                              onChange={(e) => setOrderPayment(e.target.value as PaymentMethod)}
                              className="h-9 px-2.5 border border-[#D8D1C5] bg-white text-xs"
                            >
                              <option value="COD">COD</option>
                              <option value="UPI">UPI</option>
                              <option value="CARD">CARD</option>
                            </select>
                            <input
                              type="number"
                              min={0}
                              value={orderDeliveryFee}
                              onChange={(e) => setOrderDeliveryFee(e.target.value)}
                              placeholder="Delivery fee (₹)"
                              className="h-9 px-2.5 border border-[#D8D1C5] text-xs font-mono"
                            />
                            <input
                              type="text"
                              value={orderNotes}
                              onChange={(e) => setOrderNotes(e.target.value)}
                              placeholder="Fulfillment note for store/pharmacy partner..."
                              className="sm:col-span-2 h-9 px-2.5 border border-[#D8D1C5] text-xs"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFECE6]">
                            <div className="text-xs font-mono tabular-nums text-[#171514]">
                              Subtotal {formatINR(orderSubtotal)} + Delivery{' '}
                              {formatINR(Math.max(0, Number(orderDeliveryFee) || 0))} ={' '}
                              <strong className="text-sm text-[#9E1B32]">
                                {formatINR(orderGrandTotal)}
                              </strong>
                            </div>
                            <button
                              type="submit"
                              disabled={placingOrder}
                              className="px-5 min-h-[38px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold uppercase tracking-[0.1em] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <PackageCheck className="w-4 h-4" />
                              {placingOrder ? 'Placing Order...' : 'Place Order & Send to Fulfillment'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="p-3.5 bg-white border border-dashed border-[#D8D1C5] text-xs text-[#57524C] inline-flex items-center gap-2 w-full">
                          <Paperclip className="w-4 h-4 text-[#9E1B32] shrink-0" />
                          <span>
                            Complete <strong>Step 1 (Call &amp; Confirm with Customer)</strong>{' '}
                            above to unlock placing the confirmed order from the support desk.
                          </span>
                        </div>
                      )}
                    </div>
                  )}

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
                            placeholder="Order delivered / Refund initiated..."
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
