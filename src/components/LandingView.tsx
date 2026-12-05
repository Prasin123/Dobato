import React, { useMemo, useState } from 'react';
import { ArrowRight, Calculator, CheckCircle2, Map, ShieldCheck, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { estimateTransportPrice, RouteCandidate } from '../shared/matchingEngine';
import {
  FEATURED_CORRIDORS,
  formatDualDate,
  formatNpr,
  TRANSLATIONS,
  VEHICLE_TYPES,
} from '../shared/nepalData';
import { CitySelect } from './CitySelect';
import { LiveTruckMap } from './LiveTruckMap';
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

  // Interactive Price Estimator & Live Matching Preview state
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
    <div className="bg-slate-50">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12">
        {/* Language & Regional Context Utility Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 mb-8">
          <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
            <span>Nepal Shared-Capacity Freight Network</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold">{t.tagline}</span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('ne')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                lang === 'ne' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              नेपाली
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1] [text-wrap:balance]">
                {t.heroHeadline}
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                {t.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleFindTransport}
                  className="px-6 py-3 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>{t.findTransport}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleListVehicle}
                  className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {t.listVehicle}
                </button>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-6">
              <div>
                <div className="text-xs text-slate-500">Example Corridor</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">Pokhara → Kathmandu</div>
                <div className="text-xs text-slate-500 mt-0.5">205 km · Prithvi Highway</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Calendar & Currency</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">NPR · AD &amp; BS</div>
                <div className="text-xs text-slate-500 mt-0.5">Bikram Sambat 2083</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Booking Safeguard</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">Atomic Capacity</div>
                <div className="text-xs text-slate-500 mt-0.5">Zero overbooking lock</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-900">
              <img
                src="/src/assets/images/hero_nepal_highway_truck_1796460406038.jpg"
                alt="Commercial cargo truck traveling Nepal Prithvi Highway"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                <div className="text-xs text-emerald-300 font-medium">
                  Active Return Opportunity · Prithvi Highway
                </div>
                <div className="mt-1 text-lg font-semibold">
                  One vehicle. Outbound freight + Dobato return cargo.
                </div>
                <div className="mt-1 text-xs text-slate-300">
                  Live database inventory across Nepal&apos;s 7 core commercial corridors
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Real Database Stats Strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Active Return Routes</div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.activeReturnRoutes}
            </div>
            <div className="mt-1 text-xs text-slate-500">Listed in marketplace</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Available Return Capacity</div>
            <div className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {stats.totalAvailableCapacityKg.toLocaleString()} kg
            </div>
            <div className="mt-1 text-xs text-slate-500">Ready for partial or full booking</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Open Cargo Requests</div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.openCargoRequests}
            </div>
            <div className="mt-1 text-xs text-slate-500">Farmers &amp; wholesale shippers</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Verified Operators</div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.verifiedOperators}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {stats.totalBookings} total platform bookings
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              How Dobato Turns Empty Return Trips into Freight Revenue
            </h2>
            <p className="mt-3 text-slate-600 text-base">
              Built around Nepal&apos;s highway freight cycles, partial-load flexibility, and transparent NPR negotiations.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01.',
                title: 'List available capacity',
                body: 'Operators register trucks, upload Bluebook & route permits, and publish outbound + return capacity in kg.',
              },
              {
                num: '02.',
                title: 'Find matching cargo',
                body: 'Our 100-point matching engine connects compatible return legs with agricultural and retail loads.',
              },
              {
                num: '03.',
                title: 'Book and transport',
                body: 'Customers negotiate or accept offers; capacity locks atomically and drivers post highway check-ins.',
              },
              {
                num: '04.',
                title: 'Earn from every journey',
                body: 'Customers confirm delivery, rate operators, and turn previously empty return kilometers into income.',
              },
            ].map((step) => (
              <div key={step.num} className="p-6 rounded-xl border border-slate-200 bg-slate-50/60">
                <div className="font-mono text-sm font-semibold text-emerald-700">{step.num}</div>
                <h3 className="mt-2 font-display text-lg font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Nepal Corridors + Live Google Maps Truck Visualizer */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Primary Nepal Freight Corridors
            </h2>
            <p className="mt-2 text-slate-600 text-sm sm:text-base">
              Select a highway corridor or active truck to watch live return movement, speed, and ETA across Nepal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('marketplace')}
            className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Map className="w-4 h-4" />
            <span>Explore Full Marketplace</span>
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
              return (
                <button
                  key={`${c.from}-${c.to}`}
                  type="button"
                  onClick={() => {
                    setSelectedCorridorIdx(idx);
                    if (corridorTripMap[idx]) {
                      onSelectTrip(corridorTripMap[idx]);
                    }
                  }}
                  className={`w-full text-left p-4 rounded-xl border transition-colors flex items-center justify-between gap-4 ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="font-semibold text-sm">
                      {c.from} ↔ {c.to}
                    </div>
                    <div className={`text-xs mt-1 ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                      {c.highway} · {c.distanceKm} km · ~{c.estHours} hrs
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-mono text-xs font-semibold ${isSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {matchingRoutesCount} active
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 space-y-4">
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

      {/* Interactive Price Estimator & Live Matching Preview */}
      <section id="calculator" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 mb-2">
                <Calculator className="w-4 h-4" />
                <span>Dobato Price Estimator &amp; Live Matcher</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Estimate Freight Cost &amp; Test Live Matching
              </h2>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Enter your route and cargo weight to calculate an estimated Dobato return rate in NPR and query compatible vehicles currently scheduled in our PostgreSQL database.
              </p>

              <form onSubmit={runLiveMatchPreview} className="mt-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <CitySelect label="Pickup City" value={pickupCity} onChange={setPickupCity} />
                  <CitySelect label="Delivery City" value={deliveryCity} onChange={setDeliveryCity} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Cargo Weight (kg)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={30000}
                      value={weightKg}
                      onChange={(e) => setWeightKg(Number(e.target.value) || 50)}
                      className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Preferred Vehicle Type
                    </label>
                    <select
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value)}
                      className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      {VEHICLE_TYPES.map((vt) => (
                        <option key={vt.value} value={vt.value}>
                          {vt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5 pt-1">
                  <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={urgent}
                      onChange={(e) => setUrgent(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Urgent dispatch (+15%)</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiresRefrigeration}
                      onChange={(e) => setRequiresRefrigeration(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Requires refrigeration</span>
                  </label>
                </div>

                <div className="p-5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-medium text-slate-500">Estimated Dobato Rate</span>
                    <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {formatNpr(estimate.estimatedNpr)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                    <span>Highway distance: {estimate.distanceKm} km</span>
                    <span className="font-mono">~NPR {estimate.baseRatePerKg}/kg</span>
                  </div>
                  <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                    {t.estimateDisclaimer}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={previewLoading}
                  className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {previewLoading ? 'Evaluating Active Vehicles...' : 'Check Compatible Return Vehicles'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6">
                <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      Matching Engine Results
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Weighted scoring: Route 30% · Capacity 25% · Date 20% · Suitability 15% · Pricing 10%
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-600">
                    {pickupCity} → {deliveryCity}
                  </span>
                </div>

                {previewMatches === null ? (
                  <div className="py-12 text-center">
                    <Truck className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                    <div className="text-sm font-medium text-slate-800">
                      Run a live compatibility check
                    </div>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Click &ldquo;Check Compatible Return Vehicles&rdquo; to match {pickupCity} → {deliveryCity} ({weightKg.toLocaleString()} kg) against real scheduled vehicles.
                    </p>
                  </div>
                ) : previewMatches.length === 0 ? (
                  <div className="py-10 text-center">
                    <div className="text-sm font-medium text-slate-800">
                      No exact return match found right now
                    </div>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Post your cargo request in the Customer Workspace so verified operators on this route receive an instant match alert.
                    </p>
                    <button
                      type="button"
                      onClick={handleFindTransport}
                      className="mt-4 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                    >
                      Post Cargo Request
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {previewMatches.map(({ route, match }) => {
                      const dep = formatDualDate(route.returnDepartureDate, lang);
                      return (
                        <div key={route.id} className="bg-white border border-slate-200 rounded-xl p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                {route.vehicle.makeModel} ·{' '}
                                <span className="font-mono font-medium text-slate-600">
                                  {route.vehicle.registrationNumber}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 mt-1">
                                {route.company?.companyName} · Return: {route.returnOriginCity} →{' '}
                                {route.returnDestinationCity} · Departs {dep.ad} ({dep.bs})
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                                {match.score}% Match
                              </div>
                              <div className="font-mono text-xs text-slate-700 tabular-nums">
                                Est. {formatNpr(match.estimatedPriceNpr)}
                              </div>
                            </div>
                          </div>

                          <p className="mt-3 text-xs text-slate-700 leading-relaxed">{match.explanation}</p>

                          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 font-mono">
                            <span>
                              Route {match.breakdown.route}/30 · Cap {match.breakdown.capacity}/25 · Date{' '}
                              {match.breakdown.date}/20 · Suit {match.breakdown.suitability}/15 · Price{' '}
                              {match.breakdown.pricing}/10
                            </span>
                            <button
                              type="button"
                              onClick={handleFindTransport}
                              className="font-sans font-semibold text-emerald-700 hover:text-emerald-800"
                            >
                              Book Capacity →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Benefits: Farmers/Businesses vs Transport Operators */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="bg-white border border-slate-200 rounded-2xl p-8">
            <div className="text-xs font-semibold text-emerald-700">For Farmers, Cooperatives &amp; Wholesalers</div>
            <h3 className="mt-2 font-display text-2xl font-bold text-slate-900">
              Affordable Intercity Freight Without Hiring a Full Empty Truck
            </h3>
            <ul className="mt-6 space-y-3 text-sm text-slate-600">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>Book partial truck capacity (from 200 kg up) on already-scheduled return journeys.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>Refrigerated &amp; ventilated cargo options for Mustang apples, Chitwan produce, and perishables.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>Negotiate directly with verified transport operators and track highway progress.</span>
              </li>
            </ul>
          </div>

          <div className="bg-slate-900 text-white rounded-2xl p-8">
            <div className="text-xs font-semibold text-emerald-400">For Fleet Owners &amp; Drivers</div>
            <h3 className="mt-2 font-display text-2xl font-bold">
              Turn Unprofitable Empty Return Kilometers Into Cash Flow
            </h3>
            <ul className="mt-6 space-y-3 text-sm text-slate-300">
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>&ldquo;Your Next Return Journey&rdquo; surfaces matched cargo before your driver leaves the drop-off hub.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Accept multiple partial bookings on one return trip without risking capacity overbooking.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>Build verified operator trust scores through Bluebook &amp; route permit verification.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Clearly Labeled Demonstration Testimonials */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Demonstration Scenarios (Sample Platform Accounts)
          </h2>
          <span className="text-xs text-slate-500">
            Clearly labeled demonstration feedback illustrating typical Nepal corridors
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              quote:
                'Instead of paying NPR 24,000 for a dedicated truck from Pokhara to Kathmandu, our cooperative booked 1,500 kg on a returning medium truck for NPR 12,000.',
              name: 'Bikram Thakali (Demo Profile)',
              org: 'Mustang & Pokhara Fresh Produce Cooperative',
            },
            {
              quote:
                'After delivering hardware to Pokhara, our Isuzu NPR used to return empty 4 days a week. Matching Dobato crates now covers diesel and adds profit.',
              name: 'Ramesh Adhikari (Demo Profile)',
              org: 'Himalayan Freight Carriers Pvt. Ltd.',
            },
            {
              quote:
                'Partial-capacity booking lets us send 950 kg of mustard oil cartons from Narayangadh to Kuleshwor on the same day without waiting a week to fill a full truck.',
              name: 'Sunita Shrestha (Demo Profile)',
              org: 'Narayani Retail Distributors',
            },
          ].map((item) => (
            <div key={item.name} className="bg-white border border-slate-200 rounded-xl p-6">
              <p className="text-sm text-slate-700 leading-relaxed">&ldquo;{item.quote}&rdquo;</p>
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="text-sm font-semibold text-slate-900">{item.name}</div>
                <div className="text-xs text-slate-500">{item.org}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <img
              src="/assets/aistudio/image_172eaead.png"
              alt="Dobato — दोबाटो"
              className="h-10 w-auto object-contain mb-2"
            />
            <p className="text-xs text-slate-500 mt-1">
              Every Journey Should Earn · Nepal Shared-Capacity Logistics Platform
            </p>
            <p className="text-xs text-slate-400 mt-2">
              Payment gateways (eSewa, Khalti, Fonepay) and SMS/WhatsApp alerts are structured for API credentials in .env.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600">
            <button type="button" onClick={() => onNavigate('marketplace')} className="hover:text-slate-900">
              Vehicle Marketplace
            </button>
            <button type="button" onClick={handleFindTransport} className="hover:text-slate-900">
              Customer Dashboard
            </button>
            <button type="button" onClick={handleListVehicle} className="hover:text-slate-900">
              Operator Dashboard
            </button>
            <span className="text-slate-400">&copy; {new Date().getFullYear()} Dobato (दोबाटो) Nepal</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
