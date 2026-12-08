import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";

export type TripStatus = "planning" | "active" | "closed";
export type TripRole = "admin" | "member";
export type TransportMode = "car_cab" | "bus" | "train" | "flight" | "bike" | "walking";
export type SegmentMode = TransportMode | null;
export type TripStop = {
  id: string; name: string; sort_order: number; stop_type: "origin" | "intermediate" | "destination";
  address: string | null; planned_arrival: string | null; planned_departure: string | null;
  stay_duration_minutes: number | null; notes: string | null; created_by: string;
  latitude: number | null; longitude: number | null;
};
export type RouteSegment = { id: string; from_stop_id: string; to_stop_id: string; travel_mode: SegmentMode; segment_order: number };
export type RouteModeSelections = Record<string, TransportMode>;
export type Trip = {
  id: string; name: string; start_date: string; end_date: string; base_currency: string;
  timezone: string; status: TripStatus; closed_at: string | null; created_by: string; created_at: string; route_version: number;
  trip_members: { role: TripRole; status: "active" | "left"; user_id: string }[];
  trip_stops: TripStop[]; route_segments: RouteSegment[];
};
export type TripMember = {
  id: string; user_id: string; role: TripRole; status: "active" | "left"; joined_at: string; left_at: string | null;
  profiles: { display_name: string; avatar_url: string | null } | null;
};
export type TripInvite = { id: string; expires_at: string; max_uses: number | null; used_count: number; revoked_at: string | null; created_at: string };
export type TripInput = { name: string; origin: string; destination: string; start_date: string; end_date: string; base_currency: string; timezone: string };
export type StopInput = { name: string; address: string; planned_arrival: string; planned_departure: string; stay_duration_minutes: string; notes: string };

const TRIP_ROUTE_SELECT = "id,name,start_date,end_date,base_currency,timezone,status,closed_at,created_by,created_at,route_version,trip_members!inner(role,status,user_id),trip_stops(id,name,sort_order,stop_type,address,planned_arrival,planned_departure,stay_duration_minutes,notes,created_by,latitude,longitude),route_segments(id,from_stop_id,to_stop_id,travel_mode,segment_order)";

async function clientAndUser() {
  const client = await getSupabase();
  if (!client) throw new Error("Supabase is not configured. Add the public project URL and publishable key to .env.local.");
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error("Sign in to continue.");
  return { client, userId: data.user.id };
}

function throwOnError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function listMyTrips(): Promise<Trip[]> {
  const { client, userId } = await clientAndUser();
  const { data, error } = await client.from("trips").select(TRIP_ROUTE_SELECT).eq("trip_members.user_id", userId).order("created_at", { ascending: false });
  throwOnError(error);
  return (data ?? []) as unknown as Trip[];
}

export async function getTrip(tripId: string): Promise<Trip> {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.from("trips").select(TRIP_ROUTE_SELECT).eq("id", tripId).single();
  throwOnError(error);
  return data as unknown as Trip;
}

export async function getMembers(tripId: string): Promise<TripMember[]> {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.from("trip_members").select("id,user_id,role,status,joined_at,left_at,profiles(display_name,avatar_url)").eq("trip_id", tripId).order("joined_at");
  throwOnError(error);
  return (data ?? []) as unknown as TripMember[];
}

export async function getInvites(tripId: string): Promise<TripInvite[]> {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.from("trip_invites").select("id,expires_at,max_uses,used_count,revoked_at,created_at").eq("trip_id", tripId).order("created_at", { ascending: false });
  throwOnError(error);
  return (data ?? []) as TripInvite[];
}

async function getSupabaseOrThrow(): Promise<SupabaseClient> {
  const client = await getSupabase();
  if (!client) throw new Error("Supabase is not configured. Add the public project URL and publishable key to .env.local.");
  return client;
}

export async function createTrip(input: TripInput): Promise<string> {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("create_trip", {
    p_name: input.name.trim(), p_origin: input.origin.trim(), p_destination: input.destination.trim(),
    p_start_date: input.start_date, p_end_date: input.end_date, p_base_currency: input.base_currency,
    p_timezone: input.timezone,
  });
  throwOnError(error);
  return data as string;
}

export async function updateTrip(tripId: string, input: TripInput) {
  const client = await getSupabaseOrThrow();
  const { error } = await client.rpc("update_trip", {
    p_trip_id: tripId, p_name: input.name.trim(), p_origin: input.origin.trim(), p_destination: input.destination.trim(),
    p_start_date: input.start_date, p_end_date: input.end_date, p_base_currency: input.base_currency, p_timezone: input.timezone,
  });
  throwOnError(error);
}

export async function reorderStops(tripId: string, expectedVersion: number, stops: string[], newModes: RouteModeSelections) {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("reorder_trip_stops", { p_trip_id: tripId, p_expected_version: expectedVersion, p_stop_ids: stops, p_new_segment_modes: newModes });
  throwOnError(error);
  return data as number;
}

export async function addStop(tripId: string, expectedVersion: number, stopId: string, afterStopId: string, input: StopInput, newModes: RouteModeSelections) {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("add_trip_stop", {
    p_trip_id: tripId, p_expected_version: expectedVersion, p_stop_id: stopId, p_after_stop_id: afterStopId,
    p_name: input.name, p_address: input.address || null, p_planned_arrival: input.planned_arrival || null,
    p_planned_departure: input.planned_departure || null, p_stay_duration_minutes: input.stay_duration_minutes === "" ? null : Number(input.stay_duration_minutes),
    p_notes: input.notes || null, p_new_segment_modes: newModes,
  });
  throwOnError(error);
  return data as number;
}

export async function updateStop(tripId: string, stopId: string, expectedVersion: number, input: StopInput) {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("update_trip_stop", {
    p_trip_id: tripId, p_stop_id: stopId, p_expected_version: expectedVersion, p_name: input.name,
    p_address: input.address || null, p_planned_arrival: input.planned_arrival || null,
    p_planned_departure: input.planned_departure || null, p_stay_duration_minutes: input.stay_duration_minutes === "" ? null : Number(input.stay_duration_minutes),
    p_notes: input.notes || null,
  });
  throwOnError(error);
  return data as number;
}

export async function deleteStop(tripId: string, stopId: string, expectedVersion: number, newModes: RouteModeSelections) {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("delete_trip_stop", { p_trip_id: tripId, p_stop_id: stopId, p_expected_version: expectedVersion, p_new_segment_modes: newModes });
  throwOnError(error);
  return data as number;
}

export async function setSegmentMode(tripId: string, segmentId: string, expectedVersion: number, mode: TransportMode) {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("set_route_segment_mode", { p_trip_id: tripId, p_segment_id: segmentId, p_expected_version: expectedVersion, p_travel_mode: mode });
  throwOnError(error);
  return data as number;
}

export function validMapCoordinate(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

export async function setStopCoordinates(tripId: string, stopId: string, expectedVersion: number, latitude: number | null, longitude: number | null) {
  if ((latitude === null) !== (longitude === null) || (latitude !== null && longitude !== null && !validMapCoordinate(latitude, longitude))) {
    throw new Error("Choose a valid map location for this stop.");
  }
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("set_trip_stop_coordinates", {
    p_trip_id: tripId, p_stop_id: stopId, p_expected_version: expectedVersion, p_latitude: latitude, p_longitude: longitude,
  });
  throwOnError(error);
  return data as number;
}

export async function getTransportEstimates(tripId: string, segmentId: string) {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.functions.invoke("route-estimates", { body: { tripId, segmentId } });
  if (error) throw new Error(error.message || "Transport estimates are temporarily unavailable.");
  if (!data || !Array.isArray(data.estimates)) throw new Error("Transport provider returned an invalid response.");
  return data as import("@/features/trips/transport-estimates").TransportEstimateResponse;
}

export async function validateInvite(code: string): Promise<"valid" | "invalid" | "expired" | "revoked" | "exhausted" | "closed"> {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("validate_trip_invite", { p_code: code.trim() });
  throwOnError(error);
  return data as "valid" | "invalid" | "expired" | "revoked" | "exhausted" | "closed";
}

export async function acceptInvite(code: string): Promise<string> {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("accept_trip_invite", { p_code: code });
  throwOnError(error);
  return data as string;
}

export async function createInvite(tripId: string, expiresAt: string, maxUses: number | null): Promise<string> {
  const client = await getSupabaseOrThrow();
  const { data, error } = await client.rpc("create_trip_invite", { p_trip_id: tripId, p_expires_at: expiresAt, p_max_uses: maxUses });
  throwOnError(error);
  return data as string;
}

export async function revokeInvite(inviteId: string) {
  const client = await getSupabaseOrThrow();
  const { error } = await client.rpc("revoke_trip_invite", { p_invite_id: inviteId });
  throwOnError(error);
}

export async function leaveTrip(tripId: string) {
  const client = await getSupabaseOrThrow();
  const { error } = await client.rpc("leave_trip", { p_trip_id: tripId });
  throwOnError(error);
}

export async function markMemberLeft(memberId: string) {
  const client = await getSupabaseOrThrow();
  const { error } = await client.rpc("mark_trip_member_left", { p_member_id: memberId });
  throwOnError(error);
}

export async function currentUserId() {
  return (await clientAndUser()).userId;
}
