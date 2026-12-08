import { describe, expect, it } from "vitest";
import type { TripStop } from "@/features/trips/trip-service";
import { consecutiveMapSegments, markerLabel, mapPositions, orderedPinnedStops } from "@/features/trips/route-map-domain";

const stop = (id: string, sort_order: number, stop_type: TripStop["stop_type"], latitude: number | null, longitude: number | null): TripStop => ({
  id, name: id, sort_order, stop_type, latitude, longitude, address: null, planned_arrival: null,
  planned_departure: null, stay_duration_minutes: null, notes: null, created_by: "user",
});

describe("route map data", () => {
  it("numbers and connects only pinned stops in route order", () => {
    const origin = stop("origin", 0, "origin", 28.6, 77.2);
    const jaipur = stop("jaipur", 1, "intermediate", null, null);
    const udaipur = stop("udaipur", 2, "intermediate", 24.6, 73.7);
    const destination = stop("destination", 3, "destination", 26.9, 75.8);
    const unordered = [destination, udaipur, origin, jaipur];
    expect(orderedPinnedStops(unordered).map(({ id }) => id)).toEqual(["origin", "udaipur", "destination"]);
    expect(mapPositions(unordered)).toEqual([[28.6, 77.2], [24.6, 73.7], [26.9, 75.8]]);
    expect([markerLabel(origin, 0), markerLabel(udaipur, 2), markerLabel(destination, 2)]).toEqual(["O", "2", "D"]);
    expect(mapPositions([destination, origin])).toEqual([[28.6, 77.2], [26.9, 75.8]]);
    expect(consecutiveMapSegments(unordered)).toEqual([[[24.6, 73.7], [26.9, 75.8]]]);
    expect(consecutiveMapSegments([origin, udaipur, destination])).toEqual([[[28.6, 77.2], [24.6, 73.7]], [[24.6, 73.7], [26.9, 75.8]]]);
  });

  it("excludes missing and out-of-range coordinates", () => {
    expect(mapPositions([stop("missing", 0, "origin", null, null), stop("invalid", 1, "destination", 91, 0)])).toEqual([]);
  });
});
