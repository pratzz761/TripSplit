export const expenseSplitTypes = [
  { value: "equal", label: "Equal split" },
  { value: "exact", label: "Exact amounts" },
] as const;
export type ExpenseSplitType = (typeof expenseSplitTypes)[number]["value"];
export type ExpenseMember = { id: string; joined_at: string; left_at: string | null; name: string };
export type ExpenseShare = { member_id: string; share_paise: bigint; admin_override: boolean; override_reason: string | null };
export type ExpenseParticipantInput = { member_id: string; exact_paise?: bigint; admin_override?: boolean; override_reason?: string };
const maxBigint = 9223372036854775807n;

export function parseAmountToPaise(value: string): bigint {
  const amount = value.trim();
  if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(amount)) throw new Error("Enter a positive amount with up to two decimal places.");
  const [units, fraction = ""] = amount.split(".");
  const paise = BigInt(units) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (paise <= 0n || paise > maxBigint) throw new Error("Amount must be greater than zero and within the supported limit.");
  return paise;
}

export function formatPaise(paise: bigint, currency: string): string {
  if (paise < 0n) throw new Error("Amount cannot be negative.");
  const major = paise / 100n; const minor = (paise % 100n).toString().padStart(2, "0");
  const parts = new Intl.NumberFormat(undefined, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).formatToParts(major);
  return parts.map((part) => part.type === "fraction" ? minor : part.value).join("");
}

export function localDateTimeToInstant(value: string, timezone: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Choose a valid expense date and time.");
  const [, year, month, day, hour, minute] = match.map((part) => Number(part)) as [number, number, number, number, number, number];
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let instant = desired;
  for (let i = 0; i < 4; i += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(instant));
    const actual = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
    const asUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
    const delta = desired - asUtc;
    if (!delta) break;
    instant += delta;
  }
  return instant;
}

export function isExpenseEligible(member: ExpenseMember, localExpenseAt: string, timezone: string): boolean {
  const at = localDateTimeToInstant(localExpenseAt, timezone);
  return Date.parse(member.joined_at) <= at && (member.left_at === null || at < Date.parse(member.left_at));
}

export function calculateExpenseShares(args: {
  amountPaise: bigint; splitType: ExpenseSplitType; participants: ExpenseParticipantInput[];
  members: ExpenseMember[]; localExpenseAt: string; timezone: string; isAdmin: boolean; isFixedCost: boolean;
}): ExpenseShare[] {
  const { amountPaise, splitType, participants, members, localExpenseAt, timezone, isAdmin, isFixedCost } = args;
  if (amountPaise <= 0n || amountPaise > maxBigint) throw new Error("Expense amount must be greater than zero.");
  if (!participants.length) throw new Error("Select at least one participant.");
  if (isFixedCost && !isAdmin) throw new Error("Only an Admin can create a fixed expense.");
  const ids = participants.map((participant) => participant.member_id);
  if (new Set(ids).size !== ids.length) throw new Error("A participant can only be included once.");
  const byId = new Map(members.map((member) => [member.id, member]));
  const ordered = [...participants].sort((left, right) => left.member_id.localeCompare(right.member_id));
  const base = amountPaise / BigInt(ordered.length); const remainder = Number(amountPaise % BigInt(ordered.length));
  const shares = ordered.map((participant, index): ExpenseShare => {
    const member = byId.get(participant.member_id);
    if (!member) throw new Error("Every participant must be a member of this trip.");
    const override = participant.admin_override === true;
    const reason = participant.override_reason?.trim() ?? "";
    if (override && !isAdmin) throw new Error("Only an Admin can override expense eligibility.");
    if (!isExpenseEligible(member, localExpenseAt, timezone)) {
      if (!override || reason.length < 3) throw new Error(`${member.name} is outside their membership dates. An Admin must add a reason to include them.`);
    }
    if (override && reason.length < 3) throw new Error("Add a short reason for each Admin override.");
    const share = splitType === "equal" ? base + (index < remainder ? 1n : 0n) : participant.exact_paise;
    if (share === undefined || share < 0n || share > maxBigint) throw new Error("Shares must be non-negative whole paise amounts.");
    return { member_id: participant.member_id, share_paise: share, admin_override: override, override_reason: override ? reason : null };
  });
  if (shares.reduce((sum, share) => sum + share.share_paise, 0n) !== amountPaise) throw new Error("Individual shares must add up exactly to the expense amount.");
  return shares;
}
