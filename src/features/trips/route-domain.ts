import type { RouteModeSelections, RouteSegment, TransportMode, TripStop } from "@/features/trips/trip-service";

export const transportModes: { value: TransportMode; label: string }[] = [
  { value: "car_cab", label: "Car / Cab" },
  { value: "bus", label: "Bus" },
  { value: "train", label: "Train" },
  { value: "flight", label: "Flight" },
  { value: "bike", label: "Bike / Two-wheeler" },
  { value: "walking", label: "Walking" },
];

export function segmentKey(fromStopId: string, toStopId: string) {
  return `${fromStopId}:${toStopId}`;
}

export function newRouteAdjacencies(stops: TripStop[], segments: RouteSegment[]) {
  const existing = new Set(segments.map((segment) => segmentKey(segment.from_stop_id, segment.to_stop_id)));
  return stops.slice(0, -1).flatMap((stop, index) => {
    const nextStop = stops[index + 1];
    const key = segmentKey(stop.id, nextStop.id);
    return existing.has(key) ? [] : [{ key, from: stop, to: nextStop }];
  });
}

export function modePayload(adjacencies: ReturnType<typeof newRouteAdjacencies>, values: Record<string, string>): RouteModeSelections {
  return Object.fromEntries(adjacencies.flatMap(({ key }) => {
    const value = values[key];
    return transportModes.some((mode) => mode.value === value) ? [[key, value as TransportMode]] : [];
  }));
}

export function moveIntermediateStop(stops: TripStop[], stopId: string, targetIndex: number): TripStop[] {
  const currentIndex = stops.findIndex((stop) => stop.id === stopId);
  if (currentIndex <= 0 || currentIndex >= stops.length - 1 || stops.length < 3) return stops;
  const destinationIndex = Math.min(stops.length - 2, Math.max(1, targetIndex));
  if (currentIndex === destinationIndex) return stops;
  const next = [...stops];
  const [moved] = next.splice(currentIndex, 1);
  next.splice(destinationIndex, 0, moved);
  return next;
}

export function datetimeForTripZone(value: string | null, timezone: string): string {
  if (!value) return "";
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(instant);
  const part = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

function tripLocalDateTimeToEpoch(value: string, timezone: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Enter a valid date and time.");
  const [, y, mo, d, h, mi] = match;
  const desired = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
  let instant = desired;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const fields = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(instant));
    const parts = Object.fromEntries(fields.map((part) => [part.type, Number(part.value)]));
    const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const delta = desired - represented;
    if (delta === 0) return instant;
    instant += delta;
  }
  throw new Error("That local time is not valid in the trip timezone.");
}

export function addTripStayDuration(arrival: string, durationMinutes: number, timezone: string): string {
  if (!Number.isInteger(durationMinutes) || durationMinutes < 0 || durationMinutes > 43200) throw new Error("Stay must be from 0 to 30 days.");
  if (!arrival) return "";
  const departure = tripLocalDateTimeToEpoch(arrival, timezone) + durationMinutes * 60_000;
  return datetimeForTripZone(new Date(departure).toISOString(), timezone);
}

export function tripStayDurationMinutes(arrival: string, departure: string, timezone: string): number {
  if (!arrival || !departure) throw new Error("Enter both arrival and departure times.");
  const minutes = (tripLocalDateTimeToEpoch(departure, timezone) - tripLocalDateTimeToEpoch(arrival, timezone)) / 60_000;
  if (!Number.isInteger(minutes) || minutes < 0) throw new Error("Departure must be at or after arrival.");
  if (minutes > 43200) throw new Error("Stay cannot be longer than 30 days.");
  return minutes;
}

export function describeTripDateTime(value: string | null, timezone: string): string | null {
  if (!value) return null;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    timeZone: timezone, dateStyle: "medium", timeStyle: "short",
  }).format(instant);
}
