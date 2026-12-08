import { lazy, Suspense, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChartNoAxesColumn, CircleDollarSign, ReceiptText } from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/Notice";
import { getAnalyticsTotals, suggestSettlements } from "@/features/settlement/settlement-domain";
import { getSettlementOverview, recordSettlementPayment } from "@/features/settlement/settlement-service";
import { formatPaise, parseAmountToPaise } from "@/features/expenses/expense-domain";
import { listTripExpenses } from "@/features/expenses/expense-service";
import { getMembers, getTrip, type TripMember } from "@/features/trips/trip-service";

const financeKey = (tripId: string) => ["trip", tripId, "settlement"] as const;
const nameOf = (member: TripMember) => member.profiles?.display_name ?? "Trip member";
const signedMoney = (value: bigint, currency: string) => `${value < 0n ? "−" : value > 0n ? "+" : ""}${formatPaise(value < 0n ? -value : value, currency)}`;
const amountInput = (paise: bigint) => `${paise / 100n}.${(paise % 100n).toString().padStart(2, "0")}`;
const chartMoney = (paise: bigint) => Number(paise) / 100;
const AnalyticsCharts = lazy(() => import("@/features/settlement/AnalyticsCharts").then((module) => ({ default: module.AnalyticsCharts })));

function TripPageHeading({ eyebrow, title, tripId }: { eyebrow: string; title: string; tripId: string }) {
  return <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><Link to={`/trips/${tripId}/overview`} className="inline-flex items-center gap-1 text-sm text-(--text-secondary) hover:text-(--brand-primary)"><ArrowLeft className="size-4" />Trip overview</Link><p className="mt-4 text-xs font-semibold uppercase tracking-[0.13em] text-(--brand-secondary)">{eyebrow}</p><h1 className="mt-1 font-editorial text-5xl">{title}</h1></div><nav aria-label="Trip finance" className="flex flex-wrap gap-2"><Link to={`/trips/${tripId}/expenses`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-(--border) px-3 text-sm"><ReceiptText className="size-4" />Expenses</Link><Link to={`/trips/${tripId}/analytics`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-(--border) px-3 text-sm"><ChartNoAxesColumn className="size-4" />Analytics</Link></nav></div>;
}

export function TripBalancesPage() {
  const { tripId = "" } = useParams(); const { user } = useAuth(); const client = useQueryClient();
  const trip = useQuery({ queryKey: ["trip", tripId], queryFn: () => getTrip(tripId), enabled: Boolean(tripId) });
  const members = useQuery({ queryKey: ["trip", tripId, "members"], queryFn: () => getMembers(tripId), enabled: Boolean(tripId) });
  const overview = useQuery({ queryKey: financeKey(tripId), queryFn: () => getSettlementOverview(tripId), enabled: Boolean(tripId) });
  const [error, setError] = useState("");
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({});
  const record = useMutation({ mutationFn: recordSettlementPayment, onSuccess: async () => { setError(""); setPaymentAmounts({}); await client.invalidateQueries({ queryKey: financeKey(tripId) }); }, onError: (reason) => setError(reason.message) });
  if (trip.isPending || members.isPending || overview.isPending) return <p role="status" className="py-12 text-center text-sm text-(--text-secondary)">Loading balances…</p>;
  if (trip.isError || members.isError || overview.isError) return <div className="mx-auto max-w-2xl"><Notice tone="error">{trip.error?.message ?? members.error?.message ?? overview.error?.message}</Notice></div>;
  const tripData = trip.data; const memberMap = new Map(members.data.map((member) => [member.id, member]));
  const current = members.data.find((member) => member.user_id === user?.id);
  const admin = current?.status === "active" && current.role === "admin";
  const currentBalance = overview.data.balances.find((balance) => balance.memberId === current?.id);
  const owe = overview.data.balances.filter((balance) => balance.netPaise < 0n).reduce((sum, balance) => sum - balance.netPaise, 0n);
  const owed = overview.data.balances.filter((balance) => balance.netPaise > 0n).reduce((sum, balance) => sum + balance.netPaise, 0n);
  return <div className="grid gap-6">
    <TripPageHeading eyebrow={tripData.name} title="Balances" tripId={tripId} />
    {tripData.status === "closed" && <Notice>This trip is closed. Expense, route and membership edits are locked. Members can still record actual settlement payments against outstanding balances.</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{ label: "You owe", amount: currentBalance && currentBalance.netPaise < 0n ? -currentBalance.netPaise : 0n }, { label: "You are owed", amount: currentBalance && currentBalance.netPaise > 0n ? currentBalance.netPaise : 0n }, { label: "Total owed by members", amount: owe }, { label: "Total owed to members", amount: owed }].map((item) => <article className="tallie-card p-5" key={item.label}><p className="text-sm text-(--text-secondary)">{item.label}</p><p className="mt-2 text-2xl font-semibold">{formatPaise(item.amount, tripData.base_currency)}</p></article>)}
    </section>
    <section className="tallie-card overflow-hidden"><div className="border-b border-(--border) p-5"><h2 className="text-lg font-semibold">Member balances</h2><p className="mt-1 text-sm text-(--text-secondary)">Positive means this member should receive money; negative means they owe.</p></div><div className="divide-y divide-(--border)">{overview.data.balances.map((balance) => <div key={balance.memberId} className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_repeat(3,minmax(100px,0.65fr))] sm:items-center"><div><p className="font-medium">{balance.name}{balance.memberId === current?.id ? " · You" : ""}</p><p className="text-xs text-(--text-muted)">Paid {formatPaise(balance.paidPaise, tripData.base_currency)} · Used {formatPaise(balance.consumedPaise, tripData.base_currency)}</p></div><p className="text-sm text-(--text-secondary)">Sent {formatPaise(balance.sentPaise, tripData.base_currency)}</p><p className="text-sm text-(--text-secondary)">Received {formatPaise(balance.receivedPaise, tripData.base_currency)}</p><p className={`font-semibold ${balance.netPaise < 0n ? "text-(--brand-secondary)" : "text-(--brand-primary)"}`}>{signedMoney(balance.netPaise, tripData.base_currency)}</p></div>)}</div></section>
    <section className="tallie-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Suggested transfers</h2><p className="mt-1 text-sm text-(--text-secondary)">Suggestions are calculations only. Balances change after the server records a real payment.</p>{overview.data.suggestions.length === 0 ? <p className="mt-4 text-sm text-(--text-secondary)">Everyone is settled.</p> : <div className="mt-4 grid gap-3">{overview.data.suggestions.map((suggestion, index) => {
      const from = memberMap.get(suggestion.fromMemberId); const to = memberMap.get(suggestion.toMemberId); const canRecord = Boolean(admin || (current && from?.user_id === user?.id));
      const transferKey = `${suggestion.fromMemberId}:${suggestion.toMemberId}`;
      const amountText = paymentAmounts[transferKey] ?? amountInput(suggestion.amountPaise);
      return <div key={`${suggestion.fromMemberId}-${suggestion.toMemberId}-${index}`} className="flex flex-col justify-between gap-3 rounded-lg bg-(--background) p-4 sm:flex-row sm:items-center"><p className="text-sm"><strong>{from ? nameOf(from) : "Member"}</strong> pays <strong>{to ? nameOf(to) : "Member"}</strong><span className="ml-2 font-semibold">{formatPaise(suggestion.amountPaise, tripData.base_currency)}</span></p>{canRecord && <div className="flex flex-wrap items-end gap-2"><div><label className="mb-1 block text-xs font-medium text-(--text-secondary)" htmlFor={`payment-${index}`}>Amount (up to suggested)</label><input id={`payment-${index}`} inputMode="decimal" value={amountText} onChange={(event) => setPaymentAmounts((values) => ({ ...values, [transferKey]: event.target.value }))} className="min-h-9 w-32 rounded-lg border border-(--border) bg-(--surface) px-3 text-sm" aria-label={`Payment amount for ${from ? nameOf(from) : "member"} to ${to ? nameOf(to) : "member"}`} /></div><Button size="sm" disabled={record.isPending} onClick={() => { try { const amountPaise = parseAmountToPaise(amountText); if (amountPaise > suggestion.amountPaise) throw new Error("Payment cannot exceed the current suggestion."); setError(""); record.mutate({ tripId, fromMemberId: suggestion.fromMemberId, toMemberId: suggestion.toMemberId, amountPaise, idempotencyKey: crypto.randomUUID() }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Enter a valid amount."); } }}>{record.isPending ? "Recording…" : "Record payment"}</Button></div>}</div>;
    })}</div>}</section>
    <section className="tallie-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Recorded payments</h2><p className="mt-1 text-sm text-(--text-secondary)">Only confirmed transfers appear here.</p>{overview.data.payments.length === 0 ? <p className="mt-4 text-sm text-(--text-secondary)">No payments recorded.</p> : <ul className="mt-4 divide-y divide-(--border)">{overview.data.payments.map((payment) => <li key={payment.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{memberMap.has(payment.from_member_id) ? nameOf(memberMap.get(payment.from_member_id)!) : "Member"} paid {memberMap.has(payment.to_member_id) ? nameOf(memberMap.get(payment.to_member_id)!) : "Member"}</span><span className="font-medium">{formatPaise(BigInt(payment.amount_paise), tripData.base_currency)} · {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: tripData.timezone }).format(new Date(payment.paid_at))}</span></li>)}</ul>}</section>
  </div>;
}

export function TripAnalyticsPage() {
  const { tripId = "" } = useParams();
  const trip = useQuery({ queryKey: ["trip", tripId], queryFn: () => getTrip(tripId), enabled: Boolean(tripId) });
  const members = useQuery({ queryKey: ["trip", tripId, "members"], queryFn: () => getMembers(tripId), enabled: Boolean(tripId) });
  const expenses = useQuery({ queryKey: ["trip", tripId, "expenses"], queryFn: () => listTripExpenses(tripId), enabled: Boolean(tripId) });
  const finances = useQuery({ queryKey: financeKey(tripId), queryFn: () => getSettlementOverview(tripId), enabled: Boolean(tripId) });
  if (trip.isPending || members.isPending || expenses.isPending || finances.isPending) return <p role="status" className="py-12 text-center text-sm text-(--text-secondary)">Loading trip analytics…</p>;
  if (trip.isError || members.isError || expenses.isError || finances.isError) return <div className="mx-auto max-w-2xl"><Notice tone="error">{trip.error?.message ?? members.error?.message ?? expenses.error?.message ?? finances.error?.message}</Notice></div>;
  const data = trip.data; const totals = getAnalyticsTotals(expenses.data, data.timezone);
  const categoryNames: Record<string, string> = { stay: "Stay", food: "Food", transport: "Transport", activities: "Activities", shopping: "Shopping", other: "Other" };
  const categoryData = totals.categoryTotals.map((row) => ({ name: categoryNames[row.category] ?? row.category, total: chartMoney(row.amountPaise) }));
  const dayData = totals.dailyTotals.map((row) => ({ day: row.day, total: chartMoney(row.amountPaise) }));
  const membersById = new Map(members.data.map((member) => [member.id, member]));
  const peopleData = finances.data.balances.map((balance) => ({ name: balance.name, paid: chartMoney(balance.paidPaise), consumed: chartMoney(balance.consumedPaise) }));
  const plans = suggestSettlements(finances.data.balances);
  const hasExpenses = expenses.data.length > 0;
  return <div className="grid gap-6">
    <TripPageHeading eyebrow={`${data.name} · ${data.timezone}`} title="Trip analytics" tripId={tripId} />
    {data.status === "closed" && <Notice>Closed trip report · closed {data.closed_at ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: data.timezone }).format(new Date(data.closed_at)) : ""}. Historical expenses and shares remain available.</Notice>}
    <section className="tallie-card p-5 sm:p-6"><p className="text-sm text-(--text-secondary)">Total trip expenditure</p><p className="mt-2 text-3xl font-semibold">{formatPaise(totals.totalPaise, data.base_currency)}</p><p className="mt-1 text-xs text-(--text-muted)">Settlements are excluded from trip spend.</p></section>
    {!hasExpenses ? <section className="tallie-card grid justify-items-center gap-3 px-6 py-14 text-center"><span className="grid size-12 place-items-center rounded-full bg-(--surface-soft) text-(--brand-primary)"><CircleDollarSign className="size-5" /></span><h2 className="text-lg font-semibold">No expenses to chart yet</h2><p className="text-sm text-(--text-secondary)">Analytics will fill in as the trip expense ledger is saved.</p></section> : <>
      <Suspense fallback={<p role="status" className="py-10 text-center text-sm text-(--text-secondary)">Loading charts…</p>}>
        <AnalyticsCharts categoryData={categoryData} dayData={dayData} peopleData={peopleData} categoryTotals={totals.categoryTotals} categoryNames={categoryNames} currency={data.base_currency} />
      </Suspense>
    </>}
    <section className="grid gap-5 lg:grid-cols-2">
      <article className="tallie-card p-5"><h2 className="font-semibold">Final member balances</h2><ul className="mt-3 divide-y divide-(--border)">{finances.data.balances.map((balance) => <li key={balance.memberId} className="flex justify-between gap-2 py-2 text-sm"><span>{balance.name} <span className="text-(--text-muted)">· paid {formatPaise(balance.paidPaise, data.base_currency)}, consumed {formatPaise(balance.consumedPaise, data.base_currency)}</span></span><strong>{signedMoney(balance.netPaise, data.base_currency)}</strong></li>)}</ul></article>
      <article className="tallie-card p-5"><h2 className="font-semibold">Suggested settlement plan</h2><p className="mt-1 text-xs text-(--text-muted)">Calculated from persisted expense shares and confirmed payments.</p>{plans.length ? <ul className="mt-3 grid gap-2">{plans.map((plan, index) => <li key={`${plan.fromMemberId}-${plan.toMemberId}-${index}`} className="rounded-lg bg-(--background) p-3 text-sm">{membersById.get(plan.fromMemberId)?.profiles?.display_name ?? "Member"} pays {membersById.get(plan.toMemberId)?.profiles?.display_name ?? "Member"} {formatPaise(plan.amountPaise, data.base_currency)}</li>)}</ul> : <p className="mt-3 text-sm text-(--text-secondary)">No transfers are suggested.</p>}</article>
    </section>
  </div>;
}
