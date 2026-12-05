import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bell, Check, Lock, Shield, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatNpr } from '../shared/nepalData';

interface AdminDashboardProps {
  onGlobalRefresh: () => Promise<void>;
}

type AdminTab =
  | 'overview'
  | 'users'
  | 'vehicles'
  | 'cargo'
  | 'bookings'
  | 'shipments'
  | 'reports'
  | 'analytics'
  | 'announcements'
  | 'permissions';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onGlobalRefresh }) => {
  const { apiFetch, dbUser, adminSessionToken, setAdminSessionToken } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Separate Admin Session Lock state
  const [sessionState, setSessionState] = useState<{
    checked: boolean;
    configured: boolean;
    mode: string;
    sessionValid: boolean;
  }>({ checked: false, configured: false, mode: 'unclaimed', sessionValid: false });
  const [passcodeInput, setPasscodeInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Filters & interactive fields
  const [userQuery, setUserQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('all');
  const [resolutionMap, setResolutionMap] = useState<Record<number, string>>({});
  const [reportNotesMap, setReportNotesMap] = useState<Record<number, string>>({});
  const [cargoModerationNoteMap, setCargoModerationNoteMap] = useState<Record<number, string>>({});

  // Broadcast announcement state
  const [annAudience, setAnnAudience] = useState<'all' | 'customer' | 'operator' | 'single'>('all');
  const [annTargetUserId, setAnnTargetUserId] = useState<number>(0);
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');

  const checkSession = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/session-status');
      setSessionState({ checked: true, ...res });
      return res.sessionValid;
    } catch (err: any) {
      setError(err.message || 'Administrator privileges required.');
      setSessionState({ checked: true, configured: false, mode: 'unclaimed', sessionValid: false });
      return false;
    }
  }, [apiFetch]);

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const valid = await checkSession();
      if (!valid) {
        setLoading(false);
        return;
      }
      const res = await apiFetch('/api/admin/overview');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, checkSession]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin, adminSessionToken]);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlocking(true);
    setError('');
    try {
      const endpoint = sessionState.configured ? '/api/admin/verify-session' : '/api/admin/claim-passcode';
      const res = await apiFetch<{ adminSessionToken: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      setAdminSessionToken(res.adminSessionToken);
      setPasscodeInput('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUnlocking(false);
    }
  };

  const handleUserStatus = async (id: number, patch: { isVerified?: boolean; isSuspended?: boolean; isActive?: boolean }) => {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setBanner(`User account #${id} updated.`);
      await loadAdmin();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleVerifyCompany = async (id: number, status: 'verified' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/companies/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBanner(`Company #${id} marked as ${status}.`);
      await loadAdmin();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleApproveVehicle = async (id: number, status: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/vehicles/${id}/approve`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBanner(`Vehicle #${id} marked as ${status}.`);
      await loadAdmin();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleModerateCargo = async (id: number, action: 'remove' | 'restore') => {
    try {
      await apiFetch(`/api/admin/cargo/${id}/moderate`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          moderationNotes: cargoModerationNoteMap[id] || (action === 'remove' ? 'Removed during admin review.' : ''),
        }),
      });
      setBanner(`Cargo #${id} ${action === 'remove' ? 'removed' : 'restored'}.`);
      await loadAdmin();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleShipmentDelay = async (id: number, isDelayed: boolean) => {
    try {
      await apiFetch(`/api/admin/shipments/${id}/delay`, {
        method: 'PATCH',
        body: JSON.stringify({ isDelayed }),
      });
      setBanner(`Shipment #${id} delay flag ${isDelayed ? 'enabled' : 'cleared'}.`);
      await loadAdmin();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleResolveDispute = async (id: number) => {
    try {
      const notes = resolutionMap[id] || 'Reviewed by Dobato administrator and resolved.';
      await apiFetch(`/api/admin/disputes/${id}/resolve`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved', resolutionNotes: notes }),
      });
      setBanner(`Dispute #${id} resolved.`);
      await loadAdmin();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleResolveReport = async (id: number, status: 'investigating' | 'resolved' | 'dismissed') => {
    try {
      await apiFetch(`/api/admin/reports/${id}/resolve`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminNotes: reportNotesMap[id] || `Marked ${status} by administrator.`,
        }),
      });
      setBanner(`Report #${id} updated to ${status}.`);
      await loadAdmin();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          audience: annAudience,
          targetUserId: annAudience === 'single' ? annTargetUserId : undefined,
          title: annTitle,
          message: annMessage,
        }),
      });
      setAnnTitle('');
      setAnnMessage('');
      setBanner(`Announcement sent to ${res.announcement.recipientsCount} user(s).`);
      await loadAdmin();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Separate Admin Authentication Gate UI
  if (sessionState.checked && !sessionState.sessionValid) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <form
          onSubmit={handlePasscodeSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <Lock className="w-4 h-4" />
            <span>Separate Admin Authentication Required</span>
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            {sessionState.configured ? 'Unlock Admin Control Panel' : 'Set Primary Admin Passcode'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Signed in as {dbUser?.email}. Enter any Admin Console passcode to unlock administrative actions (for now, any password or passcode works).
          </p>
          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Admin Passcode</label>
            <input
              type="password"
              required
              minLength={1}
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder="Enter any passcode..."
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={unlocking}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
          >
            {unlocking ? 'Verifying...' : 'Verify & Open Admin Console'}
          </button>
        </form>
      </div>
    );
  }

  const filteredUsers = (data?.users || []).filter((u: any) => {
    if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
    if (userQuery.trim()) {
      const q = userQuery.toLowerCase();
      return (
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredBookings = (data?.bookings || []).filter(
    (b: any) => bookingStatusFilter === 'all' || b.status === bookingStatusFilter
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            <span>Dobato Central Control Panel · Admin Session Verified</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
            Marketplace Administration &amp; Safety
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setAdminSessionToken(null)}
          className="px-3 py-1.5 border border-slate-300 bg-white text-xs font-semibold text-slate-700 rounded-lg inline-flex items-center gap-1.5 self-start hover:bg-slate-50"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Lock Admin Session</span>
        </button>
      </div>

      {/* Navigation Tabs covering all 10 Admin Modules */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'users', label: 'Users' },
          { id: 'vehicles', label: 'Vehicles & Docs' },
          { id: 'cargo', label: 'Cargo Listings' },
          { id: 'bookings', label: 'Bookings' },
          { id: 'shipments', label: 'Shipments' },
          { id: 'reports', label: `Reports & Disputes (${(data?.analytics?.openDisputes ?? 0) + (data?.analytics?.openReports ?? 0)})` },
          { id: 'analytics', label: 'Analytics' },
          { id: 'announcements', label: 'Announcements' },
          { id: 'permissions', label: 'Roles & Permissions' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as AdminTab)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
          {error}
        </div>
      )}
      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
          {banner}
        </div>
      )}

      {loading && !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading administrative marketplace state...
        </div>
      ) : (
        <>
          {/* 1. Overview Dashboard */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Total Users', val: data?.analytics?.totalUsers ?? 0 },
                  { label: 'Registered Transporters', val: data?.analytics?.registeredTransporters ?? 0 },
                  { label: 'Active Approved Vehicles', val: data?.analytics?.activeVehicles ?? 0 },
                  { label: 'Cargo Requests', val: data?.analytics?.totalCargoRequests ?? 0 },
                  { label: 'Total Bookings', val: data?.analytics?.totalBookings ?? 0 },
                  { label: 'Completed Deliveries', val: data?.analytics?.completedDeliveries ?? 0 },
                  { label: 'Pending Verifications', val: data?.analytics?.pendingVerifications ?? 0, highlight: 'amber' },
                  { label: 'Confirmed Platform GMV', val: formatNpr(data?.analytics?.totalGmvNpr ?? 0), highlight: 'green' },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="text-xs text-slate-500">{kpi.label}</div>
                    <div
                      className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                        kpi.highlight === 'amber'
                          ? 'text-amber-700'
                          : kpi.highlight === 'green'
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {kpi.val}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-semibold text-slate-700">Pending Verifications</div>
                  <p className="text-xs text-slate-500 mt-1">
                    {data?.analytics?.pendingCompanies ?? 0} transport companies and {data?.analytics?.pendingVehicles ?? 0} vehicles awaiting review.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('vehicles')}
                    className="mt-3 text-xs font-semibold text-emerald-700"
                  >
                    Review Submissions →
                  </button>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-semibold text-slate-700">Reports &amp; Disputes</div>
                  <p className="text-xs text-slate-500 mt-1">
                    {data?.analytics?.openDisputes ?? 0} open booking disputes and {data?.analytics?.openReports ?? 0} reported listings/accounts.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('reports')}
                    className="mt-3 text-xs font-semibold text-emerald-700"
                  >
                    Investigate Queue →
                  </button>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs font-semibold text-slate-700">Delayed Shipments Monitor</div>
                  <p className="text-xs text-slate-500 mt-1">
                    {data?.analytics?.delayedShipments ?? 0} shipment(s) flagged or past estimated arrival date.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('shipments')}
                    className="mt-3 text-xs font-semibold text-emerald-700"
                  >
                    Inspect Shipments →
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 2. User Management */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="Search users by name, email, or phone..."
                  className="flex-1 min-w-[220px] px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="all">All Roles</option>
                  <option value="customer">Customers</option>
                  <option value="operator">Operators</option>
                  <option value="admin">Admins</option>
                </select>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Name &amp; Phone</th>
                      <th className="py-3 px-4 font-semibold">Email</th>
                      <th className="py-3 px-4 font-semibold">Role</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u: any) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{u.fullName || 'Unnamed'}</div>
                          <div className="font-mono text-[11px] text-slate-500">{u.phone || 'No phone'}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{u.email}</td>
                        <td className="py-3 px-4 capitalize">{u.role}</td>
                        <td className="py-3 px-4">
                          <span>{u.isVerified ? 'Verified' : 'Unverified'}</span>
                          <span aria-hidden="true"> · </span>
                          <span className={u.isSuspended ? 'text-red-700 font-semibold' : !u.isActive ? 'text-slate-400' : 'text-emerald-700'}>
                            {u.isSuspended ? 'Suspended' : !u.isActive ? 'Deactivated' : 'Active'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {u.role !== 'admin' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleUserStatus(u.id, { isVerified: !u.isVerified })}
                                className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100"
                              >
                                {u.isVerified ? 'Unverify' : 'Verify'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUserStatus(u.id, { isSuspended: !u.isSuspended })}
                                className="px-2.5 py-1 rounded bg-amber-50 text-amber-800 font-semibold"
                              >
                                {u.isSuspended ? 'Unsuspend' : 'Suspend'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUserStatus(u.id, { isActive: !u.isActive })}
                                className="px-2.5 py-1 rounded bg-red-50 text-red-700 font-semibold"
                              >
                                {u.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Vehicle & Company Verification */}
          {tab === 'vehicles' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Transport Companies ({data?.companies?.length || 0})
                </h2>
                <div className="divide-y divide-slate-100">
                  {data?.companies?.map((c: any) => (
                    <div key={c.id} className="py-3.5 flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{c.companyName}</div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono">
                          {c.registrationNumber} · PAN {c.panNumber || 'N/A'} · {c.headquartersCity}
                        </div>
                        <div className="text-xs mt-1 font-semibold capitalize text-slate-700">
                          Status: {c.verificationStatus}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleVerifyCompany(c.id, 'verified')}
                          className="p-1.5 bg-emerald-700 text-white rounded-md hover:bg-emerald-800"
                          title="Verify Company"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyCompany(c.id, 'rejected')}
                          className="p-1.5 bg-red-600 text-white rounded-md hover:bg-red-700"
                          title="Reject Company"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Vehicle Registrations &amp; Documents ({data?.vehicles?.length || 0})
                </h2>
                <div className="divide-y divide-slate-100">
                  {data?.vehicles?.map((v: any) => (
                    <div key={v.id} className="py-3.5 flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          <span className="font-mono">{v.registrationNumber}</span> · {v.makeModel}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {v.companyName} · {v.vehicleType} · Max {v.maxCapacityKg.toLocaleString()} kg
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono">
                          Docs: {v.documents?.map((d: any) => `${d.docType} #${d.documentNumber} (${d.status})`).join(', ') || 'None submitted'}
                        </div>
                        <div className="text-xs mt-1 font-semibold capitalize text-slate-700">
                          Approval: {v.approvalStatus}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApproveVehicle(v.id, 'approved')}
                          className="p-1.5 bg-emerald-700 text-white rounded-md hover:bg-emerald-800"
                          title="Approve Vehicle"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApproveVehicle(v.id, 'rejected')}
                          className="p-1.5 bg-red-600 text-white rounded-md hover:bg-red-700"
                          title="Reject Vehicle"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. Cargo Management & Moderation */}
          {tab === 'cargo' && (
            <div className="space-y-4">
              {data?.cargoRequests?.map((c: any) => (
                <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      <span>{c.customerName}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{c.weightKg.toLocaleString()} kg</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-semibold uppercase text-slate-800">{c.status}</span>
                      {c.reportsCount > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-red-700 font-semibold">{c.reportsCount} open report(s)</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display font-bold text-slate-900 text-base mt-1">{c.title}</h3>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {c.pickupCity} → {c.deliveryCity} · Budget {formatNpr(c.budgetNpr)}
                    </div>
                    {c.moderationNotes && (
                      <div className="text-xs text-red-700 mt-1">Moderation: {c.moderationNotes}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Moderation note..."
                      value={cargoModerationNoteMap[c.id] || ''}
                      onChange={(e) => setCargoModerationNoteMap({ ...cargoModerationNoteMap, [c.id]: e.target.value })}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    {c.status !== 'removed' ? (
                      <button
                        type="button"
                        onClick={() => handleModerateCargo(c.id, 'remove')}
                        className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove Listing</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleModerateCargo(c.id, 'restore')}
                        className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                      >
                        Restore Listing
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 5. Booking Management */}
          {tab === 'bookings' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Platform Bookings ({filteredBookings.length})
                </h2>
                <select
                  value={bookingStatusFilter}
                  onChange={(e) => setBookingStatusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="all">All Statuses</option>
                  {['pending', 'negotiating', 'confirmed', 'pickup_scheduled', 'picked_up', 'in_transit', 'delivered', 'completed', 'cancelled', 'disputed'].map((s) => (
                    <option key={s} value={s}>
                      {s.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Code</th>
                      <th className="py-3 px-4 font-semibold">Cargo &amp; Parties</th>
                      <th className="py-3 px-4 font-semibold">Vehicle</th>
                      <th className="py-3 px-4 font-semibold">Weight</th>
                      <th className="py-3 px-4 font-semibold">Agreed NPR</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBookings.map((b: any) => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">{b.bookingCode}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{b.cargoTitle}</div>
                          <div className="text-slate-500">
                            {b.customerName} ↔ {b.operatorName}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono">{b.vehicleReg}</td>
                        <td className="py-3 px-4 font-mono tabular-nums">{b.bookedWeightKg.toLocaleString()} kg</td>
                        <td className="py-3 px-4 font-mono tabular-nums">{formatNpr(b.agreedPriceNpr)}</td>
                        <td className="py-3 px-4 capitalize font-medium text-slate-800">
                          {String(b.status).replace('_', ' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. Shipment Monitoring */}
          {tab === 'shipments' && (
            <div className="space-y-4">
              {data?.shipments?.map((s: any) => (
                <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono font-bold text-slate-900">{s.trackingNumber}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{s.vehicleRegistration}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="capitalize font-semibold text-emerald-700">{s.currentStatus.replace('_', ' ')}</span>
                      {s.isPotentiallyDelayed && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-red-700 font-semibold">Delayed / Attention</span>
                        </>
                      )}
                    </div>
                    <div className="font-display font-bold text-slate-900 mt-1">
                      {s.cargoTitle} ({s.pickupCity} → {s.deliveryCity})
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Last Check-In: <strong>{s.lastReportedCity}</strong> ({s.locationSource === 'gps_hardware' ? 'GPS' : 'Manual Driver Report'}) · ETA {s.estimatedDeliveryAt}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleShipmentDelay(s.id, !s.isDelayed)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0 ${
                      s.isDelayed
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{s.isDelayed ? 'Clear Delay Flag' : 'Flag Delay'}</span>
                  </button>
                </div>
              ))}
              {(!data?.shipments || data.shipments.length === 0) && (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No active shipments recorded yet.
                </div>
              )}
            </div>
          )}

          {/* 7. Reports & Disputes */}
          {tab === 'reports' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Booking Disputes ({data?.disputes?.length || 0})
                </h2>
                {data?.disputes?.map((d: any) => (
                  <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div>
                      <div className="text-xs font-mono text-slate-500">
                        Booking #{d.bookingId} · Status: {d.status}
                      </div>
                      <h3 className="font-display font-bold text-slate-900 text-sm mt-0.5">{d.reason}</h3>
                      <p className="text-xs text-slate-600 mt-1">{d.description}</p>
                    </div>
                    {d.status !== 'resolved' ? (
                      <div className="flex flex-wrap gap-2 pt-2">
                        <input
                          type="text"
                          placeholder="Resolution notes..."
                          value={resolutionMap[d.id] || ''}
                          onChange={(e) => setResolutionMap({ ...resolutionMap, [d.id]: e.target.value })}
                          className="flex-1 min-w-[160px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleResolveDispute(d.id)}
                          className="px-3.5 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                        >
                          Resolve
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs text-emerald-700 font-medium">
                        Resolution: {d.resolutionNotes}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Reported Accounts &amp; Listings ({data?.reports?.length || 0})
                </h2>
                {data?.reports?.map((r: any) => (
                  <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div>
                      <div className="text-xs text-slate-500">
                        <span className="uppercase font-semibold">{r.targetType}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Reported by {r.reporterName}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="capitalize font-semibold">{r.status}</span>
                      </div>
                      <h3 className="font-display font-bold text-slate-900 text-sm mt-0.5">{r.reason}</h3>
                      <p className="text-xs text-slate-600 mt-1">{r.details}</p>
                      {r.cargoTitle && (
                        <div className="text-xs text-slate-500 mt-1">Cargo: {r.cargoTitle}</div>
                      )}
                    </div>
                    {r.status === 'open' || r.status === 'investigating' ? (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          placeholder="Investigation notes..."
                          value={reportNotesMap[r.id] || ''}
                          onChange={(e) => setReportNotesMap({ ...reportNotesMap, [r.id]: e.target.value })}
                          className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleResolveReport(r.id, 'investigating')}
                            className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                          >
                            Investigate
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolveReport(r.id, 'resolved')}
                            className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolveReport(r.id, 'dismissed')}
                            className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-emerald-700 font-medium">Notes: {r.adminNotes}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. Analytics */}
          {tab === 'analytics' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">Popular Dobato Corridors</h2>
                <div className="space-y-3">
                  {(data?.analytics?.popularRoutes || []).map((r: any) => {
                    const max = Math.max(
                      1,
                      ...(data?.analytics?.popularRoutes || []).map((x: any) => x.trips + x.bookings)
                    );
                    const pct = Math.round(((r.trips + r.bookings) / max) * 100);
                    return (
                      <div key={r.route} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-slate-800">{r.route}</span>
                          <span className="font-mono text-slate-600 tabular-nums">
                            {r.trips} trips · {r.bookings} bookings · {r.capacityKg.toLocaleString()} kg open
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-700" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">Most Active Nepal Hubs</h2>
                  <div className="mt-4 space-y-2.5">
                    {(data?.analytics?.activeLocations || []).map((loc: any) => (
                      <div key={loc.city} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                        <span className="font-medium text-slate-800">{loc.city}</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {loc.activityCount} listings/routes
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-slate-500">Fleet Capacity Utilization</div>
                    <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                      {data?.analytics?.vehicleUtilizationPct ?? 0}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Platform Fee Ledger (5%)</div>
                    <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                      {formatNpr(data?.analytics?.platformFeesNpr ?? 0)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 9. Announcements / Notifications */}
          {tab === 'announcements' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSendAnnouncement}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                  <Bell className="w-4 h-4" />
                  <span>Platform Broadcast Alert</span>
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900">Send Announcement</h2>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Target Audience</label>
                  <select
                    value={annAudience}
                    onChange={(e) => setAnnAudience(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="all">All Active Users</option>
                    <option value="customer">Cargo Owners &amp; Farmers</option>
                    <option value="operator">Transport Operators</option>
                    <option value="single">Specific User</option>
                  </select>
                </div>
                {annAudience === 'single' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Select User</label>
                    <select
                      value={annTargetUserId}
                      onChange={(e) => setAnnTargetUserId(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      <option value={0}>Choose recipient...</option>
                      {(data?.users || []).map((u: any) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName || u.email} ({u.role})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Title</label>
                  <input
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="e.g., Mugling-Narayangadh Night Maintenance Window"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Message</label>
                  <textarea
                    rows={3}
                    required
                    value={annMessage}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    placeholder="Important highway or platform update..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
                >
                  Send Notification Broadcast
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Sent Announcements ({data?.announcements?.length || 0})
                </h2>
                <div className="divide-y divide-slate-100">
                  {(data?.announcements || []).map((a: any) => (
                    <div key={a.id} className="py-3">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-900">{a.title}</span>
                        <span className="font-mono text-slate-400">
                          {a.audience} · {a.recipientsCount} users
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{a.message}</p>
                    </div>
                  ))}
                  {(!data?.announcements || data.announcements.length === 0) && (
                    <p className="text-xs text-slate-500 py-6 text-center">No announcements broadcast yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 10. Admin Roles and Permissions */}
          {tab === 'permissions' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Access Control &amp; Admin Security Boundaries
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-900">Customer Role</div>
                  <p className="text-slate-600">
                    Can post cargo, view compatible vehicles, request bookings, negotiate prices, chat with booking operators, confirm delivery, and file disputes. Blocked from operator mutations and all admin endpoints.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-900">Transport Operator Role</div>
                  <p className="text-slate-600">
                    Can register company, upload vehicles/Bluebook documents, publish return routes, accept bookings atomically, update shipment progress, and chat with cargo owners. Cannot approve own vehicles or access other operators&apos; records.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900 text-white space-y-1.5">
                  <div className="font-bold text-emerald-400">Administrator Role (Dual Gate)</div>
                  <p className="text-slate-300">
                    Requires both authorized Admin account identity and separate scrypt-verified Admin Console passcode session (X-Admin-Session). Normal users cannot escalate to admin or access any /api/admin/* route.
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
