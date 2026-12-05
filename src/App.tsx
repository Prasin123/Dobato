import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Bell, LogOut, MessageSquare } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingView, MarketplaceStats } from './components/LandingView';
import { MarketplaceView } from './components/MarketplaceView';
import { CustomerDashboard } from './components/CustomerDashboard';
import { OperatorDashboard } from './components/OperatorDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { ChatPanel } from './components/ChatPanel';
import { RoleEntryGate } from './components/RoleEntryGate';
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
    loginWithGoogle,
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

  if (!hasEnteredApp) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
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
        <RoleEntryGate
          onEnterRole={(targetView) => {
            setView(targetView);
            setHasEnteredApp(true);
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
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

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single Dobato brand logo button */}
          <button
            type="button"
            onClick={() => setView('landing')}
            aria-label="Dobato Home"
            className="flex items-center shrink-0 focus:outline-none"
          >
            <img
              src="/assets/aistudio/image_172eaead.png"
              alt="Dobato — दोबाटो"
              className="h-9 w-auto object-contain"
            />
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setView('landing')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'landing' ? 'text-slate-900 font-semibold underline underline-offset-4' : ''
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setView('marketplace')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'marketplace' ? 'text-slate-900 font-semibold underline underline-offset-4' : ''
              }`}
            >
              {t.marketplace}
            </button>
            <button
              type="button"
              onClick={() => {
                setView('landing');
                setTimeout(() => document.getElementById('calculator')?.scrollIntoView({ behavior: 'smooth' }), 60);
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.calculator}
            </button>
            <button
              type="button"
              onClick={() => {
                setView('landing');
                setTimeout(() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' }), 60);
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.howItWorks}
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            {dbUser ? (
              <button
                type="button"
                onClick={handleOpenWorkspace}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {t.dashboard}
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={() => setHasEnteredApp(false)}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {t.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Workspace Toolbar below Header (when signed in or navigating mobile) */}
      {(dbUser || authError) && (
        <div className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {dbUser ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">
                    Signed in as <strong className="text-slate-900">{dbUser.fullName || dbUser.email}</strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">|</span>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => handleRoleSwitchView('customer')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        view === 'customer'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Customer
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRoleSwitchView('operator')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        view === 'operator'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Operator
                    </button>
                    {(dbUser.role === 'admin' || dbUser.email.toLowerCase() === 'thprasin32@gmail.com') && (
                      <button
                        type="button"
                        onClick={() => handleRoleSwitchView('admin')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          view === 'admin'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Admin
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveConversationId(null);
                        setView('chat');
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                        view === 'chat'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Messages</span>
                      {unreadMessagesCount > 0 && (
                        <span className="font-mono text-[11px] font-bold text-emerald-700 tabular-nums">
                          ({unreadMessagesCount})
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3 relative">
                  <button
                    type="button"
                    onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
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
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span className="font-mono tabular-nums">{unreadNotificationsCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasEnteredApp(false)}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Role Menu
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      setView('landing');
                      setHasEnteredApp(false);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-700"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 top-8 z-40 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-3 space-y-2">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                        <span className="text-xs font-bold text-slate-900">Notifications</span>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-[11px] text-slate-500"
                        >
                          Close
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <p className="text-xs text-slate-500 py-3 text-center">No notifications yet.</p>
                      ) : (
                        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                          {notifications.map((n) => (
                            <div key={n.id} className="py-2 text-xs">
                              <div className="font-semibold text-slate-900">{n.title}</div>
                              <div className="text-slate-600 mt-0.5">{n.message}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              authError && <div className="text-xs text-red-700 font-medium">{authError}</div>
            )}
          </div>
        </div>
      )}

      {liveNotice && (
        <div className="bg-slate-900 text-white border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-xs">
            <span className="truncate">{liveNotice.text}</span>
            <div className="flex items-center gap-3 shrink-0">
              {liveNotice.conversationId && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveConversationId(liveNotice.conversationId!);
                    setView('chat');
                    setLiveNotice(null);
                  }}
                  className="font-semibold text-emerald-400 hover:text-emerald-300"
                >
                  Open Chat
                </button>
              )}
              <button
                type="button"
                onClick={() => setLiveNotice(null)}
                className="text-slate-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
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
      </main>
    </div>
  );
};

export default function App() {
  const content = (
    <AuthProvider>
      <DobatoShell />
    </AuthProvider>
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
