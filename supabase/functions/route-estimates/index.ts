/* global Deno */
import { compareDecimalAmounts, estimateModes, googleMoneyAmount, parseProviderDuration, type TransportEstimate } from "../../../src/features/trips/transport-estimates.ts";

const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type TripRow = { id: string; base_currency: string; start_date: string; timezone: string };
type SegmentRow = { id: string; trip_id: string; from_stop_id: string; to_stop_id: string };
type StopRow = { id: string; trip_id: string; name: string; address: string | null; planned_departure: string | null };
type ProviderResponse = Record<string, unknown>;

function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers }); }
function estimate(mode: TransportEstimate["mode"], note: string): TransportEstimate {
  return { mode, available: false, durationSeconds: null, price: null, source: estimateModes.find((item) => item.mode === mode)?.source ?? "No provider", updatedAt: null, note };
}
function toQuery(table: string, filters: Record<string, string>, select: string) {
  const url = new URL(`${Deno.env.get("SUPABASE_URL")}/rest/v1/${table}`);
  url.searchParams.set("select", select);
  for (const [key, value] of Object.entries(filters)) url.searchParams.set(key, value);
  return url;
}
async function readRows<T>(url: URL, accessToken: string): Promise<T[]> {
  const response = await fetch(url, { headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error("Trip details are unavailable or access is not allowed.");
  return await response.json() as T[];
}
async function providerFetch(url: string, init: RequestInit = {}) {
  return await fetch(url, { ...init, signal: AbortSignal.timeout(8_000) });
}
function amadeusBaseUrl(): string {
  const base = Deno.env.get("AMADEUS_API_BASE_URL")?.trim() || "https://api.amadeus.com";
  if (base !== "https://api.amadeus.com" && base !== "https://test.api.amadeus.com") throw new Error("Amadeus API host must be the official test or production endpoint.");
  return base;
}
function textValue(record: unknown, key: string): string | null {
  if (!record || typeof record !== "object") return null;
  const value = (record as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

const vehicleTypes: Record<"bus" | "train", string[]> = {
  bus: ["BUS", "INTERCITY_BUS", "TROLLEYBUS"],
  train: ["HEAVY_RAIL", "HIGH_SPEED_TRAIN", "COMMUTER_TRAIN", "RAIL", "METRO_RAIL", "SUBWAY", "TRAM", "MONORAIL"],
};
function transitVehicleTypes(route: ProviderResponse): string[] {
  const legs = route.legs;
  if (!Array.isArray(legs)) return [];
  const types: string[] = [];
  for (const leg of legs) {
    if (!leg || typeof leg !== "object" || !Array.isArray((leg as ProviderResponse).steps)) continue;
    for (const step of (leg as ProviderResponse).steps as unknown[]) {
      if (!step || typeof step !== "object") continue;
      const details = (step as ProviderResponse).transitDetails;
      const line = details && typeof details === "object" ? (details as ProviderResponse).transitLine : null;
      const vehicle = line && typeof line === "object" ? (line as ProviderResponse).vehicle : null;
      const type = vehicle && typeof vehicle === "object" ? textValue(vehicle, "type") : null;
      if (type) types.push(type.toUpperCase());
    }
  }
  return types;
}

async function googleRoute(mode: "car_cab" | "bike" | "walking" | "train" | "bus", from: StopRow, to: StopRow): Promise<TransportEstimate> {
  const key = Deno.env.get("GOOGLE_ROUTES_API_KEY");
  if (!key) return estimate(mode, "Google Routes is not configured.");
  const transit = mode === "train" || mode === "bus";
  const travelMode = transit ? "TRANSIT" : mode === "car_cab" ? "DRIVE" : mode === "bike" ? "TWO_WHEELER" : "WALK";
  const body: ProviderResponse = {
    origin: { address: from.address || from.name }, destination: { address: to.address || to.name },
    travelMode, units: "METRIC", languageCode: "en-IN", computeAlternativeRoutes: false,
  };
  if (transit) body.transitPreferences = { allowedTravelModes: [mode === "train" ? "TRAIN" : "BUS"] };
  if (transit && from.planned_departure) body.departureTime = from.planned_departure;
  const response = await providerFetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST", headers: { "content-type": "application/json", "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": transit ? "routes.duration,routes.travelAdvisory.transitFare,routes.legs.steps.transitDetails.transitLine.vehicle.type" : "routes.duration" },
    body: JSON.stringify(body),
  });
  if (response.status === 429) return estimate(mode, "Google Routes rate limit reached. Try again later.");
  if (!response.ok) return estimate(mode, response.status >= 500 ? "Google Routes is temporarily unavailable." : "No estimate is available for this route and time.");
  const payload = await response.json() as { routes?: ProviderResponse[] };
  const route = payload.routes?.[0];
  if (!route) return estimate(mode, "No route estimate was returned for this mode.");
  const durationSeconds = parseProviderDuration(route.duration);
  let price: TransportEstimate["price"] = null;
  if (transit) {
    const vehicleTypesForRoute = transitVehicleTypes(route);
    if (!vehicleTypesForRoute.length || !vehicleTypesForRoute.every((type) => vehicleTypes[mode].includes(type))) {
      return estimate(mode, "The provider returned a mixed or unspecified transit route; no mode-specific estimate is shown.");
    }
    const advisory = route.travelAdvisory;
    const fare = advisory && typeof advisory === "object" ? (advisory as ProviderResponse).transitFare : null;
    const currencyCode = textValue(fare, "currencyCode");
    const amount = googleMoneyAmount(fare && typeof fare === "object" ? fare as { units?: unknown; nanos?: unknown } : null);
    if (currencyCode && amount) price = { amount, currency: currencyCode };
  }
  if (durationSeconds === null) return estimate(mode, "The provider response did not include a valid journey duration.");
  return { mode, available: true, durationSeconds, price, source: "Google Routes API", updatedAt: new Date().toISOString(), note: price ? "Estimated fare; confirm with the operator before travel." : "Duration estimate only; this provider did not return a fare." };
}

async function amadeusToken(): Promise<string | null> {
  const clientId = Deno.env.get("AMADEUS_CLIENT_ID"); const clientSecret = Deno.env.get("AMADEUS_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;
  const response = await providerFetch(`${amadeusBaseUrl()}/v1/security/oauth2/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
  });
  if (response.status === 429) throw new Error("Amadeus rate limit reached.");
  if (!response.ok) throw new Error("Amadeus authentication is temporarily unavailable.");
  const payload = await response.json() as ProviderResponse;
  return textValue(payload, "access_token");
}
async function amadeusGet(path: string, token: string) {
  const response = await providerFetch(`${amadeusBaseUrl()}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (response.status === 429) throw new Error("Amadeus rate limit reached. Try again later.");
  if (!response.ok) throw new Error(response.status >= 500 ? "Amadeus is temporarily unavailable." : "No flight offer was returned for this route and date.");
  return await response.json() as ProviderResponse;
}
function asList(value: unknown): ProviderResponse[] { return Array.isArray(value) ? value.filter((item): item is ProviderResponse => Boolean(item) && typeof item === "object") : []; }
function localDate(value: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}
async function amadeusFlight(trip: TripRow, from: StopRow, to: StopRow): Promise<TransportEstimate> {
  if (!Deno.env.get("AMADEUS_CLIENT_ID") || !Deno.env.get("AMADEUS_CLIENT_SECRET")) return estimate("flight", "Amadeus flight search is not configured.");
  const token = await amadeusToken();
  if (!token) return estimate("flight", "Amadeus did not return an access token.");
  const locate = async (keyword: string) => {
    const params = new URLSearchParams({ subType: "CITY,AIRPORT", keyword });
    const result = await amadeusGet(`/v1/reference-data/locations?${params}`, token);
    const locations = asList(result.data);
    const exactCity = locations.find((location) => textValue(location, "subType") === "CITY" && textValue(location, "name")?.toLocaleLowerCase() === keyword.toLocaleLowerCase());
    const selected = exactCity ?? locations.find((location) => textValue(location, "subType") === "CITY") ?? locations.find((location) => textValue(location, "subType") === "AIRPORT");
    return textValue(selected, "iataCode");
  };
  const [origin, destination] = await Promise.all([locate(from.name), locate(to.name)]);
  if (!origin || !destination) return estimate("flight", "An airport or city code could not be identified from these stop names.");
  const departureDate = from.planned_departure ? localDate(from.planned_departure, trip.timezone) : trip.start_date;
  const params = new URLSearchParams({ originLocationCode: origin, destinationLocationCode: destination, departureDate, adults: "1", currencyCode: trip.base_currency, max: "20" });
  const result = await amadeusGet(`/v2/shopping/flight-offers?${params}`, token);
  const offers = asList(result.data);
  if (!offers.length) return estimate("flight", "No flight offers were returned for this route and date.");
  let cheapestOffer: ProviderResponse | null = null; let cheapestPrice: ProviderResponse | null = null; let cheapestAmount: string | null = null;
  try {
    for (const offer of offers) {
      const price = offer.price && typeof offer.price === "object" ? offer.price as ProviderResponse : null;
      const amount = textValue(price, "grandTotal");
      if (!price || !amount) continue;
      if (cheapestAmount === null || compareDecimalAmounts(amount, cheapestAmount) < 0) {
        cheapestOffer = offer; cheapestPrice = price; cheapestAmount = amount;
      }
    }
  } catch { return estimate("flight", "Flight pricing could not be read safely from the provider response."); }
  const itinerary = cheapestOffer ? asList(cheapestOffer.itineraries)[0] : undefined;
  const durationSeconds = parseProviderDuration(itinerary?.duration);
  if (!cheapestAmount || durationSeconds === null) return estimate("flight", "The provider response did not include a valid fare and duration.");
  const currency = textValue(cheapestPrice, "currency") ?? trip.base_currency;
  return { mode: "flight", available: true, durationSeconds, price: { amount: cheapestAmount, currency }, source: "Amadeus Flight Offers", updatedAt: new Date().toISOString(), note: "Lowest returned offer and its itinerary duration; not a confirmed fare or booking." };
}

async function handle(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("", { headers });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in to compare transport options." }, 401);
  const body = await request.json().catch(() => null) as { tripId?: string; segmentId?: string } | null;
  if (!body || !uuidPattern.test(body.tripId ?? "") || !uuidPattern.test(body.segmentId ?? "")) return json({ error: "Trip and route segment IDs must be valid." }, 400);
  const accessToken = authorization.slice("Bearer ".length);
  try {
    const trips = await readRows<TripRow>(toQuery("trips", { id: `eq.${body.tripId}` }, "id,base_currency,start_date,timezone"), accessToken);
    const trip = trips[0];
    if (!trip) return json({ error: "Trip not found or access is not allowed." }, 404);
    const segments = await readRows<SegmentRow>(toQuery("route_segments", { id: `eq.${body.segmentId}`, trip_id: `eq.${body.tripId}` }, "id,trip_id,from_stop_id,to_stop_id"), accessToken);
    const segment = segments[0];
    if (!segment) return json({ error: "Route segment not found or access is not allowed." }, 404);
    const stops = await readRows<StopRow>(toQuery("trip_stops", { id: `in.(${segment.from_stop_id},${segment.to_stop_id})`, trip_id: `eq.${body.tripId}` }, "id,trip_id,name,address,planned_departure"), accessToken);
    const from = stops.find((stop) => stop.id === segment.from_stop_id); const to = stops.find((stop) => stop.id === segment.to_stop_id);
    if (!from || !to) return json({ error: "Route stop details are unavailable." }, 404);
    const updatedAt = new Date().toISOString();
    const google = async (mode: "car_cab" | "bike" | "walking" | "train" | "bus") => {
      try { return await googleRoute(mode, from, to); }
      catch (issue) { return estimate(mode, issue instanceof Error && /rate limit/i.test(issue.message) ? issue.message : "Google Routes is temporarily unavailable."); }
    };
    let flight: TransportEstimate;
    try { flight = await amadeusFlight(trip, from, to); }
    catch (issue) { flight = estimate("flight", issue instanceof Error ? issue.message : "Amadeus is temporarily unavailable."); }
    const [train, bus, car, bike, walking] = await Promise.all([google("train"), google("bus"), google("car_cab"), google("bike"), google("walking")]);
    return json({ tripId: trip.id, segmentId: segment.id, updatedAt, estimates: [flight, train, bus, car, bike, walking] });
  } catch {
    return json({ error: "Transport estimates could not be loaded. Try again later." }, 503);
  }
}

Deno.serve(handle);
