import { describe, expect, it } from "vitest";
import { addTripStayDuration, datetimeForTripZone, modePayload, moveIntermediateStop, newRouteAdjacencies, segmentKey, transportModes, tripStayDurationMinutes } from "@/features/trips/route-domain";
import type { RouteSegment, TripStop } from "@/features/trips/trip-service";

const stop = (id: string, sort_order: number, stop_type: TripStop["stop_type"] = "intermediate"): TripStop => ({
  id, name: id, sort_order, stop_type, address: null, planned_arrival: null, planned_departure: null,
  stay_duration_minutes: null, notes: null, created_by: "user", latitude: null, longitude: null,
});
const origin = stop("origin", 0, "origin");
const jaipur = stop("jaipur", 1);
const jodhpur = stop("jodhpur", 2);
const destination = stop("destination", 3, "destination");
const segment = (from_stop_id: string, to_stop_id: string, travel_mode: RouteSegment["travel_mode"] = "train", segment_order = 0): RouteSegment => ({
  id: `${from_stop_id}-${to_stop_id}`, from_stop_id, to_stop_id, travel_mode, segment_order,
});

describe("route domain helpers", () => {
  it("requires a mode for every newly adjacent pair after inserting a stop", () => {
    const existing = [segment("origin", "destination")];
    const next = [origin, jaipur, destination];
    expect(newRouteAdjacencies(next, existing).map((edge) => edge.key)).toEqual([
      segmentKey("origin", "jaipur"), segmentKey("jaipur", "destination"),
    ]);
  });

  it("preserves modes only for the same adjacent stop pairs after reorder", () => {
    const previous = [segment("origin", "jaipur", "car_cab"), segment("jaipur", "jodhpur", "bus"), segment("jodhpur", "destination", "flight")];
    const reordered = [origin, jodhpur, jaipur, destination];
    expect(newRouteAdjacencies(reordered, previous).map((edge) => edge.key)).toEqual([
      segmentKey("origin", "jodhpur"), segmentKey("jodhpur", "jaipur"), segmentKey("jaipur", "destination"),
    ]);
    expect(previous.find((item) => item.from_stop_id === "jodhpur")?.travel_mode).toBe("flight");
  });

  it("locks endpoints while moving an intermediate stop", () => {
    const moved = moveIntermediateStop([origin, jaipur, jodhpur, destination], "jodhpur", 1);
    expect(moved.map(({ id }) => id)).toEqual(["origin", "jodhpur", "jaipur", "destination"]);
    expect(moveIntermediateStop([origin, jaipur, destination], "origin", 1).map(({ id }) => id)).toEqual(["origin", "jaipur", "destination"]);
  });

  it("accepts only the six supported transport modes for new pairs", () => {
    const edges = newRouteAdjacencies([origin, jaipur, destination], []);
    expect(transportModes.map(({ value }) => value)).toEqual(["car_cab", "bus", "train", "flight", "bike", "walking"]);
    expect(Object.keys(modePayload(edges, { [edges[0].key]: "bus", [edges[1].key]: "walking" }))).toHaveLength(2);
    expect(modePayload(edges, { [edges[0].key]: "airship", [edges[1].key]: "walking" })).toEqual({ [edges[1].key]: "walking" });
  });

  it("formats stored instants in the trip's configured timezone", () => {
    expect(datetimeForTripZone("2026-12-08T03:30:00.000Z", "Asia/Kolkata")).toBe("2026-12-08T09:00");
  });

  it("adds stay durations across midnight and derives days, hours and minutes", () => {
    expect(addTripStayDuration("2026-12-08T22:30", 1740, "Asia/Kolkata")).toBe("2026-12-10T03:30");
    expect(tripStayDurationMinutes("2026-12-08T22:30", "2026-12-10T03:30", "Asia/Kolkata")).toBe(1740);
  });

  it("supports zero stay and elapsed-day durations across timezone offset changes", () => {
    expect(addTripStayDuration("2026-03-07T12:00", 0, "America/New_York")).toBe("2026-03-07T12:00");
    expect(addTripStayDuration("2026-03-07T12:00", 1440, "America/New_York")).toBe("2026-03-08T13:00");
  });

  it("rejects impossible local times and negative or over-limit stays", () => {
    expect(() => addTripStayDuration("2026-03-08T02:30", 60, "America/New_York")).toThrow(/not valid/);
    expect(() => addTripStayDuration("2026-12-08T10:00", -1, "Asia/Kolkata")).toThrow(/0 to 30 days/);
    expect(() => tripStayDurationMinutes("2026-12-08T10:00", "2026-12-08T09:00", "Asia/Kolkata")).toThrow(/at or after/);
  });
});
