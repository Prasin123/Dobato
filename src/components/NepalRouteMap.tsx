import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { findCity, NEPAL_CITIES } from '../shared/nepalData';

export interface MapRouteLine {
  id: number | string;
  originCity: string;
  destinationCity: string;
  returnOriginCity?: string;
  returnDestinationCity?: string;
  label: string;
  isReturnLeg?: boolean;
}

export interface MapMarkerPoint {
  city: string;
  lat?: number;
  lng?: number;
  title: string;
  subtitle: string;
  kind: 'origin' | 'destination' | 'pickup' | 'delivery' | 'manual_checkin' | 'gps_verified';
}

interface NepalRouteMapProps {
  routes?: MapRouteLine[];
  markers?: MapMarkerPoint[];
  heightClass?: string;
  focusCity?: string;
}

export const NepalRouteMap: React.FC<NepalRouteMapProps> = ({
  routes = [],
  markers = [],
  heightClass = 'h-[360px]',
  focusCity,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [27.9, 84.55],
      zoom: 7,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    // Subtle hub dots for major Nepal corridors when no specific markers dominate
    if (markers.length === 0 && routes.length === 0) {
      NEPAL_CITIES.filter((c) => c.hubType === 'major').forEach((city) => {
        L.circleMarker([city.lat, city.lng], {
          radius: 6,
          color: '#0f172a',
          weight: 2,
          fillColor: '#16a34a',
          fillOpacity: 0.85,
        })
          .bindPopup(`<strong>${city.name}</strong><br/>${city.district}, ${city.province}`)
          .addTo(group);
        boundsPoints.push([city.lat, city.lng]);
      });
    }

    // Draw route lines
    routes.forEach((r) => {
      const a = findCity(r.returnOriginCity || r.originCity);
      const b = findCity(r.returnDestinationCity || r.destinationCity);
      if (a && b) {
        const line = L.polyline(
          [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
          {
            color: r.isReturnLeg === false ? '#334155' : '#15803d',
            weight: 3.5,
            opacity: 0.85,
            dashArray: r.isReturnLeg === false ? '6 6' : undefined,
          }
        ).bindPopup(`<strong>${r.label}</strong>`);
        line.addTo(group);

        L.circleMarker([a.lat, a.lng], {
          radius: 5,
          color: '#0f172a',
          weight: 2,
          fillColor: '#ffffff',
          fillOpacity: 1,
        })
          .bindPopup(`Origin: ${a.name}`)
          .addTo(group);

        L.circleMarker([b.lat, b.lng], {
          radius: 6,
          color: '#15803d',
          weight: 2,
          fillColor: '#16a34a',
          fillOpacity: 0.9,
        })
          .bindPopup(`Destination: ${b.name}`)
          .addTo(group);

        boundsPoints.push([a.lat, a.lng], [b.lat, b.lng]);
      }
    });

    // Draw markers
    markers.forEach((m) => {
      const cityInfo = findCity(m.city);
      const lat = m.lat ?? cityInfo?.lat;
      const lng = m.lng ?? cityInfo?.lng;
      if (lat === undefined || lng === undefined) return;

      const colorMap: Record<MapMarkerPoint['kind'], string> = {
        origin: '#0f172a',
        destination: '#15803d',
        pickup: '#0284c7',
        delivery: '#15803d',
        manual_checkin: '#d97706',
        gps_verified: '#16a34a',
      };

      const marker = L.circleMarker([lat, lng], {
        radius: m.kind === 'manual_checkin' || m.kind === 'gps_verified' ? 8 : 6,
        color: '#ffffff',
        weight: 2.5,
        fillColor: colorMap[m.kind],
        fillOpacity: 0.95,
      }).bindPopup(
        `<div style="font-size:12px;"><strong>${m.title}</strong><br/><span>${m.subtitle}</span></div>`
      );
      marker.addTo(group);
      boundsPoints.push([lat, lng]);
    });

    if (focusCity) {
      const fc = findCity(focusCity);
      if (fc) {
        map.setView([fc.lat, fc.lng], 9);
        return;
      }
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 9 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 9);
    }
  }, [routes, markers, focusCity]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="px-3.5 py-2 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-emerald-700" />
            Return Route (Dobato)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 border-t-2 border-dashed border-slate-600" />
            Outbound Route
          </span>
        </div>
        <span className="text-slate-500">OpenStreetMap · Nepal Highway Corridors</span>
      </div>
    </div>
  );
};
