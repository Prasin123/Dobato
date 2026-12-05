import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Bell, LogOut, MessageSquare } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingView, MarketplaceStats } from './components/LandingView';
import { MarketplaceView } from './components/MarketplaceView';
import { CustomerDashboard } from './components/CustomerDashboard';
import { OperatorDashboard } from './components/OperatorDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { ChatPanel } from './components/ChatPanel';
import { RoleEntryGate } from './components/RoleEntryGate';
import { EASE_OUT_IOS, GlassViewTransition } from './components/GlassUI';
import { TRANSLATIONS } from './shared/nepalData';

type AppView = 'landing' | 'marketplace' | 'customer' | 'operator' | 'admin' | 'chat';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

const DobatoShell: React.FC = () => {
  const {
    dbUser,
    loading: authLoading,
    authError,
    lang,
    setLang,
    logout,
    switchRole,
    unreadNotificationsCount,
    unreadMessagesCount,
    lastWsEvent,
    refreshProfile,
    apiFetch,
  } = useAuth();

  const t = TRANSLATIONS[lang];
  const [hasEnteredApp, setHasEnteredApp] = useState(false);
  const [view, setView] = useState<AppView>('landing');
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [liveNotice, setLiveNotice] = useState<{ text: string; conversationId?: number } | null>(null);
  const [routes, setRoutes] = useState<any[]>([]);
  const [cargoRequests, setCargoRequests] = useState<any[]>([]);
  const [sampleShipments, setSampleShipments] = useState<any[]>([]);
  const [stats, setStats] = useState<MarketplaceStats>({
    activeReturnRoutes: 0,
    totalAvailableCapacityKg: 0,
    openCargoRequests: 0,
    verifiedOperators: 0,
    completedDeliveries: 0,
    totalBookings: 0,
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [activeTripId, setActiveTripId] = useState<string>('trip-pkr-ktm');

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 0.08);
    }, 80);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const loadMarketplace = useCallback(async () => {
    try {
      const res = await fetch('/api/public/marketplace');
      const data = await res.json();
      if (res.ok) {
        setRoutes(data.routes || []);
        setCargoRequests(data.cargoRequests || []);
        setSampleShipments(data.sampleShipments || []);
        if (data.stats) setStats(data.stats);
      }
    } catch (err) {
      console.error('Failed to load marketplace:', err);
    }
  }, []);

  useEffect(() => {
    loadMarketplace();
  }, [loadMarketplace]);

  const loadNotifications = useCallback(async () => {
    if (!dbUser) return;
    try {
      const res = await apiFetch('/api/notifications');
      setNotifications(res.notifications || []);
    } catch {
      // ignore
    }
  }, [apiFetch, dbUser]);

  useEffect(() => {
    if (!lastWsEvent || !dbUser) return;
    if (lastWsEvent.event === 'chat:message') {
      const msg = lastWsEvent.payload?.message;
      const convId = lastWsEvent.payload?.conversationId;
      if (msg && msg.senderId !== dbUser.id && view !== 'chat') {
        setLiveNotice({
          text: `New message: "${String(msg.body || '').slice(0, 72)}"`,
          conversationId: convId,
        });
      }
    } else if (lastWsEvent.event === 'notification:new') {
      const title = lastWsEvent.payload?.title;
      if (title) {
        setLiveNotice({
          text: title,
          conversationId: lastWsEvent.payload?.conversationId,
        });
      }
      if (notifOpen) {
        loadNotifications();
      }
    }
  }, [lastWsEvent, dbUser, view, notifOpen, loadNotifications]);

  const handleOpenChat = async (context: {
    vehicleRouteId?: number;
    cargoRequestId?: number;
    bookingId?: number;
  }) => {
    if (!dbUser) {
      setHasEnteredApp(false);
      return;
    }
    try {
      const res = await apiFetch('/api/conversations', {
        method: 'POST',
        body: JSON.stringify(context),
      });
      if (res.conversation?.id) {
        setActiveConversationId(res.conversation.id);
        setView('chat');
      }
    } catch (err: any) {
      setLiveNotice({ text: err.message || 'Could not open conversation.' });
    }
  };

  const handleOpenWorkspace = async () => {
    if (!dbUser) {
      setHasEnteredApp(false);
      return;
    }
    if (dbUser.role === 'operator') setView('operator');
    else if (dbUser.role === 'admin') setView('admin');
    else setView('customer');
  };

  const handleRoleSwitchView = async (targetRole: 'customer' | 'operator' | 'admin') => {
    if (!dbUser) {
      setHasEnteredApp(false);
      return;
    }
    if (dbUser.role !== targetRole) {
      await switchRole(targetRole);
    }
    setView(targetRole);
  };

  const roleSwitchTabs: Array<{ id: 'customer' | 'operator' | 'admin' | 'chat'; label: string }> = [
    { id: 'customer', label: t.customer },
    { id: 'operator', label: t.operator },
    ...(dbUser && (dbUser.role === 'admin' || dbUser.email.toLowerCase() === 'thprasin32@gmail.com')
      ? [{ id: 'admin' as const, label: t.admin }]
      : []),
    { id: 'chat', label: t.messages },
  ];

  return (
    <div className="min-h-screen flex flex-col dobato-glass-canvas text-slate-900">
      {quotaExceeded && (
        <div className="bg-amber-50/95 backdrop-blur-md border-b border-amber-300 text-amber-950 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <AnimatePresence mode="wait">
        {!hasEnteredApp ? (
          <motion.div
            key="role-entry-gate"
            initial={{ opacity: 0, scale: 0.992 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.992 }}
            transition={{ duration: 0.24, ease: EASE_OUT_IOS }}
            className="flex-1 flex flex-col"
          >
            <RoleEntryGate
              onEnterRole={(targetView) => {
                setView(targetView);
                setHasEnteredApp(true);
              }}
            />
          </motion.div>
        ) : (
          <motion.div
            key="main-app-shell"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.24, ease: EASE_OUT_IOS }}
            className="flex-1 flex flex-col"
          >
            {/* Strict 3-Zone Top Bar Contract — iOS Liquid Glass Header */}
            <header className="sticky top-0 z-30 glass-header">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
                {/* Zone 1: Single Dobato brand logo button */}
                <button
                  type="button"
                  onClick={() => setView('landing')}
                  aria-label="Dobato Home"
                  className="flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-lg"
                >
                  <img
                    src="/assets/aistudio/image_172eaead.png"
                    alt="Dobato — दोबाटो"
                    className="h-9 w-auto object-contain"
                  />
                </button>

                {/* Zone 2: 4 concise single-line nav links */}
                <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-700">
                  {[
                    {
                      id: 'overview',
                      label: t.overview,
                      active: view === 'landing',
                      onClick: () => setView('landing'),
                    },
                    {
                      id: 'marketplace',
                      label: t.marketplace,
                      active: view === 'marketplace',
                      onClick: () => setView('marketplace'),
                    },
                    {
                      id: 'calculator',
                      label: t.calculator,
                      active: false,
                      onClick: () => {
                        setView('landing');
                        setTimeout(
                          () => document.getElementById('calculator')?.scrollIntoView({ behavior: 'smooth' }),
                          80
                        );
                      },
                    },
                    {
                      id: 'how-it-works',
                      label: t.howItWorks,
                      active: false,
                      onClick: () => {
                        setView('landing');
                        setTimeout(
                          () => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' }),
                          80
                        );
                      },
                    },
                  ].map((navItem) => (
                    <button
                      key={navItem.id}
                      type="button"
                      onClick={navItem.onClick}
                      className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded ${
                        navItem.active ? 'text-slate-950' : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <span>{navItem.label}</span>
                      {navItem.active && (
                        <motion.span
                          layoutId="header-nav-underline"
                          transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                          className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-teal-700"
                        />
                      )}
                    </button>
                  ))}
                </nav>

                {/* Zone 3: 1 primary action */}
                <div className="shrink-0">
                  {dbUser ? (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      onClick={handleOpenWorkspace}
                      className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_4px_12px_rgba(15,23,42,0.18)] transition-colors whitespace-nowrap shrink-0"
                    >
                      {t.dashboard}
                    </motion.button>
                  ) : (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      disabled={authLoading}
                      onClick={() => setHasEnteredApp(false)}
                      className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_12px_rgba(15,118,110,0.24)] transition-colors whitespace-nowrap shrink-0"
                    >
                      {t.signIn}
                    </motion.button>
                  )}
                </div>
              </div>
            </header>

            {/* Workspace Toolbar below Header */}
            {(dbUser || authError) && (
              <div className="glass-panel-subtle border-x-0 border-t-0 relative z-20">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  {dbUser ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-xs text-slate-700">
                          Signed in as{' '}
                          <strong className="text-slate-950 font-semibold">
                            {dbUser.fullName || dbUser.email}
                          </strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          |
                        </span>
                        <div className="glass-segmented flex items-center gap-1 p-1 rounded-xl">
                          {roleSwitchTabs.map((item) => {
                            const isActive = view === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  if (item.id === 'chat') {
                                    setActiveConversationId(null);
                                    setView('chat');
                                  } else {
                                    handleRoleSwitchView(item.id);
                                  }
                                }}
                                className={`relative px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                                  isActive ? 'text-slate-950' : 'text-slate-700 hover:text-slate-950'
                                }`}
                              >
                                {isActive && (
                                  <motion.span
                                    layoutId="workspace-role-pill"
                                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                                    className="absolute inset-0 rounded-lg bg-white/95 border border-white shadow-[0_1px_3px_rgba(15,23,42,0.12)]"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="relative z-10 inline-flex items-center gap-1.5">
                                  {item.id === 'chat' && <MessageSquare className="w-3 h-3 text-teal-700" />}
                                  <span>{item.label}</span>
                                  {item.id === 'chat' && unreadMessagesCount > 0 && (
                                    <span className="font-mono text-[11px] font-bold text-teal-800 tabular-nums">
                                      ({unreadMessagesCount})
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-3.5 relative">
                        <button
                          type="button"
                          onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
                          className="text-xs font-semibold text-slate-800 hover:text-teal-800 transition-colors"
                        >
                          {lang === 'en' ? 'नेपाली' : 'English'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = !notifOpen;
                            setNotifOpen(next);
                            if (next) {
                              await loadNotifications();
                              await refreshProfile();
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 hover:text-teal-800 transition-colors"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          <span className="font-mono tabular-nums">{unreadNotificationsCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setHasEnteredApp(false)}
                          className="text-xs font-semibold text-slate-700 hover:text-slate-950 transition-colors"
                        >
                          {t.roleMenu}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await logout();
                            setView('landing');
                            setHasEnteredApp(false);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-red-700 transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t.signOut}</span>
                        </button>

                        <AnimatePresence>
                          {notifOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: 6, scale: 0.97 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 4, scale: 0.97 }}
                              transition={{ duration: 0.16, ease: EASE_OUT_IOS }}
                              className="glass-popover absolute right-0 top-9 z-40 w-80 rounded-2xl p-3.5 space-y-2"
                            >
                              <div className="flex items-center justify-between pb-2 border-b border-slate-200/80">
                                <span className="text-xs font-bold text-slate-950">Notifications</span>
                                <button
                                  type="button"
                                  onClick={() => setNotifOpen(false)}
                                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-950"
                                >
                                  Close
                                </button>
                              </div>
                              {notifications.length === 0 ? (
                                <p className="text-xs text-slate-600 py-3 text-center">No notifications yet.</p>
                              ) : (
                                <div className="max-h-64 overflow-y-auto divide-y divide-slate-200/70">
                                  {notifications.map((n) => (
                                    <div key={n.id} className="py-2 text-xs">
                                      <div className="font-semibold text-slate-950">{n.title}</div>
                                      <div className="text-slate-700 mt-0.5">{n.message}</div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </>
                  ) : (
                    authError && <div className="text-xs text-red-800 font-semibold">{authError}</div>
                  )}
                </div>
              </div>
            )}

            <AnimatePresence>
              {liveNotice && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="glass-dark text-white border-x-0 border-t-0"
                >
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-medium text-slate-100">{liveNotice.text}</span>
                    <div className="flex items-center gap-3 shrink-0">
                      {liveNotice.conversationId && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConversationId(liveNotice.conversationId!);
                            setView('chat');
                            setLiveNotice(null);
                          }}
                          className="font-semibold text-teal-300 hover:text-teal-200"
                        >
                          Open Chat
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLiveNotice(null)}
                        className="text-slate-300 hover:text-white"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Main Content with Liquid Glass Page Transitions */}
            <main className="flex-1">
              <GlassViewTransition viewKey={view}>
                {view === 'landing' && (
                  <LandingView
                    routes={routes}
                    stats={stats}
                    onNavigate={setView}
                    elapsedSec={elapsedSec}
                    isPlaying={isPlaying}
                    onTogglePlay={() => setIsPlaying((p) => !p)}
                    speedMultiplier={speedMultiplier}
                    onToggleSpeed={() => setSpeedMultiplier((s) => (s === 1 ? 2.5 : 1))}
                    activeTripId={activeTripId}
                    onSelectTrip={setActiveTripId}
                  />
                )}
                {view === 'marketplace' && (
                  <MarketplaceView
                    routes={routes}
                    cargoRequests={cargoRequests}
                    sampleShipments={sampleShipments}
                    onRefresh={loadMarketplace}
                    onNavigate={setView}
                    onOpenChat={handleOpenChat}
                    elapsedSec={elapsedSec}
                    isPlaying={isPlaying}
                    onTogglePlay={() => setIsPlaying((p) => !p)}
                    speedMultiplier={speedMultiplier}
                    onToggleSpeed={() => setSpeedMultiplier((s) => (s === 1 ? 2.5 : 1))}
                  />
                )}
                {view === 'customer' && dbUser && (
                  <CustomerDashboard onGlobalRefresh={loadMarketplace} onOpenChat={handleOpenChat} />
                )}
                {view === 'operator' && dbUser && (
                  <OperatorDashboard onGlobalRefresh={loadMarketplace} onOpenChat={handleOpenChat} />
                )}
                {view === 'admin' && dbUser && <AdminDashboard onGlobalRefresh={loadMarketplace} />}
                {view === 'chat' && dbUser && <ChatPanel initialConversationId={activeConversationId} />}
              </GlassViewTransition>
            </main>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function App() {
  const content = (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <DobatoShell />
      </AuthProvider>
    </MotionConfig>
  );

  if (!GOOGLE_MAPS_API_KEY) {
    return content;
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={['marker']} language="en" region="NP">
      {content}
    </APIProvider>
  );
}
