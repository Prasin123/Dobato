import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, KeyRound, Package, Shield, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EASE_OUT_IOS } from './GlassUI';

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
      setLocalError('Enter any passcode for Admin (any password/passcode works right now).');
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
      setLocalError('Enter any passcode for Admin (any password/passcode works right now).');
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
    <div className="min-h-screen dobato-glass-canvas flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto space-y-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: EASE_OUT_IOS }}
          className="text-center space-y-3"
        >
          <img
            src="/assets/aistudio/image_172eaead.png"
            alt="Dobato — दोबाटो"
            className="h-14 w-auto object-contain mx-auto drop-shadow-sm"
          />
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight [text-wrap:balance]">
            Choose your role
          </h1>

          {dbUser && (
            <div className="glass-panel inline-flex items-center gap-3 px-4 py-2 rounded-xl text-xs text-slate-800">
              <span>
                Signed in: <strong className="text-slate-950">{dbUser.fullName || dbUser.email}</strong> (
                <span className="capitalize font-medium">{dbUser.role}</span>)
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
        </motion.div>

        {displayError && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-xl mx-auto p-3.5 rounded-xl bg-red-50/90 backdrop-blur-md border border-red-300 text-xs font-semibold text-red-900 text-center shadow-sm"
          >
            {displayError}
          </motion.div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* Customer */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04, ease: EASE_OUT_IOS }}
            whileHover={{ y: -3 }}
            className="glass-panel rounded-2xl p-6 flex flex-col justify-between transition-shadow hover:shadow-xl"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-teal-700/10 border border-teal-700/20 flex items-center justify-center text-teal-800">
                <Package className="w-5 h-5" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-slate-950">Customer</h2>
              <p className="mt-1 text-xs text-slate-700">Ship cargo, book return space, and track deliveries.</p>
            </div>

            <div className="mt-6 space-y-2.5 pt-4 border-t border-slate-900/10">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={busyKey !== null}
                onClick={() => handleDemoOrSwitch('customer')}
                className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>
                  {busyKey === 'demo-customer'
                    ? 'Loading...'
                    : dbUser
                      ? 'Open Customer Workspace'
                      : 'Continue as Demo Customer'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
              {!dbUser && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={busyKey !== null}
                  onClick={() => handleGoogleRole('customer')}
                  className="w-full py-2 px-4 glass-panel-subtle hover:bg-white disabled:opacity-60 text-slate-900 text-xs font-semibold rounded-xl transition-colors"
                >
                  {busyKey === 'google-customer' ? 'Signing in...' : 'Sign in with Google'}
                </motion.button>
              )}
            </div>
          </motion.div>

          {/* Operator */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.09, ease: EASE_OUT_IOS }}
            whileHover={{ y: -3 }}
            className="glass-panel rounded-2xl p-6 flex flex-col justify-between transition-shadow hover:shadow-xl"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-slate-900/10 border border-slate-900/15 flex items-center justify-center text-slate-900">
                <Truck className="w-5 h-5" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-slate-950">Transport Operator</h2>
              <p className="mt-1 text-xs text-slate-700">List vehicles, publish return routes, and manage trips.</p>
            </div>

            <div className="mt-6 space-y-2.5 pt-4 border-t border-slate-900/10">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={busyKey !== null}
                onClick={() => handleDemoOrSwitch('operator')}
                className="w-full py-2.5 px-4 bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>
                  {busyKey === 'demo-operator'
                    ? 'Loading...'
                    : dbUser
                      ? 'Open Operator Workspace'
                      : 'Continue as Demo Operator'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
              {!dbUser && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={busyKey !== null}
                  onClick={() => handleGoogleRole('operator')}
                  className="w-full py-2 px-4 glass-panel-subtle hover:bg-white disabled:opacity-60 text-slate-900 text-xs font-semibold rounded-xl transition-colors"
                >
                  {busyKey === 'google-operator' ? 'Signing in...' : 'Sign in with Google'}
                </motion.button>
              )}
            </div>
          </motion.div>

          {/* Admin */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.14, ease: EASE_OUT_IOS }}
            whileHover={{ y: -3 }}
            className="glass-dark text-white rounded-2xl p-6 flex flex-col justify-between"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-teal-400/15 border border-teal-300/30 flex items-center justify-center text-teal-300">
                <Shield className="w-5 h-5" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-white tracking-wide">Admin</h2>
              <p className="mt-1 text-xs text-slate-200">Verify fleets, moderate listings, and view analytics.</p>

              <div className="mt-4 p-3 rounded-xl bg-slate-950/65 border border-white/15 space-y-2">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
                  <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                  <span>Passcode</span>
                </label>
                <input
                  type="password"
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder="Enter any password..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950/90 border border-white/20 text-xs font-mono text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-400"
                />
                <p className="text-[11px] font-medium text-amber-300">Any password works right now.</p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5 pt-4 border-t border-white/15">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={busyKey !== null}
                onClick={() => handleDemoOrSwitch('admin')}
                className="w-full py-2.5 px-4 bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>
                  {busyKey === 'demo-admin'
                    ? 'Unlocking...'
                    : dbUser
                      ? 'Open Admin Console'
                      : 'Log In as Admin'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
              {!dbUser && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={busyKey !== null}
                  onClick={() => handleGoogleRole('admin')}
                  className="w-full py-2 px-4 border border-white/20 bg-white/10 hover:bg-white/15 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors"
                >
                  {busyKey === 'google-admin' ? 'Signing in...' : 'Sign in with Google'}
                </motion.button>
              )}
            </div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, delay: 0.18 }}
          className="flex flex-wrap items-center justify-center gap-6 pt-1 text-xs text-slate-700"
        >
          <button
            type="button"
            onClick={() => onEnterRole('landing')}
            className="font-semibold text-slate-800 hover:text-teal-800 inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Overview &amp; Live Map</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <span aria-hidden="true" className="text-slate-400">
            |
          </span>
          <button
            type="button"
            onClick={() => onEnterRole('marketplace')}
            className="font-semibold text-slate-800 hover:text-teal-800 inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Open Marketplace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      </div>
    </div>
  );
};
