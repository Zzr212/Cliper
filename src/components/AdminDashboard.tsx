import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Ban,
  Check,
  Clock,
  Copy,
  Eye,
  FileText,
  Globe,
  KeyRound,
  LifeBuoy,
  LogOut,
  MessageSquare,
  Monitor,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminOverviewData,
  AdminUserRow,
  AdminVisitorEntry,
  AuthUser,
  SupportTicket,
  SupportTicketStatus,
  UserSecurityLogEntry,
} from '../types/studio';
import { ClipStudioLogo } from './ClipStudioLogo';
import { AdminGoogleAuthPanel } from './AdminGoogleAuthPanel';

interface AdminDashboardProps {
  authUser: AuthUser;
  authToken: string;
  onBackHome: () => void;
  onSignOut: () => void;
}

type AdminTab = 'overview' | 'users' | 'visitors' | 'logs' | 'tickets' | 'auth';

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec % 60}s`;
}

export function formatDurationSpent(totalSec?: number): string {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  if (sec < 60) return `${sec}s`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const remS = sec % 60;
  if (h > 0) return `${h}h ${m}m ${remS}s`;
  return `${m}m ${remS}s`;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  authUser,
  authToken,
  onBackHome,
  onSignOut,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [securityLogs, setSecurityLogs] = useState<UserSecurityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [visitorSearch, setVisitorSearch] = useState('');
  const [logUserFilter, setLogUserFilter] = useState<string>('');
  const [ticketFilter, setTicketFilter] = useState<'all' | SupportTicketStatus>('all');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [savingReply, setSavingReply] = useState(false);
  const [actionBusyUserId, setActionBusyUserId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // User Action Modals: Ban Modal, Direct Message Modal, User Logs Modal, Delete Confirm
  const [banModalUser, setBanModalUser] = useState<AdminUserRow | null>(null);
  const [banReasonInput, setBanReasonInput] = useState('Violation of terms or security policy');
  const [msgModalUser, setMsgModalUser] = useState<AdminUserRow | null>(null);
  const [msgTitleInput, setMsgTitleInput] = useState('Administrator Notice');
  const [msgBodyInput, setMsgBodyInput] = useState('');
  const [logsModalUser, setLogsModalUser] = useState<AdminUserRow | null>(null);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<AdminUserRow | null>(null);

  // Full-Screen Visitor Report State
  const [fullscreenVisitor, setFullscreenVisitor] = useState<AdminVisitorEntry | null>(null);
  const [loadingVisitorReport, setLoadingVisitorReport] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastNotice(msg);
    window.setTimeout(() => {
      setToastNotice((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const headers = { Authorization: `Bearer ${authToken}` };
    try {
      const [ovRes, usrRes, tktRes, logRes] = await Promise.all([
        fetch('/api/admin/overview', { headers, cache: 'no-store' }),
        fetch('/api/admin/users', { headers, cache: 'no-store' }),
        fetch('/api/admin/tickets', { headers, cache: 'no-store' }),
        fetch('/api/admin/logs?limit=150', { headers, cache: 'no-store' }),
      ]);
      if (ovRes.status === 401 || ovRes.status === 403) {
        throw new Error('Administrator session expired or unauthorized.');
      }
      const ovData = (await ovRes.json()) as { overview?: AdminOverviewData; error?: string };
      const usrData = (await usrRes.json()) as { users?: AdminUserRow[]; error?: string };
      const tktData = (await tktRes.json()) as { tickets?: SupportTicket[]; error?: string };
      const logData = logRes.ok
        ? ((await logRes.json()) as { logs?: UserSecurityLogEntry[] })
        : { logs: [] };

      if (!ovRes.ok || !ovData.overview) throw new Error(ovData.error || 'Failed to load metrics.');
      if (!usrRes.ok) throw new Error(usrData.error || 'Failed to load users.');
      if (!tktRes.ok) throw new Error(tktData.error || 'Failed to load tickets.');

      setOverview(ovData.overview);
      setUsers(usrData.users ?? []);
      setSecurityLogs(logData.logs ?? []);
      const list = tktData.tickets ?? [];
      setTickets(list);
      setSelectedTicketId((curr) =>
        curr && list.some((t) => t.id === curr) ? curr : list[0]?.id ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const handleCopy = (val: string) => {
    try {
      void navigator.clipboard?.writeText(val);
      setCopiedId(val);
      window.setTimeout(() => setCopiedId((c) => (c === val ? null : c)), 1400);
    } catch {
      // Ignore
    }
  };

  const handleToggleUserRole = async (target: AdminUserRow) => {
    const nextRole = target.role === 'admin' ? 'user' : 'admin';
    setActionBusyUserId(target.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = (await res.json()) as { user?: AdminUserRow; error?: string };
      if (!res.ok || !data.user) throw new Error(data.error || 'Failed to update role.');
      setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
      showToast(`Updated ${target.id} role to ${nextRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setActionBusyUserId(null);
    }
  };

  const handleConfirmBanOrUnban = async (target: AdminUserRow, banned: boolean, reason?: string) => {
    setActionBusyUserId(target.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/ban`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ banned, reason }),
      });
      const data = (await res.json()) as { user?: AdminUserRow; error?: string };
      if (!res.ok || !data.user) throw new Error(data.error || 'Failed to update ban status.');
      setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
      setBanModalUser(null);
      showToast(banned ? `Account ${target.id} suspended.` : `Account ${target.id} unbanned.`);
      void fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ban status.');
    } finally {
      setActionBusyUserId(null);
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgModalUser || !msgBodyInput.trim()) return;
    setActionBusyUserId(msgModalUser.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(msgModalUser.id)}/message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: msgTitleInput.trim() || 'Administrator Notice',
          body: msgBodyInput.trim(),
        }),
      });
      const data = (await res.json()) as { user?: AdminUserRow; error?: string };
      if (!res.ok || !data.user) throw new Error(data.error || 'Failed to send message.');
      setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
      showToast(`Direct message delivered to ${msgModalUser.name} (${msgModalUser.id}).`);
      setMsgModalUser(null);
      setMsgBodyInput('');
      void fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setActionBusyUserId(null);
    }
  };

  const handleRevokeUserSessions = async (target: AdminUserRow) => {
    setActionBusyUserId(target.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(target.id)}/revoke-sessions`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const data = (await res.json()) as { revokedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to revoke sessions.');
      showToast(`Signed out ${data.revokedCount ?? 0} active session(s) for ${target.id}.`);
      void fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke sessions.');
    } finally {
      setActionBusyUserId(null);
    }
  };

  const handleResetUserStats = async (target: AdminUserRow) => {
    setActionBusyUserId(target.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/reset-stats`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { user?: AdminUserRow; error?: string };
      if (!res.ok || !data.user) throw new Error(data.error || 'Failed to reset counters.');
      setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
      showToast(`Reset upload & export counters for ${target.id}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset counters.');
    } finally {
      setActionBusyUserId(null);
    }
  };

  const handleDeleteUserAccount = async (target: AdminUserRow) => {
    setActionBusyUserId(target.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { deletedId?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to delete user.');
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setDeleteConfirmUser(null);
      showToast(`Deleted account ${target.id}.`);
      void fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setActionBusyUserId(null);
    }
  };

  const handleOpenFullscreenVisitorReport = async (visitor: AdminVisitorEntry) => {
    setFullscreenVisitor(visitor);
    setLoadingVisitorReport(true);
    try {
      const res = await fetch(
        `/api/admin/visitors/${encodeURIComponent(visitor.visitorHash)}`,
        {
          headers: { Authorization: `Bearer ${authToken}` },
          cache: 'no-store',
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { visitor?: AdminVisitorEntry };
        if (data.visitor) {
          setFullscreenVisitor(data.visitor);
        }
      }
    } catch {
      // Keep initial visitor summary
    } finally {
      setLoadingVisitorReport(false);
    }
  };

  const handleAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim() || savingReply) return;
    setSavingReply(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/tickets/${encodeURIComponent(selectedTicket.id)}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ message: replyText.trim() }),
      });
      const data = (await res.json()) as { ticket?: SupportTicket; error?: string };
      if (!res.ok || !data.ticket) throw new Error(data.error || 'Failed to send reply.');
      setTickets((prev) => prev.map((t) => (t.id === data.ticket!.id ? data.ticket! : t)));
      setReplyText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setSavingReply(false);
    }
  };

  const handleStatusChange = async (ticketId: string, status: SupportTicketStatus) => {
    setError(null);
    try {
      const res = await fetch(`/api/admin/tickets/${encodeURIComponent(ticketId)}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as { ticket?: SupportTicket; error?: string };
      if (!res.ok || !data.ticket) throw new Error(data.error || 'Failed to update status.');
      setTickets((prev) => prev.map((t) => (t.id === data.ticket!.id ? data.ticket! : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.id.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.lastIp && u.lastIp.toLowerCase().includes(q))
    );
  }, [users, userSearch]);

  const filteredVisitors = useMemo(() => {
    const list = overview?.recentVisitors ?? [];
    const q = visitorSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (v) =>
        v.visitorHash.toLowerCase().includes(q) ||
        (v.ipAddress && v.ipAddress.toLowerCase().includes(q)) ||
        v.deviceLabel.toLowerCase().includes(q) ||
        v.lastPath.toLowerCase().includes(q) ||
        (v.userId && v.userId.toLowerCase().includes(q)) ||
        (v.userEmail && v.userEmail.toLowerCase().includes(q))
    );
  }, [overview, visitorSearch]);

  const filteredSecurityLogs = useMemo(() => {
    const q = logUserFilter.trim().toLowerCase();
    if (!q) return securityLogs;
    return securityLogs.filter(
      (l) =>
        (l.userId && l.userId.toLowerCase().includes(q)) ||
        (l.email && l.email.toLowerCase().includes(q)) ||
        l.event.toLowerCase().includes(q) ||
        (l.ip && l.ip.toLowerCase().includes(q))
    );
  }, [securityLogs, logUserFilter]);

  const filteredTickets = useMemo(() => {
    if (ticketFilter === 'all') return tickets;
    return tickets.filter((t) => t.status === ticketFilter);
  }, [tickets, ticketFilter]);

  const selectedTicket =
    filteredTickets.find((t) => t.id === selectedTicketId) ?? filteredTickets[0] ?? null;

  const openTicketCount = tickets.filter((t) => t.status === 'open').length;

  const maxDailyChartVal = useMemo(() => {
    if (!overview?.daily.length) return 10;
    return Math.max(
      4,
      ...overview.daily.map((d) => Math.max(d.pageViews, d.uniqueVisitors, d.exports + d.uploads))
    );
  }, [overview]);

  return (
    <div
      data-testid="admin-dashboard"
      className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-15 border-b border-black/[0.08] bg-white/95 backdrop-blur-xl px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2.5 text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">App</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <ClipStudioLogo size={22} />
            <h1 className="truncate font-ui text-sm sm:text-base font-bold tracking-tight">
              Admin Console
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-md bg-[#0071E3]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#0071E3]">
              <Shield className="h-3 w-3" />
              Admin
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy(authUser.id)}
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#FAFAFC] px-2.5 py-1 font-mono-tabular text-[11px] font-semibold text-[#1D1D1F] cursor-pointer"
          >
            <span>ID: {authUser.id}</span>
            {copiedId === authUser.id ? (
              <Check className="h-3 w-3 text-[#16A34A]" />
            ) : (
              <Copy className="h-3 w-3 text-[#6E6E73]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void fetchAll()}
            disabled={loading}
            aria-label="Refresh admin metrics"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-2.5 text-xs font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Navigation Strip */}
      <div className="border-b border-black/[0.06] bg-white px-4 sm:px-8">
        <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto py-2 apple-scroll">
          {(
            [
              { id: 'overview', label: 'Overview & System', Icon: Activity },
              { id: 'users', label: `Users (${users.length})`, Icon: Users },
              {
                id: 'visitors',
                label: `Visitors & Traffic (${overview?.recentVisitors.length ?? 0})`,
                Icon: Globe,
              },
              {
                id: 'logs',
                label: `Security Logs (${securityLogs.length})`,
                Icon: FileText,
              },
              {
                id: 'tickets',
                label: `Support Inbox${openTicketCount > 0 ? ` (${openTicketCount} open)` : ''}`,
                Icon: LifeBuoy,
              },
              {
                id: 'auth',
                label: 'Auth & Google Sign-In',
                Icon: KeyRound,
              },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`admin-tab-${id}`}
                onClick={() => setTab(id)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1D1D1F] text-white'
                    : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8">
        {toastNotice && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between rounded-xl border border-[#16A34A]/30 bg-[#16A34A]/10 px-4 py-2.5 text-xs font-semibold text-[#16A34A]"
          >
            <span>{toastNotice}</span>
            <button
              type="button"
              onClick={() => setToastNotice(null)}
              className="text-[#16A34A] hover:opacity-75 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-500/25 bg-red-500/[0.08] px-4 py-2.5 text-xs font-medium text-[#DC2626]"
          >
            {error}
          </div>
        )}

        {loading && !overview ? (
          <div className="rounded-2xl border border-black/[0.08] bg-white p-10 text-center text-xs text-[#6E6E73]">
            Loading administrator metrics...
          </div>
        ) : (
          <>
            {/* TAB 1: OVERVIEW & SYSTEM */}
            {tab === 'overview' && overview && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {[
                    {
                      label: 'Registered Users',
                      value: String(overview.stats.totalUsers),
                      sub: `${overview.stats.adminUsers} admin · ${overview.stats.bannedUsers ?? 0} banned`,
                    },
                    {
                      label: 'Unique Visitors',
                      value: String(overview.stats.totalUniqueVisitors),
                      sub: `${overview.stats.activeVisitors24h} active 24h`,
                    },
                    {
                      label: 'Total Page Views',
                      value: String(overview.stats.totalPageViews),
                      sub: 'Tracked sessions',
                    },
                    {
                      label: 'Exports / Uploads',
                      value: `${overview.stats.totalExports} / ${overview.stats.totalUploads}`,
                      sub: `${overview.stats.totalYtSyncs} YT audio syncs`,
                    },
                    {
                      label: 'Open Support Tickets',
                      value: String(overview.stats.openTickets),
                      sub: `${overview.stats.totalTickets} total tickets`,
                    },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="rounded-2xl border border-black/[0.08] bg-white p-4"
                    >
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E73]">
                        {kpi.label}
                      </p>
                      <p className="mt-2 font-mono-tabular text-2xl font-bold tracking-tight text-[#1D1D1F]">
                        {kpi.value}
                      </p>
                      <p className="mt-1 text-[11px] text-[#6E6E73]">{kpi.sub}</p>
                    </div>
                  ))}
                </div>

                {/* 14-day Activity Chart + System Parameters */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="rounded-2xl border border-black/[0.08] bg-white p-5 lg:col-span-7">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h2 className="font-ui text-sm font-bold">
                          14-Day Traffic &amp; Media Activity
                        </h2>
                        <p className="text-[11px] text-[#6E6E73]">
                          Daily page views vs exports across the last 14 days
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-[#6E6E73]">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2.5 w-2.5 rounded-xs bg-[#0071E3]" /> Views
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2.5 w-2.5 rounded-xs bg-[#16A34A]" /> Renders
                        </span>
                      </div>
                    </div>

                    <div className="grid h-44 grid-cols-[repeat(14,minmax(0,1fr))] items-end gap-1.5 pt-2 border-b border-black/[0.08] pb-2">
                      {overview.daily.map((d) => {
                        const viewH = Math.max(4, Math.round((d.pageViews / maxDailyChartVal) * 100));
                        const renderH = Math.max(
                          d.exports + d.uploads > 0 ? 6 : 0,
                          Math.round(((d.exports + d.uploads) / maxDailyChartVal) * 100)
                        );
                        return (
                          <div
                            key={d.date}
                            title={`${d.date}: ${d.pageViews} views, ${d.uniqueVisitors} unique, ${d.uploads} uploads, ${d.exports} exports`}
                            className="flex h-full flex-col justify-end items-center gap-1"
                          >
                            <div className="flex h-full w-full items-end justify-center gap-0.5">
                              <div
                                style={{ height: `${viewH}%` }}
                                className="w-2 rounded-t bg-[#0071E3]"
                              />
                              {renderH > 0 && (
                                <div
                                  style={{ height: `${renderH}%` }}
                                  className="w-2 rounded-t bg-[#16A34A]"
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-1.5 flex justify-between font-mono-tabular text-[10px] text-[#6E6E73]">
                      <span>{overview.daily[0]?.date.slice(5)}</span>
                      <span>{overview.daily[overview.daily.length - 1]?.date.slice(5)}</span>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-black/[0.08] bg-white p-5 lg:col-span-5">
                    <h2 className="font-ui text-sm font-bold">Server &amp; System Parameters</h2>
                    <dl className="mt-4 divide-y divide-black/[0.06] text-xs">
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6E6E73]">Server Uptime</dt>
                        <dd className="font-mono-tabular font-semibold">
                          {formatUptime(overview.system.uptimeSec)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6E6E73]">RAM Usage</dt>
                        <dd className="font-mono-tabular font-semibold">
                          {overview.system.memoryUsedMb} / {overview.system.memoryTotalMb} MB
                        </dd>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6E6E73]">CPU Load (1m)</dt>
                        <dd className="font-mono-tabular font-semibold">
                          {overview.system.cpuLoad1m.toFixed(2)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6E6E73]">FFmpeg Render Queue</dt>
                        <dd className="font-mono-tabular font-semibold">
                          {overview.system.queueActive} active · {overview.system.queuePending} queued
                        </dd>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <dt className="text-[#6E6E73]">YouTube Device Link</dt>
                        <dd className="font-semibold">
                          {overview.system.ytAuthConnected
                            ? `Connected (${overview.system.ytAuthMethod})`
                            : 'Not linked'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: REGISTERED USERS (Ban, Msg, Logs, Force Logout, Reset Stats, Role, Delete) */}
            {tab === 'users' && (
              <div className="rounded-2xl border border-black/[0.08] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] p-4">
                  <div>
                    <h2 className="font-ui text-sm font-bold">
                      Registered Accounts &amp; Security Controls
                    </h2>
                    <p className="text-[11px] text-[#6E6E73]">
                      Manage roles, ban/suspend accounts, send direct inbox messages, inspect logs,
                      or revoke active sessions
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search ID (CS-1001), name, email, IP..."
                      className="h-9 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] pl-8 pr-3 text-xs focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-black/[0.06] bg-[#FAFAFC] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <tr>
                        <th className="px-4 py-3">Account ID</th>
                        <th className="px-4 py-3">Name &amp; Email</th>
                        <th className="px-4 py-3">Status &amp; Role</th>
                        <th className="px-4 py-3">Last IP</th>
                        <th className="px-4 py-3 text-right">Uploads / Exports</th>
                        <th className="px-4 py-3">Last Active</th>
                        <th className="px-4 py-3 text-right">Management Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06]">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === authUser.id;
                        const busy = actionBusyUserId === u.id;
                        return (
                          <tr
                            key={u.id}
                            data-testid={`admin-user-row-${u.id}`}
                            className={`hover:bg-[#FAFAFC] ${u.banned ? 'bg-red-500/[0.03]' : ''}`}
                          >
                            <td className="px-4 py-3 font-mono-tabular font-bold text-[#1D1D1F]">
                              {u.id}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-[#1D1D1F]">{u.name}</p>
                              <p className="text-[11px] text-[#6E6E73]">{u.email}</p>
                              {u.banned && u.banReason && (
                                <p className="mt-0.5 text-[10.5px] font-medium text-[#DC2626]">
                                  Reason: {u.banReason}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                    u.role === 'admin'
                                      ? 'bg-[#0071E3]/12 text-[#0071E3]'
                                      : 'bg-black/[0.06] text-[#6E6E73]'
                                  }`}
                                >
                                  {u.role}
                                </span>
                                {u.banned ? (
                                  <span className="inline-flex rounded-md bg-[#DC2626]/12 px-2 py-0.5 text-[10px] font-bold uppercase text-[#DC2626]">
                                    Banned
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded-md bg-[#16A34A]/12 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#16A34A]">
                                    Active
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-[11.5px] text-[#1D1D1F]">
                              {u.lastIp || '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-tabular">
                              {u.uploadsCount} / {u.exportsCount}
                            </td>
                            <td className="px-4 py-3 text-[11px] text-[#6E6E73]">
                              {new Date(u.lastActiveAt).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {/* Direct Message Button (Msg) */}
                                <button
                                  type="button"
                                  data-testid={`admin-user-msg-btn-${u.id}`}
                                  disabled={busy}
                                  onClick={() => {
                                    setMsgModalUser(u);
                                    setMsgTitleInput('Administrator Notice');
                                    setMsgBodyInput('');
                                  }}
                                  title="Send direct message to user"
                                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2 text-[11px] font-semibold text-[#1D1D1F] hover:border-[#0071E3] hover:text-[#0071E3] cursor-pointer"
                                >
                                  <MessageSquare className="h-3 w-3" />
                                  <span>Msg</span>
                                </button>

                                {/* User Security & Activity Logs Button (Logs) */}
                                <button
                                  type="button"
                                  data-testid={`admin-user-logs-btn-${u.id}`}
                                  onClick={() => setLogsModalUser(u)}
                                  title="Inspect user security & activity logs"
                                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2 text-[11px] font-semibold text-[#1D1D1F] hover:border-[#1D1D1F] cursor-pointer"
                                >
                                  <FileText className="h-3 w-3" />
                                  <span>Logs</span>
                                </button>

                                {/* Ban / Unban Button */}
                                <button
                                  type="button"
                                  data-testid={`admin-user-ban-btn-${u.id}`}
                                  disabled={isSelf || busy}
                                  onClick={() => {
                                    if (u.banned) {
                                      void handleConfirmBanOrUnban(u, false);
                                    } else {
                                      setBanModalUser(u);
                                      setBanReasonInput('Violation of terms or security policy');
                                    }
                                  }}
                                  title={u.banned ? 'Unban account' : 'Ban / suspend account'}
                                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold disabled:opacity-40 cursor-pointer ${
                                    u.banned
                                      ? 'border-[#16A34A]/35 bg-[#16A34A]/10 text-[#16A34A]'
                                      : 'border-red-500/25 bg-red-500/[0.06] text-[#DC2626] hover:bg-red-500/12'
                                  }`}
                                >
                                  <Ban className="h-3 w-3" />
                                  <span>{u.banned ? 'Unban' : 'Ban'}</span>
                                </button>

                                {/* Force Sign-Out / Revoke Sessions */}
                                <button
                                  type="button"
                                  data-testid={`admin-user-revoke-btn-${u.id}`}
                                  disabled={busy}
                                  onClick={() => void handleRevokeUserSessions(u)}
                                  title="Force sign-out all active sessions"
                                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2 text-[11px] font-semibold text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                                >
                                  <KeyRound className="h-3 w-3" />
                                </button>

                                {/* Reset Counters */}
                                <button
                                  type="button"
                                  data-testid={`admin-user-reset-btn-${u.id}`}
                                  disabled={busy}
                                  onClick={() => void handleResetUserStats(u)}
                                  title="Reset upload & export counts"
                                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2 text-[11px] font-semibold text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                </button>

                                {/* Toggle Admin Role */}
                                <button
                                  type="button"
                                  data-testid={`admin-user-role-btn-${u.id}`}
                                  disabled={isSelf || busy}
                                  onClick={() => void handleToggleUserRole(u)}
                                  className="inline-flex h-7 items-center rounded-lg border border-black/[0.1] bg-white px-2 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-40 cursor-pointer"
                                >
                                  {u.role === 'admin' ? 'Set User' : 'Make Admin'}
                                </button>

                                {/* Delete Account */}
                                <button
                                  type="button"
                                  data-testid={`admin-user-delete-btn-${u.id}`}
                                  disabled={isSelf || busy}
                                  onClick={() => setDeleteConfirmUser(u)}
                                  title="Delete account"
                                  className="inline-flex h-7 items-center rounded-lg border border-black/[0.1] bg-white px-2 text-[11px] font-semibold text-[#6E6E73] hover:border-red-500/40 hover:text-[#DC2626] disabled:opacity-40 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-[#6E6E73]">
                            No users matched your search.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: VISITORS & TRAFFIC (With IP Address, Time Spent, and Click-to-Open Full-Screen Report) */}
            {tab === 'visitors' && overview && (
              <div className="rounded-2xl border border-black/[0.08] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] p-4">
                  <div>
                    <h2 className="font-ui text-sm font-bold">
                      Site Visitors &amp; Live Session Telemetry
                    </h2>
                    <p className="text-[11px] text-[#6E6E73]">
                      Click any visitor row to open their full-screen dedicated intelligence report
                      (IP address, time spent, device telemetry, and chronological activity log)
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]" />
                    <input
                      type="search"
                      value={visitorSearch}
                      onChange={(e) => setVisitorSearch(e.target.value)}
                      placeholder="Filter by IP, Visitor ID, device, path..."
                      className="h-9 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] pl-8 pr-3 text-xs focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-black/[0.06] bg-[#FAFAFC] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <tr>
                        <th className="px-4 py-3">Visitor ID</th>
                        <th className="px-4 py-3">IP Address</th>
                        <th className="px-4 py-3">Time Spent</th>
                        <th className="px-4 py-3">Device &amp; Screen</th>
                        <th className="px-4 py-3">Last Page</th>
                        <th className="px-4 py-3 text-right">Views</th>
                        <th className="px-4 py-3">Cookies</th>
                        <th className="px-4 py-3">Last Seen</th>
                        <th className="px-4 py-3 text-right">Dossier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06]">
                      {filteredVisitors.map((v) => (
                        <tr
                          key={v.visitorHash}
                          data-testid={`visitor-row-${v.visitorHash}`}
                          onClick={() => void handleOpenFullscreenVisitorReport(v)}
                          className="hover:bg-[#0071E3]/[0.04] transition-colors cursor-pointer"
                        >
                          <td className="px-4 py-3">
                            <p className="font-mono-tabular font-bold text-[#1D1D1F]">
                              {v.visitorHash}
                            </p>
                            {v.userId && (
                              <p className="font-mono-tabular text-[10.5px] font-semibold text-[#0071E3]">
                                User: {v.userId}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular font-semibold text-[#1D1D1F]">
                            {v.ipAddress || '127.0.0.1'}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 font-mono-tabular font-bold text-[#1D1D1F]">
                              <Clock className="h-3 w-3 text-[#0071E3]" />
                              {formatDurationSpent(v.totalDurationSec)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#1D1D1F]">{v.deviceLabel}</p>
                            <p className="font-mono-tabular text-[10.5px] text-[#6E6E73]">
                              {v.screenRes || v.countryOrTz || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-[#0071E3]">
                            {v.lastPath}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                            {v.visitsCount}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-mono-tabular text-[10.5px] uppercase text-[#6E6E73]">
                              {v.cookieConsent || 'session'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[11px] text-[#6E6E73]">
                            {new Date(v.lastSeenAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleOpenFullscreenVisitorReport(v);
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2.5 text-[11px] font-semibold text-[#0071E3] hover:bg-[#0071E3] hover:text-white transition-colors cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              <span>Full Report</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredVisitors.length === 0 && (
                        <tr>
                          <td colSpan={9} className="px-4 py-8 text-center text-[#6E6E73]">
                            No visitors matched your filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 4: GLOBAL SECURITY & ACTIVITY LOGS */}
            {tab === 'logs' && (
              <div className="rounded-2xl border border-black/[0.08] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] p-4">
                  <div>
                    <h2 className="font-ui text-sm font-bold">
                      Security Audit &amp; Account Activity Stream
                    </h2>
                    <p className="text-[11px] text-[#6E6E73]">
                      Real-time log of logins, brute-force blocks, bans, direct messages, uploads,
                      and exports
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]" />
                    <input
                      type="search"
                      value={logUserFilter}
                      onChange={(e) => setLogUserFilter(e.target.value)}
                      placeholder="Filter by Account ID, email, event, IP..."
                      className="h-9 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] pl-8 pr-3 text-xs focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-black/[0.06] bg-[#FAFAFC] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <tr>
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3">Event</th>
                        <th className="px-4 py-3">Account</th>
                        <th className="px-4 py-3">IP Address</th>
                        <th className="px-4 py-3">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06]">
                      {filteredSecurityLogs.map((l) => (
                        <tr key={l.id} className="hover:bg-[#FAFAFC]">
                          <td className="px-4 py-3 font-mono-tabular text-[11px] text-[#6E6E73]">
                            {new Date(l.timestamp).toLocaleString()}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 font-mono-tabular text-[10px] font-bold uppercase ${
                                l.event === 'ban' ||
                                l.event === 'login_blocked' ||
                                l.event === 'login_failed' ||
                                l.event === 'account_delete'
                                  ? 'bg-[#DC2626]/12 text-[#DC2626]'
                                  : l.event === 'admin_message' || l.event === 'role_change'
                                  ? 'bg-[#0071E3]/12 text-[#0071E3]'
                                  : 'bg-black/[0.06] text-[#1D1D1F]'
                              }`}
                            >
                              {l.event}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-mono-tabular font-bold text-[#1D1D1F]">
                              {l.userId || '—'}
                            </span>
                            {l.email && (
                              <span className="ml-1.5 text-[11px] text-[#6E6E73]">
                                ({l.email})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-[11.5px]">
                            {l.ip || '—'}
                          </td>
                          <td className="px-4 py-3 text-[#4B4B52]">{l.detail || '—'}</td>
                        </tr>
                      ))}
                      {filteredSecurityLogs.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-[#6E6E73]">
                            No security events logged yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 5: SUPPORT TICKETS INBOX */}
            {tab === 'tickets' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl border border-black/[0.08] bg-white p-1">
                    {(['all', 'open', 'answered', 'closed'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setTicketFilter(status)}
                        className={`h-8 rounded-lg px-3 text-xs font-semibold capitalize cursor-pointer ${
                          ticketFilter === status
                            ? 'bg-[#1D1D1F] text-white'
                            : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTickets.length === 0 ? (
                  <div className="rounded-2xl border border-black/[0.08] bg-white p-8 text-center text-xs text-[#6E6E73]">
                    No support tickets in this view.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="space-y-2 lg:col-span-5">
                      {filteredTickets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          data-testid={`admin-ticket-row-${t.id}`}
                          onClick={() => setSelectedTicketId(t.id)}
                          className={`w-full rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                            selectedTicket?.id === t.id
                              ? 'border-[#0071E3] bg-white ring-1 ring-[#0071E3]'
                              : 'border-black/[0.08] bg-white hover:bg-[#FAFAFC]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular text-[11px] font-bold text-[#0071E3]">
                              {t.id}
                              {t.userId ? ` · ${t.userId}` : ''}
                            </span>
                            <span className="rounded-md bg-[#F5F5F7] px-2 py-0.5 text-[10px] font-semibold capitalize text-[#1D1D1F]">
                              {t.status}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs font-bold text-[#1D1D1F]">
                            {t.subject}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[#6E6E73]">
                            {t.name} ({t.email})
                          </p>
                        </button>
                      ))}
                    </div>

                    {selectedTicket && (
                      <div className="flex flex-col rounded-2xl border border-black/[0.08] bg-white p-4 lg:col-span-7">
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.06] pb-3">
                          <div className="min-w-0">
                            <p className="font-mono-tabular text-[11px] font-semibold text-[#0071E3]">
                              {selectedTicket.id} · {selectedTicket.category}
                              {selectedTicket.userId
                                ? ` · User ${selectedTicket.userId}`
                                : ' · Guest'}
                            </p>
                            <h3 className="mt-0.5 text-sm font-bold text-[#1D1D1F]">
                              {selectedTicket.subject}
                            </h3>
                            <p className="text-[11px] text-[#6E6E73]">
                              From {selectedTicket.name} &lt;{selectedTicket.email}&gt;
                            </p>
                          </div>

                          <select
                            aria-label="Update ticket status"
                            value={selectedTicket.status}
                            onChange={(e) =>
                              void handleStatusChange(
                                selectedTicket.id,
                                e.target.value as SupportTicketStatus
                              )
                            }
                            className="h-8 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2.5 text-xs font-semibold capitalize"
                          >
                            <option value="open">open</option>
                            <option value="answered">answered</option>
                            <option value="closed">closed</option>
                          </select>
                        </div>

                        <div className="my-3 max-h-80 space-y-2.5 overflow-y-auto pr-1 apple-scroll">
                          {selectedTicket.messages.map((m) => (
                            <div
                              key={m.id}
                              className={`rounded-xl p-3 text-xs ${
                                m.senderRole === 'admin'
                                  ? 'border border-[#0071E3]/25 bg-[#0071E3]/[0.06]'
                                  : 'border border-black/[0.06] bg-[#FAFAFC]'
                              }`}
                            >
                              <div className="mb-1 flex items-center justify-between text-[10.5px] text-[#6E6E73]">
                                <span className="font-semibold text-[#1D1D1F]">
                                  {m.senderName} ({m.senderRole === 'admin' ? 'Admin' : 'User'})
                                </span>
                                <span>{new Date(m.createdAt).toLocaleString()}</span>
                              </div>
                              <p className="whitespace-pre-wrap leading-relaxed text-[#1D1D1F]">
                                {m.body}
                              </p>
                            </div>
                          ))}
                        </div>

                        <form
                          onSubmit={handleAdminReply}
                          className="mt-auto flex flex-col gap-2 border-t border-black/[0.06] pt-3"
                        >
                          <textarea
                            rows={2}
                            required
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Write official reply to this ticket..."
                            data-testid="admin-ticket-reply-input"
                            className="w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] p-2.5 text-xs focus:border-[#0071E3] focus:bg-white focus:outline-none"
                          />
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              data-testid="admin-ticket-reply-submit"
                              disabled={savingReply}
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0071E3] px-4 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50 cursor-pointer"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>{savingReply ? 'Sending...' : 'Send Reply'}</span>
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 6: AUTH, EMAIL VERIFICATION & GOOGLE SIGN-IN SETUP */}
            {tab === 'auth' && (
              <AdminGoogleAuthPanel authToken={authToken} onToast={showToast} />
            )}
          </>
        )}
      </main>

      {/* MODAL 1: BAN ACCOUNT WITH REASON */}
      {banModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="admin-ban-modal"
          className="fixed inset-0 z-[125] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setBanModalUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-black/[0.1] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
              <div className="flex items-center gap-2 text-[#DC2626]">
                <ShieldAlert className="h-4 w-4" />
                <h3 className="font-ui text-sm font-bold">
                  Suspend Account {banModalUser.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBanModalUser(null)}
                className="text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#6E6E73]">
              Suspending <strong>{banModalUser.name}</strong> ({banModalUser.email}) immediately
              terminates all active sessions and blocks future logins and uploads.
            </p>

            <div className="mt-4">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1.5">
                Suspension Reason
              </label>
              <input
                type="text"
                data-testid="admin-ban-reason-input"
                value={banReasonInput}
                onChange={(e) => setBanReasonInput(e.target.value)}
                className="h-9 w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] px-3 text-xs focus:border-[#DC2626] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanModalUser(null)}
                className="h-9 rounded-xl border border-black/[0.1] px-4 text-xs font-semibold text-[#6E6E73] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="admin-ban-confirm-btn"
                onClick={() => void handleConfirmBanOrUnban(banModalUser, true, banReasonInput)}
                className="h-9 rounded-xl bg-[#DC2626] px-4 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                Confirm Ban
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: SEND DIRECT MESSAGE TO USER (Msg) */}
      {msgModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="admin-msg-modal"
          className="fixed inset-0 z-[125] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setMsgModalUser(null)}
        >
          <form
            onSubmit={handleSendDirectMessage}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-black/[0.1] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
              <div className="flex items-center gap-2 text-[#1D1D1F]">
                <MessageSquare className="h-4 w-4 text-[#0071E3]" />
                <h3 className="font-ui text-sm font-bold">
                  Direct Message to {msgModalUser.name} ({msgModalUser.id})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMsgModalUser(null)}
                className="text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  data-testid="admin-msg-title-input"
                  value={msgTitleInput}
                  onChange={(e) => setMsgTitleInput(e.target.value)}
                  className="h-9 w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] px-3 text-xs focus:border-[#0071E3] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1">
                  Message
                </label>
                <textarea
                  rows={4}
                  required
                  data-testid="admin-msg-body-input"
                  value={msgBodyInput}
                  onChange={(e) => setMsgBodyInput(e.target.value)}
                  placeholder="Write message delivered directly to this user's ClipStudio menu inbox..."
                  className="w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] p-3 text-xs focus:border-[#0071E3] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMsgModalUser(null)}
                className="h-9 rounded-xl border border-black/[0.1] px-4 text-xs font-semibold text-[#6E6E73] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="admin-msg-send-btn"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0071E3] px-4 text-xs font-semibold text-white hover:bg-[#0077ED] cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send Message</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: USER SECURITY & ACTIVITY LOGS (Logs) */}
      {logsModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="admin-user-logs-modal"
          className="fixed inset-0 z-[125] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setLogsModalUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-black/[0.1] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
              <div>
                <h3 className="font-ui text-sm font-bold text-[#1D1D1F]">
                  Account Activity &amp; Security Logs · {logsModalUser.id}
                </h3>
                <p className="text-[11px] text-[#6E6E73]">
                  {logsModalUser.name} ({logsModalUser.email}) · Last IP: {logsModalUser.lastIp || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogsModalUser(null)}
                className="text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-80 overflow-y-auto divide-y divide-black/[0.06] text-xs apple-scroll">
              {securityLogs
                .filter(
                  (l) =>
                    l.userId?.toUpperCase() === logsModalUser.id.toUpperCase() ||
                    l.email === logsModalUser.email
                )
                .map((l) => (
                  <div key={l.id} className="py-2.5 flex items-start justify-between gap-4">
                    <div>
                      <span className="font-mono-tabular text-[10.5px] font-bold uppercase text-[#0071E3]">
                        {l.event}
                      </span>
                      <p className="mt-0.5 text-[#1D1D1F]">{l.detail || l.event}</p>
                    </div>
                    <div className="text-right shrink-0 font-mono-tabular text-[10.5px] text-[#6E6E73]">
                      <p>{new Date(l.timestamp).toLocaleString()}</p>
                      <p>IP: {l.ip || '—'}</p>
                    </div>
                  </div>
                ))}
              {securityLogs.filter(
                (l) =>
                  l.userId?.toUpperCase() === logsModalUser.id.toUpperCase() ||
                  l.email === logsModalUser.email
              ).length === 0 && (
                <p className="py-8 text-center text-[#6E6E73]">
                  No recorded security logs for this account yet.
                </p>
              )}
            </div>

            <div className="mt-4 flex justify-end border-t border-black/[0.06] pt-3">
              <button
                type="button"
                onClick={() => setLogsModalUser(null)}
                className="h-9 rounded-xl bg-[#1D1D1F] px-4 text-xs font-semibold text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: DELETE USER CONFIRMATION */}
      {deleteConfirmUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[125] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setDeleteConfirmUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-black/[0.1] bg-white p-6 shadow-2xl"
          >
            <h3 className="font-ui text-sm font-bold text-[#DC2626]">
              Delete Account {deleteConfirmUser.id}?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#6E6E73]">
              Are you sure you want to permanently remove <strong>{deleteConfirmUser.name}</strong> (
              {deleteConfirmUser.email})? This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmUser(null)}
                className="h-9 rounded-xl border border-black/[0.1] px-4 text-xs font-semibold text-[#6E6E73] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="admin-delete-confirm-btn"
                onClick={() => void handleDeleteUserAccount(deleteConfirmUser)}
                className="h-9 rounded-xl bg-[#DC2626] px-4 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN DEDICATED VISITOR INTELLIGENCE REPORT */}
      {fullscreenVisitor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Visitor Report ${fullscreenVisitor.visitorHash}`}
          data-testid="visitor-fullscreen-report"
          className="fixed inset-0 z-[130] bg-[#0B0C0E] text-white overflow-y-auto flex flex-col"
        >
          {/* Full-Screen Report Header */}
          <header className="sticky top-0 z-10 border-b border-white/10 bg-[#0B0C0E]/92 backdrop-blur-xl px-5 sm:px-10 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                data-testid="close-visitor-report-btn"
                onClick={() => setFullscreenVisitor(null)}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 text-xs font-semibold text-white hover:bg-white/12 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Visitors</span>
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-sm sm:text-base font-bold text-white">
                    Visitor Report · {fullscreenVisitor.visitorHash}
                  </span>
                  <span className="rounded-md bg-[#0071E3]/20 px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-[#60A5FA]">
                    IP: {fullscreenVisitor.ipAddress || '127.0.0.1'}
                  </span>
                </div>
                <p className="text-[11px] text-white/55">
                  Dedicated full-screen session telemetry, network footprint, and chronological path
                  history
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(fullscreenVisitor.ipAddress || '127.0.0.1')}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 font-mono-tabular text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                {copiedId === (fullscreenVisitor.ipAddress || '127.0.0.1') ? (
                  <Check className="h-3.5 w-3.5 text-[#30D158]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-white/60" />
                )}
                <span>Copy IP</span>
              </button>
              <button
                type="button"
                onClick={() => setFullscreenVisitor(null)}
                aria-label="Close visitor report"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-white/70 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Full-Screen Report Body */}
          <div className="mx-auto w-full max-w-6xl flex-1 px-5 sm:px-10 py-8 space-y-8">
            {loadingVisitorReport && (
              <p className="text-xs text-[#60A5FA]">Refreshing live visitor telemetry...</p>
            )}

            {/* Top 4 Telemetry Headline Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#131519] p-5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/50">
                  Client IP Address
                </p>
                <p
                  data-testid="visitor-report-ip"
                  className="mt-2 font-mono-tabular text-2xl font-bold text-[#60A5FA]"
                >
                  {fullscreenVisitor.ipAddress || '127.0.0.1'}
                </p>
                <p className="mt-1 text-[11.5px] text-white/55">
                  Region / TZ: {fullscreenVisitor.countryOrTz || 'UTC'}
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#131519] p-5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/50">
                  Total Time Spent on Site
                </p>
                <p
                  data-testid="visitor-report-duration"
                  className="mt-2 font-mono-tabular text-2xl font-bold text-[#30D158]"
                >
                  {formatDurationSpent(fullscreenVisitor.totalDurationSec)}
                </p>
                <p className="mt-1 text-[11.5px] text-white/55">
                  Across {fullscreenVisitor.visitsCount} page views
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#131519] p-5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/50">
                  Device &amp; Display
                </p>
                <p className="mt-2 font-ui text-xl font-bold text-white">
                  {fullscreenVisitor.deviceLabel}
                </p>
                <p className="mt-1 font-mono-tabular text-[11.5px] text-white/55">
                  Screen: {fullscreenVisitor.screenRes || 'Standard'} · Lang:{' '}
                  {fullscreenVisitor.language || 'en'}
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#131519] p-5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/50">
                  Linked Account &amp; Cookies
                </p>
                <p className="mt-2 font-mono-tabular text-xl font-bold text-white">
                  {fullscreenVisitor.userId || 'Guest Session'}
                </p>
                <p className="mt-1 text-[11.5px] text-white/55">
                  Cookies: {(fullscreenVisitor.cookieConsent || 'active session').toUpperCase()}
                </p>
              </div>
            </div>

            {/* Detailed Environment & Session Dossier Table */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#131519] p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                  <Monitor className="h-4 w-4 text-[#60A5FA]" />
                  <h2 className="font-ui text-sm font-bold">Technical &amp; Network Fingerprint</h2>
                </div>

                <dl className="divide-y divide-white/[0.07] text-xs">
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-white/55">Visitor Fingerprint ID</dt>
                    <dd className="font-mono-tabular font-semibold text-white">
                      {fullscreenVisitor.visitorHash}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-white/55">IP Address</dt>
                    <dd className="font-mono-tabular font-semibold text-[#60A5FA]">
                      {fullscreenVisitor.ipAddress || '127.0.0.1'}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-white/55">First Seen</dt>
                    <dd className="font-mono-tabular text-white">
                      {new Date(fullscreenVisitor.firstSeenAt).toLocaleString()}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-white/55">Last Active</dt>
                    <dd className="font-mono-tabular text-white">
                      {new Date(fullscreenVisitor.lastSeenAt).toLocaleString()}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-white/55">Last Route / Phase</dt>
                    <dd className="font-mono-tabular font-semibold text-[#60A5FA]">
                      {fullscreenVisitor.lastPath}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-white/55">HTTP Referrer</dt>
                    <dd className="truncate max-w-[220px] font-mono-tabular text-white/80">
                      {fullscreenVisitor.referrer || 'Direct entry'}
                    </dd>
                  </div>
                  {fullscreenVisitor.userEmail && (
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-white/55">Authenticated User</dt>
                      <dd className="font-semibold text-white">
                        {fullscreenVisitor.userName} ({fullscreenVisitor.userEmail})
                      </dd>
                    </div>
                  )}
                </dl>

                {fullscreenVisitor.userAgent && (
                  <div className="pt-2 border-t border-white/10">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-white/45">
                      Raw User-Agent Header
                    </p>
                    <p className="mt-1.5 rounded-xl bg-black/40 p-3 font-mono-tabular text-[11px] leading-relaxed text-white/75 break-all">
                      {fullscreenVisitor.userAgent}
                    </p>
                  </div>
                )}
              </div>

              {/* Chronological Session Timeline */}
              <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#131519] p-6">
                <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#30D158]" />
                    <h2 className="font-ui text-sm font-bold">
                      Chronological Session Activity Log
                    </h2>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-white/50">
                    {fullscreenVisitor.timeline?.length ?? 1} events recorded
                  </span>
                </div>

                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1 apple-scroll">
                  {(fullscreenVisitor.timeline && fullscreenVisitor.timeline.length > 0
                    ? fullscreenVisitor.timeline
                    : [
                        {
                          timestamp: fullscreenVisitor.lastSeenAt,
                          type: 'page_view' as const,
                          path: fullscreenVisitor.lastPath,
                          detail: `Visited ${fullscreenVisitor.lastPath} (${fullscreenVisitor.deviceLabel})`,
                        },
                      ]
                  ).map((evt, idx) => (
                    <div
                      key={`${evt.timestamp}-${idx}`}
                      className="flex items-start justify-between gap-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#0071E3]/20 px-2 py-0.5 font-mono-tabular text-[10px] font-bold uppercase text-[#60A5FA]">
                            {evt.type}
                          </span>
                          <span className="font-mono-tabular font-semibold text-white">
                            {evt.path}
                          </span>
                        </div>
                        <p className="text-white/70">{evt.detail || `Active on ${evt.path}`}</p>
                      </div>
                      <span className="shrink-0 font-mono-tabular text-[11px] text-white/50">
                        {new Date(evt.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
