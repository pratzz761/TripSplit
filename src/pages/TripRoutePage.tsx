import { lazy, Suspense, useMemo, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Bike, Bus, Car, Footprints, GripVertical, MapPin, Plane, Plus, Route as RouteIcon, Save, Train, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { SearchableCombobox } from "@/components/ui/SearchableCombobox";
import { Notice } from "@/components/ui/Notice";
import { locationOptions } from "@/data/autocomplete-options";
import { useAuth } from "@/auth/AuthProvider";
import { addStop, deleteStop, getTransportEstimates, getTrip, reorderStops, setSegmentMode, setStopCoordinates, updateStop, type RouteSegment, type StopInput, type TransportMode, type Trip, type TripStop } from "@/features/trips/trip-service";
import { addTripStayDuration, datetimeForTripZone, describeTripDateTime, modePayload, newRouteAdjacencies, segmentKey, transportModes, moveIntermediateStop, tripStayDurationMinutes } from "@/features/trips/route-domain";
import { estimateModes, formatEstimateDuration } from "@/features/trips/transport-estimates";
import { TripAiContextPanel } from "@/features/ai/TripAiContextPanel";

const TripRouteMap = lazy(() => import("@/features/trips/TripRouteMap"));

const routeQueryKey = (tripId: string) => ["trip", tripId, "route"] as const;
const emptyStop: StopInput = { name: "", address: "", planned_arrival: "", planned_departure: "", stay_duration_minutes: "", notes: "" };

type PendingChange =
  | { kind: "reorder"; stops: TripStop[] }
  | { kind: "delete"; stops: TripStop[]; stopId: string }
  | { kind: "add"; stops: TripStop[]; afterStopId: string; stopId: string; details: StopInput };

const modeIcon: Record<TransportMode, typeof Car> = {
  car_cab: Car, bus: Bus, train: Train, flight: Plane, bike: Bike, walking: Footprints,
};
const modeName = Object.fromEntries(transportModes.map(({ value, label }) => [value, label])) as Record<TransportMode, string>;

function RouteLoading() {
  return <p className="py-12 text-center text-sm text-(--text-secondary)" role="status">Loading the shared route…</p>;
}

type StopSchedule = ReturnType<typeof useTripStopSchedule>;

function useTripStopSchedule(initial: StopInput, timezone: string) {
  const inferredMinutes = useMemo(() => {
    if (initial.stay_duration_minutes !== "") return Number(initial.stay_duration_minutes);
    if (!initial.planned_arrival || !initial.planned_departure) return null;
    try { return tripStayDurationMinutes(initial.planned_arrival, initial.planned_departure, timezone); } catch { return null; }
  }, [initial.planned_arrival, initial.planned_departure, initial.stay_duration_minutes, timezone]);
  const [arrival, setArrival] = useState(initial.planned_arrival);
  const [departure, setDeparture] = useState(initial.planned_departure);
  const [days, setDays] = useState(inferredMinutes === null ? "" : String(Math.floor(inferredMinutes / 1440)));
  const [hours, setHours] = useState(inferredMinutes === null ? "" : String(Math.floor((inferredMinutes % 1440) / 60)));
  const [minutes, setMinutes] = useState(inferredMinutes === null ? "" : String(inferredMinutes % 60));
  const [arrivalError, setArrivalError] = useState("");
  const [departureError, setDepartureError] = useState("");
  const [durationError, setDurationError] = useState("");
  const hasDuration = days !== "" || hours !== "" || minutes !== "";
  const durationMinutes = hasDuration && !durationError ? Number(days || 0) * 1440 + Number(hours || 0) * 60 + Number(minutes || 0) : null;

  function setDurationValue(value: number) {
    setDays(String(Math.floor(value / 1440)));
    setHours(String(Math.floor((value % 1440) / 60)));
    setMinutes(String(value % 60));
  }
  function changeArrival(value: string) {
    setArrival(value); setArrivalError("");
    if (!value || durationMinutes === null) return;
    try { setDeparture(addTripStayDuration(value, durationMinutes, timezone)); setDepartureError(""); }
    catch (issue) { setArrivalError(issue instanceof Error ? issue.message : "Check the arrival time."); }
  }
  function changeDeparture(value: string) {
    setDeparture(value); setDepartureError("");
    if (!value || !arrival) return;
    try { const total = tripStayDurationMinutes(arrival, value, timezone); setDurationValue(total); setDurationError(""); }
    catch (issue) { setDepartureError(issue instanceof Error ? issue.message : "Departure must be after arrival."); }
  }
  function changeDuration(part: "days" | "hours" | "minutes", value: string) {
    const next = { days, hours, minutes, [part]: value };
    if ([next.days, next.hours, next.minutes].some((item) => item !== "" && !/^\d+$/.test(item))) { setDurationError("Use whole, non-negative numbers."); if (part === "days") setDays(value); if (part === "hours") setHours(value); if (part === "minutes") setMinutes(value); return; }
    const d = Number(next.days || 0); const h = Number(next.hours || 0); const m = Number(next.minutes || 0);
    if (d > 30 || h > 23 || m > 59 || d * 1440 + h * 60 + m > 43200) { setDurationError("Stay cannot exceed 30 days (720 hours)."); if (part === "days") setDays(value); if (part === "hours") setHours(value); if (part === "minutes") setMinutes(value); return; }
    if (part === "days") setDays(value); if (part === "hours") setHours(value); if (part === "minutes") setMinutes(value);
    setDurationError("");
    if (arrival && (value !== "" || next.days !== "" || next.hours !== "" || next.minutes !== "")) {
      try { setDeparture(addTripStayDuration(arrival, d * 1440 + h * 60 + m, timezone)); setDepartureError(""); }
      catch (issue) { setArrivalError(issue instanceof Error ? issue.message : "Check the arrival time."); }
    }
  }
  return { arrival, departure, days, hours, minutes, durationMinutes, arrivalError, departureError, durationError, changeArrival, changeDeparture, changeDuration };
}

function StopScheduleFields({ schedule, prefix, timezone }: { schedule: StopSchedule; prefix: string; timezone: string }) {
  return <>
    <Field label={`Planned arrival · ${timezone}`} htmlFor={`${prefix}-arrival`} error={schedule.arrivalError}><Input id={`${prefix}-arrival`} type="datetime-local" value={schedule.arrival} aria-invalid={Boolean(schedule.arrivalError)} onChange={(event) => schedule.changeArrival(event.target.value)} /></Field>
    <Field label={`Planned departure · ${timezone}`} htmlFor={`${prefix}-departure`} error={schedule.departureError}><Input id={`${prefix}-departure`} type="datetime-local" value={schedule.departure} aria-invalid={Boolean(schedule.departureError)} onChange={(event) => schedule.changeDeparture(event.target.value)} /></Field>
    <div className="grid gap-2 sm:col-span-2"><span className="text-sm font-medium text-(--text-primary)">Stay duration</span><div className="grid grid-cols-3 gap-2"><Field label="Days" htmlFor={`${prefix}-days`} error={schedule.durationError}><Input id={`${prefix}-days`} type="number" min="0" max="30" step="1" value={schedule.days} aria-invalid={Boolean(schedule.durationError)} onChange={(event) => schedule.changeDuration("days", event.target.value)} placeholder="0" /></Field><Field label="Hours" htmlFor={`${prefix}-hours`}><Input id={`${prefix}-hours`} type="number" min="0" max="23" step="1" value={schedule.hours} aria-invalid={Boolean(schedule.durationError)} onChange={(event) => schedule.changeDuration("hours", event.target.value)} placeholder="0" /></Field><Field label="Minutes" htmlFor={`${prefix}-minutes`}><Input id={`${prefix}-minutes`} type="number" min="0" max="59" step="1" value={schedule.minutes} aria-invalid={Boolean(schedule.durationError)} onChange={(event) => schedule.changeDuration("minutes", event.target.value)} placeholder="0" /></Field></div></div>
  </>;
}

function routeSaveError(issue: unknown): string {
  const text = issue instanceof Error ? issue.message : "Could not save the route change.";
  if (/failed to fetch|network|connection/i.test(text)) return "Could not reach the trip service. Check your connection and try again.";
  if (/permission|not authorized|membership required|admin access/i.test(text)) return `You do not have permission to make this change. ${text}`;
  return `The route could not be saved. ${text}`;
}

function StopFields({ initial, timezone, canRename, pending, onSave, onCancel }: {
  initial: StopInput; timezone: string; canRename: boolean; pending?: boolean;
  onSave: (value: StopInput) => Promise<unknown>; onCancel?: () => void;
}) {
  const [error, setError] = useState(""); const [nameError, setNameError] = useState(""); const schedule = useTripStopSchedule(initial, timezone);
  const [name, setName] = useState(initial.name); const [address, setAddress] = useState(initial.address);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const data = new FormData(event.currentTarget);
    const value: StopInput = {
      name: String(data.get("name") ?? "").trim(), address: String(data.get("address") ?? "").trim(),
      planned_arrival: schedule.arrival, planned_departure: schedule.departure,
      stay_duration_minutes: schedule.durationMinutes === null ? "" : String(schedule.durationMinutes), notes: String(data.get("notes") ?? "").trim(),
    };
    if (!value.name) { setNameError("Enter a stop name."); return; }
    setNameError("");
    if (schedule.durationError || schedule.departureError || schedule.arrivalError) return;
    try { await onSave(value); } catch (saveError) { setError(routeSaveError(saveError)); }
  }
  return <form className="grid gap-4 border-t border-(--border) pt-4" onSubmit={(event) => void submit(event)}>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Stop name" htmlFor="route-stop-name" error={nameError} hint={!canRename ? "Only an Admin can rename the origin or destination." : undefined}><SearchableCombobox id="route-stop-name" name="name" value={name} options={locationOptions} allowCustom required maxLength={120} readOnly={!canRename} onChange={(value) => { setName(value); if (value.trim()) setNameError(""); }} placeholder="Search or enter a place" /></Field>
      <Field label="Address or location" htmlFor="route-stop-address"><SearchableCombobox id="route-stop-address" name="address" value={address} options={locationOptions} allowCustom maxLength={240} onChange={setAddress} placeholder="Optional location details" /></Field>
      <StopScheduleFields schedule={schedule} prefix="route-stop" timezone={timezone} />
      <Field label="Notes" htmlFor="route-stop-notes"><textarea id="route-stop-notes" name="notes" rows={3} maxLength={2000} defaultValue={initial.notes} className="w-full rounded-lg border border-(--border) bg-(--background) px-3.5 py-2.5 text-sm text-(--text-primary) placeholder:text-(--text-muted) focus:border-(--brand-secondary) focus:outline-none focus:ring-1 focus:ring-(--brand-secondary)" placeholder="Anything the group should know" /></Field>
    </div>
    {error && <Notice tone="error">{error}</Notice>}
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save stop"}<Save className="size-4" /></Button>{onCancel && <Button type="button" variant="secondary" onClick={onCancel}><X className="size-4" />Cancel</Button>}</div>
  </form>;
}

function routeStopInput(stop: TripStop, timezone: string): StopInput {
  return {
    name: stop.name, address: stop.address ?? "",
    planned_arrival: datetimeForTripZone(stop.planned_arrival, timezone),
    planned_departure: datetimeForTripZone(stop.planned_departure, timezone),
    stay_duration_minutes: stop.stay_duration_minutes === null ? "" : String(stop.stay_duration_minutes),
    notes: stop.notes ?? "",
  };
}

function StopDetails({ stop, trip, canRename }: { stop: TripStop; trip: Trip; canRename: boolean }) {
  const details = [
    stop.address,
    stop.planned_arrival ? `Arrive · ${describeTripDateTime(stop.planned_arrival, trip.timezone)}` : null,
    stop.planned_departure ? `Depart · ${describeTripDateTime(stop.planned_departure, trip.timezone)}` : null,
    stop.stay_duration_minutes !== null ? `Stay · ${formatStayDuration(stop.stay_duration_minutes)}` : null,
  ].filter(Boolean);
  return <div className="mt-2 grid gap-1">{details.map((detail) => <p className="text-xs text-(--text-muted)" key={detail}>{detail}</p>)}{stop.notes && <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-(--text-secondary)">{stop.notes}</p>}{!canRename && (stop.stop_type === "origin" || stop.stop_type === "destination") && <span className="sr-only">Endpoint name changes require trip Admin permission.</span>}</div>;
}

function formatStayDuration(totalMinutes: number) {
  const days = Math.floor(totalMinutes / 1440); const hours = Math.floor((totalMinutes % 1440) / 60); const minutes = totalMinutes % 60;
  const parts = [days ? `${days}d` : "", hours ? `${hours}h` : "", minutes ? `${minutes}m` : ""].filter(Boolean);
  return parts.length ? parts.join(" ") : "0h";
}

function ModeSelector({ value, onChange, label }: { value: string; onChange: (mode: TransportMode) => void; label: string }) {
  return <label className="grid gap-1.5 text-xs font-medium text-(--text-secondary)">{label}<select value={value} onChange={(event) => onChange(event.target.value as TransportMode)} className="min-h-10 rounded-lg border border-(--border) bg-(--surface) px-3 text-sm text-(--text-primary) focus:border-(--brand-secondary) focus:outline-none focus:ring-1 focus:ring-(--brand-secondary)"><option value="">Choose a mode</option>{transportModes.map(({ value: mode, label: modeLabel }) => <option key={mode} value={mode}>{modeLabel}</option>)}</select></label>;
}

function SegmentCard({ tripId, segment, from, to, trip, onModeChange, pending }: {
  tripId: string;
  segment: RouteSegment | undefined; from: TripStop; to: TripStop; trip: Trip;
  onModeChange: (id: string, mode: TransportMode) => void; pending: boolean;
}) {
  const selectedMode = segment?.travel_mode ?? null;
  const Icon = selectedMode ? modeIcon[selectedMode] : RouteIcon;
  const edgeKey = segmentKey(from.id, to.id);
  return <div className="relative ml-[15px] border-l border-dashed border-(--brand-warm)/70 py-4 pl-7 sm:ml-5 sm:pl-9">
    <span className="absolute -left-[13px] top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-(--border) bg-(--surface) text-(--brand-secondary)"><Icon aria-hidden="true" className="size-4" /></span>
    <div className="flex flex-col gap-3 rounded-lg border border-(--border) bg-(--surface-elevated) p-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 text-sm text-(--text-secondary)"><span className="font-medium text-(--text-primary)">{from.name}</span><span className="mx-2 text-(--brand-warm)">to</span><span className="font-medium text-(--text-primary)">{to.name}</span></p>
      <div className="flex flex-wrap items-end gap-3"><ModeSelector label={selectedMode ? "Transport mode" : "Mode required for this journey"} value={selectedMode ?? ""} onChange={(mode) => { if (segment) onModeChange(segment.id, mode); }} />{!segment && <p className="text-xs text-(--danger)" role="alert">Missing route segment · {edgeKey}</p>}</div>
    </div>
    {segment && <TransportComparison tripId={tripId} segmentId={segment.id} selectedMode={selectedMode} onModeChange={(mode) => onModeChange(segment.id, mode)} pending={pending} />}
    {!segment && <p className="sr-only">No stored segment is available between these stops. Reload the route before editing.</p>}
    {segment && <span className="sr-only">{selectedMode ? modeName[selectedMode] : `Transport mode has not been chosen yet. Trip timezone: ${trip.timezone}`}</span>}
    {pending && <span className="sr-only">Saving route segment</span>}
  </div>;
}

function TransportComparison({ tripId, segmentId, selectedMode, onModeChange, pending }: { tripId: string; segmentId: string; selectedMode: TransportMode | null; onModeChange: (mode: TransportMode) => void; pending: boolean }) {
  const [open, setOpen] = useState(false);
  const query = useQuery({ queryKey: ["trip", tripId, "segment-estimates", segmentId], queryFn: () => getTransportEstimates(tripId, segmentId), enabled: open, staleTime: 5 * 60_000, retry: false });
  return <div className="mt-3">
    <Button type="button" size="sm" variant="quiet" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{open ? "Hide comparisons" : "Compare transport options"}</Button>
    {open && <div className="mt-3 grid gap-3 rounded-lg border border-(--border) bg-(--surface) p-3" aria-label="Transport estimates">
      <div><h3 className="text-sm font-semibold">Estimated journey options</h3><p className="mt-1 text-xs leading-5 text-(--text-muted)">Provider estimates only; they are not confirmed fares or availability. A missing price means the source did not return one. Your selected mode is saved to the route segment.</p></div>
      {query.isPending ? <p role="status" className="text-sm text-(--text-secondary)">Checking travel providers…</p> : query.isError ? <div className="grid gap-2"><Notice tone="error">{query.error.message}. The route mode selector remains available.</Notice><Button size="sm" variant="secondary" onClick={() => void query.refetch()}>Retry estimates</Button></div> : query.data && <div className="grid gap-2 sm:grid-cols-2">{estimateModes.map(({ mode, label }) => {
        const estimate = query.data.estimates.find((item) => item.mode === mode);
        return <article key={mode} className="rounded-lg bg-(--background) p-3"><div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold">{label}</p>{selectedMode === mode && <span className="rounded-full bg-(--surface-soft) px-2 py-0.5 text-[10px] font-medium text-(--brand-primary)">Selected</span>}</div><p className="mt-2 text-sm">{estimate?.available && estimate.durationSeconds !== null ? formatEstimateDuration(estimate.durationSeconds) : "Duration unavailable"}</p><p className="mt-1 text-sm font-medium">{estimate?.price ? `${estimate.price.currency} ${estimate.price.amount}` : "Price unavailable"}</p><p className="mt-2 text-[11px] text-(--text-muted)">{estimate?.source ?? "No source"} · estimated</p>{estimate?.updatedAt && <p className="mt-1 text-[11px] text-(--text-muted)">Updated {new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(estimate.updatedAt))}</p>}{estimate?.note && <p className="mt-2 text-xs leading-5 text-(--text-secondary)">{estimate.note}</p>}<Button type="button" size="sm" variant="secondary" className="mt-3" disabled={pending || selectedMode === mode} onClick={() => onModeChange(mode)}>{selectedMode === mode ? "Mode selected" : "Use this mode"}</Button></article>;
      })}</div>}
    </div>}
  </div>;
}

export function TripRoutePage() {
  const { tripId = "" } = useParams(); const { user } = useAuth(); const queryClient = useQueryClient();
  const tripQuery = useQuery({ queryKey: routeQueryKey(tripId), queryFn: () => getTrip(tripId), enabled: Boolean(tripId) });
  const [editingStop, setEditingStop] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(null);
  const [modeValues, setModeValues] = useState<Record<string, string>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedMapStop, setSelectedMapStop] = useState<string | null>(null);
  const [pinningStop, setPinningStop] = useState<string | null>(null);
  const [message, setMessage] = useState(""); const [error, setError] = useState("");

  const reloadRoute = async () => {
    await queryClient.invalidateQueries({ queryKey: routeQueryKey(tripId) });
    await queryClient.invalidateQueries({ queryKey: ["trip", tripId] });
  };
  const routeMutation = useMutation({
    mutationFn: async (change: PendingChange) => {
      if (!tripQuery.data) throw new Error("Trip route is not loaded.");
      const trip = tripQuery.data;
      const newEdges = newRouteAdjacencies(change.stops, trip.route_segments);
      const modes = modePayload(newEdges, modeValues);
      if (Object.keys(modes).length !== newEdges.length) throw new Error("Choose a transport mode for every new segment.");
      if (change.kind === "reorder") return reorderStops(tripId, trip.route_version, change.stops.map((stop) => stop.id), modes);
      if (change.kind === "delete") return deleteStop(tripId, change.stopId, trip.route_version, modes);
      return addStop(tripId, trip.route_version, change.stopId, change.afterStopId, change.details, modes);
    },
    onSuccess: async () => { setError(""); setMessage("Route saved."); setPendingChange(null); setModeValues({}); setAddOpen(false); await reloadRoute(); },
    onError: async (mutationError) => {
      const text = mutationError.message.includes("route changed elsewhere")
        ? "Another member changed this route. The latest version was reloaded; review it before trying again."
        : routeSaveError(mutationError);
      setError(text); setMessage("");
      if (mutationError.message.includes("route changed elsewhere")) await reloadRoute();
    },
  });
  const stopMutation = useMutation({
    mutationFn: async ({ stopId, values }: { stopId: string; values: StopInput }) => {
      if (!tripQuery.data) throw new Error("Trip route is not loaded.");
      return updateStop(tripId, stopId, tripQuery.data.route_version, values);
    },
    onSuccess: async () => { setEditingStop(null); setMessage("Stop details saved."); setError(""); await reloadRoute(); },
    onError: async (saveError) => { setError(saveError.message.includes("route changed elsewhere") ? "Another member changed this route. The latest version was reloaded; review it before trying again." : routeSaveError(saveError)); if (saveError.message.includes("route changed elsewhere")) await reloadRoute(); },
  });
  const modeMutation = useMutation({
    mutationFn: async ({ segmentId, mode }: { segmentId: string; mode: TransportMode }) => {
      if (!tripQuery.data) throw new Error("Trip route is not loaded.");
      return setSegmentMode(tripId, segmentId, tripQuery.data.route_version, mode);
    },
    onSuccess: async () => { setMessage("Transport mode saved."); setError(""); await reloadRoute(); },
    onError: async (saveError) => { setError(saveError.message.includes("route changed elsewhere") ? "Another member changed this route. The latest version was reloaded; review it before trying again." : routeSaveError(saveError)); if (saveError.message.includes("route changed elsewhere")) await reloadRoute(); },
  });
  const coordinateMutation = useMutation({
    mutationFn: async ({ stopId, latitude, longitude }: { stopId: string; latitude: number | null; longitude: number | null }) => {
      if (!tripQuery.data) throw new Error("Trip route is not loaded.");
      return setStopCoordinates(tripId, stopId, tripQuery.data.route_version, latitude, longitude);
    },
    onSuccess: async (_version, variables) => { setPinningStop(null); setSelectedMapStop(variables.stopId); setError(""); setMessage(variables.latitude === null ? "Map pin removed." : "Map pin saved."); await reloadRoute(); },
    onError: async (saveError) => { const stale = saveError.message.toLowerCase().includes("route changed elsewhere"); setPinningStop(null); setError(stale ? "Another member changed this route. The latest version was reloaded; select the stop and try again." : routeSaveError(saveError)); if (stale) await reloadRoute(); },
  });

  const routeStops = useMemo(() => tripQuery.data ? [...tripQuery.data.trip_stops].sort((a,b) => a.sort_order-b.sort_order) : [], [tripQuery.data]);
  const segments = useMemo(() => tripQuery.data ? [...tripQuery.data.route_segments].sort((a,b) => a.segment_order-b.segment_order) : [], [tripQuery.data]);
  const admin = tripQuery.data?.trip_members.some((member) => member.user_id === user?.id && member.status === "active" && member.role === "admin") ?? false;
  const canEdit = tripQuery.data?.trip_members.some((member) => member.user_id === user?.id && member.status === "active") ?? false;
  const newEdges = useMemo(() => pendingChange ? newRouteAdjacencies(pendingChange.stops, segments) : [], [pendingChange, segments]);
  const selectedModes = pendingChange ? modePayload(newEdges, modeValues) : {};
  const allModesSelected = Object.keys(selectedModes).length === newEdges.length;

  if (tripQuery.isPending) return <RouteLoading />;
  if (tripQuery.isError) return <section className="mx-auto max-w-2xl py-8"><Notice tone="error">{tripQuery.error.message}</Notice><Button className="mt-4" variant="secondary" onClick={() => void tripQuery.refetch()}>Reload route</Button></section>;
  const trip = tripQuery.data;
  const segmentFor = (from: TripStop, to: TripStop) => segments.find((segment) => segment.from_stop_id === from.id && segment.to_stop_id === to.id);
  function propose(change: PendingChange) { setPendingChange(change); setModeValues({}); setError(""); setMessage(""); }
  function handleDrop(targetId: string) {
    if (!draggingId || draggingId === targetId) return;
    const targetIndex = routeStops.findIndex((stop) => stop.id === targetId);
    const next = moveIntermediateStop(routeStops, draggingId, targetIndex);
    setDraggingId(null);
    if (next.some((stop, index) => stop.id !== routeStops[index]?.id)) propose({ kind: "reorder", stops: next });
  }

  return <div className="grid gap-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="text-xs font-semibold uppercase tracking-[0.13em] text-(--brand-secondary)">{trip.name}</p><h1 className="mt-2 font-editorial text-5xl">Route itinerary</h1><p className="mt-2 text-sm text-(--text-secondary)">Times shown in {trip.timezone}. Route version {trip.route_version}.</p></div>
      <div className="flex flex-wrap gap-2"><TripAiContextPanel tripId={tripId} tripName={trip.name} /><Link to={`/trips/${tripId}/overview`} className="inline-flex min-h-10 items-center rounded-lg border border-(--border) px-3 text-sm hover:border-(--brand-primary)">Trip overview</Link>{canEdit && trip.status !== "closed" && <Button onClick={() => { setAddOpen((open) => !open); setError(""); }}>{addOpen ? <X className="size-4" /> : <Plus className="size-4" />}{addOpen ? "Close form" : "Add stop"}</Button>}</div>
    </div>
    {trip.status === "closed" && <Notice>This trip is closed and its route is read-only.</Notice>}
    {!canEdit && <Notice>You have left this trip. The saved route is read-only.</Notice>}
    {message && <Notice tone="success">{message}</Notice>}{error && <Notice tone="error">{error}</Notice>}

    <section className="tallie-card grid gap-4 p-4 sm:p-6" aria-labelledby="route-map-title">
      <div><h2 id="route-map-title" className="text-xl font-semibold">Route map</h2><p className="mt-1 text-sm text-(--text-secondary)">Pins are placed only where a trip member marks them. Dashed lines are straight-line visual connections, not road directions.</p></div>
      {canEdit && trip.status !== "closed" && <div className="flex flex-wrap items-center gap-2" aria-label="Map pin controls">
        {pinningStop ? <><p className="w-full text-sm" role="status">Click the actual location of <strong>{routeStops.find((stop) => stop.id === pinningStop)?.name}</strong> on the map.</p><Button type="button" variant="secondary" disabled={coordinateMutation.isPending} onClick={() => setPinningStop(null)}>Cancel pin</Button></> : <>
          {routeStops.filter((stop) => stop.latitude === null || stop.longitude === null).map((stop) => <Button key={stop.id} type="button" variant="secondary" onClick={() => { setSelectedMapStop(stop.id); setPinningStop(stop.id); }}>{`Pin ${stop.name} on map`}</Button>)}
          {routeStops.some((stop) => stop.latitude !== null && stop.longitude !== null) && <label className="flex items-center gap-2 text-sm">Manage pin <select className="min-h-10 max-w-56 rounded-lg border border-(--border) bg-(--surface) px-2" value="" onChange={(event) => { const stop = routeStops.find((item) => item.id === event.target.value); if (stop) { setSelectedMapStop(stop.id); setPinningStop(stop.id); } }}><option value="">Choose a pinned stop</option>{routeStops.filter((stop) => stop.latitude !== null && stop.longitude !== null).map((stop) => <option key={stop.id} value={stop.id}>{stop.name}</option>)}</select></label>}
        </>}
        {pinningStop && routeStops.find((stop) => stop.id === pinningStop)?.latitude !== null && routeStops.find((stop) => stop.id === pinningStop)?.latitude !== undefined && <Button type="button" variant="secondary" disabled={coordinateMutation.isPending} onClick={() => coordinateMutation.mutate({ stopId: pinningStop, latitude: null, longitude: null })}>Remove pin</Button>}
      </div>}
      <Suspense fallback={<p className="grid h-[300px] place-items-center rounded-xl bg-(--background) text-sm text-(--text-secondary)" role="status">Loading map…</p>}>
        <TripRouteMap stops={routeStops} selectedStopId={selectedMapStop} pinningStopId={pinningStop} onSelectStop={(stopId) => { setSelectedMapStop(stopId); document.getElementById(`route-stop-${stopId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }} onMapClick={(latitude, longitude) => { if (pinningStop) coordinateMutation.mutate({ stopId: pinningStop, latitude, longitude }); }} />
      </Suspense>
      <p className="text-xs text-(--text-muted)">Map tiles © OpenStreetMap contributors. Stops without pins remain unpinned; no location is inferred.</p>
    </section>

    {addOpen && canEdit && trip.status !== "closed" && <AddStopPanel stops={routeStops} timezone={trip.timezone} onCancel={() => setAddOpen(false)} onSave={(afterStopId, details) => {
      const stopId = crypto.randomUUID(); const afterIndex = routeStops.findIndex((stop) => stop.id === afterStopId);
      const created = { ...emptyStop, ...details, id: stopId, sort_order: afterIndex + 1, stop_type: "intermediate" as const, address: details.address || null, planned_arrival: null, planned_departure: null, stay_duration_minutes: details.stay_duration_minutes ? Number(details.stay_duration_minutes) : null, notes: details.notes || null, created_by: user?.id ?? "" } as TripStop;
      const next = [...routeStops.slice(0, afterIndex + 1), created, ...routeStops.slice(afterIndex + 1)];
      propose({ kind: "add", stops: next, afterStopId, stopId, details });
    }} />}

    {pendingChange && <section className="tallie-card grid gap-4 border-(--brand-warm)/70 p-4 sm:p-5" aria-labelledby="route-review-title">
      <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-(--brand-warm)">Review route change</p><h2 id="route-review-title" className="mt-1 text-lg font-semibold">Choose modes for new journeys</h2><p className="mt-1 text-sm text-(--text-secondary)">Modes stay with the same two adjacent stops. New connections need a mode before this change can be saved.</p></div>
      {newEdges.length ? <div className="grid gap-3 sm:grid-cols-2">{newEdges.map(({ key, from, to }) => <ModeSelector key={key} label={`${from.name} to ${to.name}`} value={modeValues[key] ?? ""} onChange={(mode) => setModeValues((current) => ({ ...current, [key]: mode }))} />)}</div> : <Notice>The stop order changes without creating any new adjacent pair.</Notice>}
      <div className="flex flex-wrap gap-2"><Button disabled={!allModesSelected || routeMutation.isPending} onClick={() => routeMutation.mutate(pendingChange)}>{routeMutation.isPending ? "Saving route…" : "Save route change"}<Save className="size-4" /></Button><Button variant="secondary" disabled={routeMutation.isPending} onClick={() => { setPendingChange(null); setModeValues({}); }}>Cancel change</Button></div>
    </section>}

    <section className="tallie-card p-4 sm:p-6" aria-label="Trip itinerary timeline">
      {routeStops.length < 2 ? <Notice tone="error">This route is incomplete. The origin and destination must remain in the trip.</Notice> : <div className="grid">
        {routeStops.map((stop, index) => <div id={`route-stop-${stop.id}`} key={stop.id} className={selectedMapStop === stop.id ? "rounded-xl ring-2 ring-(--brand-secondary) ring-offset-2" : ""} onDragOver={(event) => { if (canEdit && stop.stop_type !== "origin" && stop.stop_type !== "destination") event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); handleDrop(stop.id); }}>
          <StopCard stop={stop} trip={trip} canRename={admin} canEdit={canEdit && trip.status !== "closed"} editing={editingStop === stop.id} onEdit={() => setEditingStop(stop.id)} onCancelEdit={() => setEditingStop(null)} onSave={(values) => stopMutation.mutateAsync({ stopId: stop.id, values })} saving={stopMutation.isPending} onDelete={() => {
            if (!window.confirm(`Delete ${stop.name}? A new route connection may need a transport mode.`)) return;
            propose({ kind: "delete", stopId: stop.id, stops: routeStops.filter((item) => item.id !== stop.id) });
          }} dragging={draggingId === stop.id} onDragStart={() => setDraggingId(stop.id)} onDragEnd={() => setDraggingId(null)} canMoveUp={index > 1} canMoveDown={index < routeStops.length-2} onDropUp={() => handleDrop(routeStops[Math.max(0,index-1)].id)} onDropDown={() => handleDrop(routeStops[Math.min(routeStops.length-1,index+1)].id)} />
          {index < routeStops.length - 1 && <SegmentCard tripId={tripId} segment={segmentFor(stop,routeStops[index+1])} from={stop} to={routeStops[index+1]} trip={trip} onModeChange={(segmentId,mode) => modeMutation.mutate({ segmentId,mode })} pending={modeMutation.isPending} />}
        </div>)}
      </div>}
    </section>
    <p className="text-xs leading-5 text-(--text-muted)">Drag an intermediate stop to reorder it, or use the move buttons. Origin and destination stay fixed. If an edit collides with another member’s change, the latest version is reloaded before you retry.</p>
  </div>;
}

function AddStopPanel({ stops, timezone, onSave, onCancel }: { stops: TripStop[]; timezone: string; onSave: (afterStopId: string, details: StopInput) => void; onCancel: () => void }) {
  const [afterStopId, setAfterStopId] = useState(stops[0]?.id ?? "");
  const [nameError, setNameError] = useState("");
  const schedule = useTripStopSchedule(emptyStop, timezone);
  return <section className="tallie-card p-4 sm:p-5"><h2 className="text-lg font-semibold">Add a stop</h2><form onSubmit={(event) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); const value = Object.fromEntries(data.entries());
    const name = String(value.name ?? "").trim();
    if (!name) { setNameError("Enter a stop name before continuing."); return; }
    setNameError("");
    if (schedule.durationError || schedule.departureError || schedule.arrivalError) return;
    onSave(afterStopId, { name, address: String(value.address ?? "").trim(), planned_arrival: schedule.arrival, planned_departure: schedule.departure, stay_duration_minutes: schedule.durationMinutes === null ? "" : String(schedule.durationMinutes), notes: String(value.notes ?? "").trim() });
  }} className="mt-4 grid gap-4">
    <Field label="Insert after" htmlFor="route-insert-after"><select id="route-insert-after" value={afterStopId} onChange={(event) => setAfterStopId(event.target.value)} className="min-h-11 w-full rounded-lg border border-(--border) bg-(--background) px-3 text-sm"><option value="" disabled>Choose a stop</option>{stops.filter((stop) => stop.stop_type !== "destination").map((stop) => <option key={stop.id} value={stop.id}>{stop.name}</option>)}</select></Field>
    <AddStopFields schedule={schedule} timezone={timezone} nameError={nameError} clearNameError={() => setNameError("")} />
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!afterStopId}><Plus className="size-4" />Continue to route review</Button><Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button></div>
  </form></section>;
}

function AddStopFields({ schedule, timezone, nameError, clearNameError }: { schedule: StopSchedule; timezone: string; nameError: string; clearNameError: () => void }) {
  const [name, setName] = useState(""); const [address, setAddress] = useState("");
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field label="Stop name" htmlFor="new-stop-name" error={nameError}><SearchableCombobox id="new-stop-name" name="name" value={name} options={locationOptions} allowCustom required maxLength={120} onChange={(value) => { setName(value); if (value.trim()) clearNameError(); }} placeholder="Search or enter a place" /></Field>
    <Field label="Address or location" htmlFor="new-stop-address"><SearchableCombobox id="new-stop-address" name="address" value={address} options={locationOptions} allowCustom maxLength={240} onChange={setAddress} placeholder="Optional location details" /></Field>
    <StopScheduleFields schedule={schedule} prefix="new-stop" timezone={timezone} />
    <Field label="Notes" htmlFor="new-stop-notes"><textarea id="new-stop-notes" name="notes" rows={3} maxLength={2000} className="w-full rounded-lg border border-(--border) bg-(--background) px-3.5 py-2.5 text-sm" /></Field>
  </div>;
}

function StopCard({ stop, trip, canRename, canEdit, editing, onEdit, onCancelEdit, onSave, saving, onDelete, dragging, onDragStart, onDragEnd, canMoveUp, canMoveDown, onDropUp, onDropDown }: {
  stop: TripStop; trip: Trip; canRename: boolean; canEdit: boolean; editing: boolean; onEdit: () => void; onCancelEdit: () => void;
  onSave: (value: StopInput) => Promise<unknown>; saving: boolean; onDelete: () => void;
  dragging: boolean; onDragStart: () => void; onDragEnd: () => void; canMoveUp: boolean; canMoveDown: boolean;
  onDropUp: () => void; onDropDown: () => void;
}) {
  const intermediate = stop.stop_type === "intermediate";
  return <article draggable={canEdit && intermediate} onDragStart={(event) => { if (!intermediate) { event.preventDefault(); return; } event.dataTransfer.setData("text/plain",stop.id); onDragStart(); }} onDragEnd={onDragEnd} className={`relative rounded-xl border border-(--border) bg-(--surface) p-4 sm:p-5 ${dragging ? "opacity-50" : ""}`}>
    <span className={`absolute -left-[13px] top-6 grid size-7 place-items-center rounded-full border-2 ${intermediate ? "border-(--brand-warm) bg-(--surface) text-(--brand-warm)" : "border-(--brand-primary) bg-(--brand-primary) text-white"}`}><MapPin aria-hidden="true" className="size-3.5" /></span>
    <div className="flex flex-wrap items-start justify-between gap-3 pl-3 sm:pl-4">
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{stop.name}</h2><span className="rounded-full bg-(--surface-soft) px-2.5 py-1 text-[11px] uppercase tracking-wide text-(--text-secondary)">{stop.stop_type}</span></div>{!editing && <StopDetails stop={stop} trip={trip} canRename={canRename} />}</div>
      {canEdit && <div className="flex items-center gap-1">
        {intermediate && <><button type="button" draggable="false" title="Drag to reorder" aria-label={`Drag ${stop.name} to reorder`} className="grid size-9 place-items-center rounded-lg text-(--text-muted) hover:bg-(--surface-soft) cursor-grab"><GripVertical aria-hidden="true" className="size-4" /></button><button type="button" title="Move stop up" aria-label={`Move ${stop.name} up`} disabled={!canMoveUp} onClick={onDropUp} className="grid size-9 place-items-center rounded-lg text-(--text-muted) hover:bg-(--surface-soft) disabled:opacity-40"><ArrowUp aria-hidden="true" className="size-4" /></button><button type="button" title="Move stop down" aria-label={`Move ${stop.name} down`} disabled={!canMoveDown} onClick={onDropDown} className="grid size-9 place-items-center rounded-lg text-(--text-muted) hover:bg-(--surface-soft) disabled:opacity-40"><ArrowDown aria-hidden="true" className="size-4" /></button><button type="button" title="Delete stop" aria-label={`Delete ${stop.name}`} onClick={onDelete} className="grid size-9 place-items-center rounded-lg text-(--brand-secondary) hover:bg-(--surface-soft)"><Trash2 aria-hidden="true" className="size-4" /></button></>}
        <Button type="button" size="sm" variant="secondary" onClick={editing ? onCancelEdit : onEdit}>{editing ? "Cancel" : "Edit"}</Button>
      </div>}
    </div>
    {editing && canEdit && <div className="mt-4 pl-3 sm:pl-4"><StopFields initial={routeStopInput(stop,trip.timezone)} timezone={trip.timezone} canRename={canRename || intermediate} pending={saving} onSave={onSave} onCancel={onCancelEdit} /></div>}
  </article>;
}
