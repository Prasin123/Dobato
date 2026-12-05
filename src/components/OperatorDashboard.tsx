import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, MessageSquare, Plus, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  BOOKING_STATUS_LABELS,
  formatDualDate,
  formatNpr,
  TRANSLATIONS,
  VEHICLE_TYPES,
} from '../shared/nepalData';
import { CitySelect } from './CitySelect';

interface OperatorDashboardProps {
  onGlobalRefresh: () => Promise<void>;
  onOpenChat: (context: { vehicleRouteId?: number; cargoRequestId?: number; bookingId?: number }) => Promise<void>;
}

export const OperatorDashboard: React.FC<OperatorDashboardProps> = ({ onGlobalRefresh, onOpenChat }) => {
  const { dbUser, company, lang, apiFetch, refreshProfile } = useAuth();
  const t = TRANSLATIONS[lang];

  const [tab, setTab] = useState<'return' | 'fleet' | 'schedule' | 'bookings' | 'company'>('return');
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Company form
  const [companyName, setCompanyName] = useState(company?.companyName || '');
  const [regNo, setRegNo] = useState(company?.registrationNumber || '');
  const [panNo, setPanNo] = useState(company?.panNumber || '');
  const [hqCity, setHqCity] = useState(company?.headquartersCity || 'Kathmandu');
  const [contactPhone, setContactPhone] = useState(company?.contactPhone || '+9779841000000');

  // Register Vehicle form
  const [vRegNo, setVRegNo] = useState('');
  const [vType, setVType] = useState('medium_truck');
  const [vMakeModel, setVMakeModel] = useState('');
  const [vMaxCap, setVMaxCap] = useState(5000);
  const [vLength, setVLength] = useState(500);
  const [vWidth, setVWidth] = useState(210);
  const [vHeight, setVHeight] = useState(210);
  const [vCity, setVCity] = useState('Kathmandu');
  const [vRefrig, setVRefrig] = useState(false);
  const [vFragile, setVFragile] = useState(true);
  const [vAgri, setVAgri] = useState(true);
  const [vDocNum, setVDocNum] = useState('');
  const [vDocType, setVDocType] = useState('bluebook');

  // Schedule Return Route form
  const [rVehicleId, setRVehicleId] = useState<number>(0);
  const [rOrigin, setROrigin] = useState('Kathmandu');
  const [rDest, setRDest] = useState('Pokhara');
  const [rRetOrigin, setRRetOrigin] = useState('Pokhara');
  const [rRetDest, setRRetDest] = useState('Kathmandu');
  const [rOutDate, setROutDate] = useState('2026-12-06');
  const [rRetDate, setRRetDate] = useState('2026-12-08');
  const [rArrDate, setRArrDate] = useState('2026-12-09');
  const [rRetCap, setRRetCap] = useState(3000);
  const [rPricingModel, setRPricingModel] = useState<'per_kg' | 'fixed' | 'per_vehicle'>('per_kg');
  const [rRateKg, setRRateKg] = useState(8);
  const [rFixedPrice, setRFixedPrice] = useState(20000);
  const [rMinPrice, setRMinPrice] = useState(4000);
  const [rMinKg, setRMinKg] = useState(250);
  const [rNegotiable, setRNegotiable] = useState(true);

  // Booking negotiation & shipment check-in state
  const [counterOfferMap, setCounterOfferMap] = useState<Record<number, number>>({});
  const [checkinCityMap, setCheckinCityMap] = useState<Record<number, string>>({});
  const [checkinNotesMap, setCheckinNotesMap] = useState<Record<number, string>>({});

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/operator/dashboard');
      setData(res);
      if (res.vehicles?.length > 0 && !rVehicleId) {
        setRVehicleId(res.vehicles[0].id);
        setRRetCap(Math.min(3000, res.vehicles[0].maxCapacityKg));
      }
      if (res.company) {
        setCompanyName(res.company.companyName);
        setRegNo(res.company.registrationNumber);
        setPanNo(res.company.panNumber || '');
        setHqCity(res.company.headquartersCity);
        setContactPhone(res.company.contactPhone);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, rVehicleId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBanner('');
    try {
      await apiFetch('/api/operator/company', {
        method: 'POST',
        body: JSON.stringify({
          companyName,
          registrationNumber: regNo,
          panNumber: panNo,
          headquartersCity: hqCity,
          contactPhone,
        }),
      });
      await refreshProfile();
      await loadDashboard();
      setBanner('Transport company profile saved and queued for admin verification.');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRegisterVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBanner('');
    try {
      const res = await apiFetch('/api/operator/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          registrationNumber: vRegNo,
          vehicleType: vType,
          makeModel: vMakeModel,
          maxCapacityKg: vMaxCap,
          lengthCm: vLength,
          widthCm: vWidth,
          heightCm: vHeight,
          currentCity: vCity,
          isRefrigerated: vRefrig,
          handlesFragile: vFragile,
          handlesAgricultural: vAgri,
          documentType: vDocType,
          documentNumber: vDocNum,
        }),
      });
      setVRegNo('');
      setVMakeModel('');
      setVDocNum('');
      setRVehicleId(res.vehicle.id);
      setRRetCap(Math.min(3000, res.vehicle.maxCapacityKg));
      setBanner('Vehicle registered! Now publish your outbound and return journey.');
      setTab('schedule');
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handlePublishRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBanner('');
    try {
      await apiFetch('/api/operator/routes', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: rVehicleId,
          originCity: rOrigin,
          destinationCity: rDest,
          returnOriginCity: rRetOrigin,
          returnDestinationCity: rRetDest,
          outboundDepartureDate: rOutDate,
          returnDepartureDate: rRetDate,
          estimatedArrivalDate: rArrDate,
          availableReturnCapacityKg: rRetCap,
          pricingModel: rPricingModel,
          ratePerKgNpr: rRateKg,
          fixedPriceNpr: rFixedPrice,
          minPriceNpr: rMinPrice,
          minBookingKg: rMinKg,
          isNegotiable: rNegotiable,
        }),
      });
      setBanner('Return journey published! Matching cargo requests are now highlighted below.');
      setTab('return');
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleBookingAction = async (bookingId: number, action: 'accept' | 'counter' | 'reject') => {
    setError('');
    setBanner('');
    try {
      await apiFetch(`/api/bookings/${bookingId}/negotiate`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          proposedPriceNpr: counterOfferMap[bookingId],
        }),
      });
      setBanner(
        action === 'accept'
          ? 'Booking accepted! Vehicle return capacity updated atomically and tracking ID generated.'
          : `Booking ${action}ed.`
      );
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDriverProgress = async (
    bookingId: number,
    nextStatus: 'pickup_scheduled' | 'picked_up' | 'in_transit' | 'delivered',
    fallbackCity: string
  ) => {
    setError('');
    setBanner('');
    try {
      await apiFetch(`/api/bookings/${bookingId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: nextStatus,
          locationName: checkinCityMap[bookingId] || fallbackCity,
          notes: checkinNotesMap[bookingId] || `Driver status update: ${nextStatus.replace('_', ' ')}`,
        }),
      });
      setBanner(`Shipment status updated to ${nextStatus.replace('_', ' ')}.`);
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-emerald-700">
            Transport Operator Workspace ·{' '}
            {data?.company?.verificationStatus === 'verified' ? 'Verified Company' : 'Verification Pending'}
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
            {data?.company?.companyName || dbUser?.fullName || 'Operator Fleet Console'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {[
            { id: 'return', label: 'Next Return Journey' },
            { id: 'fleet', label: 'Fleet & Docs' },
            { id: 'schedule', label: 'Publish Route' },
            { id: 'bookings', label: 'Bookings & Tracking' },
            { id: 'company', label: 'Company Profile' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as any)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Registered Vehicles</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data?.metrics?.totalVehicles ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Trips</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data?.metrics?.activeTrips ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Available Return Capacity</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {(data?.metrics?.totalAvailableReturnKg ?? 0).toLocaleString()} kg
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Confirmed Dobato Earnings</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatNpr(data?.metrics?.earningsNpr ?? 0)}
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading fleet and return journey opportunities...
        </div>
      ) : (
        <>
          {/* Prominent Section: "Your Next Return Journey" */}
          {tab === 'return' && (
            <div className="space-y-6">
              <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-emerald-400">Live Capacity Spotlight</div>
                    <h2 className="font-display text-2xl font-bold mt-1">{t.nextReturnJourney}</h2>
                    <p className="text-sm text-slate-300 mt-1">
                      Empty return capacity ready to convert into freight income with automatically matched customer loads.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTab('fleet')}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg"
                    >
                      + Register Vehicle
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('schedule')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                    >
                      + Add Return Route
                    </button>
                  </div>
                </div>

                {data?.nextReturnOpportunities?.length === 0 ? (
                  <div className="mt-6 p-6 rounded-xl bg-slate-800/70 border border-slate-700 text-sm text-slate-300">
                    No active return trips scheduled yet. Register a vehicle and publish your next outbound + return route to unlock matching cargo requests.
                  </div>
                ) : (
                  <div className="mt-6 space-y-5">
                    {data.nextReturnOpportunities.map(({ route, matches }: any) => {
                      const depDual = formatDualDate(route.returnDepartureDate, lang);
                      return (
                        <div
                          key={route.id}
                          className="rounded-xl bg-white text-slate-900 p-5 border border-slate-200 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                            <div>
                              <div className="text-xs text-slate-500">
                                <span className="font-mono font-semibold text-slate-800">
                                  {route.vehicle.registrationNumber}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span>{route.vehicle.makeModel}</span>
                                <span aria-hidden="true"> · </span>
                                <span>Outbound: {route.originCity} → {route.destinationCity}</span>
                              </div>
                              <h3 className="mt-1 font-display text-xl font-bold text-slate-900">
                                Return: {route.returnOriginCity} → {route.returnDestinationCity}
                              </h3>
                              <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                                <Calendar className="w-3.5 h-3.5" />
                                <span>
                                  Departs {depDual.ad} ({depDual.bs}) · {route.routeDistanceKm} km
                                </span>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-xs text-slate-500">Available Return Capacity</div>
                              <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                                {route.availableReturnCapacityKg.toLocaleString()} kg
                              </div>
                              <div className="text-xs text-slate-500 font-mono">
                                Min booking {route.minBookingKg} kg
                              </div>
                            </div>
                          </div>

                          <div>
                            <div className="text-xs font-semibold text-slate-700 mb-2.5">
                              Compatible Cargo Requests ({matches.length})
                            </div>
                            {matches.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                Waiting for customer cargo along {route.returnOriginCity} → {route.returnDestinationCity}.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {matches.map(({ cargo, match }: any) => (
                                  <div
                                    key={cargo.id}
                                    className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-3"
                                  >
                                    <div>
                                      <div className="text-xs font-bold text-slate-900">{cargo.title}</div>
                                      <div className="text-xs text-slate-600 mt-0.5">
                                        {cargo.pickupCity} → {cargo.deliveryCity} ·{' '}
                                        <span className="font-mono">{cargo.weightKg.toLocaleString()} kg</span>
                                      </div>
                                      <div className="text-[11px] text-slate-500 mt-1">
                                        Budget: {formatNpr(cargo.budgetNpr)} · Est. {formatNpr(match.estimatedPriceNpr)}
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0 space-y-1.5">
                                      <div>
                                        <div className="font-mono text-sm font-bold text-emerald-700">
                                          {match.score}%
                                        </div>
                                        <div className="text-[11px] text-slate-500">Match</div>
                                      </div>
                                      {(!dbUser || dbUser.id !== cargo.customerId) && (
                                        <button
                                          type="button"
                                          onClick={() => onOpenChat({ cargoRequestId: cargo.id })}
                                          className="px-2.5 py-1 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-semibold rounded-md inline-flex items-center gap-1"
                                        >
                                          <MessageSquare className="w-3 h-3" />
                                          <span>Message</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'fleet' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <form
                onSubmit={handleRegisterVehicle}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-bold text-slate-900">Register Vehicle &amp; Documents</h2>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Registration Number</label>
                  <input
                    type="text"
                    required
                    value={vRegNo}
                    onChange={(e) => setVRegNo(e.target.value)}
                    placeholder="e.g., BA 3 KHA 7120"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono uppercase"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Vehicle Category</label>
                    <select
                      value={vType}
                      onChange={(e) => setVType(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      {VEHICLE_TYPES.map((vt) => (
                        <option key={vt.value} value={vt.value}>
                          {vt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Max Capacity (kg)</label>
                    <input
                      type="number"
                      required
                      min={200}
                      value={vMaxCap}
                      onChange={(e) => setVMaxCap(Number(e.target.value) || 1000)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Make &amp; Model</label>
                  <input
                    type="text"
                    required
                    value={vMakeModel}
                    onChange={(e) => setVMakeModel(e.target.value)}
                    placeholder="e.g., Isuzu NPR 75 / Tata LPT 1109"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Length cm</label>
                    <input
                      type="number"
                      value={vLength}
                      onChange={(e) => setVLength(Number(e.target.value) || 400)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Width cm</label>
                    <input
                      type="number"
                      value={vWidth}
                      onChange={(e) => setVWidth(Number(e.target.value) || 200)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Height cm</label>
                    <input
                      type="number"
                      value={vHeight}
                      onChange={(e) => setVHeight(Number(e.target.value) || 200)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>
                <CitySelect label="Current Base City" value={vCity} onChange={setVCity} />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Document Type</label>
                    <select
                      value={vDocType}
                      onChange={(e) => setVDocType(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      <option value="bluebook">Bluebook</option>
                      <option value="route_permit">Route Permit</option>
                      <option value="insurance">Insurance</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Document Number</label>
                    <input
                      type="text"
                      value={vDocNum}
                      onChange={(e) => setVDocNum(e.target.value)}
                      placeholder="BB-KTM-2083"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-700 pt-1">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={vRefrig} onChange={(e) => setVRefrig(e.target.checked)} />
                    <span>Refrigerated</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={vFragile} onChange={(e) => setVFragile(e.target.checked)} />
                    <span>Handles Fragile</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={vAgri} onChange={(e) => setVAgri(e.target.checked)} />
                    <span>Agro Produce</span>
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Register Vehicle</span>
                </button>
              </form>

              <div className="lg:col-span-7 space-y-4">
                <h2 className="font-display text-lg font-bold text-slate-900">Your Fleet ({data?.vehicles?.length || 0})</h2>
                {data?.vehicles?.map((v: any) => (
                  <div key={v.id} className="bg-white border border-slate-200 rounded-xl p-4 flex gap-4 items-center">
                    <img
                      src={v.photoUrl}
                      alt={v.makeModel}
                      referrerPolicy="no-referrer"
                      className="w-24 h-20 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">{v.registrationNumber}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{v.vehicleType.replace('_', ' ')}</span>
                        <span aria-hidden="true"> · </span>
                        <span className={v.approvalStatus === 'approved' ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
                          {v.approvalStatus}
                        </span>
                      </div>
                      <div className="font-display font-bold text-slate-900 truncate">{v.makeModel}</div>
                      <div className="text-xs text-slate-600 mt-1 font-mono">
                        Cap: {v.availableCapacityKg.toLocaleString()} / {v.maxCapacityKg.toLocaleString()} kg · {v.volumeM3} m³
                      </div>
                    </div>
                  </div>
                ))}
                {(!data?.vehicles || data.vehicles.length === 0) && (
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                    No vehicles registered yet. Use the form on the left to add your first truck.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'schedule' && (
            <form onSubmit={handlePublishRoute} className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Publish Outbound &amp; Return Journey</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Specify your outbound trip and return leg capacity so Dobato can match return cargo automatically.
                </p>
              </div>

              {(!data?.vehicles || data.vehicles.length === 0) ? (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  Register at least one vehicle in Fleet &amp; Docs before publishing a return route.
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Select Vehicle</label>
                    <select
                      value={rVehicleId}
                      onChange={(e) => setRVehicleId(Number(e.target.value))}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      {data.vehicles.map((v: any) => (
                        <option key={v.id} value={v.id}>
                          {v.registrationNumber} — {v.makeModel} (Max {v.maxCapacityKg.toLocaleString()} kg)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <CitySelect label="Outbound Origin" value={rOrigin} onChange={setROrigin} />
                    <CitySelect label="Outbound Destination" value={rDest} onChange={(val) => { setRDest(val); setRRetOrigin(val); }} />
                    <CitySelect label="Return Pickup City" value={rRetOrigin} onChange={setRRetOrigin} />
                    <CitySelect label="Return Destination City" value={rRetDest} onChange={setRRetDest} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Outbound Departure</label>
                      <input
                        type="date"
                        value={rOutDate}
                        onChange={(e) => setROutDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Return Departure</label>
                      <input
                        type="date"
                        value={rRetDate}
                        onChange={(e) => setRRetDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Est. Return Arrival</label>
                      <input
                        type="date"
                        value={rArrDate}
                        onChange={(e) => setRArrDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Available Return (kg)</label>
                      <input
                        type="number"
                        required
                        min={50}
                        value={rRetCap}
                        onChange={(e) => setRRetCap(Number(e.target.value) || 500)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Pricing Model</label>
                      <select
                        value={rPricingModel}
                        onChange={(e) => setRPricingModel(e.target.value as any)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                      >
                        <option value="per_kg">Per Kilogram (NPR/kg)</option>
                        <option value="fixed">Fixed Lot Price</option>
                        <option value="per_vehicle">Per Full Vehicle</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        {rPricingModel === 'per_kg' ? 'Rate (NPR/kg)' : 'Fixed Price (NPR)'}
                      </label>
                      {rPricingModel === 'per_kg' ? (
                        <input
                          type="number"
                          value={rRateKg}
                          onChange={(e) => setRRateKg(Number(e.target.value) || 5)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                        />
                      ) : (
                        <input
                          type="number"
                          value={rFixedPrice}
                          onChange={(e) => setRFixedPrice(Number(e.target.value) || 5000)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Min Booking (kg)</label>
                      <input
                        type="number"
                        value={rMinKg}
                        onChange={(e) => setRMinKg(Number(e.target.value) || 100)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rNegotiable}
                        onChange={(e) => setRNegotiable(e.target.checked)}
                      />
                      <span>Accept customer price negotiations</span>
                    </label>
                    <button
                      type="submit"
                      className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg"
                    >
                      Publish Return Route
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {tab === 'bookings' && (
            <div className="space-y-6">
              {data?.bookings?.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
                  No incoming booking requests yet.
                </div>
              ) : (
                data.bookings.map((b: any) => {
                  const statusLabel = BOOKING_STATUS_LABELS[b.status]?.[lang] || b.status;
                  return (
                    <div key={b.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                        <div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-800">{b.bookingCode}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{b.bookedWeightKg.toLocaleString()} kg</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-semibold text-emerald-700">{statusLabel}</span>
                          </div>
                          <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                            {b.cargo.title} ({b.cargo.pickupCity} → {b.cargo.deliveryCity})
                          </h3>
                          <div className="text-xs text-slate-600 mt-0.5">
                            Customer: {b.customerName} {b.customerPhone ? `· ${b.customerPhone}` : ''} · Vehicle:{' '}
                            {b.vehicle.registrationNumber}
                          </div>
                        </div>
                        <div className="text-right space-y-1.5">
                          <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                            {formatNpr(b.agreedPriceNpr)}
                          </div>
                          <div className="text-xs text-slate-500">Match Score: {b.matchScore}%</div>
                          <button
                            type="button"
                            onClick={() => onOpenChat({ bookingId: b.id })}
                            className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Chat with Customer</span>
                          </button>
                        </div>
                      </div>

                      {/* Accept / Counter / Reject controls */}
                      {(b.status === 'pending' || b.status === 'negotiating') && (
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleBookingAction(b.id, 'accept')}
                              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Accept &amp; Lock Capacity</span>
                            </button>
                            <input
                              type="number"
                              value={counterOfferMap[b.id] ?? b.agreedPriceNpr}
                              onChange={(e) =>
                                setCounterOfferMap({
                                  ...counterOfferMap,
                                  [b.id]: Number(e.target.value),
                                })
                              }
                              className="w-32 px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleBookingAction(b.id, 'counter')}
                              className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                            >
                              Counter Offer
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleBookingAction(b.id, 'reject')}
                            className="px-3.5 py-2 border border-red-200 text-red-700 text-xs font-semibold rounded-lg"
                          >
                            Decline
                          </button>
                        </div>
                      )}

                      {/* Manual Driver Check-In & Transit Progress */}
                      {['confirmed', 'pickup_scheduled', 'picked_up', 'in_transit'].includes(b.status) && (
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                          <div className="text-xs font-semibold text-slate-800">
                            Driver Check-In &amp; Shipment Status Update (Manual Reporting)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <CitySelect
                              label="Current Highway / City Location"
                              value={checkinCityMap[b.id] || b.shipment?.lastReportedCity || b.cargo.pickupCity}
                              onChange={(val) => setCheckinCityMap({ ...checkinCityMap, [b.id]: val })}
                            />
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                                Driver Note
                              </label>
                              <input
                                type="text"
                                value={checkinNotesMap[b.id] || ''}
                                onChange={(e) =>
                                  setCheckinNotesMap({ ...checkinNotesMap, [b.id]: e.target.value })
                                }
                                placeholder="Loaded cargo / crossed Mugling bridge..."
                                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {b.status === 'confirmed' && (
                              <button
                                type="button"
                                onClick={() => handleDriverProgress(b.id, 'picked_up', b.cargo.pickupCity)}
                                className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                              >
                                Mark Picked Up
                              </button>
                            )}
                            {['confirmed', 'pickup_scheduled', 'picked_up'].includes(b.status) && (
                              <button
                                type="button"
                                onClick={() => handleDriverProgress(b.id, 'in_transit', 'Mugling')}
                                className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                              >
                                Mark In Transit
                              </button>
                            )}
                            {['picked_up', 'in_transit'].includes(b.status) && (
                              <button
                                type="button"
                                onClick={() => handleDriverProgress(b.id, 'delivered', b.cargo.deliveryCity)}
                                className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                              >
                                Mark Delivered at {b.cargo.deliveryCity}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'company' && (
            <form onSubmit={handleSaveCompany} className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Transport Company Registration</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Company Name</label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g., Gandaki Freight Pvt. Ltd."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Company Registration No.</label>
                  <input
                    type="text"
                    required
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    placeholder="REG-KTM-2083-102"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">PAN / VAT Number</label>
                  <input
                    type="text"
                    value={panNo}
                    onChange={(e) => setPanNo(e.target.value)}
                    placeholder="304918274"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Contact Phone (Nepal)</label>
                  <input
                    type="text"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+9779841234567"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>
              <CitySelect label="Headquarters City" value={hqCity} onChange={setHqCity} />
              <button
                type="submit"
                className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
              >
                Save Transport Company
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
};
