import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Headphones,
  MessageSquare,
  PackageCheck,
  Paperclip,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatINR } from '../lib/format';
import {
  createSupportTicket,
  fetchSupportTickets,
  postSupportTicketMessage,
  updateSupportTicket,
} from '../lib/supportClient';
import { SupportAttachmentViewer } from './SupportAttachmentViewer';
import {
  evaluateTicketSla,
  formatSlaDuration,
  SUPPORT_SLA_POLICIES,
  VALID_SUPPORT_CATEGORIES,
  VALID_SUPPORT_PRIORITIES,
  type Order,
  type ServiceBooking,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
  type UserProfile,
} from '../types';

interface CustomerSupportViewProps {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  orders: Order[];
  serviceBookings: ServiceBooking[];
  onOpenAuth: () => void;
  onOpenAttachmentOrder: (desk: 'medicines' | 'kirana') => void;
  onNotify: (message: string) => void;
}

const STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  waiting_customer: 'Awaiting Your Reply',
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

export function CustomerSupportView({
  firebaseUser,
  userProfile,
  orders,
  serviceBookings,
  onOpenAuth,
  onOpenAttachmentOrder,
  onNotify,
}: CustomerSupportViewProps) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'resolved'>('all');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Create form state
  const [category, setCategory] = useState<SupportTicketCategory>('Order Issue');
  const [priority, setPriority] = useState<SupportTicketPriority>('medium');
  const [referenceValue, setReferenceValue] = useState<string>('none');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reply, reopen, rating state
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [reopenNote, setReopenNote] = useState('');
  const [showReopenBox, setShowReopenBox] = useState(false);
  const [ratingDraft, setRatingDraft] = useState<number>(5);
  const [feedbackDraft, setFeedbackDraft] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  useEffect(() => {
    if (userProfile?.phone && !phone) {
      setPhone(userProfile.phone);
    }
  }, [userProfile?.phone, phone]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const loadTickets = useCallback(async () => {
    if (!firebaseUser) {
      setTickets([]);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchSupportTickets('mine');
      setTickets(data.tickets);
      setSelectedTicketId((prev) => {
        if (prev && data.tickets.some((t) => t.ticketId === prev)) return prev;
        return data.tickets[0]?.ticketId || null;
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, onNotify]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      const isDone = t.status === 'resolved' || t.status === 'closed';
      if (filterMode === 'active') return !isDone;
      if (filterMode === 'resolved') return isDone;
      return true;
    });
  }, [tickets, filterMode]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.ticketId === selectedTicketId) || null,
    [tickets, selectedTicketId]
  );

  const selectedSla = useMemo(
    () => (selectedTicket ? evaluateTicketSla(selectedTicket, nowMs) : null),
    [selectedTicket, nowMs]
  );

  const activeCount = useMemo(
    () => tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length,
    [tickets]
  );

  const handleRaiseTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    try {
      let referenceType: 'none' | 'order' | 'service_booking' = 'none';
      let referenceId = '';
      let referenceLabel = '';

      if (referenceValue.startsWith('order:')) {
        const orderId = referenceValue.slice('order:'.length);
        const ord = orders.find((o) => o.orderId === orderId);
        if (ord) {
          referenceType = 'order';
          referenceId = ord.orderId;
          referenceLabel = `${ord.orderNumber} · ${ord.productTitle}`;
        }
      } else if (referenceValue.startsWith('booking:')) {
        const bookingId = referenceValue.slice('booking:'.length);
        const bkg = serviceBookings.find((b) => b.bookingId === bookingId);
        if (bkg) {
          referenceType = 'service_booking';
          referenceId = bkg.bookingId;
          referenceLabel = `${bkg.bookingNumber} · ${bkg.serviceTitle}`;
        }
      }

      const created = await createSupportTicket({
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
        customerPhone: phone.trim(),
        referenceType,
        referenceId,
        referenceLabel,
      });

      setTickets((prev) => [created, ...prev]);
      setSelectedTicketId(created.ticketId);
      setShowCreateForm(false);
      setSubject('');
      setDescription('');
      setReferenceValue('none');
      onNotify(`Support ticket ${created.ticketNumber} raised. Our desk is on it.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to raise support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    setSendingReply(true);
    try {
      const updated = await postSupportTicketMessage(selectedTicket.ticketId, replyBody.trim(), false);
      setTickets((prev) => prev.map((t) => (t.ticketId === updated.ticketId ? updated : t)));
      setReplyBody('');
      onNotify('Reply sent to D-Zone Customer Support.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleReopenTicket = async () => {
    if (!selectedTicket) return;
    setSavingAction(true);
    try {
      const updated = await updateSupportTicket(selectedTicket.ticketId, {
        customerReopen: true,
        reopenNote: reopenNote.trim() || 'Issue still requires attention.',
      });
      setTickets((prev) => prev.map((t) => (t.ticketId === updated.ticketId ? updated : t)));
      setShowReopenBox(false);
      setReopenNote('');
      onNotify(`Ticket ${updated.ticketNumber} reopened.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to reopen ticket.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleSubmitRating = async () => {
    if (!selectedTicket) return;
    setSavingAction(true);
    try {
      const updated = await updateSupportTicket(selectedTicket.ticketId, {
        customerRating: ratingDraft,
        customerFeedback: feedbackDraft.trim(),
      });
      setTickets((prev) => prev.map((t) => (t.ticketId === updated.ticketId ? updated : t)));
      setFeedbackDraft('');
      onNotify('Thank you for rating your support experience.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save rating.');
    } finally {
      setSavingAction(false);
    }
  };

  if (!firebaseUser) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-[#E7E3DC] p-8 sm:p-10 text-center">
          <Headphones className="w-9 h-9 text-[#9E1B32] mx-auto mb-3" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E1B32]">
            D-Zone Help Desk
          </p>
          <h1 className="font-editorial text-3xl text-[#171514] mt-1">
            Customer Support &amp; Ticket Tracking
          </h1>
          <p className="text-sm text-[#57524C] mt-3 max-w-md mx-auto">
            Sign in with your account to raise a support ticket for orders, refunds, deliveries, or
            home services and track guaranteed SLA response times live.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-6 px-6 min-h-[44px] bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
          >
            Sign In to Open Support
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E7E3DC] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E1B32]">
            D-Zone Customer Care · Live SLA Tracking
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl text-[#171514] mt-1">
            Customer Support Center
          </h1>
          <p className="text-xs sm:text-sm text-[#57524C] mt-1">
            Raise a ticket for orders, refunds, deliveries, or home services and message our
            support specialists directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadTickets()}
            disabled={loading}
            className="px-3.5 min-h-[40px] border border-[#D8D1C5] bg-white hover:bg-[#F5F2EC] text-[#171514] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onOpenAttachmentOrder('medicines')}
            className="px-3.5 min-h-[40px] border border-[#171514] bg-white hover:bg-[#171514] hover:text-white text-[#171514] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Paperclip className="w-3.5 h-3.5" />
            Upload Medicine / Kirana List
          </button>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="px-4 min-h-[40px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {showCreateForm ? 'Close Form' : 'Raise Ticket'}
          </button>
        </div>
      </div>

      {/* SLA Guarantee Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E7E3DC] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#E7E3DC]">
        {VALID_SUPPORT_PRIORITIES.map((p) => {
          const policy = SUPPORT_SLA_POLICIES[p];
          return (
            <div key={p} className="px-4 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57524C]">
                {policy.label} Priority SLA
              </p>
              <p className="text-xs sm:text-sm font-mono tabular-nums font-semibold text-[#171514] mt-1">
                Reply {formatSlaDuration(policy.firstResponseMins * 60_000)} · Resolve{' '}
                {formatSlaDuration(policy.resolutionMins * 60_000)}
              </p>
            </div>
          );
        })}
      </div>

      {/* Raise Ticket Form */}
      {showCreateForm && (
        <section className="bg-white border border-[#E7E3DC] p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3 mb-4">
            <div>
              <h2 className="font-editorial text-xl text-[#171514]">Raise a New Support Ticket</h2>
              <p className="text-xs text-[#57524C] mt-0.5">
                Link an order or service booking if relevant so our support team can resolve faster.
              </p>
            </div>
          </div>

          <form onSubmit={handleRaiseTicket} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1.5">
                Issue Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="w-full h-10 px-3 border border-[#D8D1C5] bg-white text-sm text-[#171514] focus:outline-none focus:border-[#9E1B32]"
              >
                {VALID_SUPPORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1.5">
                Priority Level
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                className="w-full h-10 px-3 border border-[#D8D1C5] bg-white text-sm text-[#171514] focus:outline-none focus:border-[#9E1B32]"
              >
                <option value="urgent">Urgent — Reply 15m · Resolve 2h</option>
                <option value="high">High — Reply 1h · Resolve 6h</option>
                <option value="medium">Medium — Reply 4h · Resolve 24h</option>
                <option value="low">Low — Reply 8h · Resolve 48h</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1.5">
                Related Order or Service Booking (Optional)
              </label>
              <select
                value={referenceValue}
                onChange={(e) => setReferenceValue(e.target.value)}
                className="w-full h-10 px-3 border border-[#D8D1C5] bg-white text-sm text-[#171514] focus:outline-none focus:border-[#9E1B32]"
              >
                <option value="none">No linked order / general query</option>
                {orders.map((ord) => (
                  <option key={ord.orderId} value={`order:${ord.orderId}`}>
                    Order {ord.orderNumber} — {ord.productTitle} ({ord.status})
                  </option>
                ))}
                {serviceBookings.map((bkg) => (
                  <option key={bkg.bookingId} value={`booking:${bkg.bookingId}`}>
                    Service {bkg.bookingNumber} — {bkg.serviceTitle} ({bkg.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1.5">
                Contact Phone (Optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                maxLength={24}
                className="w-full h-10 px-3 border border-[#D8D1C5] bg-white text-sm text-[#171514] focus:outline-none focus:border-[#9E1B32]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1.5">
                Subject
              </label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of the issue (e.g., Delayed delivery for order DZ-...)"
                className="w-full h-10 px-3 border border-[#D8D1C5] bg-white text-sm text-[#171514] focus:outline-none focus:border-[#9E1B32]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C] mb-1.5">
                Issue Details
              </label>
              <textarea
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Share what happened, item/service details, and what resolution you prefer (refund, replacement, reschedule)..."
                className="w-full p-3 border border-[#D8D1C5] bg-white text-sm text-[#171514] focus:outline-none focus:border-[#9E1B32]"
              />
            </div>

            <div className="md:col-span-2 flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-4 min-h-[40px] border border-[#D8D1C5] text-xs font-semibold text-[#57524C] hover:text-[#171514] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 min-h-[40px] bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting Ticket...' : 'Submit Support Ticket'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Ticket List */}
        <section className="lg:col-span-5 bg-white border border-[#E7E3DC]">
          <div className="px-4 py-3 border-b border-[#E7E3DC] flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#171514] tabular-nums">
              My Tickets ({tickets.length}) · Active {activeCount}
            </p>
            <div className="inline-flex border border-[#D8D1C5] text-[11px]">
              {(['all', 'active', 'resolved'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilterMode(mode)}
                  className={`px-2.5 py-1 capitalize font-medium cursor-pointer transition-colors ${
                    filterMode === mode
                      ? 'bg-[#171514] text-white'
                      : 'bg-white text-[#57524C] hover:text-[#171514]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {loading && tickets.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#57524C]">Loading your support tickets...</div>
          ) : filteredTickets.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare className="w-7 h-7 text-[#8C847A] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#171514]">No support tickets yet</p>
              <p className="text-xs text-[#57524C] mt-1">
                Need help with an order, refund, or home service? Raise a ticket and track live SLA updates.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="mt-4 px-4 min-h-[38px] bg-[#9E1B32] text-white text-xs font-semibold cursor-pointer"
              >
                Raise Your First Ticket
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE6] max-h-[640px] overflow-y-auto">
              {filteredTickets.map((t) => {
                const sla = evaluateTicketSla(t, nowMs);
                const selected = t.ticketId === selectedTicketId;
                return (
                  <button
                    key={t.ticketId}
                    type="button"
                    onClick={() => {
                      setSelectedTicketId(t.ticketId);
                      setShowReopenBox(false);
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      selected ? 'bg-[#FAF6F0]' : 'bg-white hover:bg-[#FAF9F7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#9E1B32] tabular-nums">
                        {t.ticketNumber}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          t.status === 'resolved' || t.status === 'closed'
                            ? 'text-[#16A34A]'
                            : t.status === 'escalated'
                              ? 'text-[#DC2626]'
                              : t.status === 'waiting_customer'
                                ? 'text-[#D97706]'
                                : 'text-[#171514]'
                        }`}
                      >
                        {STATUS_LABELS[t.status]}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#171514] mt-1 line-clamp-1">
                      {t.subject}
                    </p>
                    <p className="text-[11px] text-[#57524C] mt-1">
                      {t.category} · Priority {t.priority.toUpperCase()}
                      {t.referenceLabel ? ` · ${t.referenceLabel}` : ''}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-2 text-[11px] font-mono tabular-nums">
                      <span className="text-[#78716A]">{formatDateTime(t.updatedAt)}</span>
                      <span
                        className={
                          sla.state === 'breached'
                            ? 'text-[#DC2626] font-semibold'
                            : sla.state === 'at_risk'
                              ? 'text-[#D97706] font-semibold'
                              : sla.state === 'met'
                                ? 'text-[#16A34A] font-semibold'
                                : 'text-[#57524C]'
                        }
                      >
                        {sla.state === 'met'
                          ? 'SLA Met'
                          : sla.state === 'breached'
                            ? `Delayed ${formatSlaDuration(sla.overdueMs)}`
                            : `${sla.activeTargetLabel}: ${formatSlaDuration(sla.activeRemainingMs)} left`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Ticket Detail & Conversation */}
        <section className="lg:col-span-7 bg-white border border-[#E7E3DC]">
          {!selectedTicket || !selectedSla ? (
            <div className="p-10 text-center text-sm text-[#57524C]">
              Select a support ticket on the left or raise a new ticket to start.
            </div>
          ) : (
            <div>
              {/* Detail Header */}
              <div className="px-5 py-4 border-b border-[#E7E3DC]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#57524C]">
                    <span className="font-semibold text-[#9E1B32]">{selectedTicket.ticketNumber}</span>
                    <span>·</span>
                    <span>{selectedTicket.category}</span>
                    <span>·</span>
                    <span className="uppercase font-semibold text-[#171514]">
                      {selectedTicket.priority}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      selectedTicket.status === 'resolved' || selectedTicket.status === 'closed'
                        ? 'text-[#16A34A]'
                        : selectedTicket.status === 'escalated'
                          ? 'text-[#DC2626]'
                          : 'text-[#171514]'
                    }`}
                  >
                    Status: {STATUS_LABELS[selectedTicket.status]}
                  </span>
                </div>

                <h2 className="font-editorial text-xl text-[#171514] mt-1.5">
                  {selectedTicket.subject}
                </h2>
                <p className="text-xs text-[#57524C] mt-1">
                  Raised {formatDateTime(selectedTicket.createdAt)}
                  {selectedTicket.assignedToName
                    ? ` · Assigned to ${selectedTicket.assignedToName}`
                    : ' · Queued for specialist assignment'}
                  {selectedTicket.referenceLabel ? ` · Ref: ${selectedTicket.referenceLabel}` : ''}
                </p>

                {/* SLA Commitment Strip */}
                <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#EFECE6] text-xs">
                  <div className="flex items-start gap-2">
                    {selectedSla.firstResponseBreached ? (
                      <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    ) : selectedTicket.firstRespondedAt ? (
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-4 h-4 text-[#57524C] shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-semibold text-[#171514]">First Response SLA</p>
                      <p className="font-mono tabular-nums text-[11px] text-[#57524C]">
                        Due {formatDateTime(selectedTicket.firstResponseDueAt)}
                      </p>
                      <p
                        className={`text-[11px] font-medium ${
                          selectedSla.firstResponseBreached
                            ? 'text-[#DC2626]'
                            : selectedTicket.firstRespondedAt
                              ? 'text-[#16A34A]'
                              : 'text-[#57524C]'
                        }`}
                      >
                        {selectedTicket.firstRespondedAt
                          ? `Responded ${formatDateTime(selectedTicket.firstRespondedAt)}`
                          : selectedSla.firstResponseBreached
                            ? `Overdue by ${formatSlaDuration(selectedSla.firstResponseRemainingMs)}`
                            : `${formatSlaDuration(selectedSla.firstResponseRemainingMs)} remaining`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2">
                    {selectedSla.resolutionBreached ? (
                      <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    ) : selectedTicket.resolvedAt ? (
                      <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-4 h-4 text-[#57524C] shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-semibold text-[#171514]">Resolution SLA</p>
                      <p className="font-mono tabular-nums text-[11px] text-[#57524C]">
                        Due {formatDateTime(selectedTicket.resolutionDueAt)}
                      </p>
                      <p
                        className={`text-[11px] font-medium ${
                          selectedSla.resolutionBreached
                            ? 'text-[#DC2626]'
                            : selectedTicket.resolvedAt
                              ? 'text-[#16A34A]'
                              : 'text-[#57524C]'
                        }`}
                      >
                        {selectedTicket.resolvedAt
                          ? `Resolved ${formatDateTime(selectedTicket.resolvedAt)}`
                          : selectedSla.resolutionBreached
                            ? `Overdue by ${formatSlaDuration(selectedSla.resolutionRemainingMs)}`
                            : `${formatSlaDuration(selectedSla.resolutionRemainingMs)} remaining`}
                      </p>
                    </div>
                  </div>
                </div>

                {selectedTicket.resolutionSummary && (
                  <div className="mt-3 p-3 bg-[#F4FBF6] border border-[#BBF7D0] text-xs text-[#14532D]">
                    <span className="font-semibold">Resolution Summary: </span>
                    {selectedTicket.resolutionSummary}
                  </div>
                )}

                {selectedTicket.attachments && selectedTicket.attachments.length > 0 && (
                  <div className="mt-4 pt-3.5 border-t border-[#EFECE6]">
                    <SupportAttachmentViewer attachments={selectedTicket.attachments} compact />
                  </div>
                )}

                {selectedTicket.callConfirmation &&
                  selectedTicket.callConfirmation.status !== 'not_required' && (
                    <div className="mt-3 p-3 bg-[#FAF6F0] border border-[#E7E3DC] flex items-start gap-2 text-xs">
                      <PhoneCall className="w-4 h-4 text-[#9E1B32] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#171514]">
                          {selectedTicket.routedDeskLabel || 'Specialist Desk'} ·{' '}
                          {selectedTicket.callConfirmation.status === 'confirmed'
                            ? 'Phone Confirmation Complete'
                            : selectedTicket.callConfirmation.status === 'called_no_answer'
                              ? 'Callback Needed (Missed Call)'
                              : selectedTicket.callConfirmation.status === 'cancelled_by_customer'
                                ? 'Cancelled on Call'
                                : 'Awaiting Confirmation Call from Specialist'}
                        </p>
                        {selectedTicket.callConfirmation.callNotes && (
                          <p className="text-[#57524C] mt-0.5">
                            {selectedTicket.callConfirmation.callNotes}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                {selectedTicket.assistedOrder && (
                  <div className="mt-3 p-3.5 bg-[#F4FBF6] border border-[#BBF7D0] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#14532D] inline-flex items-center gap-1.5">
                        <PackageCheck className="w-4 h-4" />
                        Order Placed: {selectedTicket.assistedOrder.orderNumber} (
                        {selectedTicket.assistedOrder.status.replace(/_/g, ' ').toUpperCase()})
                      </p>
                      <span className="font-mono font-bold tabular-nums text-[#171514]">
                        {formatINR(selectedTicket.assistedOrder.totalAmount)} ·{' '}
                        {selectedTicket.assistedOrder.paymentMethod}
                      </span>
                    </div>
                    <ul className="space-y-0.5 text-[#14532D]/90">
                      {selectedTicket.assistedOrder.items.map((it) => (
                        <li key={it.itemId} className="flex justify-between gap-2">
                          <span>
                            {it.title} ({it.brandOrPack}) × {it.quantity}
                          </span>
                          <span className="font-mono tabular-nums">{formatINR(it.lineTotal)}</span>
                        </li>
                      ))}
                    </ul>
                    {selectedTicket.assistedOrder.trackingCode && (
                      <p className="font-mono text-[11px] text-[#14532D]">
                        Delivery / Tracking Ref: {selectedTicket.assistedOrder.trackingCode}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Messages Thread */}
              <div className="px-5 py-4 space-y-3 max-h-[380px] overflow-y-auto bg-[#FAF9F7]">
                {selectedTicket.messages.map((msg) => {
                  const isStaffMsg = msg.senderRole === 'employee' || msg.senderRole === 'admin';
                  return (
                    <div
                      key={msg.messageId}
                      className={`p-3.5 border ${
                        isStaffMsg
                          ? 'bg-white border-[#D8D1C5] mr-6'
                          : 'bg-[#171514] text-white border-[#171514] ml-6'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold">
                          {msg.senderName}{' '}
                          <span className={isStaffMsg ? 'text-[#9E1B32]' : 'text-[#E8D5B0]'}>
                            · {isStaffMsg ? 'D-Zone Support' : 'You'}
                          </span>
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            isStaffMsg ? 'text-[#78716A]' : 'text-white/65'
                          }`}
                        >
                          {formatDateTime(msg.createdAt)}
                        </span>
                      </div>
                      <p
                        className={`text-xs sm:text-sm mt-1.5 whitespace-pre-wrap ${
                          isStaffMsg ? 'text-[#171514]' : 'text-white/95'
                        }`}
                      >
                        {msg.body}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Reply / Reopen / Satisfaction Area */}
              <div className="px-5 py-4 border-t border-[#E7E3DC] bg-white space-y-4">
                {selectedTicket.status !== 'resolved' && selectedTicket.status !== 'closed' ? (
                  <form onSubmit={handleSendReply} className="space-y-2.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C]">
                      Add Reply to Support Team
                    </label>
                    <textarea
                      rows={3}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Write a follow-up message or share requested details..."
                      maxLength={2000}
                      className="w-full p-3 border border-[#D8D1C5] text-sm text-[#171514] focus:outline-none focus:border-[#9E1B32]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={sendingReply || replyBody.trim().length < 2}
                        className="px-4 min-h-[38px] bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {sendingReply ? 'Sending...' : 'Send Reply'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4">
                    {/* Customer Satisfaction Rating */}
                    {selectedTicket.customerRating ? (
                      <div className="p-3.5 border border-[#E7E3DC] bg-[#FAF9F7] flex items-center justify-between gap-3">
                        <div className="text-xs text-[#171514]">
                          <p className="font-semibold">
                            Your Rating: {selectedTicket.customerRating}/5 Stars
                          </p>
                          {selectedTicket.customerFeedback && (
                            <p className="text-[#57524C] mt-0.5">{selectedTicket.customerFeedback}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 text-[#D97706]">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-4 h-4 ${
                                n <= (selectedTicket.customerRating || 0) ? 'fill-current' : 'opacity-25'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 border border-[#E7E3DC] bg-[#FAF9F7] space-y-2.5">
                        <p className="text-xs font-semibold text-[#171514]">
                          How satisfied are you with this resolution?
                        </p>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setRatingDraft(n)}
                              className={`p-1.5 border cursor-pointer ${
                                n <= ratingDraft
                                  ? 'border-[#D97706] text-[#D97706] bg-white'
                                  : 'border-[#E7E3DC] text-[#8C847A] bg-white'
                              }`}
                              aria-label={`Rate ${n} stars`}
                            >
                              <Star className={`w-4 h-4 ${n <= ratingDraft ? 'fill-current' : ''}`} />
                            </button>
                          ))}
                          <span className="text-xs font-mono tabular-nums text-[#57524C] ml-1">
                            {ratingDraft}/5
                          </span>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={feedbackDraft}
                            onChange={(e) => setFeedbackDraft(e.target.value)}
                            placeholder="Optional feedback on support quality..."
                            maxLength={500}
                            className="flex-1 h-9 px-3 border border-[#D8D1C5] bg-white text-xs text-[#171514]"
                          />
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => void handleSubmitRating()}
                            className="px-4 h-9 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Submit Rating
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Reopen Option */}
                    {!showReopenBox ? (
                      <div className="flex items-center justify-between text-xs text-[#57524C]">
                        <span>Still need help with this ticket?</span>
                        <button
                          type="button"
                          onClick={() => setShowReopenBox(true)}
                          className="inline-flex items-center gap-1.5 text-[#9E1B32] font-semibold hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reopen Ticket
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2 border-t border-[#EFECE6] pt-3">
                        <input
                          type="text"
                          value={reopenNote}
                          onChange={(e) => setReopenNote(e.target.value)}
                          placeholder="Tell us what still needs to be resolved..."
                          maxLength={400}
                          className="w-full h-9 px-3 border border-[#D8D1C5] text-xs text-[#171514]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowReopenBox(false)}
                            className="px-3 h-8 border border-[#D8D1C5] text-xs text-[#57524C] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => void handleReopenTicket()}
                            className="px-3.5 h-8 bg-[#9E1B32] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Confirm Reopen
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
