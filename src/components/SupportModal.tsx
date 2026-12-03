import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  SupportTicket,
  SupportTicketCategory,
} from '../types/studio';

interface SupportModalProps {
  open: boolean;
  onClose: () => void;
  authUser: AuthUser | null;
  authToken: string | null;
}

const CATEGORIES: { id: SupportTicketCategory; label: string }[] = [
  { id: 'bug', label: 'Bug / Technical issue' },
  { id: 'account', label: 'Account & Access' },
  { id: 'feature', label: 'Feature request' },
  { id: 'billing', label: 'Billing & Limits' },
  { id: 'other', label: 'General question' },
];

export const SupportModal: React.FC<SupportModalProps> = ({
  open,
  onClose,
  authUser,
  authToken,
}) => {
  const [tab, setTab] = useState<'new' | 'tickets'>('new');
  const [name, setName] = useState(authUser?.name ?? '');
  const [email, setEmail] = useState(authUser?.email ?? '');
  const [category, setCategory] = useState<SupportTicketCategory>('bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdTicketId, setCreatedTicketId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Ticket status / history
  const [lookupId, setLookupId] = useState('');
  const [lookupEmail, setLookupEmail] = useState(authUser?.email ?? '');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    if (authUser) {
      setName(authUser.name);
      setEmail(authUser.email);
      setLookupEmail(authUser.email);
    }
  }, [authUser]);

  const loadSignedInTickets = useCallback(async () => {
    if (!authToken) return;
    setLoadingTickets(true);
    setLookupError(null);
    try {
      const res = await fetch('/api/support/tickets', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { tickets?: SupportTicket[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load tickets.');
      const list = data.tickets ?? [];
      setTickets(list);
      if (list.length > 0) {
        setSelectedTicketId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0].id));
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Failed to load tickets.');
    } finally {
      setLoadingTickets(false);
    }
  }, [authToken]);

  useEffect(() => {
    if (open && tab === 'tickets' && authToken) {
      void loadSignedInTickets();
    }
  }, [open, tab, authToken, loadSignedInTickets]);

  if (!open) return null;

  const selectedTicket =
    tickets.find((t) => t.id === selectedTicketId) ?? tickets[0] ?? null;

  const handleCopy = (val: string) => {
    try {
      void navigator.clipboard?.writeText(val);
      setCopiedId(val);
      window.setTimeout(() => setCopiedId((curr) => (curr === val ? null : curr)), 1600);
    } catch {
      // Ignore clipboard permissions
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          name: authUser ? authUser.name : name.trim(),
          email: authUser ? authUser.email : email.trim(),
          category,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = (await res.json()) as { ticket?: SupportTicket; error?: string };
      if (!res.ok || !data.ticket) {
        throw new Error(data.error || 'Could not submit support ticket.');
      }
      setCreatedTicketId(data.ticket.id);
      setLookupId(data.ticket.id);
      setLookupEmail(data.ticket.email);
      setTickets((prev) => [data.ticket!, ...prev.filter((t) => t.id !== data.ticket!.id)]);
      setSelectedTicketId(data.ticket.id);
      setSubject('');
      setMessage('');
      setTab('tickets');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingTickets) return;
    setLoadingTickets(true);
    setLookupError(null);
    try {
      const qs = new URLSearchParams({
        ticketId: lookupId.trim(),
        email: lookupEmail.trim(),
      });
      const res = await fetch(`/api/support/tickets?${qs.toString()}`);
      const data = (await res.json()) as { tickets?: SupportTicket[]; error?: string };
      if (!res.ok || !data.tickets) {
        throw new Error(data.error || 'Ticket not found.');
      }
      setTickets(data.tickets);
      setSelectedTicketId(data.tickets[0]?.id ?? null);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Ticket not found.');
    } finally {
      setLoadingTickets(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    setLookupError(null);
    try {
      const res = await fetch(
        `/api/support/tickets/${encodeURIComponent(selectedTicket.id)}/reply`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            message: replyText.trim(),
            ...(authToken ? {} : { email: selectedTicket.email }),
          }),
        }
      );
      const data = (await res.json()) as { ticket?: SupportTicket; error?: string };
      if (!res.ok || !data.ticket) {
        throw new Error(data.error || 'Could not send reply.');
      }
      setTickets((prev) => prev.map((t) => (t.id === data.ticket!.id ? data.ticket! : t)));
      setReplyText('');
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const statusBadge = (status: SupportTicket['status']) => {
    if (status === 'answered') {
      return 'bg-[#30D158]/15 text-[#1F7A38] border-[#30D158]/30';
    }
    if (status === 'closed') {
      return 'bg-black/[0.06] text-[#6E6E73] border-black/[0.1]';
    }
    return 'bg-[#0071E3]/10 text-[#0071E3] border-[#0071E3]/25';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ClipStudio Support"
      data-testid="support-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
              <LifeBuoy className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-ui text-base font-bold text-[#1D1D1F]">ClipStudio Support</h2>
              <p className="text-[11.5px] text-[#6E6E73]">
                Open a ticket or follow up on replies from our team
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close support dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/[0.05] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Switcher Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] bg-[#FAFAFC] px-5 py-2.5">
          <div className="inline-flex rounded-xl bg-black/[0.05] p-1">
            <button
              type="button"
              data-testid="support-tab-new"
              onClick={() => setTab('new')}
              className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'new' ? 'bg-white text-[#1D1D1F] shadow-xs' : 'text-[#6E6E73]'
              }`}
            >
              Open a Ticket
            </button>
            <button
              type="button"
              data-testid="support-tab-tickets"
              onClick={() => setTab('tickets')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'tickets' ? 'bg-white text-[#1D1D1F] shadow-xs' : 'text-[#6E6E73]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>{authUser ? 'My Tickets' : 'Check Ticket Status'}</span>
            </button>
          </div>

          {authUser && (
            <button
              type="button"
              onClick={() => handleCopy(authUser.id)}
              title="Copy your Account ID"
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 font-mono-tabular text-[11px] font-semibold text-[#1D1D1F] hover:border-[#0071E3] cursor-pointer"
            >
              <span>ID: {authUser.id}</span>
              {copiedId === authUser.id ? (
                <Check className="h-3 w-3 text-[#248A3D]" />
              ) : (
                <Copy className="h-3 w-3 text-[#6E6E73]" />
              )}
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 apple-scroll">
          {createdTicketId && tab === 'tickets' && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3.5 py-2.5 text-xs text-emerald-950">
              <span>
                Ticket <strong className="font-mono-tabular">{createdTicketId}</strong> submitted. Save this ID to check replies anytime.
              </span>
              <button
                type="button"
                onClick={() => handleCopy(createdTicketId)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
              >
                {copiedId === createdTicketId ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedId === createdTicketId ? 'Copied' : 'Copy ID'}</span>
              </button>
            </div>
          )}

          {tab === 'new' ? (
            <form onSubmit={handleCreateTicket} className="space-y-4">
              {!authUser && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="support-name"
                      className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]"
                    >
                      Your name
                    </label>
                    <input
                      id="support-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="h-10 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="support-email"
                      className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]"
                    >
                      Email address
                    </label>
                    <input
                      id="support-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="h-10 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="support-category"
                    className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]"
                  >
                    Category
                  </label>
                  <select
                    id="support-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                    className="h-10 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="support-subject"
                    className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]"
                  >
                    Subject
                  </label>
                  <input
                    id="support-subject"
                    type="text"
                    required
                    minLength={3}
                    maxLength={140}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief summary of your question"
                    className="h-10 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="support-message"
                  className="mb-1.5 block text-xs font-semibold text-[#1D1D1F]"
                >
                  Details
                </label>
                <textarea
                  id="support-message"
                  required
                  minLength={5}
                  maxLength={4000}
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe what happened or what help you need..."
                  className="w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] p-3 text-xs leading-relaxed text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                />
              </div>

              {submitError && (
                <p role="alert" className="text-xs font-medium text-[#DC2626]">
                  {submitError}
                </p>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  data-testid="support-submit-btn"
                  disabled={submitting}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0071E3] px-5 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>Submit Support Ticket</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {!authUser && (
                <form
                  onSubmit={handleGuestLookup}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    required
                    value={lookupId}
                    onChange={(e) => setLookupId(e.target.value)}
                    placeholder="Ticket ID (e.g. TKT-1001)"
                    aria-label="Ticket ID"
                    className="h-9 rounded-lg border border-black/[0.1] bg-white px-2.5 font-mono-tabular text-xs sm:col-span-4"
                  />
                  <input
                    type="email"
                    required
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    placeholder="Email used for ticket"
                    aria-label="Ticket email"
                    className="h-9 rounded-lg border border-black/[0.1] bg-white px-2.5 text-xs sm:col-span-5"
                  />
                  <button
                    type="submit"
                    disabled={loadingTickets}
                    className="h-9 rounded-lg bg-[#1D1D1F] px-3 text-xs font-semibold text-white hover:bg-[#323236] sm:col-span-3 cursor-pointer"
                  >
                    {loadingTickets ? 'Checking...' : 'Find Ticket'}
                  </button>
                </form>
              )}

              {lookupError && (
                <p role="alert" className="text-xs font-medium text-[#DC2626]">
                  {lookupError}
                </p>
              )}

              {loadingTickets ? (
                <div className="py-8 text-center text-xs text-[#6E6E73]">Loading tickets...</div>
              ) : tickets.length === 0 ? (
                <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-6 text-center text-xs text-[#6E6E73]">
                  {authUser
                    ? 'You have not opened any support tickets yet.'
                    : 'Enter your Ticket ID and Email above to view admin replies.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="space-y-1.5 sm:col-span-5">
                    {tickets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTicketId(t.id)}
                        className={`w-full rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                          selectedTicket?.id === t.id
                            ? 'border-[#0071E3] bg-[#0071E3]/[0.06]'
                            : 'border-black/[0.08] bg-white hover:bg-[#FAFAFC]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono-tabular text-[11px] font-bold text-[#1D1D1F]">
                            {t.id}
                          </span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold capitalize ${statusBadge(
                              t.status
                            )}`}
                          >
                            {t.status}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-[#1D1D1F]">
                          {t.subject}
                        </p>
                        <p className="mt-0.5 text-[10px] text-[#6E6E73]">
                          {new Date(t.updatedAt).toLocaleString()}
                        </p>
                      </button>
                    ))}
                  </div>

                  {selectedTicket && (
                    <div className="flex flex-col rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-3 sm:col-span-7">
                      <div className="flex items-start justify-between gap-2 border-b border-black/[0.06] pb-2">
                        <div className="min-w-0">
                          <p className="font-mono-tabular text-[10.5px] font-semibold text-[#0071E3]">
                            {selectedTicket.id} · {selectedTicket.category}
                          </p>
                          <h3 className="truncate text-xs font-bold text-[#1D1D1F]">
                            {selectedTicket.subject}
                          </h3>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadge(
                            selectedTicket.status
                          )}`}
                        >
                          {selectedTicket.status}
                        </span>
                      </div>

                      <div className="my-2.5 max-h-56 space-y-2 overflow-y-auto pr-1 apple-scroll">
                        {selectedTicket.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-xl p-2.5 text-xs ${
                              m.senderRole === 'admin'
                                ? 'border border-[#0071E3]/25 bg-[#0071E3]/[0.07]'
                                : 'border border-black/[0.06] bg-white'
                            }`}
                          >
                            <div className="mb-1 flex items-center justify-between text-[10px] text-[#6E6E73]">
                              <span className="font-semibold text-[#1D1D1F]">
                                {m.senderRole === 'admin' ? `${m.senderName} (Support)` : m.senderName}
                              </span>
                              <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                            </div>
                            <p className="whitespace-pre-wrap leading-relaxed text-[#1D1D1F]">
                              {m.body}
                            </p>
                          </div>
                        ))}
                      </div>

                      {selectedTicket.status !== 'closed' && (
                        <form onSubmit={handleSendReply} className="mt-auto flex gap-1.5 pt-2 border-t border-black/[0.06]">
                          <input
                            type="text"
                            required
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Write a follow-up message..."
                            className="h-9 flex-1 rounded-lg border border-black/[0.1] bg-white px-2.5 text-xs focus:border-[#0071E3] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={sendingReply}
                            className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#0071E3] px-3 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="h-3 w-3" />
                            <span>Send</span>
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
