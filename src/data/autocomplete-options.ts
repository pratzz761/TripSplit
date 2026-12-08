export type SearchOption = { value: string; label: string; searchText?: string };

const currencyNames: Record<string, string> = {
  AED: "UAE Dirham", AUD: "Australian Dollar", BDT: "Bangladeshi Taka", BRL: "Brazilian Real",
  CAD: "Canadian Dollar", CHF: "Swiss Franc", CNY: "Chinese Yuan", DKK: "Danish Krone",
  EGP: "Egyptian Pound", EUR: "Euro", GBP: "British Pound", HKD: "Hong Kong Dollar",
  IDR: "Indonesian Rupiah", INR: "Indian Rupee", JPY: "Japanese Yen", KRW: "South Korean Won",
  LKR: "Sri Lankan Rupee", MXN: "Mexican Peso", MYR: "Malaysian Ringgit", NPR: "Nepalese Rupee",
  NZD: "New Zealand Dollar", PKR: "Pakistani Rupee", QAR: "Qatari Riyal", RUB: "Russian Ruble",
  SAR: "Saudi Riyal", SEK: "Swedish Krona", SGD: "Singapore Dollar", THB: "Thai Baht",
  TRY: "Turkish Lira", TWD: "New Taiwan Dollar", USD: "US Dollar", VND: "Vietnamese Dong",
  ZAR: "South African Rand",
};
const symbolFallback: Record<string, string> = { AED: "د.إ", BDT: "৳", EGP: "E£", EUR: "€", GBP: "£", INR: "₹", JPY: "¥", LKR: "Rs", NPR: "रू", PKR: "Rs", USD: "$" };

function currencySymbol(code: string): string {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" })
      .formatToParts(0).find((part) => part.type === "currency")?.value ?? symbolFallback[code] ?? code;
  } catch { return symbolFallback[code] ?? code; }
}

export const currencyOptions: SearchOption[] = Object.entries(currencyNames).map(([code, name]) => ({
  value: code, label: `${code} — ${name} (${currencySymbol(code)})`, searchText: `${code} ${name}`,
}));

const locations = [
  ["Delhi, India", "Delhi"], ["New Delhi, India", "New Delhi"], ["Dehradun, India", "Dehradun"],
  ["London, United Kingdom", "London"], ["Long Beach, United States", "Long Beach"], ["Los Angeles, United States", "Los Angeles"],
  ["Jaipur, India", "Jaipur"], ["Udaipur, India", "Udaipur"], ["Jodhpur, India", "Jodhpur"], ["Pushkar, India", "Pushkar"], ["Ajmer, India", "Ajmer"],
  ["Mumbai, India", "Mumbai"], ["Bengaluru, India", "Bengaluru"], ["Kolkata, India", "Kolkata"], ["Chennai, India", "Chennai"], ["Hyderabad, India", "Hyderabad"],
  ["Dubai, United Arab Emirates", "Dubai"], ["Abu Dhabi, United Arab Emirates", "Abu Dhabi"], ["New York, United States", "New York"],
  ["San Francisco, United States", "San Francisco"], ["Toronto, Canada", "Toronto"], ["Vancouver, Canada", "Vancouver"],
  ["Paris, France", "Paris"], ["Rome, Italy", "Rome"], ["Tokyo, Japan", "Tokyo"], ["Singapore, Singapore", "Singapore"],
  ["Bangkok, Thailand", "Bangkok"], ["Kathmandu, Nepal", "Kathmandu"], ["Colombo, Sri Lanka", "Colombo"], ["Sydney, Australia", "Sydney"],
].map(([value, city]) => ({ value, label: value, searchText: `${value} ${city}` }));

export const locationOptions: SearchOption[] = locations;

const friendlyTimezones: Record<string, string> = {
  "Asia/Kolkata": "Kolkata, India", "Europe/London": "London, United Kingdom",
  "America/New_York": "New York, United States", "Asia/Dubai": "Dubai, United Arab Emirates",
};

function timezoneLabel(zone: string) {
  const friendly = friendlyTimezones[zone] ?? zone.split("/").at(-1)!.replaceAll("_", " ").replaceAll("-", " ");
  return `${zone} · ${friendly}`;
}

const fallbackTimezones = ["Africa/Cairo", "America/Chicago", "America/Los_Angeles", "America/New_York", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "Europe/London", "Europe/Paris", "Pacific/Auckland", "UTC"];
const supportedTimezones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : fallbackTimezones;
export const timezoneOptions: SearchOption[] = [...new Set([...fallbackTimezones, ...supportedTimezones])].sort().map((zone) => ({
  value: zone, label: timezoneLabel(zone), searchText: `${zone} ${timezoneLabel(zone).split("·")[1]}`,
}));
