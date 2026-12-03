import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  Copy,
  LifeBuoy,
  LogOut,
  RefreshCw,
  Search,
  Send,
  Shield,
  Users,
} from 'lucide-react';
import type {
  AdminOverviewData,
  AdminUserRow,
  AuthUser,
  SupportTicket,
  SupportTicketStatus,
} from '../types/studio';
import { ClipStudioLogo } from './ClipStudioLogo';

interface AdminDashboardProps {
  authUser: AuthUser;
  authToken: string;
  onBackHome: () => void;
  onSignOut: () => void;
}

type AdminTab = 'overview' | 'users' | 'visitors' | 'tickets';

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec % 60}s`;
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [ticketFilter, setTicketFilter] = useState<'all' | SupportTicketStatus>('all');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [savingReply, setSavingReply] = useState(false);
  const [roleUpdatingId, setRoleUpdatingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const headers = { Authorization: `Bearer ${authToken}` };
    try {
      const [ovRes, usrRes, tktRes] = await Promise.all([
        fetch('/api/admin/overview', { headers, cache: 'no-store' }),
        fetch('/api/admin/users', { headers, cache: 'no-store' }),
        fetch('/api/admin/tickets', { headers, cache: 'no-store' }),
      ]);
      if (ovRes.status === 401 || ovRes.status === 403) {
        throw new Error('Administrator session expired or unauthorized.');
      }
      const ovData = (await ovRes.json()) as { overview?: AdminOverviewData; error?: string };
      const usrData = (await usrRes.json()) as { users?: AdminUserRow[]; error?: string };
      const tktData = (await tktRes.json()) as { tickets?: SupportTicket[]; error?: string };

      if (!ovRes.ok || !ovData.overview) throw new Error(ovData.error || 'Failed to load metrics.');
      if (!usrRes.ok) throw new Error(usrData.error || 'Failed to load users.');
      if (!tktRes.ok) throw new Error(tktData.error || 'Failed to load tickets.');

      setOverview(ovData.overview);
      setUsers(usrData.users ?? []);
      const list = tktData.tickets ?? [];
      setTickets(list);
      setSelectedTicketId((curr) => (curr && list.some((t) => t.id === curr) ? curr : list[0]?.id ?? null));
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
    setRoleUpdatingId(target.id);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setRoleUpdatingId(null);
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
        u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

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
              <Check className="h-3 w-3 text-[#248A3D]" />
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
                label: `Visitors (${overview?.recentVisitors.length ?? 0})`,
                Icon: Activity,
              },
              {
                id: 'tickets',
                label: `Support Inbox${openTicketCount > 0 ? ` (${openTicketCount} open)` : ''}`,
                Icon: LifeBuoy,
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
                      sub: `${overview.stats.adminUsers} admin`,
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
                        <h2 className="font-ui text-sm font-bold">14-Day Traffic &amp; Media Activity</h2>
                        <p className="text-[11px] text-[#6E6E73]">
                          Daily page views vs exports across the last 14 days
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-[#6E6E73]">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2.5 w-2.5 rounded-xs bg-[#0071E3]" /> Views
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2.5 w-2.5 rounded-xs bg-[#30D158]" /> Renders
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
                                  className="w-2 rounded-t bg-[#30D158]"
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

            {/* TAB 2: USERS */}
            {tab === 'users' && (
              <div className="rounded-2xl border border-black/[0.08] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] p-4">
                  <div>
                    <h2 className="font-ui text-sm font-bold">Registered Accounts</h2>
                    <p className="text-[11px] text-[#6E6E73]">
                      Use <span className="font-mono-tabular font-semibold">/setadmin &lt;ID&gt;</span> in server terminal or toggle role below
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search ID (CS-1001), name, email..."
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
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3 text-right">Uploads</th>
                        <th className="px-4 py-3 text-right">Exports</th>
                        <th className="px-4 py-3">Last Active</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06]">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === authUser.id;
                        return (
                          <tr key={u.id} className="hover:bg-[#FAFAFC]">
                            <td className="px-4 py-3 font-mono-tabular font-bold text-[#1D1D1F]">
                              {u.id}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-[#1D1D1F]">{u.name}</p>
                              <p className="text-[11px] text-[#6E6E73]">{u.email}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-md px-2 py-0.5 text-[10.5px] font-semibold uppercase ${
                                  u.role === 'admin'
                                    ? 'bg-[#0071E3]/12 text-[#0071E3]'
                                    : 'bg-black/[0.06] text-[#6E6E73]'
                                }`}
                              >
                                {u.role}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono-tabular">
                              {u.uploadsCount}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-tabular">
                              {u.exportsCount}
                            </td>
                            <td className="px-4 py-3 text-[11px] text-[#6E6E73]">
                              {new Date(u.lastActiveAt).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                disabled={isSelf || roleUpdatingId === u.id}
                                onClick={() => void handleToggleUserRole(u)}
                                className="rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-40 cursor-pointer"
                              >
                                {u.role === 'admin' ? 'Set User' : 'Make Admin'}
                              </button>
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

            {/* TAB 3: VISITORS */}
            {tab === 'visitors' && overview && (
              <div className="rounded-2xl border border-black/[0.08] bg-white overflow-hidden">
                <div className="border-b border-black/[0.06] p-4">
                  <h2 className="font-ui text-sm font-bold">Recent Visitors (Anonymized Hash)</h2>
                  <p className="text-[11px] text-[#6E6E73]">
                    Showing latest {overview.recentVisitors.length} active visitor fingerprints
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-black/[0.06] bg-[#FAFAFC] text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <tr>
                        <th className="px-4 py-3">Visitor ID</th>
                        <th className="px-4 py-3">Device / Browser</th>
                        <th className="px-4 py-3">Last Page</th>
                        <th className="px-4 py-3 text-right">Visits</th>
                        <th className="px-4 py-3">Timezone</th>
                        <th className="px-4 py-3">Last Seen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06]">
                      {overview.recentVisitors.map((v) => (
                        <tr key={v.visitorHash} className="hover:bg-[#FAFAFC]">
                          <td className="px-4 py-3 font-mono-tabular font-semibold">
                            {v.visitorHash}
                          </td>
                          <td className="px-4 py-3">{v.deviceLabel}</td>
                          <td className="px-4 py-3 font-mono-tabular text-[#0071E3]">{v.lastPath}</td>
                          <td className="px-4 py-3 text-right font-mono-tabular">{v.visitsCount}</td>
                          <td className="px-4 py-3 text-[#6E6E73]">{v.countryOrTz || '—'}</td>
                          <td className="px-4 py-3 text-[11px] text-[#6E6E73]">
                            {new Date(v.lastSeenAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                      {overview.recentVisitors.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-[#6E6E73]">
                            No visitors logged yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 4: SUPPORT TICKETS INBOX */}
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
                              {selectedTicket.userId ? ` · User ${selectedTicket.userId}` : ' · Guest'}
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
          </>
        )}
      </main>
    </div>
  );
};
