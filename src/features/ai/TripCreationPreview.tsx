import { useMemo, useState } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/Notice";
import { currencyOptions, locationOptions, timezoneOptions } from "@/data/autocomplete-options";
import { SearchableCombobox } from "@/components/ui/SearchableCombobox";
import type { TripAiBudgetSchema, TripAiItinerarySchema } from "@/features/ai/ai-contract";
import type { z } from "zod";

type Itinerary = z.infer<typeof TripAiItinerarySchema>;
type Budget = z.infer<typeof TripAiBudgetSchema>;
type RouteStop = { id: string; name: string; address: string; arrival: string; departure: string; stayMinutes: number | null; notes: string };
type Mode = "car_cab" | "bus" | "train" | "flight" | "bike" | "walking";
const modes: Array<{ value: Mode; label: string }> = [
  { value: "car_cab", label: "Car / Cab" }, { value: "bus", label: "Bus" }, { value: "train", label: "Train" },
  { value: "flight", label: "Flight" }, { value: "bike", label: "Bike / Two-wheeler" }, { value: "walking", label: "Walking" },
];

function paise(paise: number) { return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }

function initialStops(itinerary: Itinerary): RouteStop[] {
  const byName = new Map<string, RouteStop>();
  for (const day of itinerary.days) for (const stop of day.stops) {
    const key = stop.name.trim().toLocaleLowerCase();
    if (!key || byName.has(key)) continue;
    byName.set(key, { id: crypto.randomUUID(), name: stop.name, address: stop.locationDescription, arrival: "", departure: "", stayMinutes: null, notes: "" });
  }
  return [...byName.values()].slice(0, 48);
}

export function TripCreationPreview({ itinerary: source, budget, onCancel, onCreate, pending, error }: {
  itinerary: Itinerary;
  budget?: Budget;
  onCancel: () => void;
  onCreate: (value: { idempotencyKey: string; trip: { name: string; origin: string; destination: string; startDate: string; endDate: string; baseCurrency: string; timezone: string; groupSize: number | null; travelPreferences: string; estimatedBudget: Budget | null; stops: RouteStop[]; travelModes: Mode[] } }) => void;
  pending: boolean;
  error: string;
}) {
  const [itinerary, setItinerary] = useState(source);
  const [name, setName] = useState(`Trip to ${source.destination}`.slice(0, 100));
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState(source.destination);
  const [startDate, setStartDate] = useState(source.days.find((day) => day.date)?.date ?? "");
  const [endDate, setEndDate] = useState([...source.days].reverse().find((day) => day.date)?.date ?? "");
  const [currency, setCurrency] = useState("INR");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [groupSize, setGroupSize] = useState(budget?.groupSize ? String(budget.groupSize) : "");
  const [preferences, setPreferences] = useState("");
  const [stops, setStops] = useState(() => initialStops(source));
  const [travelModes, setTravelModes] = useState<Array<Mode | "">>(() => Array.from({ length: initialStops(source).length + 1 }, () => ""));
  const [confirmed, setConfirmed] = useState(false);
  const [localError, setLocalError] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const budgetSummary = useMemo(() => budget ? `${paise(budget.totalEstimate.lowPaise)}–${paise(budget.totalEstimate.highPaise)}` : "No budget estimate in this conversation", [budget]);

  function changeStopCount(next: RouteStop[]) {
    setStops(next);
    setTravelModes((current) => Array.from({ length: next.length + 1 }, (_, index) => current[index] ?? ""));
    setIdempotencyKey(crypto.randomUUID());
  }

  function updateActivity(dayIndex: number, stopIndex: number, activityIndex: number, field: "title" | "timeBlock" | "notes", value: string) {
    setItinerary((current) => {
      const days = [...current.days]; const day = days[dayIndex]; const stopsForDay = [...day.stops]; const stop = stopsForDay[stopIndex]; const activities = [...stop.activities];
      activities[activityIndex] = { ...activities[activityIndex], [field]: value };
      stopsForDay[stopIndex] = { ...stop, activities }; days[dayIndex] = { ...day, stops: stopsForDay };
      return { ...current, days };
    });
    setIdempotencyKey(crypto.randomUUID());
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLocalError("");
    if (!confirmed) { setLocalError("Confirm that you reviewed the trip details before creating it."); return; }
    if (!name.trim() || !origin.trim() || !destination.trim() || !startDate || !endDate || endDate < startDate) { setLocalError("Add the trip name, origin, destination, and valid dates before continuing."); return; }
    if (groupSize && (!Number.isInteger(Number(groupSize)) || Number(groupSize) < 1 || Number(groupSize) > 100)) { setLocalError("Planned group size must be from 1 to 100."); return; }
    if (stops.some((stop) => !stop.name.trim())) { setLocalError("Every route stop needs a name."); return; }
    if (stops.some((stop) => stop.name.trim().length > 120 || stop.address.length > 240)) { setLocalError("Route stop names and location descriptions must fit their saved field limits."); return; }
    if (stops.some((stop) => stop.arrival && stop.departure && stop.arrival > stop.departure)) { setLocalError("A stop's planned departure must be after its arrival."); return; }
    if (travelModes.length !== stops.length + 1 || travelModes.some((mode) => !mode)) { setLocalError("Choose a transport mode for every route segment."); return; }
    const unmatched = itinerary.days.flatMap((day) => day.stops).find((item) => !stops.some((routeStop) => routeStop.name.trim().toLocaleLowerCase() === item.name.trim().toLocaleLowerCase()));
    if (unmatched) { setLocalError(`Add a route stop for “${unmatched.name}” or remove that itinerary stop before creating the trip.`); return; }
    const itineraryNotes = new Map<string, string[]>();
    for (const day of itinerary.days) for (const stop of day.stops) {
      const route = stops.find((item) => item.name.trim().toLocaleLowerCase() === stop.name.trim().toLocaleLowerCase());
      if (!route) continue;
      const entries = itineraryNotes.get(route.id) ?? [];
      for (const activity of stop.activities) {
        const transport = activity.suggestedTransport ? ` · suggested ${modes.find((mode) => mode.value === activity.suggestedTransport)?.label ?? activity.suggestedTransport}` : "";
        const travelTime = activity.estimatedTravelMinutes === null ? "" : ` · approx. ${activity.estimatedTravelMinutes} min travel`;
        const cost = activity.costEstimate ? ` · approx. ${paise(activity.costEstimate.lowPaise)}–${paise(activity.costEstimate.highPaise)} (${activity.costEstimate.assumptions || "assumptions unspecified"})` : "";
        entries.push(`Day ${day.dayNumber}${day.date ? ` · ${day.date}` : ""}${activity.timeBlock ? ` · ${activity.timeBlock}` : ""}: ${activity.title}${activity.notes ? ` — ${activity.notes}` : ""}${transport}${travelTime}${cost}`);
      }
      itineraryNotes.set(route.id, entries);
    }
    const preparedStops = stops.map((stop) => {
      const planning = itineraryNotes.get(stop.id) ?? [];
      const notes = [stop.notes, ...planning].filter(Boolean).join("\n");
      return { ...stop, notes };
    });
    if (preparedStops.some((stop) => stop.notes.length > 2000)) { setLocalError("Some stop notes exceed 2,000 characters. Shorten activities or notes before creating the trip."); return; }
    onCreate({ idempotencyKey, trip: { name: name.trim(), origin: origin.trim(), destination: destination.trim(), startDate, endDate, baseCurrency: currency.toUpperCase(), timezone, groupSize: groupSize ? Number(groupSize) : null, travelPreferences: preferences.trim(), estimatedBudget: budget ?? null, stops: preparedStops, travelModes: travelModes as Mode[] } });
  }

  return <section className="tallie-card mt-5 grid gap-5 p-4 sm:p-6" aria-labelledby="ai-trip-preview-title">
    <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-(--brand-secondary)">Review before saving</p><h3 id="ai-trip-preview-title" className="mt-1 text-xl font-semibold">Create a TripSplit trip</h3><p className="mt-1 text-sm leading-6 text-(--text-secondary)">Review the itinerary, update missing details, and choose transport modes. Only the confirmed route is saved. No other members are added.</p></div>
    {budget && <div className="rounded-lg bg-(--surface-elevated) p-3 text-sm"><p className="font-medium">Latest conversation budget estimate · {budgetSummary}</p><p className="mt-1 text-xs text-(--text-muted)">{budget.assumptions.join(" · ") || "Estimate only; it will not be recorded as an expense."}</p></div>}
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Trip name" htmlFor="ai-trip-name"><Input id="ai-trip-name" value={name} maxLength={100} onChange={(event) => { setName(event.target.value); setIdempotencyKey(crypto.randomUUID()); }} required /></Field>
        <Field label="Base currency" htmlFor="ai-trip-currency"><SearchableCombobox id="ai-trip-currency" name="base_currency" value={currency} options={currencyOptions} onChange={(value) => { setCurrency(value); setIdempotencyKey(crypto.randomUUID()); }} required placeholder="Search currency" /></Field>
        <Field label="Origin" htmlFor="ai-trip-origin"><SearchableCombobox id="ai-trip-origin" name="origin" value={origin} options={locationOptions} onChange={(value) => { setOrigin(value); setIdempotencyKey(crypto.randomUUID()); }} allowCustom required maxLength={120} placeholder="Search or enter a place" /></Field>
        <Field label="Destination" htmlFor="ai-trip-destination"><SearchableCombobox id="ai-trip-destination" name="destination" value={destination} options={locationOptions} onChange={(value) => { setDestination(value); setIdempotencyKey(crypto.randomUUID()); }} allowCustom required maxLength={120} placeholder="Search or enter a place" /></Field>
        <Field label="Start date" htmlFor="ai-trip-start"><Input id="ai-trip-start" type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setIdempotencyKey(crypto.randomUUID()); }} required /></Field>
        <Field label="End date" htmlFor="ai-trip-end"><Input id="ai-trip-end" type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setIdempotencyKey(crypto.randomUUID()); }} required /></Field>
        <Field label="Trip timezone" htmlFor="ai-trip-timezone"><SearchableCombobox id="ai-trip-timezone" name="timezone" value={timezone} options={timezoneOptions} onChange={(value) => { setTimezone(value); setIdempotencyKey(crypto.randomUUID()); }} required placeholder="Search timezone" /></Field>
        <Field label="Planned group size" htmlFor="ai-trip-group-size" hint="Planning estimate only; it does not add trip members."><Input id="ai-trip-group-size" type="number" min={1} max={100} value={groupSize} onChange={(event) => { setGroupSize(event.target.value); setIdempotencyKey(crypto.randomUUID()); }} placeholder="Not specified" /></Field>
        <div className="sm:col-span-2"><Field label="Travel preferences" htmlFor="ai-trip-preferences" hint="Saved as shared trip planning details. Avoid sensitive personal information."><Input id="ai-trip-preferences" value={preferences} onChange={(event) => { setPreferences(event.target.value); setIdempotencyKey(crypto.randomUUID()); }} maxLength={400} placeholder="Pace, accessibility, food preferences, or other planning notes" /></Field></div>
      </div>

      <section className="grid gap-3" aria-label="Route and transport modes"><div><h4 className="font-semibold">Route stops</h4><p className="text-xs text-(--text-muted)">Stops come from the itinerary draft. Origin and destination remain the trip endpoints.</p></div>
        {stops.map((stop, index) => <div key={stop.id} className="grid gap-3 rounded-lg border border-(--border) bg-(--surface-elevated) p-3 sm:grid-cols-[1fr_auto]">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Stop ${index + 1}`} htmlFor={`ai-stop-name-${stop.id}`}><Input id={`ai-stop-name-${stop.id}`} value={stop.name} maxLength={120} onChange={(event) => changeStopCount(stops.map((item) => item.id === stop.id ? { ...item, name: event.target.value } : item))} /></Field>
            <Field label="Location description" htmlFor={`ai-stop-address-${stop.id}`}><Input id={`ai-stop-address-${stop.id}`} value={stop.address} maxLength={240} onChange={(event) => changeStopCount(stops.map((item) => item.id === stop.id ? { ...item, address: event.target.value } : item))} /></Field>
            <Field label="Planned arrival" htmlFor={`ai-stop-arrival-${stop.id}`}><Input id={`ai-stop-arrival-${stop.id}`} type="datetime-local" value={stop.arrival} onChange={(event) => changeStopCount(stops.map((item) => item.id === stop.id ? { ...item, arrival: event.target.value } : item))} /></Field>
            <Field label="Planned departure" htmlFor={`ai-stop-departure-${stop.id}`}><Input id={`ai-stop-departure-${stop.id}`} type="datetime-local" value={stop.departure} onChange={(event) => changeStopCount(stops.map((item) => item.id === stop.id ? { ...item, departure: event.target.value } : item))} /></Field>
            <Field label="Duration of stay (minutes)" htmlFor={`ai-stop-duration-${stop.id}`}><Input id={`ai-stop-duration-${stop.id}`} type="number" min={0} max={43200} value={stop.stayMinutes ?? ""} onChange={(event) => changeStopCount(stops.map((item) => item.id === stop.id ? { ...item, stayMinutes: event.target.value ? Number(event.target.value) : null } : item))} /></Field>
            <div className="sm:col-span-2"><Field label="Stop notes" htmlFor={`ai-stop-notes-${stop.id}`}><textarea id={`ai-stop-notes-${stop.id}`} value={stop.notes} maxLength={2000} onChange={(event) => changeStopCount(stops.map((item) => item.id === stop.id ? { ...item, notes: event.target.value } : item))} rows={2} className="w-full rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-sm" /></Field></div>
          </div>
          <Button type="button" variant="quiet" aria-label={`Remove ${stop.name}`} onClick={() => changeStopCount(stops.filter((item) => item.id !== stop.id))}><Trash2 className="size-4" /></Button>
        </div>)}
        <Button type="button" variant="secondary" onClick={() => changeStopCount([...stops, { id: crypto.randomUUID(), name: "", address: "", arrival: "", departure: "", stayMinutes: null, notes: "" }])} disabled={stops.length >= 48}><Plus className="size-4" />Add route stop</Button>
        {Array.from({ length: stops.length + 1 }, (_, index) => <Field key={`mode-${index}`} label={index === 0 ? `Origin to ${stops[0]?.name || "first stop"}` : index === stops.length ? `${stops.at(-1)?.name || "last stop"} to destination` : `${stops[index - 1].name || `Stop ${index}`} to ${stops[index].name || `Stop ${index + 1}`}`} htmlFor={`ai-route-mode-${index}`}><select id={`ai-route-mode-${index}`} value={travelModes[index] ?? ""} onChange={(event) => { const next = [...travelModes]; next[index] = event.target.value as Mode | ""; setTravelModes(next); setIdempotencyKey(crypto.randomUUID()); }} className="min-h-10 w-full rounded-lg border border-(--border) bg-(--surface) px-3 text-sm"><option value="">Choose transport mode</option>{modes.map((mode) => <option value={mode.value} key={mode.value}>{mode.label}</option>)}</select></Field>)}
      </section>

      <section className="grid gap-3" aria-label="Editable day-by-day activities"><h4 className="font-semibold">Day-wise activities</h4>{itinerary.days.map((day, dayIndex) => <div key={day.dayNumber} className="rounded-lg border border-(--border) p-3"><p className="text-sm font-semibold">Day {day.dayNumber}{day.date ? ` · ${day.date}` : ""}</p><div className="mt-2 grid gap-2">{day.stops.map((stop, stopIndex) => <div key={stop.id}><p className="text-xs font-medium text-(--brand-secondary)">{stop.name}</p>{stop.activities.map((activity, activityIndex) => <div key={activity.id} className="mt-1 grid gap-2 sm:grid-cols-[1fr_130px]">
          <Input aria-label="Activity" value={activity.title} onChange={(event) => updateActivity(dayIndex, stopIndex, activityIndex, "title", event.target.value)} maxLength={180} />
          <Input aria-label="Suggested time" value={activity.timeBlock} onChange={(event) => updateActivity(dayIndex, stopIndex, activityIndex, "timeBlock", event.target.value)} maxLength={80} placeholder="Suggested time" />
          <div className="sm:col-span-2"><Input aria-label="Activity notes" value={activity.notes} onChange={(event) => updateActivity(dayIndex, stopIndex, activityIndex, "notes", event.target.value)} maxLength={500} placeholder="Activity notes" /></div>
          {(activity.suggestedTransport || activity.estimatedTravelMinutes !== null || activity.costEstimate) && <p className="sm:col-span-2 text-xs text-(--text-muted)">{[activity.suggestedTransport ? `Suggested transport: ${modes.find((mode) => mode.value === activity.suggestedTransport)?.label}` : "", activity.estimatedTravelMinutes !== null ? `Travel estimate: ${activity.estimatedTravelMinutes} minutes` : "", activity.costEstimate ? `Activity estimate: ${paise(activity.costEstimate.lowPaise)}–${paise(activity.costEstimate.highPaise)} · ${activity.costEstimate.assumptions || "assumptions unspecified"}` : ""].filter(Boolean).join(" · ")}</p>}
        </div>)}</div>)}</div></div>)}</section>
      <label className="flex items-start gap-3 rounded-lg border border-(--border) bg-(--surface-elevated) p-3 text-sm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 accent-(--brand-primary)" /><span>I reviewed the trip details and want to create this TripSplit trip. I understand I will be its Admin; other people join through invitations.</span></label>
      {(localError || error) && <Notice tone="error">{localError || error}</Notice>}
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={pending || !confirmed}>{pending ? "Creating trip…" : "Confirm and create trip"}<ArrowRight className="size-4" /></Button><Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>Cancel</Button></div>
    </form>
  </section>;
}
