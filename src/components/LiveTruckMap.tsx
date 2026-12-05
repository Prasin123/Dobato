/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, Gauge, Navigation, Pause, Play, RotateCcw } from 'lucide-react';
import {
  buildRouteCoordinates,
  computeLiveTruckPosition,
  LatLng,
  LiveTruckPosition,
  RouteSegment,
  RouteStop,
  TrackedTrip,
} from '../shared/routeTracking';
import { NepalRouteMap } from './NepalRouteMap';

interface LiveTruckMapProps {
  stops: RouteStop[];
  segments: RouteSegment[];
  trips: TrackedTrip[];
  activeTripId: string;
  onSelectTrip: (tripId: string) => void;
  elapsedSec: number;
  speedMultiplier: number;
  onToggleSpeed: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  heightClass?: string;
}

const HAS_MAPS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

function TruckPointGlyph({
  headingDeg,
  isActive,
  isApproved,
}: {
  headingDeg: number;
  isActive: boolean;
  isApproved: boolean;
}) {
  const fill = isApproved ? '#0f766e' : '#d97706';
  const stroke = isActive ? '#0f172a' : '#ffffff';
  const cab = '#eab308';

  return (
    <div
      className={`relative flex items-center justify-center transition-transform duration-150 ${
        isActive ? 'scale-110' : 'scale-95 opacity-90 hover:scale-105'
      }`}
      style={{ transform: `rotate(${headingDeg}deg)` }}
    >
      {isActive && (
        <span
          className="absolute inset-0 -m-1.5 rounded-full border-2 border-teal-500/50 bg-teal-400/20"
          aria-hidden="true"
        />
      )}
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="drop-shadow-md"
      >
        <circle cx="18" cy="18" r="15" fill={fill} stroke={stroke} strokeWidth="2.5" />
        {/* Top-down truck orientation pointing North (0 deg) */}
        <rect x="13" y="13" width="10" height="14" rx="2" fill="#ffffff" />
        <path d="M13.5 10.5C13.5 8.8 14.8 7.5 16.5 7.5H19.5C21.2 7.5 22.5 8.8 22.5 10.5V13.5H13.5V10.5Z" fill={cab} />
        <path d="M18 4.8L20.6 7.5H15.4L18 4.8Z" fill="#ffffff" />
      </svg>
    </div>
  );
}

function RoutePolylines({
  trips,
  segments,
  stopLookup,
  activeTripId,
}: {
  trips: TrackedTrip[];
  segments: RouteSegment[];
  stopLookup: Record<string, RouteStop>;
  activeTripId: string;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    // Clear existing polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !mapsLib) return;

    const created: google.maps.Polyline[] = [];

    trips.forEach((trip) => {
      const path = buildRouteCoordinates(trip.routeStops, segments, stopLookup);
      if (path.length < 2) return;
      const isActive = trip.id === activeTripId;

      if (isActive) {
        // Subtle outer halo line for high contrast on terrain/road tiles
        const halo = new mapsLib.Polyline({
          path,
          map,
          strokeColor: '#0f172a',
          strokeOpacity: 0.28,
          strokeWeight: 8,
          geodesic: true,
          zIndex: 9,
        });
        created.push(halo);
      }

      const line = new mapsLib.Polyline({
        path,
        map,
        strokeColor: isActive ? '#0d9488' : '#64748b',
        strokeOpacity: isActive ? 0.95 : 0.45,
        strokeWeight: isActive ? 4.5 : 2.5,
        geodesic: true,
        zIndex: isActive ? 10 : 4,
      });
      created.push(line);
    });

    polylinesRef.current = created;

    return () => {
      created.forEach((p) => p.setMap(null));
    };
  }, [map, mapsLib, trips, segments, stopLookup, activeTripId]);

  return null;
}

function CameraController({
  activePos,
  activeTripId,
  followTruck,
  is3D,
  onUserDrag,
}: {
  activePos: LiveTruckPosition | undefined;
  activeTripId: string;
  followTruck: boolean;
  is3D: boolean;
  onUserDrag: () => void;
}) {
  const map = useMap();
  const lastPanAtRef = useRef<number>(0);

  // Sync tilt and reset heading cleanly on 3D/2D toggle
  useEffect(() => {
    if (!map) return;
    map.setTilt(is3D ? 45 : 0);
    if (is3D) {
      map.setZoom(Math.max(map.getZoom() || 9, 10));
    } else {
      map.setHeading(0);
    }
  }, [map, is3D]);

  // Turn off auto-follow if the user manually pans the map
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('dragstart', () => {
      onUserDrag();
    });
    return () => {
      listener.remove();
    };
  }, [map, onUserDrag]);

  // Fit active route bounds when activeTripId switches
  useEffect(() => {
    if (!map || !activePos || activePos.pathCoords.length < 2) return;
    const bounds = new google.maps.LatLngBounds();
    activePos.pathCoords.forEach((pt: LatLng) => bounds.extend(pt));
    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
  }, [map, activeTripId]);

  // Smoothly track moving truck while followTruck is enabled
  useEffect(() => {
    if (!map || !followTruck || !activePos) return;
    const now = Date.now();
    if (now - lastPanAtRef.current < 450) return;
    lastPanAtRef.current = now;
    map.panTo({ lat: activePos.lat, lng: activePos.lng });
  }, [map, followTruck, activePos?.lat, activePos?.lng]);

  return null;
}

function TruckMarkerWithInfo({
  trip,
  pos,
  isActive,
  infoOpen,
  onSelect,
  onCloseInfo,
}: {
  trip: TrackedTrip;
  pos: LiveTruckPosition;
  isActive: boolean;
  infoOpen: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: pos.lat, lng: pos.lng }}
        zIndex={isActive ? 30 : 15}
        title={`${trip.plateNumber} · ${trip.label}`}
        onClick={onSelect}
      >
        <TruckPointGlyph
          headingDeg={pos.headingDeg}
          isActive={isActive}
          isApproved={trip.approvalStatus === 'Approved'}
        />
      </AdvancedMarker>

      {infoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onCloseInfo}>
          <div className="p-1 text-slate-900 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-teal-800">{trip.plateNumber}</span>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  trip.approvalStatus === 'Approved'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {trip.approvalStatus}
              </span>
            </div>
            <div className="text-xs font-semibold text-slate-900">{trip.label}</div>
            <div className="text-[11px] text-slate-600">{pos.currentSegment}</div>
            <div className="text-[11px] font-mono text-slate-700">
              {pos.speedKmh} km/h · {pos.progressPct}% · {pos.etaText}
            </div>
            <div className="text-[11px] text-slate-500">{trip.approvalSummary}</div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export const LiveTruckMap: React.FC<LiveTruckMapProps> = ({
  stops,
  segments,
  trips,
  activeTripId,
  onSelectTrip,
  elapsedSec,
  speedMultiplier,
  onToggleSpeed,
  isPlaying,
  onTogglePlay,
  heightClass = 'h-[420px]',
}) => {
  const [followTruck, setFollowTruck] = useState(false);
  const [is3D, setIs3D] = useState(false);
  const [openInfoTripId, setOpenInfoTripId] = useState<string | null>(null);
  const handleUserDrag = useCallback(() => setFollowTruck(false), []);

  const stopLookup = useMemo(() => {
    const dict: Record<string, RouteStop> = {};
    stops.forEach((s) => {
      dict[s.id] = s;
    });
    return dict;
  }, [stops]);

  const livePositions = useMemo(() => {
    const list: LiveTruckPosition[] = [];
    trips.forEach((trip) => {
      const pos = computeLiveTruckPosition(trip, segments, stopLookup, elapsedSec, speedMultiplier);
      if (pos) list.push(pos);
    });
    return list;
  }, [trips, segments, stopLookup, elapsedSec, speedMultiplier]);

  const activeTrip = trips.find((t) => t.id === activeTripId) || trips[0];
  const activePos =
    livePositions.find((p) => p.tripId === (activeTrip?.id || activeTripId)) || livePositions[0];

  const activeStopIds = useMemo(() => {
    const set: Record<string, boolean> = {};
    (activeTrip?.routeStops || []).forEach((id) => {
      set[id] = true;
    });
    return set;
  }, [activeTrip]);

  // Fallback to NepalRouteMap if API key is unavailable
  if (!HAS_MAPS_KEY) {
    return (
      <NepalRouteMap
        routes={trips.map((tr) => ({
          id: tr.id,
          originCity: stopLookup[tr.routeStops[0]]?.name || 'Pokhara',
          destinationCity: stopLookup[tr.routeStops[tr.routeStops.length - 1]]?.name || 'Kathmandu',
          label: tr.label,
          isReturnLeg: true,
        }))}
        heightClass={heightClass}
      />
    );
  }

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
      {/* Map Controls Toolbar */}
      <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Navigation className="w-4 h-4 text-teal-400 shrink-0" />
          <span className="text-xs font-semibold truncate">
            {activeTrip ? activeTrip.label : 'Dobato Live Route Visualizer'}
          </span>
          {activeTrip && (
            <span className="hidden sm:inline font-mono text-[11px] text-amber-300 shrink-0">
              · {activeTrip.plateNumber}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-1 transition-colors"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? 'Pause' : 'Drive'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSpeed}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono font-semibold transition-colors"
          >
            {speedMultiplier}x
          </button>

          <button
            type="button"
            onClick={() => setIs3D((prev) => !prev)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              is3D ? 'bg-teal-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            {is3D ? '2D Top' : '3D Tilt'}
          </button>

          <button
            type="button"
            onClick={() => setFollowTruck((prev) => !prev)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors ${
              followTruck ? 'bg-teal-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            <Compass className="w-3 h-3" />
            <span>{followTruck ? 'Following' : 'Follow Truck'}</span>
          </button>
        </div>
      </div>

      {/* Explicit Height Google Map Canvas (CF2 + CF9 + Mandatory Attribution) */}
      <div className={`relative w-full ${heightClass}`}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={{ lat: 27.9, lng: 84.65 }}
          defaultZoom={8}
          gestureHandling="greedy"
          mapTypeControl={false}
          streetViewControl={false}
          style={{ width: '100%', height: '100%' }}
        >
          <RoutePolylines
            trips={trips}
            segments={segments}
            stopLookup={stopLookup}
            activeTripId={activeTrip?.id || activeTripId}
          />

          <CameraController
            activePos={activePos}
            activeTripId={activeTrip?.id || activeTripId}
            followTruck={followTruck}
            is3D={is3D}
            onUserDrag={handleUserDrag}
          />

          {/* Highway Hub Markers */}
          {stops.map((stop) => {
            const onActiveRoute = Boolean(activeStopIds[stop.id]);
            return (
              <AdvancedMarker
                key={stop.id}
                position={{ lat: stop.lat, lng: stop.lng }}
                zIndex={onActiveRoute ? 12 : 3}
                title={stop.subtitle ? `${stop.name} — ${stop.subtitle}` : stop.name}
              >
                <div className="flex flex-col items-center pointer-events-none select-none">
                  <div
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shadow-sm border whitespace-nowrap ${
                      onActiveRoute
                        ? 'bg-white text-slate-900 border-teal-600'
                        : 'bg-white/90 text-slate-600 border-slate-300'
                    }`}
                  >
                    {stop.name}
                  </div>
                  <div
                    className={`w-2.5 h-2.5 rounded-full border-2 border-white shadow mt-0.5 ${
                      onActiveRoute ? 'bg-teal-600' : 'bg-slate-400'
                    }`}
                  />
                </div>
              </AdvancedMarker>
            );
          })}

          {/* Live Moving Truck Markers */}
          {livePositions.map((pos) => {
            const trip = trips.find((t) => t.id === pos.tripId);
            if (!trip) return null;
            const isActive = trip.id === (activeTrip?.id || activeTripId);

            return (
              <TruckMarkerWithInfo
                key={trip.id}
                trip={trip}
                pos={pos}
                isActive={isActive}
                infoOpen={openInfoTripId === trip.id}
                onSelect={() => {
                  onSelectTrip(trip.id);
                  setOpenInfoTripId(trip.id);
                }}
                onCloseInfo={() => setOpenInfoTripId(null)}
              />
            );
          })}
        </GoogleMap>
      </div>

      {/* Trip Selector & Telemetry Footer */}
      <div className="bg-slate-50 border-t border-slate-200 p-4 space-y-3">
        {trips.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {trips.map((tr) => {
              const selected = tr.id === (activeTrip?.id || activeTripId);
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => {
                    onSelectTrip(tr.id);
                    setOpenInfoTripId(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                    selected
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="font-mono font-semibold mr-1.5">{tr.plateNumber}</span>
                  <span>{tr.label.split('·').pop()?.trim()}</span>
                </button>
              );
            })}
          </div>
        )}

        {activeTrip && activePos && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-slate-900">{activePos.currentSegment}</span>
                <span className="inline-flex items-center gap-1 font-mono text-slate-700">
                  <Gauge className="w-3.5 h-3.5 text-teal-700" />
                  {activePos.speedKmh} km/h
                </span>
                <span
                  className={`font-semibold ${
                    activePos.approvalStatus === 'Approved' ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {activePos.approvalSummary}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono text-slate-700">
                <span>{activePos.etaText}</span>
                <button
                  type="button"
                  onClick={() => {
                    setFollowTruck(false);
                    setIs3D(false);
                    setOpenInfoTripId(null);
                  }}
                  title="Reset view"
                  className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 font-sans text-[11px]"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-150"
                  style={{ width: `${activePos.progressPct}%` }}
                />
              </div>
              <span className="font-mono text-xs font-bold text-teal-800 tabular-nums w-10 text-right">
                {activePos.progressPct}%
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
