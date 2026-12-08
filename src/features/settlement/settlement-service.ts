import { getSupabase } from "@/lib/supabase";
import { listTripExpenses } from "@/features/expenses/expense-service";
import { getMembers } from "@/features/trips/trip-service";
import { calculateBalances, suggestSettlements, type NetBalance, type SettlementPayment } from "@/features/settlement/settlement-domain";

export type SettlementOverview = { balances: NetBalance[]; suggestions: ReturnType<typeof suggestSettlements>; payments: SettlementPayment[] };
async function clientOrThrow() {
  const client = await getSupabase();
  if (!client) throw new Error("Supabase is not configured. Add the public project URL and publishable key to .env.local.");
  return client;
}

export async function getSettlementOverview(tripId: string): Promise<SettlementOverview> {
  const client = await clientOrThrow();
  const [members, expenses, paymentResult] = await Promise.all([
    getMembers(tripId), listTripExpenses(tripId),
    client.from("settlement_payments").select("id,trip_id,from_member_id,to_member_id,amount_paise,paid_at,recorded_by").eq("trip_id", tripId).order("paid_at", { ascending: false }),
  ]);
  if (paymentResult.error) throw new Error(paymentResult.error.message);
  const payments = (paymentResult.data ?? []) as SettlementPayment[];
  const names = new Map(members.map((member) => [member.id, member.profiles?.display_name ?? "Trip member"]));
  const entries = members.map((member) => {
    const paidPaise = expenses.reduce((sum, expense) => sum + (expense.paid_by_member_id === member.id ? BigInt(expense.amount_paise) : 0n), 0n);
    const consumedPaise = expenses.reduce((sum, expense) => sum + expense.expense_shares.reduce((shareTotal, share) => shareTotal + (share.member_id === member.id ? BigInt(share.share_paise) : 0n), 0n), 0n);
    const sentPaise = payments.reduce((sum, payment) => sum + (payment.from_member_id === member.id ? BigInt(payment.amount_paise) : 0n), 0n);
    const receivedPaise = payments.reduce((sum, payment) => sum + (payment.to_member_id === member.id ? BigInt(payment.amount_paise) : 0n), 0n);
    return { memberId: member.id, name: names.get(member.id)!, paidPaise, consumedPaise, sentPaise, receivedPaise };
  });
  const balances = calculateBalances(entries);
  return { balances, suggestions: suggestSettlements(balances), payments };
}

export async function recordSettlementPayment(args: { tripId: string; fromMemberId: string; toMemberId: string; amountPaise: bigint; idempotencyKey: string }): Promise<string> {
  if (args.amountPaise <= 0n || args.amountPaise > 9223372036854775807n) throw new Error("Payment amount is outside the supported range.");
  const client = await clientOrThrow();
  const { data, error } = await client.rpc("record_settlement_payment", {
    p_trip_id: args.tripId, p_from_member_id: args.fromMemberId, p_to_member_id: args.toMemberId,
    p_amount_paise: args.amountPaise.toString(), p_idempotency_key: args.idempotencyKey,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function closeTrip(tripId: string): Promise<string> {
  const client = await clientOrThrow();
  const { data, error } = await client.rpc("close_trip", { p_trip_id: tripId });
  if (error) throw new Error(error.message);
  return data as string;
}
