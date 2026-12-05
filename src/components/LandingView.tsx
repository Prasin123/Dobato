import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Calculator, Map, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { estimateTransportPrice, RouteCandidate } from '../shared/matchingEngine';
import {
  FEATURED_CORRIDORS,
  formatDualDate,
  formatNpr,
  getCorridorAdvisory,
  TRANSLATIONS,
  VEHICLE_TYPES,
} from '../shared/nepalData';
import { CitySelect } from './CitySelect';
import { LiveTruckMap } from './LiveTruckMap';
import { EASE_OUT_IOS, GlassSegmentedTabs } from './GlassUI';
import {
  DEFAULT_DOBATO_TRIPS,
  NEPAL_MAP_SEGMENTS,
  NEPAL_MAP_STOPS,
} from '../shared/routeTracking';

export interface MarketplaceStats {
  activeReturnRoutes: number;
  totalAvailableCapacityKg: number;
  openCargoRequests: number;
  verifiedOperators: number;
  completedDeliveries: number;
  totalBookings: number;
}

interface LandingViewProps {
  routes: RouteCandidate[];
  stats: MarketplaceStats;
  onNavigate: (view: 'landing' | 'marketplace' | 'customer' | 'operator' | 'admin') => void;
  elapsedSec: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  speedMultiplier: number;
  onToggleSpeed: () => void;
  activeTripId: string;
  onSelectTrip: (tripId: string) => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  routes,
  stats,
  onNavigate,
  elapsedSec,
  isPlaying,
  onTogglePlay,
  speedMultiplier,
  onToggleSpeed,
  activeTripId,
  onSelectTrip,
}) => {
  const { lang, setLang, dbUser, loginWithGoogle, switchRole } = useAuth();
  const t = TRANSLATIONS[lang];

  const [pickupCity, setPickupCity] = useState('Pokhara');
  const [deliveryCity, setDeliveryCity] = useState('Kathmandu');
  const [weightKg, setWeightKg] = useState(1500);
  const [vehicleType, setVehicleType] = useState('medium_truck');
  const [urgent, setUrgent] = useState(false);
  const [requiresRefrigeration, setRequiresRefrigeration] = useState(false);
  const [previewMatches, setPreviewMatches] = useState<Array<{ route: RouteCandidate; match: any }> | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [selectedCorridorIdx, setSelectedCorridorIdx] = useState(0);

  const estimate = useMemo(
    () =>
      estimateTransportPrice({
        originCity: pickupCity,
        destinationCity: deliveryCity,
        weightKg,
        vehicleType,
        urgent,
      }),
    [pickupCity, deliveryCity, weightKg, vehicleType, urgent]
  );

  const runLiveMatchPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setPreviewLoading(true);
    try {
      const res = await fetch('/api/matches/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pickupCity,
          deliveryCity,
          weightKg,
          volumeM3: Math.max(1, Math.round((weightKg / 240) * 10) / 10),
          pickupDate: '2026-12-08',
          deliveryDeadline: '2026-12-10',
          budgetNpr: Math.round(estimate.estimatedNpr * 1.1),
          requiresRefrigeration,
        }),
      });
      const data = await res.json();
      setPreviewMatches(data.matches || []);
    } catch {
      setPreviewMatches([]);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleFindTransport = async () => {
    if (!dbUser) {
      onNavigate('marketplace');
      return;
    }
    if (dbUser.role !== 'customer') {
      await switchRole('customer');
    }
    onNavigate('customer');
  };

  const handleListVehicle = async () => {
    if (!dbUser) {
      await loginWithGoogle();
      return;
    }
    if (dbUser.role !== 'operator') {
      await switchRole('operator');
    }
    onNavigate('operator');
  };

  const corridorTripMap: Record<number, string> = {
    0: 'trip-pkr-ktm',
    1: 'trip-cht-ktm',
    2: 'trip-btw-ktm',
    3: 'trip-brt-ktm',
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-900/10 mb-8">
          <span className="text-xs font-semibold text-teal-800">{t.tagline}</span>
          <GlassSegmentedTabs
            layoutId="landing-lang-toggle"
            activeId={lang}
            onChange={(next) => setLang(next)}
            items={[
              { id: 'en', label: 'English' },
              { id: 'ne', label: 'नेपाली' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center py-2">
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-950 leading-[1.1] [text-wrap:balance]">
              {t.heroHeadline}
            </h1>
            <p className="mt-4 text-base text-slate-700 leading-relaxed max-w-lg">
              {t.heroSubtitle}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={handleFindTransport}
                className="px-6 py-3 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_24px_-8px_rgba(15,118,110,0.45)] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>{t.findTransport}</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={handleListVehicle}
                className="px-6 py-3 bg-slate-950 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_10px_24px_-10px_rgba(15,23,42,0.45)] transition-colors whitespace-nowrap shrink-0"
              >
                {t.listVehicle}
              </motion.button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="glass-panel relative h-72 sm:h-96 lg:h-[360px] rounded-2xl overflow-hidden bg-slate-900">
              <img
                src="/src/assets/images/hero_nepal_highway_truck_1796460406038.jpg"
                alt="Commercial cargo truck traveling Nepal highway"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 px-4 py-3 rounded-xl bg-slate-950/65 backdrop-blur-xl border border-white/15 text-white">
                <div className="text-sm font-semibold text-white">
                  Pokhara ↔ Kathmandu · Return Freight Network
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column KPI Strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Active Return Routes', value: stats.activeReturnRoutes, accent: false },
            {
              label: 'Available Capacity',
              value: `${stats.totalAvailableCapacityKg.toLocaleString()} kg`,
              accent: true,
            },
            { label: 'Open Cargo', value: stats.openCargoRequests, accent: false },
            { label: 'Verified Operators', value: stats.verifiedOperators, accent: false },
          ].map((item) => (
            <motion.div
              key={item.label}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.16, ease: EASE_OUT_IOS }}
              className="glass-panel rounded-2xl p-5"
            >
              <div className="text-xs font-semibold text-slate-700">{item.label}</div>
              <div
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  item.accent ? 'text-teal-800' : 'text-slate-950'
                }`}
              >
                {item.value}
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-12 border-y border-slate-900/10 bg-white/35 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-bold text-slate-950 tracking-tight">{t.howItWorks}</h2>

          <div className="mt-7 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { num: '01.', title: 'List return space', body: 'Operators publish trucks and open return capacity.' },
              { num: '02.', title: 'Match cargo', body: 'Shippers match loads by route, weight, and date.' },
              { num: '03.', title: 'Book & dispatch', body: 'Agree on NPR pricing and track highway check-ins.' },
              { num: '04.', title: 'Deliver & earn', body: 'Confirm delivery and earn from every return trip.' },
            ].map((step) => (
              <motion.div
                key={step.num}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16, ease: EASE_OUT_IOS }}
                className="glass-panel p-5 rounded-2xl"
              >
                <div className="font-mono text-sm font-bold text-teal-800">{step.num}</div>
                <h3 className="mt-1.5 font-display text-base font-bold text-slate-950">{step.title}</h3>
                <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">{step.body}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Nepal Corridors + Live Map */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <h2 className="font-display text-2xl font-bold text-slate-950 tracking-tight">
            Nepal Freight Corridors
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('marketplace')}
            className="text-sm font-semibold text-teal-800 hover:text-teal-950 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Map className="w-4 h-4" />
            <span>Open Marketplace</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-2.5">
            {FEATURED_CORRIDORS.map((c, idx) => {
              const matchingRoutesCount = routes.filter(
                (r) =>
                  (r.returnOriginCity === c.from && r.returnDestinationCity === c.to) ||
                  (r.returnOriginCity === c.to && r.returnDestinationCity === c.from)
              ).length;
              const isSelected = idx === selectedCorridorIdx;
              const advisory = getCorridorAdvisory(c.from, c.to);
              return (
                <motion.button
                  key={`${c.from}-${c.to}`}
                  type="button"
                  whileTap={{ scale: 0.99 }}
                  onClick={() => {
                    setSelectedCorridorIdx(idx);
                    if (corridorTripMap[idx]) {
                      onSelectTrip(corridorTripMap[idx]);
                    }
                  }}
                  className={`w-full text-left p-4 rounded-2xl transition-all flex items-center justify-between gap-4 ${
                    isSelected
                      ? 'glass-dark text-white'
                      : 'glass-panel text-slate-950 hover:shadow-md'
                  }`}
                >
                  <div>
                    <div className="font-semibold text-sm">
                      {c.from} ↔ {c.to}
                    </div>
                    <div className={`text-xs mt-1 ${isSelected ? 'text-slate-200' : 'text-slate-700'}`}>
                      {c.highway} · {c.distanceKm} km · ~{c.estHours} hrs
                    </div>
                    {advisory?.status === 'caution' && (
                      <div className={`text-[11px] font-medium mt-1 ${isSelected ? 'text-amber-300' : 'text-amber-800'}`}>
                        {lang === 'ne' ? advisory.noteNe : advisory.noteEn}
                      </div>
                    )}
                  </div>
                  <div
                    className={`font-mono text-xs font-bold shrink-0 ${
                      isSelected ? 'text-teal-300' : 'text-teal-800'
                    }`}
                  >
                    {matchingRoutesCount} active
                  </div>
                </motion.button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            <LiveTruckMap
              stops={NEPAL_MAP_STOPS}
              segments={NEPAL_MAP_SEGMENTS}
              trips={DEFAULT_DOBATO_TRIPS}
              activeTripId={activeTripId}
              onSelectTrip={onSelectTrip}
              elapsedSec={elapsedSec}
              speedMultiplier={speedMultiplier}
              onToggleSpeed={onToggleSpeed}
              isPlaying={isPlaying}
              onTogglePlay={onTogglePlay}
              heightClass="h-[430px]"
            />
          </div>
        </div>
      </section>

      {/* Price Estimator & Live Matching Preview */}
      <section id="calculator" className="py-14 border-y border-slate-900/10 bg-white/35 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 glass-panel rounded-2xl p-6">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-800 mb-1.5">
                <Calculator className="w-4 h-4" />
                <span>Price Estimator</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-950 tracking-tight">
                Estimate Freight &amp; Match Vehicles
              </h2>

              <form onSubmit={runLiveMatchPreview} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CitySelect label="Pickup City" value={pickupCity} onChange={setPickupCity} />
                  <CitySelect label="Delivery City" value={deliveryCity} onChange={setDeliveryCity} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Weight (kg)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={30000}
                      value={weightKg}
                      onChange={(e) => setWeightKg(Number(e.target.value) || 50)}
                      className="glass-input w-full px-3 py-2.5 rounded-xl text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Vehicle Type
                    </label>
                    <select
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value)}
                      className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
                    >
                      {VEHICLE_TYPES.map((vt) => (
                        <option key={vt.value} value={vt.value}>
                          {vt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={urgent}
                      onChange={(e) => setUrgent(e.target.checked)}
                      className="rounded border-slate-400 text-teal-700 focus:ring-teal-600"
                    />
                    <span>Urgent (+15%)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiresRefrigeration}
                      onChange={(e) => setRequiresRefrigeration(e.target.checked)}
                      className="rounded border-slate-400 text-teal-700 focus:ring-teal-600"
                    />
                    <span>Refrigerated</span>
                  </label>
                </div>

                <div className="glass-panel-subtle p-4 rounded-xl">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-slate-700">Estimated Rate</span>
                    <span className="font-mono text-2xl font-bold text-slate-950 tabular-nums">
                      {formatNpr(estimate.estimatedNpr)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-700 font-medium">
                    <span>{estimate.distanceKm} km</span>
                    <span className="font-mono">~NPR {estimate.baseRatePerKg}/kg</span>
                  </div>
                </div>

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.985 }}
                  disabled={previewLoading}
                  className="w-full py-3 px-4 bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-colors"
                >
                  {previewLoading ? 'Searching...' : 'Find Compatible Vehicles'}
                </motion.button>
              </form>
            </div>

            <div className="lg:col-span-7">
              <div className="glass-panel rounded-2xl p-6">
                <div className="flex items-center justify-between pb-4 border-b border-slate-900/10">
                  <h3 className="font-display text-lg font-bold text-slate-950">Matching Vehicles</h3>
                  <span className="font-mono text-xs font-semibold text-slate-800">
                    {pickupCity} → {deliveryCity}
                  </span>
                </div>

                {previewMatches === null ? (
                  <div className="py-12 text-center">
                    <Truck className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                    <div className="text-sm font-semibold text-slate-900">
                      Click &ldquo;Find Compatible Vehicles&rdquo; to see matches
                    </div>
                  </div>
                ) : previewMatches.length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <div className="text-sm font-semibold text-slate-900">
                      No exact return vehicles found right now
                    </div>
                    <button
                      type="button"
                      onClick={handleFindTransport}
                      className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl"
                    >
                      Post Cargo Request
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    {previewMatches.map(({ route, match }) => {
                      const dep = formatDualDate(route.returnDepartureDate, lang);
                      return (
                        <motion.div
                          key={route.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.2, ease: EASE_OUT_IOS }}
                          className="glass-panel-subtle rounded-xl p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-bold text-slate-950">
                                {route.vehicle.makeModel} ·{' '}
                                <span className="font-mono font-semibold text-slate-700">
                                  {route.vehicle.registrationNumber}
                                </span>
                              </div>
                              <div className="text-xs text-slate-700 mt-1">
                                {route.company?.companyName} · {route.returnOriginCity} →{' '}
                                {route.returnDestinationCity} · {dep.ad}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono text-base font-bold text-teal-800 tabular-nums">
                                {match.score}% Match
                              </div>
                              <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                                {formatNpr(match.estimatedPriceNpr)}
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 pt-3 border-t border-slate-900/10 flex items-center justify-between gap-3 text-xs">
                            <span className="font-mono text-slate-700">
                              {route.availableReturnCapacityKg.toLocaleString()} kg open
                            </span>
                            <button
                              type="button"
                              onClick={handleFindTransport}
                              className="font-semibold text-teal-800 hover:text-teal-950"
                            >
                              Book Space →
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Glass Footer */}
      <footer className="glass-panel-subtle border-x-0 border-b-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <img
              src="/assets/aistudio/image_172eaead.png"
              alt="Dobato — दोबाटो"
              className="h-9 w-auto object-contain"
            />
            <span className="text-xs font-medium text-slate-700">{t.tagline}</span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-semibold text-slate-800">
            <button type="button" onClick={() => onNavigate('marketplace')} className="hover:text-teal-800 transition-colors">
              Marketplace
            </button>
            <button type="button" onClick={handleFindTransport} className="hover:text-teal-800 transition-colors">
              Customer
            </button>
            <button type="button" onClick={handleListVehicle} className="hover:text-teal-800 transition-colors">
              Operator
            </button>
            <span className="text-slate-600">&copy; {new Date().getFullYear()} Dobato</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
