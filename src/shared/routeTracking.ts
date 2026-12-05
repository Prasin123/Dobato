export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteStop {
  id: string;
  name: string;
  subtitle?: string;
  lat: number;
  lng: number;
}

export interface RouteSegment {
  from: string;
  to: string;
  waypoints: LatLng[];
}

export interface TrackedTrip {
  id: string;
  label: string;
  plateNumber: string;
  routeStops: string[];
  estimatedTransitMinutes: number;
  estimatedArrivalLabel: string;
  approvalStatus: 'Approved' | 'Pending Approval';
  approvalSummary: string;
  stage: 'Booked' | 'Picked Up' | 'In Transit' | 'Arrived at Hub' | 'Delivered';
}

export interface LiveTruckPosition {
  tripId: string;
  lat: number;
  lng: number;
  headingDeg: number;
  progressPct: number;
  speedKmh: number;
  remainingMinutes: number;
  totalMinutes: number;
  etaText: string;
  approvalStatus: 'Approved' | 'Pending Approval';
  approvalSummary: string;
  currentSegment: string;
  pathCoords: LatLng[];
}

export function formatDurationMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  if (hrs === 0) return `${rem}m`;
  if (rem === 0) return `${hrs}h`;
  return `${hrs}h ${rem}m`;
}

export function getSegmentWaypoints(
  fromId: string,
  toId: string,
  segments: RouteSegment[],
  stopLookup: Record<string, RouteStop>
): LatLng[] {
  const forward = segments.find((s) => s.from === fromId && s.to === toId);
  if (forward && forward.waypoints.length >= 2) return forward.waypoints;

  const reverse = segments.find((s) => s.from === toId && s.to === fromId);
  if (reverse && reverse.waypoints.length >= 2) return [...reverse.waypoints].reverse();

  const a = stopLookup[fromId];
  const b = stopLookup[toId];
  return a && b ? [{ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }] : [];
}

export function buildRouteCoordinates(
  routeStops: string[],
  segments: RouteSegment[],
  stopLookup: Record<string, RouteStop>
): LatLng[] {
  const coords: LatLng[] = [];
  for (let i = 0; i < routeStops.length - 1; i++) {
    const seg = getSegmentWaypoints(routeStops[i], routeStops[i + 1], segments, stopLookup);
    for (let j = 0; j < seg.length; j++) {
      if (i > 0 && j === 0) continue;
      coords.push(seg[j]);
    }
  }
  return coords;
}

function approxDist(a: LatLng, b: LatLng): number {
  const dLat = b.lat - a.lat;
  const avgLatRad = ((a.lat + b.lat) * 0.5 * Math.PI) / 180;
  const dLng = (b.lng - a.lng) * Math.cos(avgLatRad);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

function computeHeadingDeg(from: LatLng, to: LatLng): number {
  const dLat = to.lat - from.lat;
  const avgLatRad = ((from.lat + to.lat) * 0.5 * Math.PI) / 180;
  const dLng = (to.lng - from.lng) * Math.cos(avgLatRad);
  const rad = Math.atan2(dLng, dLat);
  return ((rad * 180) / Math.PI + 360) % 360;
}

function getStageProgressOffset(stage: TrackedTrip['stage']): number {
  switch (stage) {
    case 'Booked':
      return 0.06;
    case 'Picked Up':
      return 0.22;
    case 'In Transit':
      return 0.44;
    case 'Arrived at Hub':
      return 0.84;
    case 'Delivered':
      return 0.96;
    default:
      return 0.35;
  }
}

export function computeLiveTruckPosition(
  trip: TrackedTrip,
  segments: RouteSegment[],
  stopLookup: Record<string, RouteStop>,
  elapsedSec: number,
  speedMultiplier = 1
): LiveTruckPosition | null {
  const pathCoords = buildRouteCoordinates(trip.routeStops, segments, stopLookup);
  if (pathCoords.length < 2) return null;

  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < pathCoords.length - 1; i++) {
    const len = approxDist(pathCoords[i], pathCoords[i + 1]);
    segLengths.push(len);
    totalLength += len;
  }

  if (totalLength <= 0) return null;

  const cycleDurationSec = 75;
  const startOffset = getStageProgressOffset(trip.stage);
  const rawProgress = (startOffset + (elapsedSec * speedMultiplier) / cycleDurationSec) % 1;
  const progress = Math.max(0, Math.min(0.9999, rawProgress));
  const targetDist = totalLength * progress;

  let accum = 0;
  let lat = pathCoords[0].lat;
  let lng = pathCoords[0].lng;
  let headingDeg = computeHeadingDeg(pathCoords[0], pathCoords[1]);

  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (accum + segLen >= targetDist || i === segLengths.length - 1) {
      const localT = segLen > 0 ? Math.max(0, Math.min(1, (targetDist - accum) / segLen)) : 0;
      const p1 = pathCoords[i];
      const p2 = pathCoords[i + 1];
      lat = p1.lat + (p2.lat - p1.lat) * localT;
      lng = p1.lng + (p2.lng - p1.lng) * localT;
      headingDeg = computeHeadingDeg(p1, p2);
      break;
    }
    accum += segLen;
  }

  // Determine current stop-to-stop segment label
  const stopPairCount = Math.max(1, trip.routeStops.length - 1);
  const pairIndex = Math.min(stopPairCount - 1, Math.floor(progress * stopPairCount));
  const fromStop = stopLookup[trip.routeStops[pairIndex]];
  const toStop = stopLookup[trip.routeStops[pairIndex + 1]];
  const currentSegment =
    fromStop && toStop ? `${fromStop.name} → ${toStop.name}` : `${trip.routeStops[0]} → ${trip.routeStops[trip.routeStops.length - 1]}`;

  const totalMinutes = trip.estimatedTransitMinutes;
  const remainingMinutes = Math.max(5, Math.round(totalMinutes * (1 - progress)));
  const speedKmh = Math.round(42 + 12 * Math.abs(Math.sin((headingDeg * Math.PI) / 180)));
  const etaText = `${formatDurationMinutes(remainingMinutes)} remaining · ETA ${trip.estimatedArrivalLabel}`;

  return {
    tripId: trip.id,
    lat,
    lng,
    headingDeg,
    progressPct: Math.round(progress * 100),
    speedKmh,
    remainingMinutes,
    totalMinutes,
    etaText,
    approvalStatus: trip.approvalStatus,
    approvalSummary: trip.approvalSummary,
    currentSegment,
    pathCoords,
  };
}

export const NEPAL_MAP_STOPS: RouteStop[] = [
  { id: 'pkr', name: 'Pokhara', subtitle: 'Gandaki Hub · Prithvi Highway', lat: 28.2096, lng: 83.9856 },
  { id: 'mug', name: 'Mugling', subtitle: 'Highway Junction · Bagmati', lat: 27.8548, lng: 84.5608 },
  { id: 'ktm', name: 'Kathmandu', subtitle: 'Kalimati / Kuleshwor Freight Hub', lat: 27.7172, lng: 85.324 },
  { id: 'cht', name: 'Chitwan', subtitle: 'Bharatpur Agro Yard', lat: 27.6833, lng: 84.4333 },
  { id: 'btw', name: 'Butwal', subtitle: 'Lumbini Corridor Hub', lat: 27.7006, lng: 83.4484 },
  { id: 'htd', name: 'Hetauda', subtitle: 'Makwanpur Industrial Hub', lat: 27.4284, lng: 85.0322 },
  { id: 'jnk', name: 'Janakpur', subtitle: 'Madhesh Freight Stop', lat: 26.7271, lng: 85.9267 },
  { id: 'ith', name: 'Itahari', subtitle: 'Sunsari Highway Junction', lat: 26.6646, lng: 87.2718 },
  { id: 'brt', name: 'Biratnagar', subtitle: 'Koshi Industrial Corridor', lat: 26.4525, lng: 87.2718 },
  { id: 'dng', name: 'Dang', subtitle: 'Ghorahi Mid-West Stop', lat: 28.0445, lng: 82.4871 },
  { id: 'npg', name: 'Nepalgunj', subtitle: 'Banke Western Hub', lat: 28.05, lng: 81.6167 },
];

export const NEPAL_MAP_SEGMENTS: RouteSegment[] = [
  {
    from: 'pkr',
    to: 'mug',
    waypoints: [
      { lat: 28.2096, lng: 83.9856 },
      { lat: 28.0812, lng: 84.1294 },
      { lat: 27.9735, lng: 84.2879 },
      { lat: 27.9212, lng: 84.422 },
      { lat: 27.8548, lng: 84.5608 },
    ],
  },
  {
    from: 'mug',
    to: 'ktm',
    waypoints: [
      { lat: 27.8548, lng: 84.5608 },
      { lat: 27.8104, lng: 84.7492 },
      { lat: 27.798, lng: 84.9182 },
      { lat: 27.7254, lng: 85.1342 },
      { lat: 27.7014, lng: 85.2211 },
      { lat: 27.7172, lng: 85.324 },
    ],
  },
  {
    from: 'cht',
    to: 'mug',
    waypoints: [
      { lat: 27.6833, lng: 84.4333 },
      { lat: 27.742, lng: 84.458 },
      { lat: 27.798, lng: 84.514 },
      { lat: 27.8548, lng: 84.5608 },
    ],
  },
  {
    from: 'btw',
    to: 'cht',
    waypoints: [
      { lat: 27.7006, lng: 83.4484 },
      { lat: 27.648, lng: 83.758 },
      { lat: 27.651, lng: 84.115 },
      { lat: 27.6833, lng: 84.4333 },
    ],
  },
  {
    from: 'btw',
    to: 'pkr',
    waypoints: [
      { lat: 27.7006, lng: 83.4484 },
      { lat: 27.868, lng: 83.546 },
      { lat: 28.015, lng: 83.792 },
      { lat: 28.2096, lng: 83.9856 },
    ],
  },
  {
    from: 'htd',
    to: 'ktm',
    waypoints: [
      { lat: 27.4284, lng: 85.0322 },
      { lat: 27.542, lng: 85.146 },
      { lat: 27.628, lng: 85.214 },
      { lat: 27.7172, lng: 85.324 },
    ],
  },
  {
    from: 'cht',
    to: 'htd',
    waypoints: [
      { lat: 27.6833, lng: 84.4333 },
      { lat: 27.562, lng: 84.742 },
      { lat: 27.4284, lng: 85.0322 },
    ],
  },
  {
    from: 'brt',
    to: 'ith',
    waypoints: [
      { lat: 26.4525, lng: 87.2718 },
      { lat: 26.558, lng: 87.274 },
      { lat: 26.6646, lng: 87.2718 },
    ],
  },
  {
    from: 'ith',
    to: 'jnk',
    waypoints: [
      { lat: 26.6646, lng: 87.2718 },
      { lat: 26.652, lng: 86.784 },
      { lat: 26.705, lng: 86.342 },
      { lat: 26.7271, lng: 85.9267 },
    ],
  },
  {
    from: 'jnk',
    to: 'htd',
    waypoints: [
      { lat: 26.7271, lng: 85.9267 },
      { lat: 26.942, lng: 85.554 },
      { lat: 27.185, lng: 85.242 },
      { lat: 27.4284, lng: 85.0322 },
    ],
  },
  {
    from: 'npg',
    to: 'dng',
    waypoints: [
      { lat: 28.05, lng: 81.6167 },
      { lat: 28.018, lng: 82.062 },
      { lat: 28.0445, lng: 82.4871 },
    ],
  },
  {
    from: 'dng',
    to: 'btw',
    waypoints: [
      { lat: 28.0445, lng: 82.4871 },
      { lat: 27.854, lng: 82.922 },
      { lat: 27.7006, lng: 83.4484 },
    ],
  },
];

export const DEFAULT_DOBATO_TRIPS: TrackedTrip[] = [
  {
    id: 'trip-pkr-ktm',
    label: 'Fresh Produce Dobato · Pokhara → Kathmandu',
    plateNumber: 'BA 2 CHA 4812',
    routeStops: ['pkr', 'mug', 'ktm'],
    estimatedTransitMinutes: 350,
    estimatedArrivalLabel: '14:45',
    approvalStatus: 'Approved',
    approvalSummary: 'Approved in 8 min',
    stage: 'In Transit',
  },
  {
    id: 'trip-cht-ktm',
    label: 'Chitwan Agro Oil & Lentils · Chitwan → Kathmandu',
    plateNumber: 'PR 2-03-001 KHA 1456',
    routeStops: ['cht', 'mug', 'ktm'],
    estimatedTransitMinutes: 270,
    estimatedArrivalLabel: '16:30',
    approvalStatus: 'Approved',
    approvalSummary: 'TRK-NP-2083-1042 · Verified Operator',
    stage: 'In Transit',
  },
  {
    id: 'trip-btw-ktm',
    label: 'Lumbini Industrial Return · Butwal → Kathmandu',
    plateNumber: 'LU 1 KHA 5519',
    routeStops: ['btw', 'cht', 'mug', 'ktm'],
    estimatedTransitMinutes: 510,
    estimatedArrivalLabel: '18:15',
    approvalStatus: 'Pending Approval',
    approvalSummary: 'Document verification under review',
    stage: 'Picked Up',
  },
  {
    id: 'trip-brt-ktm',
    label: 'Eastern Container Return · Biratnagar → Kathmandu',
    plateNumber: 'NA 5 KHA 8832',
    routeStops: ['brt', 'ith', 'jnk', 'htd', 'ktm'],
    estimatedTransitMinutes: 690,
    estimatedArrivalLabel: '20:40',
    approvalStatus: 'Approved',
    approvalSummary: 'Approved · 6,200 kg open return space',
    stage: 'In Transit',
  },
];

export function cityToStopId(cityName: string): string {
  const n = cityName.trim().toLowerCase();
  if (n.includes('pokhara')) return 'pkr';
  if (n.includes('mugling')) return 'mug';
  if (n.includes('kathmandu')) return 'ktm';
  if (n.includes('chitwan') || n.includes('bharatpur') || n.includes('narayangadh')) return 'cht';
  if (n.includes('butwal') || n.includes('bhairahawa')) return 'btw';
  if (n.includes('hetauda')) return 'htd';
  if (n.includes('janakpur')) return 'jnk';
  if (n.includes('itahari') || n.includes('dharan')) return 'ith';
  if (n.includes('biratnagar')) return 'brt';
  if (n.includes('dang') || n.includes('ghorahi')) return 'dng';
  if (n.includes('nepalgunj')) return 'npg';
  return 'ktm';
}

export function resolveRouteStopIds(fromCity: string, toCity: string): string[] {
  const fromId = cityToStopId(fromCity);
  const toId = cityToStopId(toCity);
  if (fromId === toId) return ['pkr', 'mug', 'ktm'];

  const key = `${fromId}-${toId}`;
  const knownPaths: Record<string, string[]> = {
    'pkr-ktm': ['pkr', 'mug', 'ktm'],
    'ktm-pkr': ['ktm', 'mug', 'pkr'],
    'cht-ktm': ['cht', 'mug', 'ktm'],
    'ktm-cht': ['ktm', 'mug', 'cht'],
    'btw-ktm': ['btw', 'cht', 'mug', 'ktm'],
    'ktm-btw': ['ktm', 'mug', 'cht', 'btw'],
    'htd-ktm': ['htd', 'ktm'],
    'ktm-htd': ['ktm', 'htd'],
    'brt-ktm': ['brt', 'ith', 'jnk', 'htd', 'ktm'],
    'ktm-brt': ['ktm', 'htd', 'jnk', 'ith', 'brt'],
    'npg-ktm': ['npg', 'dng', 'btw', 'cht', 'mug', 'ktm'],
    'ktm-npg': ['ktm', 'mug', 'cht', 'btw', 'dng', 'npg'],
    'btw-pkr': ['btw', 'pkr'],
    'pkr-btw': ['pkr', 'btw'],
  };

  return knownPaths[key] || [fromId, toId];
}
