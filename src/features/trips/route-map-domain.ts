import type { TripStop } from "@/features/trips/trip-service";

export type MapPosition = [number, number];

export function orderedPinnedStops(stops: TripStop[]): TripStop[] {
  return [...stops].sort((a, b) => a.sort_order - b.sort_order).filter((stop) =>
    stop.latitude !== null && stop.longitude !== null &&
    Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude) &&
    stop.latitude >= -90 && stop.latitude <= 90 && stop.longitude >= -180 && stop.longitude <= 180,
  );
}

export function mapPositions(stops: TripStop[]): MapPosition[] {
  return orderedPinnedStops(stops).map((stop) => [stop.latitude!, stop.longitude!]);
}

export function consecutiveMapSegments(stops: TripStop[]): MapPosition[][] {
  const ordered = [...stops].sort((a, b) => a.sort_order - b.sort_order);
  return ordered.slice(0, -1).flatMap((stop, index) => {
    const next = ordered[index + 1];
    if (stop.latitude === null || stop.longitude === null || next.latitude === null || next.longitude === null) return [];
    const pair = [stop, next];
    if (pair.some((item) => !Number.isFinite(item.latitude) || !Number.isFinite(item.longitude) || item.latitude! < -90 || item.latitude! > 90 || item.longitude! < -180 || item.longitude! > 180)) return [];
    return [[[stop.latitude, stop.longitude], [next.latitude, next.longitude]] as MapPosition[]];
  });
}

export function markerLabel(stop: TripStop, intermediateNumber: number): string {
  if (stop.stop_type === "origin") return "O";
  if (stop.stop_type === "destination") return "D";
  return String(intermediateNumber);
}
