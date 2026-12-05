import React, { useState } from 'react';
import { ArrowRight, KeyRound, Package, Shield, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface RoleEntryGateProps {
  onEnterRole: (targetView: 'landing' | 'marketplace' | 'customer' | 'operator' | 'admin') => void;
}

export const RoleEntryGate: React.FC<RoleEntryGateProps> = ({ onEnterRole }) => {
  const { dbUser, authError, loginWithGoogle, loginAsRoleDemo, switchRole, setAdminSessionToken, logout, apiFetch } =
    useAuth();

  const [adminPasscode, setAdminPasscode] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');

  const handleDemoOrSwitch = async (role: 'customer' | 'operator' | 'admin') => {
    setLocalError('');
    if (role === 'admin' && !adminPasscode.trim()) {
      setLocalError('Please enter any passcode for Admin (any password/passcode works right now).');
      return;
    }

    setBusyKey(`demo-${role}`);
    try {
      if (dbUser) {
        await switchRole(role, role === 'admin' ? adminPasscode.trim() : undefined);
        if (role === 'admin') {
          const res = await apiFetch<{ adminSessionToken: string }>('/api/admin/verify-session', {
            method: 'POST',
            body: JSON.stringify({ passcode: adminPasscode.trim() }),
          });
          setAdminSessionToken(res.adminSessionToken);
        }
        onEnterRole(role);
      } else {
        const user = await loginAsRoleDemo(role, role === 'admin' ? adminPasscode.trim() : undefined);
        if (user) {
          onEnterRole(role);
        }
      }
    } catch (err: any) {
      setLocalError(err?.message || 'Unable to enter workspace.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleGoogleRole = async (role: 'customer' | 'operator' | 'admin') => {
    setLocalError('');
    if (role === 'admin' && !adminPasscode.trim()) {
      setLocalError('Please enter any passcode before signing in as Admin (any password/passcode works right now).');
      return;
    }

    setBusyKey(`google-${role}`);
    try {
      const user = await loginWithGoogle(role, role === 'admin' ? adminPasscode.trim() : undefined);
      if (user) {
        onEnterRole(role);
      }
    } catch (err: any) {
      setLocalError(err?.message || 'Google sign-in failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto space-y-8">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <img
            src="/assets/aistudio/image_172eaead.png"
            alt="Dobato — दोबाटो"
            className="h-14 w-auto object-contain mx-auto"
          />
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Select Your Dobato Role to Begin
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl mx-auto">
            Choose or log in as a <strong>Customer</strong>, <strong>Transport Operator</strong>, or{' '}
            <strong>Admin</strong> to load the corresponding Nepal shared-capacity logistics workspace.
          </p>

          {dbUser && (
            <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 shadow-sm">
              <span>
                Active session: <strong className="text-slate-900">{dbUser.fullName || dbUser.email}</strong> (
                <span className="capitalize">{dbUser.role}</span>)
              </span>
              <button
                type="button"
                onClick={logout}
                className="font-semibold text-red-700 hover:text-red-800 underline"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>

        {displayError && (
          <div className="max-w-2xl mx-auto p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 text-center">
            {displayError}
          </div>
        )}

        {/* 3 Role Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* 1. Customer */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between shadow-sm hover:border-emerald-300 transition-colors">
            <div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <Package className="w-5 h-5" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-slate-900">Customer</h2>
              <p className="text-xs font-medium text-emerald-700 mt-0.5">
                Farmers, Cooperatives &amp; Businesses
              </p>
              <p className="mt-3 text-xs text-slate-600 leading-relaxed">
                Post cargo requests, review 100-point smart matches, book partial return space in NPR, chat with drivers, and track live delivery progress.
              </p>
            </div>

            <div className="mt-6 space-y-2.5 pt-4 border-t border-slate-100">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleDemoOrSwitch('customer')}
                className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>
                  {busyKey === 'demo-customer'
                    ? 'Loading Customer Workspace...'
                    : dbUser
                      ? 'Open Customer Workspace'
                      : 'Log In as Demo Customer'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {!dbUser && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleGoogleRole('customer')}
                  className="w-full py-2 px-4 border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold rounded-lg transition-colors"
                >
                  {busyKey === 'google-customer' ? 'Signing in...' : 'Sign in with Google as Customer'}
                </button>
              )}
            </div>
          </div>

          {/* 2. Operator */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between shadow-sm hover:border-slate-400 transition-colors">
            <div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-800">
                <Truck className="w-5 h-5" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-slate-900">Transport Operator</h2>
              <p className="text-xs font-medium text-slate-600 mt-0.5">Fleet Owners &amp; Highway Drivers</p>
              <p className="mt-3 text-xs text-slate-600 leading-relaxed">
                Register vehicles and Bluebook permits, publish outbound &amp; return corridors, accept cargo offers, and post highway check-ins.
              </p>
            </div>

            <div className="mt-6 space-y-2.5 pt-4 border-t border-slate-100">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleDemoOrSwitch('operator')}
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>
                  {busyKey === 'demo-operator'
                    ? 'Loading Operator Workspace...'
                    : dbUser
                      ? 'Open Operator Workspace'
                      : 'Log In as Demo Operator'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {!dbUser && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleGoogleRole('operator')}
                  className="w-full py-2 px-4 border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold rounded-lg transition-colors"
                >
                  {busyKey === 'google-operator' ? 'Signing in...' : 'Sign in with Google as Operator'}
                </button>
              )}
            </div>
          </div>

          {/* 3. Admin */}
          <div className="bg-slate-900 text-white border border-slate-800 rounded-2xl p-6 flex flex-col justify-between shadow-sm">
            <div>
              <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-300">
                <Shield className="w-5 h-5" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold">Admin</h2>
              <p className="text-xs font-medium text-teal-300 mt-0.5">Dobato Central Control Panel</p>
              <p className="mt-3 text-xs text-slate-300 leading-relaxed">
                Verify transporters &amp; vehicles, moderate cargo listings, oversee shipments, resolve disputes, inspect analytics, and broadcast alerts.
              </p>

              <div className="mt-4 p-3 rounded-xl bg-slate-800/80 border border-slate-700 space-y-2">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                  <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                  <span>Admin Passcode</span>
                </label>
                <input
                  type="password"
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder="Enter any passcode..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <p className="text-[11px] text-amber-300 leading-snug">
                  Any password / passcode works right now for Admin access.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5 pt-4 border-t border-slate-800">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleDemoOrSwitch('admin')}
                className="w-full py-2.5 px-4 bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>
                  {busyKey === 'demo-admin'
                    ? 'Unlocking Admin Console...'
                    : dbUser
                      ? 'Open Admin Console'
                      : 'Log In as Admin'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {!dbUser && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleGoogleRole('admin')}
                  className="w-full py-2 px-4 border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-xs font-semibold rounded-lg transition-colors"
                >
                  {busyKey === 'google-admin' ? 'Signing in...' : 'Sign in with Google as Admin'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Public Overview & Marketplace Bypass Link */}
        <div className="flex flex-wrap items-center justify-center gap-6 pt-2 text-xs text-slate-600">
          <button
            type="button"
            onClick={() => onEnterRole('landing')}
            className="font-semibold text-slate-700 hover:text-emerald-700 inline-flex items-center gap-1.5"
          >
            <span>Browse Overview &amp; Live Highway Map First</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => onEnterRole('marketplace')}
            className="font-semibold text-slate-700 hover:text-emerald-700 inline-flex items-center gap-1.5"
          >
            <span>Explore Open Marketplace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
