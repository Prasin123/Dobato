import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MapPin, MessageSquare, PackagePlus, Star, Truck, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { estimateTransportPrice, RouteCandidate } from '../shared/matchingEngine';
import {
  BOOKING_STATUS_LABELS,
  CARGO_CATEGORIES,
  formatDualDate,
  formatNpr,
  TRANSLATIONS,
} from '../shared/nepalData';
import { CitySelect } from './CitySelect';
import { NepalRouteMap } from './NepalRouteMap';

interface CustomerDashboardProps {
  onGlobalRefresh: () => Promise<void>;
  onOpenChat: (context: { vehicleRouteId?: number; cargoRequestId?: number; bookingId?: number }) => Promise<void>;
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({ onGlobalRefresh, onOpenChat }) => {
  const { dbUser, profile, lang, apiFetch, refreshProfile } = useAuth();
  const t = TRANSLATIONS[lang];

  const [tab, setTab] = useState<'overview' | 'post' | 'bookings' | 'profile'>('overview');
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Post Cargo form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('fruits_vegetables');
  const [pickupCity, setPickupCity] = useState('Pokhara');
  const [deliveryCity, setDeliveryCity] = useState('Kathmandu');
  const [pickupAddress, setPickupAddress] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [weightKg, setWeightKg] = useState(1500);
  const [volumeM3, setVolumeM3] = useState(6);
  const [packageCount, setPackageCount] = useState(50);
  const [lengthCm, setLengthCm] = useState(180);
  const [widthCm, setWidthCm] = useState(140);
  const [heightCm, setHeightCm] = useState(140);
  const [pickupDate, setPickupDate] = useState('2026-12-08');
  const [deliveryDeadline, setDeliveryDeadline] = useState('2026-12-09');
  const [budgetNpr, setBudgetNpr] = useState(14000);
  const [isFragile, setIsFragile] = useState(false);
  const [isPerishable, setIsPerishable] = useState(true);
  const [requiresRefrigeration, setRequiresRefrigeration] = useState(false);
  const [specialHandling, setSpecialHandling] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [posting, setPosting] = useState(false);

  // Booking modal state
  const [bookingDraft, setBookingDraft] = useState<{
    cargo: any;
    route: RouteCandidate;
    match: any;
  } | null>(null);
  const [bookedWeightKg, setBookedWeightKg] = useState(1500);
  const [offerNpr, setOfferNpr] = useState(12000);
  const [gateway, setGateway] = useState<'cash_on_delivery' | 'bank_transfer' | 'esewa' | 'khalti' | 'fonepay'>(
    'cash_on_delivery'
  );
  const [bookingNotes, setBookingNotes] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);

  // Negotiation / Review / Dispute inline state
  const [counterPriceByBooking, setCounterPriceByBooking] = useState<Record<number, number>>({});
  const [reviewDraft, setReviewDraft] = useState<{ bookingId: number; rating: number; comment: string } | null>(null);
  const [disputeDraft, setDisputeDraft] = useState<{ bookingId: number; reason: string; description: string } | null>(null);

  // Profile form state
  const [fullName, setFullName] = useState(dbUser?.fullName || '');
  const [phone, setPhone] = useState(dbUser?.phone || '');
  const [profileType, setProfileType] = useState<'personal' | 'business' | 'farmer'>(
    profile?.profileType || 'farmer'
  );
  const [businessName, setBusinessName] = useState(profile?.businessName || '');
  const [city, setCity] = useState(profile?.city || 'Pokhara');
  const [address, setAddress] = useState(profile?.address || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/customer/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load customer dashboard.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (dbUser) {
      setFullName(dbUser.fullName || '');
      setPhone(dbUser.phone || '');
    }
    if (profile) {
      setProfileType(profile.profileType || 'personal');
      setBusinessName(profile.businessName || '');
      setCity(profile.city || 'Kathmandu');
      setAddress(profile.address || '');
    }
  }, [dbUser, profile]);

  const estimatedFreight = useMemo(
    () =>
      estimateTransportPrice({
        originCity: pickupCity,
        destinationCity: deliveryCity,
        weightKg,
        volumeM3,
        vehicleType: requiresRefrigeration ? 'refrigerated' : 'medium_truck',
      }),
    [pickupCity, deliveryCity, weightKg, volumeM3, requiresRefrigeration]
  );

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1500000) {
      setError('Cargo photo must be under 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handlePostCargo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPosting(true);
    setError('');
    setBanner('');
    try {
      await apiFetch('/api/customer/cargo', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          pickupCity,
          deliveryCity,
          pickupAddress,
          deliveryAddress,
          weightKg,
          volumeM3,
          packageCount,
          lengthCm,
          widthCm,
          heightCm,
          pickupDate,
          deliveryDeadline,
          budgetNpr,
          isFragile,
          isPerishable,
          requiresRefrigeration,
          specialHandling,
          imageUrl: imageUrl || undefined,
        }),
      });
      setBanner('Cargo request posted and evaluated against available return vehicles.');
      setTitle('');
      setTab('overview');
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPosting(false);
    }
  };

  const openBookingDialog = (cargo: any, route: RouteCandidate, match: any) => {
    setBookingDraft({ cargo, route, match });
    setBookedWeightKg(Math.min(cargo.weightKg, route.availableReturnCapacityKg));
    setOfferNpr(match.estimatedPriceNpr || cargo.budgetNpr);
    setBookingNotes('');
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingDraft) return;
    setSubmittingBooking(true);
    setError('');
    try {
      await apiFetch('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          cargoRequestId: bookingDraft.cargo.id,
          vehicleRouteId: bookingDraft.route.id,
          bookedWeightKg,
          customerOfferNpr: offerNpr,
          gateway,
          notes: bookingNotes,
        }),
      });
      setBookingDraft(null);
      setBanner('Booking request sent to transport operator. You will be notified upon confirmation.');
      setTab('bookings');
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingBooking(false);
    }
  };

  const handleNegotiate = async (bookingId: number, action: 'accept' | 'counter' | 'reject') => {
    setError('');
    try {
      await apiFetch(`/api/bookings/${bookingId}/negotiate`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          proposedPriceNpr: counterPriceByBooking[bookingId],
        }),
      });
      setBanner(`Booking updated (${action}).`);
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStatusUpdate = async (bookingId: number, status: 'completed' | 'cancelled') => {
    setError('');
    try {
      await apiFetch(`/api/bookings/${bookingId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          notes:
            status === 'completed'
              ? 'Customer confirmed cargo arrived safely.'
              : 'Cancelled by customer prior to pickup.',
        }),
      });
      setBanner(
        status === 'completed'
          ? 'Delivery confirmed! You can now leave an operator rating.'
          : 'Booking cancelled and vehicle capacity restored.'
      );
      await loadDashboard();
      await onGlobalRefresh();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewDraft) return;
    try {
      await apiFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify(reviewDraft),
      });
      setReviewDraft(null);
      setBanner('Thank you! Your operator review has been recorded.');
      await loadDashboard();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeDraft) return;
    try {
      await apiFetch('/api/disputes', {
        method: 'POST',
        body: JSON.stringify(disputeDraft),
      });
      setDisputeDraft(null);
      setBanner('Dispute submitted for administrator review.');
      await loadDashboard();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError('');
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone,
          profileType,
          businessName,
          city,
          district: city,
          address,
        }),
      });
      await refreshProfile();
      setBanner('Customer profile saved.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const pickupDual = formatDualDate(pickupDate, lang);
  const deadlineDual = formatDualDate(deliveryDeadline, lang);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header & Workspace Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-emerald-700">Customer &amp; Shipper Workspace</div>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
            {profile?.businessName || dbUser?.fullName || 'Shipper Dashboard'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {[
            { id: 'overview', label: 'Matches & Cargo' },
            { id: 'post', label: 'Post Cargo Request' },
            { id: 'bookings', label: 'Bookings & Tracking' },
            { id: 'profile', label: 'Profile' },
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
          <div className="text-xs text-slate-500">Open Cargo Requests</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data?.metrics?.activeCargoCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Bookings</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {data?.metrics?.activeBookingsCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Completed Deliveries</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data?.metrics?.completedCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Transport Spend</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatNpr(data?.metrics?.totalSpentNpr ?? 0)}
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading cargo requests and vehicle matches...
        </div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Your Cargo Requests &amp; Intelligent Vehicle Matches
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('post')}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>Post Cargo</span>
                </button>
              </div>

              {data?.cargoRequests?.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                  <Truck className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    No cargo requests posted yet
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                    Post your agricultural produce, retail inventory, or household goods to receive instant 0–100% compatibility matches from returning trucks across Nepal.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('post')}
                    className="mt-4 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                  >
                    Post First Cargo Request
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {data.cargoRequests.map((cargo: any) => {
                    const pDual = formatDualDate(cargo.pickupDate, lang);
                    return (
                      <div key={cargo.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-slate-100">
                          <div>
                            <div className="text-xs text-slate-500">
                              <span>{cargo.category.replace('_', ' ')}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono">{cargo.weightKg.toLocaleString()} kg</span>
                              <span aria-hidden="true"> · </span>
                              <span className="uppercase font-semibold text-emerald-700">{cargo.status}</span>
                            </div>
                            <h3 className="mt-1 font-display text-lg font-bold text-slate-900">{cargo.title}</h3>
                            <div className="text-xs text-slate-600 mt-1">
                              {cargo.pickupCity} → {cargo.deliveryCity} · Pickup {pDual.ad} ({pDual.bs}) · Budget{' '}
                              <span className="font-mono font-semibold text-slate-900">
                                {formatNpr(cargo.budgetNpr)}
                              </span>
                            </div>
                          </div>
                          {cargo.images?.[0]?.imageUrl && (
                            <img
                              src={cargo.images[0].imageUrl}
                              alt={cargo.title}
                              referrerPolicy="no-referrer"
                              className="w-24 h-18 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          )}
                        </div>

                        {cargo.status === 'open' || cargo.status === 'matched' ? (
                          <div>
                            <div className="text-xs font-semibold text-slate-700 mb-3">
                              Compatible Returning Vehicles ({cargo.matches?.length || 0})
                            </div>
                            {cargo.matches?.length > 0 ? (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {cargo.matches.map(({ route, match }: { route: RouteCandidate; match: any }) => (
                                  <div
                                    key={route.id}
                                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3"
                                  >
                                    <div>
                                      <div className="flex items-start justify-between gap-2">
                                        <div>
                                          <div className="text-sm font-bold text-slate-900">
                                            {route.vehicle.makeModel}
                                          </div>
                                          <div className="text-xs text-slate-500">
                                            <span className="font-mono">{route.vehicle.registrationNumber}</span> ·{' '}
                                            {route.company?.companyName}
                                          </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                          <div className="font-mono text-base font-bold text-emerald-700">
                                            {match.score}% Match
                                          </div>
                                          <div className="font-mono text-xs text-slate-700">
                                            Est. {formatNpr(match.estimatedPriceNpr)}
                                          </div>
                                        </div>
                                      </div>
                                      <p className="mt-2.5 text-xs text-slate-600 leading-relaxed">
                                        {match.explanation}
                                      </p>
                                      <div className="mt-2 text-[11px] font-mono text-slate-500">
                                        Remaining cap: {route.availableReturnCapacityKg.toLocaleString()} kg · Route{' '}
                                        {match.breakdown.route}/30 · Cap {match.breakdown.capacity}/25 · Date{' '}
                                        {match.breakdown.date}/20
                                      </div>
                                    </div>

                                    <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                                      <span className="text-xs text-slate-500">
                                        {route.isNegotiable ? 'Negotiable offer' : 'Fixed rate'}
                                      </span>
                                      <div className="flex items-center gap-2 shrink-0">
                                        {(!dbUser || dbUser.id !== route.operatorId) && (
                                          <button
                                            type="button"
                                            onClick={() => onOpenChat({ vehicleRouteId: route.id })}
                                            className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1 transition-colors"
                                          >
                                            <MessageSquare className="w-3.5 h-3.5" />
                                            <span>Message</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => openBookingDialog(cargo, route, match)}
                                          className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors"
                                        >
                                          Request Booking
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-500">
                                No active vehicles currently match your route, capacity, and refrigeration criteria. Operators along {cargo.pickupCity} → {cargo.deliveryCity} will see this cargo in their return feed.
                              </p>
                            )}
                          </div>
                        ) : cargo.status === 'removed' ? (
                          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                            <strong>Removed by Moderation:</strong>{' '}
                            {cargo.moderationNotes || 'This listing violated marketplace guidelines.'}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-600">
                            Status: <span className="font-semibold capitalize">{cargo.status}</span> — view live updates in Bookings &amp; Tracking.
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'post' && (
            <form onSubmit={handlePostCargo} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Post Cargo Transportation Request</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compatible return vehicles are matched automatically using route, capacity, date, and handling requirements.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Cargo Title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Mustang Apples (60 Crates)"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Cargo Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    {CARGO_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label} ({c.labelNe})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <CitySelect label="Pickup City" value={pickupCity} onChange={setPickupCity} />
                <CitySelect label="Delivery City" value={deliveryCity} onChange={setDeliveryCity} />
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Pickup Landmark / Address</label>
                  <input
                    type="text"
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    placeholder="e.g., Prithvi Chowk Agro Yard"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Delivery Landmark / Address</label>
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="e.g., Kalimati Wholesale Market"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Weight (kg)</label>
                  <input
                    type="number"
                    required
                    min={10}
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value) || 10)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Volume (m³)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    value={volumeM3}
                    onChange={(e) => setVolumeM3(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Packages</label>
                  <input
                    type="number"
                    min={1}
                    value={packageCount}
                    onChange={(e) => setPackageCount(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Length (cm)</label>
                  <input
                    type="number"
                    min={20}
                    value={lengthCm}
                    onChange={(e) => setLengthCm(Number(e.target.value) || 100)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Width (cm)</label>
                  <input
                    type="number"
                    min={20}
                    value={widthCm}
                    onChange={(e) => setWidthCm(Number(e.target.value) || 100)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Height (cm)</label>
                  <input
                    type="number"
                    min={20}
                    value={heightCm}
                    onChange={(e) => setHeightCm(Number(e.target.value) || 100)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Pickup Date · <span className="text-emerald-700">{pickupDual.bs}</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={pickupDate}
                    onChange={(e) => setPickupDate(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Delivery Deadline · <span className="text-emerald-700">{deadlineDual.bs}</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={deliveryDeadline}
                    onChange={(e) => setDeliveryDeadline(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Your Budget (NPR) · Est. {formatNpr(estimatedFreight.estimatedNpr)}
                  </label>
                  <input
                    type="number"
                    required
                    min={500}
                    value={budgetNpr}
                    onChange={(e) => setBudgetNpr(Number(e.target.value) || 500)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFragile}
                    onChange={(e) => setIsFragile(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span>Fragile goods</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPerishable}
                    onChange={(e) => setIsPerishable(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span>Perishable produce</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requiresRefrigeration}
                    onChange={(e) => setRequiresRefrigeration(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span>Requires refrigeration</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Special Handling Notes</label>
                  <textarea
                    rows={2}
                    value={specialHandling}
                    onChange={(e) => setSpecialHandling(e.target.value)}
                    placeholder="Stacking limits, moisture protection, unloading hours..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Cargo Photograph (Optional)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:text-xs file:font-semibold"
                  />
                  {imageUrl && (
                    <img
                      src={imageUrl}
                      alt="Uploaded cargo preview"
                      className="mt-2 h-16 w-24 object-cover rounded border border-slate-200"
                    />
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTab('overview')}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={posting}
                  className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg disabled:opacity-60"
                >
                  {posting ? 'Posting & Finding Matches...' : 'Post Cargo & Find Vehicles'}
                </button>
              </div>
            </form>
          )}

          {tab === 'bookings' && (
            <div className="space-y-6">
              {data?.bookings?.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
                  No bookings yet. Select a matched vehicle from your Cargo Requests tab to book capacity.
                </div>
              ) : (
                data.bookings.map((b: any) => {
                  const statusLabel = BOOKING_STATUS_LABELS[b.status]?.[lang] || b.status;
                  return (
                    <div key={b.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                        <div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-800">{b.bookingCode}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{b.bookedWeightKg.toLocaleString()} kg booked</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-semibold text-emerald-700">{statusLabel}</span>
                          </div>
                          <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                            {b.cargo.title} ({b.cargo.pickupCity} → {b.cargo.deliveryCity})
                          </h3>
                          <div className="text-xs text-slate-600 mt-1">
                            Vehicle: {b.vehicle.makeModel} ({b.vehicle.registrationNumber}) · Operator:{' '}
                            {b.operatorName}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                            {formatNpr(b.agreedPriceNpr)}
                          </div>
                          <div className="text-xs text-slate-500">
                            {b.payment?.gatewayStatus === 'pending_settlement'
                              ? 'Pending delivery settlement'
                              : b.payment?.gatewayStatus || 'Cash on Delivery'}
                          </div>
                        </div>
                      </div>

                      {/* Negotiation / Acceptance controls */}
                      {(b.status === 'pending' || b.status === 'negotiating') && (
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                          <div className="text-xs font-semibold text-slate-700">Negotiation Timeline</div>
                          <div className="space-y-1.5">
                            {b.negotiations.map((n: any) => (
                              <div key={n.id} className="text-xs text-slate-600 flex justify-between gap-2">
                                <span>
                                  <strong className="capitalize">{n.senderRole}:</strong> {n.message}
                                </span>
                                <span className="font-mono font-semibold text-slate-900 shrink-0">
                                  {formatNpr(n.proposedPriceNpr)}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-2">
                            <input
                              type="number"
                              placeholder="Counter NPR"
                              value={counterPriceByBooking[b.id] ?? b.agreedPriceNpr}
                              onChange={(e) =>
                                setCounterPriceByBooking({
                                  ...counterPriceByBooking,
                                  [b.id]: Number(e.target.value),
                                })
                              }
                              className="w-36 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => handleNegotiate(b.id, 'counter')}
                              className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                            >
                              Send Counter
                            </button>
                            <button
                              type="button"
                              onClick={() => handleNegotiate(b.id, 'reject')}
                              className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg"
                            >
                              Withdraw
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Shipment Tracking Timeline + Map */}
                      {b.shipment && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                          <div className="lg:col-span-6 space-y-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono font-bold text-emerald-700">
                                {b.shipment.trackingNumber}
                              </span>
                              <span className="text-amber-700 font-medium">
                                {b.shipment.locationSource === 'gps_hardware'
                                  ? 'GPS-Verified'
                                  : 'Manual Driver Check-In'}
                              </span>
                            </div>
                            <div className="space-y-2.5">
                              {b.shipment.updates.map((u: any) => (
                                <div
                                  key={u.id}
                                  className="text-xs border-b border-slate-100 pb-2 last:border-b-0"
                                >
                                  <div className="flex justify-between font-semibold text-slate-800">
                                    <span className="capitalize">
                                      {String(u.status).replace('_', ' ')} · {u.locationName}
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-400">
                                      {new Date(u.createdAt).toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="text-slate-600 mt-0.5">{u.notes}</div>
                                </div>
                              ))}
                            </div>
                            <p className="text-[11px] text-slate-400">{t.gpsDisclaimer}</p>
                          </div>

                          <div className="lg:col-span-6">
                            <NepalRouteMap
                              routes={[
                                {
                                  id: b.shipment.trackingNumber,
                                  originCity: b.cargo.pickupCity,
                                  destinationCity: b.cargo.deliveryCity,
                                  returnOriginCity: b.cargo.pickupCity,
                                  returnDestinationCity: b.cargo.deliveryCity,
                                  label: `${b.cargo.pickupCity} → ${b.cargo.deliveryCity}`,
                                },
                              ]}
                              markers={[
                                {
                                  city: b.shipment.lastReportedCity,
                                  lat: b.shipment.lastReportedLat,
                                  lng: b.shipment.lastReportedLng,
                                  title: `Reported: ${b.shipment.lastReportedCity}`,
                                  subtitle: 'Manual driver check-in',
                                  kind: 'manual_checkin',
                                },
                              ]}
                              heightClass="h-[220px]"
                            />
                          </div>
                        </div>
                      )}

                      {/* Customer Delivery Confirmation / Chat / Review / Cancel / Dispute */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenChat({ bookingId: b.id })}
                            className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Chat with Operator</span>
                          </button>
                          {b.status === 'delivered' && (
                            <button
                              type="button"
                              onClick={() => handleStatusUpdate(b.id, 'completed')}
                              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Confirm Successful Delivery</span>
                            </button>
                          )}
                          {(b.status === 'completed' || b.status === 'delivered') && (
                            <button
                              type="button"
                              onClick={() =>
                                setReviewDraft({ bookingId: b.id, rating: 5, comment: '' })
                              }
                              className="px-3.5 py-2 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 hover:bg-slate-50"
                            >
                              <Star className="w-3.5 h-3.5 text-amber-500" />
                              <span>Rate Operator</span>
                            </button>
                          )}
                          {['confirmed', 'pickup_scheduled'].includes(b.status) && (
                            <button
                              type="button"
                              onClick={() => handleStatusUpdate(b.id, 'cancelled')}
                              className="px-3.5 py-2 border border-red-200 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50"
                            >
                              Cancel Booking
                            </button>
                          )}
                        </div>
                        {!['cancelled', 'completed', 'disputed'].includes(b.status) && (
                          <button
                            type="button"
                            onClick={() =>
                              setDisputeDraft({
                                bookingId: b.id,
                                reason: 'Delivery Delay or Cargo Issue',
                                description: '',
                              })
                            }
                            className="text-xs font-medium text-slate-500 hover:text-red-700 inline-flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Report Issue</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Customer &amp; Business Profile</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Nepali Phone Number</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+9779841234567"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Account Type</label>
                  <select
                    value={profileType}
                    onChange={(e) => setProfileType(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="farmer">Farmer / Agro Cooperative</option>
                    <option value="business">Wholesaler / Retailer / Business</option>
                    <option value="personal">Personal Shipper</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Business / Cooperative Name</label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <CitySelect label="Primary City" value={city} onChange={setCity} />
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Street / Tole Address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          )}
        </>
      )}

      {/* Booking Modal */}
      {bookingDraft && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitBooking}
            className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold text-emerald-700">
                  {bookingDraft.match.score}% Compatibility Match
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                  Book {bookingDraft.route.vehicle.makeModel}
                </h3>
                <div className="text-xs text-slate-500">
                  {bookingDraft.route.returnOriginCity} → {bookingDraft.route.returnDestinationCity} · Max available{' '}
                  {bookingDraft.route.availableReturnCapacityKg.toLocaleString()} kg
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBookingDraft(null)}
                className="text-xs font-semibold text-slate-400 hover:text-slate-700"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Weight to Book (kg)
                </label>
                <input
                  type="number"
                  required
                  min={10}
                  max={bookingDraft.route.availableReturnCapacityKg}
                  value={bookedWeightKg}
                  onChange={(e) => setBookedWeightKg(Number(e.target.value) || 10)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Your Offer (NPR) · Est. {formatNpr(bookingDraft.match.estimatedPriceNpr)}
                </label>
                <input
                  type="number"
                  required
                  min={500}
                  value={offerNpr}
                  onChange={(e) => setOfferNpr(Number(e.target.value) || 500)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Settlement Method
              </label>
              <select
                value={gateway}
                onChange={(e) => setGateway(e.target.value as any)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="cash_on_delivery">Cash on Delivery (Active)</option>
                <option value="bank_transfer">Direct Bank Transfer (Active)</option>
                <option value="esewa">eSewa (Requires Merchant API Credentials)</option>
                <option value="khalti">Khalti (Requires Secret Key)</option>
                <option value="fonepay">Fonepay QR (Requires Merchant Code)</option>
              </select>
              {['esewa', 'khalti', 'fonepay'].includes(gateway) && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Note: Digital gateway credentials are not yet configured in environment variables; booking will be recorded as pending settlement.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Pickup Note for Driver</label>
              <input
                type="text"
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Loading dock timing or contact person..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBookingDraft(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingBooking}
                className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg"
              >
                {submittingBooking ? 'Submitting...' : 'Submit Booking Request'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Review Modal */}
      {reviewDraft && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReview}
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">Rate Transport Operator</h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Rating (1–5)</label>
              <select
                value={reviewDraft.rating}
                onChange={(e) => setReviewDraft({ ...reviewDraft, rating: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} Stars
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Review Comment</label>
              <textarea
                rows={3}
                value={reviewDraft.comment}
                onChange={(e) => setReviewDraft({ ...reviewDraft, comment: e.target.value })}
                placeholder="How was timeliness, cargo care, and communication?"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewDraft(null)} className="px-4 py-2 text-xs text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">
                Submit Review
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dispute Modal */}
      {disputeDraft && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitDispute}
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">Report Shipment Dispute</h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                required
                value={disputeDraft.reason}
                onChange={(e) => setDisputeDraft({ ...disputeDraft, reason: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Details</label>
              <textarea
                rows={3}
                required
                value={disputeDraft.description}
                onChange={(e) => setDisputeDraft({ ...disputeDraft, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDisputeDraft(null)} className="px-4 py-2 text-xs text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg">
                Submit Dispute
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
