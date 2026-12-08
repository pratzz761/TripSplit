import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, Polyline, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { TripStop } from "@/features/trips/trip-service";
import { consecutiveMapSegments, mapPositions, markerLabel, orderedPinnedStops } from "@/features/trips/route-map-domain";

type Props = {
  stops: TripStop[];
  selectedStopId: string | null;
  pinningStopId: string | null;
  onSelectStop: (stopId: string) => void;
  onMapClick: (latitude: number, longitude: number) => void;
};

const markerIcon = (label: string, endpoint: boolean, selected: boolean) => L.divIcon({
  className: "tripsplit-map-marker",
  html: `<span class="tripsplit-map-marker__pin${endpoint ? " tripsplit-map-marker__pin--endpoint" : ""}${selected ? " tripsplit-map-marker__pin--selected" : ""}"><b>${label}</b></span>`,
  iconSize: [32, 38],
  iconAnchor: [16, 36],
  popupAnchor: [0, -34],
});

function FitRoute({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length) map.fitBounds(points, { padding: [32, 32], maxZoom: 12 });
    else map.setView([20, 0], 2);
    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => window.clearTimeout(timer);
  }, [map, points]);
  return null;
}

function MapClick({ enabled, onMapClick }: { enabled: boolean; onMapClick: Props["onMapClick"] }) {
  useMapEvents({ click: (event) => { if (enabled) onMapClick(event.latlng.lat, event.latlng.lng); } });
  return null;
}

export default function TripRouteMap({ stops, selectedStopId, pinningStopId, onSelectStop, onMapClick }: Props) {
  const [tileUnavailable, setTileUnavailable] = useState(false);
  const orderedStops = useMemo(() => [...stops].sort((a, b) => a.sort_order - b.sort_order), [stops]);
  const pinnedStops = useMemo(() => orderedPinnedStops(orderedStops), [orderedStops]);
  const positions = useMemo(() => mapPositions(pinnedStops), [pinnedStops]);
  const routeSegments = useMemo(() => consecutiveMapSegments(orderedStops), [orderedStops]);
  const intermediateNumbers = useMemo(() => new Map(orderedStops.filter((stop) => stop.stop_type === "intermediate").map((stop, index) => [stop.id, index + 1])), [orderedStops]);
  const tileUrl = import.meta.env.VITE_OSM_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  return <div className="overflow-hidden rounded-xl border border-(--border)">
    <div className="relative">
      <MapContainer center={[20, 0]} zoom={2} scrollWheelZoom={false} className={`h-[300px] w-full sm:h-[380px] ${pinningStopId ? "cursor-crosshair" : ""}`}>
        <TileLayer url={tileUrl} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' eventHandlers={{ tileerror: () => setTileUnavailable(true), tileload: () => setTileUnavailable(false) }} />
        <FitRoute points={positions} />
        <MapClick enabled={Boolean(pinningStopId)} onMapClick={onMapClick} />
        {routeSegments.map((segment, index) => <Polyline key={`${index}-${segment[0].join(",")}`} positions={segment} pathOptions={{ color: "#6F8065", weight: 4, opacity: 0.8, dashArray: "7 7" }} />)}
        {pinnedStops.map((stop) => {
          const label = markerLabel(stop, intermediateNumbers.get(stop.id) ?? 0);
          return <Marker key={stop.id} title={stop.name} position={[stop.latitude!, stop.longitude!]} icon={markerIcon(label, stop.stop_type !== "intermediate", selectedStopId === stop.id)} eventHandlers={{ click: () => onSelectStop(stop.id) }}>
            <Popup><div className="min-w-36"><strong>{stop.name}</strong>{stop.address && <p>{stop.address}</p>}<button type="button" className="mt-2 rounded-md bg-[#6F8065] px-2 py-1 text-xs text-white" onClick={() => onSelectStop(stop.id)}>{selectedStopId === stop.id ? "Selected stop" : "Select stop"}</button></div></Popup>
          </Marker>;
        })}
      </MapContainer>
      {tileUnavailable && <p role="status" className="absolute left-2 top-2 z-[1000] max-w-[calc(100%-1rem)] rounded-lg border border-(--border) bg-white/95 px-3 py-2 text-xs text-(--text-secondary)">Map tiles are temporarily unavailable. Your saved route and pins are unchanged.</p>}
    </div>
  </div>;
}
