import React, { useMemo, useState } from 'react';
import { Flag, MessageSquare, Package, Search, Star, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RouteCandidate } from '../shared/matchingEngine';
import { formatDualDate, formatNpr, TRANSLATIONS, VEHICLE_TYPES } from '../shared/nepalData';
import { CitySelect } from './CitySelect';
import { LiveTruckMap } from './LiveTruckMap';
import {
  DEFAULT_DOBATO_TRIPS,
  NEPAL_MAP_SEGMENTS,
  NEPAL_MAP_STOPS,
  resolveRouteStopIds,
  TrackedTrip,
} from '../shared/routeTracking';

interface MarketplaceViewProps {
  routes: RouteCandidate[];
  cargoRequests: any[];
  sampleShipments: any[];
  onRefresh: () => Promise<void>;
  onNavigate: (view: 'landing' | 'marketplace' | 'customer' | 'operator' | 'admin' | 'chat') => void;
  onOpenChat: (context: { vehicleRouteId?: number; cargoRequestId?: number; bookingId?: number }) => Promise<void>;
  elapsedSec: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  speedMultiplier: number;
  onToggleSpeed: () => void;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  routes,
  cargoRequests,
  sampleShipments,
  onNavigate,
  onOpenChat,
  elapsedSec,
  isPlaying,
  onTogglePlay,
  speedMultiplier,
  onToggleSpeed,
}) => {
  const { lang, dbUser, loginWithGoogle, switchRole, apiFetch } = useAuth();
  const t = TRANSLATIONS[lang];

  const [tab, setTab] = useState<'vehicles' | 'cargo' | 'tracking'>('vehicles');
  const [selectedLiveTripId, setSelectedLiveTripId] = useState<string>('tracked-active');
  const [originFilter, setOriginFilter] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [minCapFilter, setMinCapFilter] = useState(0);
  const [onlyRefrigerated, setOnlyRefrigerated] = useState(false);

  const [trackingQuery, setTrackingQuery] = useState(sampleShipments[0]?.trackingNumber || 'TRK-NP-2083-1042');
  const [trackedShipment, setTrackedShipment] = useState<any | null>(sampleShipments[0] || null);
  const [trackingError, setTrackingError] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);

  const [reportDraft, setReportDraft] = useState<{
    cargoRequestId: number;
    reportedUserId: number;
    title: string;
    reason: string;
    details: string;
  } | null>(null);
  const [reportMessage, setReportMessage] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const filteredRoutes = useMemo(() => {
    return routes.filter((r) => {
      if (originFilter && !r.returnOriginCity.toLowerCase().includes(originFilter.toLowerCase())) return false;
      if (destFilter && !r.returnDestinationCity.toLowerCase().includes(destFilter.toLowerCase())) return false;
      if (typeFilter !== 'all' && r.vehicle.vehicleType !== typeFilter) return false;
      if (minCapFilter > 0 && r.availableReturnCapacityKg < minCapFilter) return false;
      if (onlyRefrigerated && !r.vehicle.isRefrigerated) return false;
      return true;
    });
  }, [routes, originFilter, destFilter, typeFilter, minCapFilter, onlyRefrigerated]);

  const trackedTripsList = useMemo<TrackedTrip[]>(() => {
    if (!trackedShipment) return DEFAULT_DOBATO_TRIPS;
    const stopIds = resolveRouteStopIds(trackedShipment.pickupCity || 'Pokhara', trackedShipment.deliveryCity || 'Kathmandu');
    const stageMap: Record<string, TrackedTrip['stage']> = {
      pickup_scheduled: 'Booked',
      picked_up: 'Picked Up',
      in_transit: 'In Transit',
      delivered: 'Delivered',
    };
    const activeTrip: TrackedTrip = {
      id: 'tracked-active',
      label: `${trackedShipment.cargoTitle || 'Tracked Shipment'} · ${trackedShipment.pickupCity} → ${trackedShipment.deliveryCity}`,
      plateNumber: trackedShipment.trackingNumber || 'TRK-NP-2083',
      routeStops: stopIds,
      estimatedTransitMinutes: stopIds.length * 140,
      estimatedArrivalLabel: trackedShipment.estimatedDeliveryAt || '16:30',
      approvalStatus: 'Approved',
      approvalSummary:
        trackedShipment.locationSource === 'gps_hardware'
          ? 'GPS-Verified Hardware'
          : `Last check-in: ${trackedShipment.lastReportedCity || trackedShipment.pickupCity}`,
      stage: stageMap[trackedShipment.currentStatus] || 'In Transit',
    };
    return [activeTrip, ...DEFAULT_DOBATO_TRIPS.slice(0, 2)];
  }, [trackedShipment]);

  const handleLookupTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingQuery.trim()) return;
    setTrackingLoading(true);
    setTrackingError('');
    try {
      const res = await fetch(`/api/shipments/${encodeURIComponent(trackingQuery.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tracking ID not found.');
      setTrackedShipment(data);
    } catch (err: any) {
      setTrackingError(err.message);
      setTrackedShipment(null);
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleBookNow = async () => {
    if (!dbUser) {
      await loginWithGoogle();
      return;
    }
    if (dbUser.role !== 'customer') {
      await switchRole('customer');
    }
    onNavigate('customer');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Nepal Shared-Capacity Marketplace
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Discover verified return vehicles, open agricultural &amp; wholesale cargo, and shipment progress.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('vehicles')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'vehicles' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Available Vehicles ({routes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('cargo')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'cargo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Open Cargo ({cargoRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('tracking')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'tracking' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Track Shipment
          </button>
        </div>
      </div>

      {tab === 'vehicles' && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <CitySelect label="Return Pickup City" value={originFilter} onChange={setOriginFilter} placeholder="Any origin" />
            <CitySelect label="Return Destination" value={destFilter} onChange={setDestFilter} placeholder="Any destination" />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Vehicle Category</label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm"
              >
                <option value="all">All Vehicle Types</option>
                {VEHICLE_TYPES.map((vt) => (
                  <option key={vt.value} value={vt.value}>
                    {vt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Min Capacity (kg)</label>
              <input
                type="number"
                min={0}
                step={250}
                value={minCapFilter}
                onChange={(e) => setMinCapFilter(Number(e.target.value) || 0)}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyRefrigerated}
                  onChange={(e) => setOnlyRefrigerated(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Refrigerated only</span>
              </label>
              {(originFilter || destFilter || typeFilter !== 'all' || minCapFilter > 0 || onlyRefrigerated) && (
                <button
                  type="button"
                  onClick={() => {
                    setOriginFilter('');
                    setDestFilter('');
                    setTypeFilter('all');
                    setMinCapFilter(0);
                    setOnlyRefrigerated(false);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredRoutes.map((route) => {
              const dep = formatDualDate(route.returnDepartureDate, lang);
              const pctUsed = Math.min(
                100,
                Math.round(
                  ((route.vehicle.maxCapacityKg - route.availableReturnCapacityKg) /
                    Math.max(1, route.vehicle.maxCapacityKg)) *
                    100
                )
              );
              const vehicleLabel =
                VEHICLE_TYPES.find((v) => v.value === route.vehicle.vehicleType)?.label ||
                route.vehicle.vehicleType;

              return (
                <div
                  key={route.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                      <img
                        src={route.vehicle.photoUrl}
                        alt={`${route.vehicle.makeModel} ${route.vehicle.registrationNumber}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5">
                      <div className="text-xs text-slate-500">
                        <span>{vehicleLabel}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{route.vehicle.registrationNumber}</span>
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            route.vehicle.approvalStatus === 'approved'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {route.vehicle.approvalStatus === 'approved' ? 'Verified' : 'Pending Review'}
                        </span>
                      </div>

                      <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                        Return: {route.returnOriginCity} → {route.returnDestinationCity}
                      </h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Outbound leg: {route.originCity} → {route.destinationCity} · {route.routeDistanceKm} km
                      </div>

                      <div className="mt-4 pt-4 border-t border-slate-100 space-y-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Available Capacity</span>
                          <span className="font-mono font-bold text-emerald-700 tabular-nums">
                            {route.availableReturnCapacityKg.toLocaleString()} /{' '}
                            {route.vehicle.maxCapacityKg.toLocaleString()} kg
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600"
                            style={{ width: `${100 - pctUsed}%` }}
                          />
                        </div>
                        <div className="flex justify-between pt-1">
                          <span className="text-slate-500">Return Departure</span>
                          <span className="font-medium text-slate-800">
                            {dep.ad} ({dep.bs})
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Pricing</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {route.pricingModel === 'per_kg'
                              ? `NPR ${route.ratePerKgNpr}/kg`
                              : formatNpr(route.fixedPriceNpr)}{' '}
                            {route.isNegotiable ? '· Negotiable' : '· Fixed'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                    <div className="text-xs text-slate-600 flex items-center gap-1 truncate">
                      <Star className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="font-mono font-semibold">
                        {route.vehicle.ratingAvg ? route.vehicle.ratingAvg.toFixed(1) : 'New'}
                      </span>
                      <span className="truncate">· {route.company?.companyName}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(!dbUser || dbUser.id !== route.operatorId) && (
                        <button
                          type="button"
                          onClick={() => onOpenChat({ vehicleRouteId: route.id })}
                          className="px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Message</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleBookNow}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors"
                      >
                        Book Space
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredRoutes.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Truck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-800">No vehicles match your current filters</div>
              <p className="text-xs text-slate-500 mt-1">Try clearing city or capacity filters to see all Nepal return routes.</p>
            </div>
          )}
        </div>
      )}

      {tab === 'cargo' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {cargoRequests.map((cargo) => {
            const pDate = formatDualDate(cargo.pickupDate, lang);
            return (
              <div key={cargo.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img
                      src={
                        cargo.images?.[0]?.imageUrl ||
                        '/src/assets/images/cargo_retail_pallets_1796460406439.jpg'
                      }
                      alt={cargo.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5">
                    <div className="text-xs text-slate-500">
                      <span>{cargo.category.replace('_', ' ')}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{cargo.weightKg.toLocaleString()} kg</span>
                      {cargo.isPerishable && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-amber-700 font-medium">Perishable</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-2 font-display text-lg font-bold text-slate-900">{cargo.title}</h3>
                    <div className="text-xs text-slate-600 mt-1">
                      Route: <span className="font-semibold">{cargo.pickupCity} → {cargo.deliveryCity}</span>
                    </div>
                    <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Pickup Date</span>
                        <span className="text-slate-800">{pDate.ad} ({pDate.bs})</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Customer Budget</span>
                        <span className="font-mono font-bold text-slate-900">{formatNpr(cargo.budgetNpr)}</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 truncate">{cargo.customerName}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {(!dbUser || dbUser.id !== cargo.customerId) && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!dbUser) {
                              await loginWithGoogle();
                              return;
                            }
                            setReportDraft({
                              cargoRequestId: cargo.id,
                              reportedUserId: cargo.customerId,
                              title: cargo.title,
                              reason: 'Misleading cargo details or prohibited goods',
                              details: '',
                            });
                          }}
                          title="Report suspicious listing"
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenChat({ cargoRequestId: cargo.id })}
                          className="px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Message</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        if (!dbUser) {
                          await loginWithGoogle();
                          return;
                        }
                        if (dbUser.role !== 'operator') await switchRole('operator');
                        onNavigate('operator');
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                    >
                      Match Vehicle →
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {cargoRequests.length === 0 && (
            <div className="col-span-full bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Package className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-800">No open cargo requests right now</div>
            </div>
          )}
          {reportMessage && (
            <div className="col-span-full p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
              {reportMessage}
            </div>
          )}
          {reportDraft && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSubmittingReport(true);
                  try {
                    await apiFetch('/api/reports', {
                      method: 'POST',
                      body: JSON.stringify({
                        targetType: 'cargo',
                        cargoRequestId: reportDraft.cargoRequestId,
                        reportedUserId: reportDraft.reportedUserId,
                        reason: reportDraft.reason,
                        details: reportDraft.details,
                      }),
                    });
                    setReportMessage(`Report submitted for "${reportDraft.title}". Platform admins will review it.`);
                    setReportDraft(null);
                  } catch (err: any) {
                    setReportMessage(err.message || 'Failed to submit report.');
                  } finally {
                    setSubmittingReport(false);
                  }
                }}
                className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl"
              >
                <h3 className="font-display text-lg font-bold text-slate-900">Report Cargo Listing</h3>
                <p className="text-xs text-slate-600">Listing: {reportDraft.title}</p>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
                  <input
                    type="text"
                    required
                    value={reportDraft.reason}
                    onChange={(e) => setReportDraft({ ...reportDraft, reason: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Details</label>
                  <textarea
                    rows={3}
                    value={reportDraft.details}
                    onChange={(e) => setReportDraft({ ...reportDraft, details: e.target.value })}
                    placeholder="Provide specific compliance or safety concerns..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setReportDraft(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReport}
                    className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg"
                  >
                    {submittingReport ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {tab === 'tracking' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <form onSubmit={handleLookupTracking} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Enter Dobato Tracking Number
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={trackingQuery}
                  onChange={(e) => setTrackingQuery(e.target.value)}
                  placeholder="TRK-NP-2083-1042"
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={trackingLoading}
                  className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Track</span>
                </button>
              </div>
              {trackingError && <p className="text-xs text-red-600">{trackingError}</p>}
              <p className="text-xs text-slate-500">{t.gpsDisclaimer}</p>
            </form>

            {trackedShipment && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="font-mono text-xs font-semibold text-emerald-700">
                      {trackedShipment.trackingNumber}
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                      {trackedShipment.cargoTitle}
                    </h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {trackedShipment.pickupCity} → {trackedShipment.deliveryCity}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-slate-800 uppercase">
                    {String(trackedShipment.currentStatus).replace('_', ' ')}
                  </span>
                </div>

                <div className="text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Last Reported City</span>
                    <span className="font-semibold text-slate-900">{trackedShipment.lastReportedCity}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Location Source</span>
                    <span className="font-mono text-amber-700 font-medium">
                      {trackedShipment.locationSource === 'gps_hardware'
                        ? 'GPS-Verified Hardware'
                        : 'Manual Driver Check-In'}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-700 mb-3">Chronological Timeline</div>
                  <div className="space-y-3">
                    {(trackedShipment.updates || []).map((u: any) => (
                      <div key={u.id} className="text-xs border-b border-slate-100 pb-2.5 last:border-b-0">
                        <div className="flex items-center justify-between font-semibold text-slate-900">
                          <span className="capitalize">{String(u.status).replace('_', ' ')} · {u.locationName}</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {new Date(u.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-0.5">{u.notes}</p>
                        <span className="text-[11px] text-slate-400">
                          Source: {u.sourceType === 'gps_hardware' ? 'GPS Hardware' : 'Manual Driver Report'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            <LiveTruckMap
              stops={NEPAL_MAP_STOPS}
              segments={NEPAL_MAP_SEGMENTS}
              trips={trackedTripsList}
              activeTripId={
                trackedTripsList.some((tr) => tr.id === selectedLiveTripId)
                  ? selectedLiveTripId
                  : trackedTripsList[0]?.id || 'trip-pkr-ktm'
              }
              onSelectTrip={setSelectedLiveTripId}
              elapsedSec={elapsedSec}
              speedMultiplier={speedMultiplier}
              onToggleSpeed={onToggleSpeed}
              isPlaying={isPlaying}
              onTogglePlay={onTogglePlay}
              heightClass="h-[460px]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
