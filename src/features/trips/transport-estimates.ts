import type { TransportMode } from "@/features/trips/trip-service";

export type TransportEstimate = {
  mode: TransportMode;
  available: boolean;
  durationSeconds: number | null;
  price: { amount: string; currency: string } | null;
  source: string;
  updatedAt: string | null;
  note: string | null;
};
export type TransportEstimateResponse = { tripId: string; segmentId: string; estimates: TransportEstimate[] };

export function parseProviderDuration(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const seconds = /^([0-9]+(?:\.[0-9]+)?)s$/.exec(value);
  if (seconds) { const parsed = Number(seconds[1]); return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null; }
  const iso = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value);
  if (!iso) return null;
  const total = Number(iso[1] ?? 0) * 3600 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0);
  return Number.isFinite(total) ? Math.round(total) : null;
}

export function googleMoneyAmount(value: { units?: unknown; nanos?: unknown } | null | undefined): string | null {
  if (!value) return null;
  const units = String(value.units ?? "0"); const nanosValue = Number(value.nanos ?? 0);
  if (!/^-?\d+$/.test(units) || !Number.isInteger(nanosValue) || Math.abs(nanosValue) >= 1_000_000_000) return null;
  const negative = units.startsWith("-") || nanosValue < 0;
  const major = BigInt(units);
  const fraction = String(Math.abs(nanosValue)).padStart(9, "0").replace(/0+$/, "");
  const absoluteMajor = major < 0n ? -major : major;
  if (!fraction) return `${negative ? "-" : ""}${absoluteMajor}`;
  return `${negative ? "-" : ""}${absoluteMajor}.${fraction}`;
}

export function compareDecimalAmounts(a: string, b: string): number {
  const parse = (value: string) => {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
    if (!match) throw new Error("Provider returned an invalid price amount.");
    const scaled = BigInt(match[2]) * 1_000_000_000n + BigInt((match[3] ?? "").padEnd(9, "0").slice(0, 9));
    return match[1] ? -scaled : scaled;
  };
  const left = parse(a); const right = parse(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

export function formatEstimateDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60); const hours = Math.floor(totalMinutes / 60); const minutes = totalMinutes % 60;
  return hours ? `${hours} hr ${minutes} min` : `${minutes} min`;
}

export const estimateModes: { mode: TransportMode; label: string; source: string }[] = [
  { mode: "flight", label: "Flight", source: "Amadeus Flight Offers" },
  { mode: "train", label: "Train", source: "Google Routes transit" },
  { mode: "bus", label: "Bus", source: "Google Routes transit" },
  { mode: "car_cab", label: "Car / Cab", source: "Google Routes" },
  { mode: "bike", label: "Bike / Two-wheeler", source: "Google Routes" },
  { mode: "walking", label: "Walking", source: "Google Routes" },
];
