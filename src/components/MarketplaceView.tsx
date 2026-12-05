import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Flag, MessageSquare, Package, Search, Star, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RouteCandidate } from '../shared/matchingEngine';
import { formatDualDate, formatNpr, TRANSLATIONS, VEHICLE_TYPES } from '../shared/nepalData';
import { CitySelect } from './CitySelect';
import { LiveTruckMap } from './LiveTruckMap';
import { EASE_OUT_IOS, GlassModal, GlassSegmentedTabs, GlassViewTransition } from './GlassUI';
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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-900/10">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
            {t.marketplace}
          </h1>
        </div>

        <GlassSegmentedTabs
          layoutId="marketplace-tab"
          activeId={tab}
          onChange={setTab}
          items={[
            { id: 'vehicles', label: `${t.availableVehicles} (${routes.length})` },
            { id: 'cargo', label: `${t.openCargo} (${cargoRequests.length})` },
            { id: 'tracking', label: t.trackShipment },
          ]}
        />
      </div>

      <GlassViewTransition viewKey={tab}>
        {tab === 'vehicles' && (
          <div className="space-y-6">
            {/* Frosted Filter Bar */}
            <div className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
              <CitySelect label="Return Pickup City" value={originFilter} onChange={setOriginFilter} placeholder="Any origin" />
              <CitySelect label="Return Destination" value={destFilter} onChange={setDestFilter} placeholder="Any destination" />
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Vehicle Category</label>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="glass-input w-full px-3 py-2.5 rounded-xl text-sm"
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
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Min Capacity (kg)</label>
                <input
                  type="number"
                  min={0}
                  step={250}
                  value={minCapFilter}
                  onChange={(e) => setMinCapFilter(Number(e.target.value) || 0)}
                  className="glass-input w-full px-3 py-2.5 rounded-xl text-sm font-mono tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between gap-2 pb-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyRefrigerated}
                    onChange={(e) => setOnlyRefrigerated(e.target.checked)}
                    className="rounded border-slate-400 text-teal-700"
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
                    className="text-xs font-semibold text-slate-700 hover:text-slate-950"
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
                  <motion.div
                    key={route.id}
                    whileHover={{ y: -3 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_IOS }}
                    className="glass-panel rounded-2xl overflow-hidden flex flex-col justify-between group"
                  >
                    <div>
                      <div className="aspect-[4/3] bg-slate-200 relative overflow-hidden">
                        <img
                          src={route.vehicle.photoUrl}
                          alt={`${route.vehicle.makeModel} ${route.vehicle.registrationNumber}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      </div>
                      <div className="p-5">
                        <div className="text-xs text-slate-700 font-medium">
                          <span>{vehicleLabel}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono font-semibold">{route.vehicle.registrationNumber}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              route.vehicle.approvalStatus === 'approved'
                                ? 'text-teal-800 font-semibold'
                                : 'text-amber-800 font-semibold'
                            }
                          >
                            {route.vehicle.approvalStatus === 'approved' ? 'Verified' : 'Pending Review'}
                          </span>
                        </div>

                        <h3 className="mt-2 font-display text-lg font-bold text-slate-950">
                          {route.returnOriginCity} → {route.returnDestinationCity}
                        </h3>
                        <div className="text-xs text-slate-700 mt-0.5">
                          {route.routeDistanceKm} km
                          {route.corridorStops && route.corridorStops.length > 0
                            ? ` · via ${route.corridorStops.filter((s) => s !== route.returnOriginCity && s !== route.returnDestinationCity).join(', ')}`
                            : ''}
                          {route.isRecurringWeekly && route.recurringDays?.length
                            ? ` · Weekly (${route.recurringDays.join(', ')})`
                            : ''}
                        </div>

                        <div className="mt-4 pt-4 border-t border-slate-900/10 space-y-2 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-700">Available Capacity</span>
                            <span className="font-mono font-bold text-teal-800 tabular-nums">
                              {route.availableReturnCapacityKg.toLocaleString()} /{' '}
                              {route.vehicle.maxCapacityKg.toLocaleString()} kg
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-900/10 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-700"
                              style={{ width: `${100 - pctUsed}%` }}
                            />
                          </div>
                          <div className="flex justify-between pt-1">
                            <span className="text-slate-700">Return Departure</span>
                            <span className="font-semibold text-slate-900">
                              {dep.ad} ({dep.bs})
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-700">Pricing</span>
                            <span className="font-mono font-bold text-slate-950">
                              {route.pricingModel === 'per_kg'
                                ? `NPR ${route.ratePerKgNpr}/kg`
                                : formatNpr(route.fixedPriceNpr)}{' '}
                              {route.isNegotiable ? '· Negotiable' : '· Fixed'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="glass-panel-subtle border-x-0 border-b-0 px-5 py-3.5 flex items-center justify-between gap-2">
                      <div className="text-xs text-slate-800 font-medium flex items-center gap-1 truncate">
                        <Star className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="font-mono font-bold">
                          {route.vehicle.ratingAvg ? route.vehicle.ratingAvg.toFixed(1) : 'New'}
                        </span>
                        <span className="truncate">· {route.company?.companyName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(!dbUser || dbUser.id !== route.operatorId) && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            onClick={() => onOpenChat({ vehicleRouteId: route.id })}
                            className="px-2.5 py-1.5 glass-input hover:bg-white text-slate-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-teal-700" />
                            <span>{t.message}</span>
                          </motion.button>
                        )}
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={handleBookNow}
                          className="px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors"
                        >
                          {t.bookSpace}
                        </motion.button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {filteredRoutes.length === 0 && (
              <div className="glass-panel rounded-2xl p-12 text-center">
                <Truck className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                <div className="text-sm font-semibold text-slate-900">No matching vehicles</div>
              </div>
            )}
          </div>
        )}

        {tab === 'cargo' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {cargoRequests.map((cargo) => {
              const pDate = formatDualDate(cargo.pickupDate, lang);
              return (
                <motion.div
                  key={cargo.id}
                  whileHover={{ y: -3 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_IOS }}
                  className="glass-panel rounded-2xl overflow-hidden flex flex-col justify-between group"
                >
                  <div>
                    <div className="aspect-[4/3] bg-slate-200 overflow-hidden">
                      <img
                        src={
                          cargo.images?.[0]?.imageUrl ||
                          '/src/assets/images/cargo_retail_pallets_1796460406439.jpg'
                        }
                        alt={cargo.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                    <div className="p-5">
                      <div className="text-xs text-slate-700 font-medium">
                        <span>{cargo.category.replace('_', ' ')}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono font-semibold">{cargo.weightKg.toLocaleString()} kg</span>
                        {cargo.isPerishable && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-amber-800 font-semibold">Perishable</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-2 font-display text-lg font-bold text-slate-950">{cargo.title}</h3>
                      <div className="text-xs text-slate-700 mt-1">
                        Route: <span className="font-semibold text-slate-950">{cargo.pickupCity} → {cargo.deliveryCity}</span>
                      </div>
                      <div className="mt-4 pt-4 border-t border-slate-900/10 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-700">Pickup Date</span>
                          <span className="font-semibold text-slate-900">{pDate.ad} ({pDate.bs})</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-700">Customer Budget</span>
                          <span className="font-mono font-bold text-slate-950">{formatNpr(cargo.budgetNpr)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="glass-panel-subtle border-x-0 border-b-0 px-5 py-3.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 truncate">{cargo.customerName}</span>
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
                            className="p-1.5 text-slate-600 hover:text-red-700 rounded transition-colors"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            onClick={() => onOpenChat({ cargoRequestId: cargo.id })}
                            className="px-2.5 py-1.5 glass-input hover:bg-white text-slate-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-teal-700" />
                            <span>Message</span>
                          </motion.button>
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
                        className="text-xs font-bold text-teal-800 hover:text-teal-950 whitespace-nowrap"
                      >
                        Match Vehicle →
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
            {cargoRequests.length === 0 && (
              <div className="col-span-full glass-panel rounded-2xl p-12 text-center">
                <Package className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                <div className="text-sm font-semibold text-slate-900">No open cargo requests right now</div>
              </div>
            )}
            {reportMessage && (
              <div className="col-span-full p-3.5 rounded-xl bg-emerald-50/90 border border-emerald-300 text-xs font-semibold text-emerald-950">
                {reportMessage}
              </div>
            )}
          </div>
        )}

        {tab === 'tracking' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <form onSubmit={handleLookupTracking} className="glass-panel rounded-2xl p-5 space-y-3">
                <label className="block text-xs font-semibold text-slate-800">
                  Enter Dobato Tracking Number
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={trackingQuery}
                    onChange={(e) => setTrackingQuery(e.target.value)}
                    placeholder="TRK-NP-2083-1042"
                    className="glass-input flex-1 px-3 py-2 rounded-xl text-sm font-mono uppercase"
                  />
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.97 }}
                    disabled={trackingLoading}
                    className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Track</span>
                  </motion.button>
                </div>
                {trackingError && <p className="text-xs font-semibold text-red-700">{trackingError}</p>}
              </form>

              {trackedShipment && (
                <div className="glass-panel rounded-2xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-900/10">
                    <div>
                      <div className="font-mono text-xs font-bold text-teal-800">
                        {trackedShipment.trackingNumber}
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-950 mt-0.5">
                        {trackedShipment.cargoTitle}
                      </h3>
                      <div className="text-xs text-slate-700 mt-0.5">
                        {trackedShipment.pickupCity} → {trackedShipment.deliveryCity}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-900 uppercase">
                      {String(trackedShipment.currentStatus).replace('_', ' ')}
                    </span>
                  </div>

                  <div className="text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-700">Last Reported City</span>
                      <span className="font-bold text-slate-950">{trackedShipment.lastReportedCity}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-700">Location Source</span>
                      <span className="font-mono text-amber-800 font-semibold">
                        {trackedShipment.locationSource === 'gps_hardware'
                          ? 'GPS-Verified Hardware'
                          : trackedShipment.locationSource === 'phone_gps'
                            ? 'Driver Phone GPS'
                            : 'Driver Check-In'}
                      </span>
                    </div>
                  </div>

                  {(trackedShipment.pickupPhotoUrl || trackedShipment.deliveryPhotoUrl) && (
                    <div className="pt-2 flex gap-3">
                      {trackedShipment.pickupPhotoUrl && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">Loading Photo</div>
                          <img src={trackedShipment.pickupPhotoUrl} alt="Loading proof" className="w-20 h-14 object-cover rounded-lg border border-slate-300" />
                        </div>
                      )}
                      {trackedShipment.deliveryPhotoUrl && (
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">Delivery POD</div>
                          <img src={trackedShipment.deliveryPhotoUrl} alt="Delivery proof" className="w-20 h-14 object-cover rounded-lg border border-slate-300" />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-900/10">
                    <div className="text-xs font-semibold text-slate-800 mb-3">Timeline</div>
                    <div className="space-y-3">
                      {(trackedShipment.updates || []).map((u: any) => (
                        <div key={u.id} className="text-xs border-b border-slate-900/10 pb-2.5 last:border-b-0">
                          <div className="flex items-center justify-between font-semibold text-slate-950">
                            <span className="capitalize">{String(u.status).replace('_', ' ')} · {u.locationName}</span>
                            <span className="font-mono text-[11px] text-slate-600">
                              {new Date(u.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-slate-700 mt-0.5">{u.notes}</p>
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
      </GlassViewTransition>

      <GlassModal open={Boolean(reportDraft)} onClose={() => setReportDraft(null)} maxWidthClass="max-w-md">
        {reportDraft && (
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
            className="p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-950">Report Cargo Listing</h3>
            <p className="text-xs text-slate-700">Listing: {reportDraft.title}</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
              <input
                type="text"
                required
                value={reportDraft.reason}
                onChange={(e) => setReportDraft({ ...reportDraft, reason: e.target.value })}
                className="glass-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Details</label>
              <textarea
                rows={3}
                value={reportDraft.details}
                onChange={(e) => setReportDraft({ ...reportDraft, details: e.target.value })}
                placeholder="Provide specific compliance or safety concerns..."
                className="glass-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReportDraft(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-950"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-xl"
              >
                {submittingReport ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </GlassModal>
    </div>
  );
};
