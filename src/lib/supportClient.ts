import { auth } from './firebase';
import type {
  SupportSlaSummary,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../types';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to access Customer Support.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export interface FetchSupportTicketsResponse {
  tickets: SupportTicket[];
  slaSummary: SupportSlaSummary;
  staffRoster: Array<{ email: string; name: string; department: string }>;
}

export async function fetchSupportTickets(
  scope: 'mine' | 'all' = 'mine'
): Promise<FetchSupportTicketsResponse> {
  const headers = await getBearerHeaders();
  const resp = await fetch(`/api/support/tickets?scope=${encodeURIComponent(scope)}`, {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<FetchSupportTicketsResponse> & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Unable to load support tickets.');
  }
  return {
    tickets: Array.isArray(data.tickets) ? data.tickets : [],
    slaSummary: data.slaSummary || {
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
    },
    staffRoster: Array.isArray(data.staffRoster) ? data.staffRoster : [],
  };
}

export interface CreateSupportTicketInput {
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  subject: string;
  description: string;
  referenceType?: 'none' | 'order' | 'service_booking';
  referenceId?: string;
  referenceLabel?: string;
  customerPhone?: string;
  // Staff-only fields when raising on behalf of a customer
  onBehalfOfCustomer?: boolean;
  customerName?: string;
  customerEmail?: string;
}

export async function createSupportTicket(
  input: CreateSupportTicketInput
): Promise<SupportTicket> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/support/tickets', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ticket?: SupportTicket;
    error?: string;
  };
  if (!resp.ok || !data.ticket) {
    throw new Error(data.error || 'Unable to raise support ticket.');
  }
  return data.ticket;
}

export async function postSupportTicketMessage(
  ticketId: string,
  body: string,
  isInternal = false
): Promise<SupportTicket> {
  const headers = await getBearerHeaders();
  const resp = await fetch(`/api/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body, isInternal }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ticket?: SupportTicket;
    error?: string;
  };
  if (!resp.ok || !data.ticket) {
    throw new Error(data.error || 'Unable to post message.');
  }
  return data.ticket;
}

export interface UpdateSupportTicketInput {
  status?: SupportTicketStatus;
  priority?: SupportTicketPriority;
  assignedToEmail?: string;
  assignedToName?: string;
  resolutionSummary?: string;
  slaBreachReason?: string;
  escalationReason?: string;
  // Customer actions on resolved tickets
  customerReopen?: boolean;
  reopenNote?: string;
  customerRating?: number;
  customerFeedback?: string;
}

export async function updateSupportTicket(
  ticketId: string,
  updates: UpdateSupportTicketInput
): Promise<SupportTicket> {
  const headers = await getBearerHeaders();
  const resp = await fetch(`/api/support/tickets/${encodeURIComponent(ticketId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(updates),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ticket?: SupportTicket;
    error?: string;
  };
  if (!resp.ok || !data.ticket) {
    throw new Error(data.error || 'Unable to update support ticket.');
  }
  return data.ticket;
}
