import { getSupabase } from "@/lib/supabase";
import type { ExpenseSplitType } from "@/features/expenses/expense-domain";

export type ExpenseCategory = "stay" | "food" | "transport" | "activities" | "shopping" | "other";
export type ExpenseShareRecord = { id: string; member_id: string; share_paise: string; admin_override: boolean; participation_reason: "eligible" | "admin_override"; override_reason: string | null };
export type ExpenseRecord = {
  id: string; trip_id: string; title: string; amount_paise: string; category: ExpenseCategory;
  expense_at: string; paid_by_member_id: string; split_type: ExpenseSplitType; is_fixed_cost: boolean;
  notes: string | null; created_by: string; created_at: string; updated_at: string; expense_shares: ExpenseShareRecord[];
};
export type ExpenseShareInput = { member_id: string; share_paise: bigint; admin_override: boolean; override_reason: string | null };
export type ExpenseInput = {
  title: string; amount_paise: bigint; category: ExpenseCategory; expense_at: string; paid_by_member_id: string;
  split_type: ExpenseSplitType; is_fixed_cost: boolean; notes: string; shares: ExpenseShareInput[];
};

async function getClient() {
  const client = await getSupabase();
  if (!client) throw new Error("Supabase is not configured. Add the public project URL and publishable key to .env.local.");
  return client;
}
function throwOnError(error: { message: string } | null) { if (error) throw new Error(error.message); }

export async function listTripExpenses(tripId: string): Promise<ExpenseRecord[]> {
  const client = await getClient();
  const { data, error } = await client.from("expenses")
    .select("id,trip_id,title,amount_paise,category,expense_at,paid_by_member_id,split_type,is_fixed_cost,notes,created_by,created_at,updated_at,expense_shares(id,member_id,share_paise,admin_override,participation_reason,override_reason)")
    .eq("trip_id", tripId).order("expense_at", { ascending: false }).order("created_at", { ascending: false });
  throwOnError(error);
  return (data ?? []) as unknown as ExpenseRecord[];
}

function rpcShares(shares: ExpenseShareInput[]) {
  return shares.map((share) => ({ member_id: share.member_id, share_paise: share.share_paise.toString(), admin_override: share.admin_override, override_reason: share.override_reason }));
}

export async function createTripExpense(tripId: string, input: ExpenseInput): Promise<string> {
  const client = await getClient();
  const { data, error } = await client.rpc("create_trip_expense", {
    p_trip_id: tripId, p_title: input.title, p_amount_paise: input.amount_paise.toString(), p_category: input.category,
    p_expense_at: input.expense_at, p_paid_by_member_id: input.paid_by_member_id, p_split_type: input.split_type,
    p_is_fixed_cost: input.is_fixed_cost, p_notes: input.notes || null, p_shares: rpcShares(input.shares),
  });
  throwOnError(error);
  return data as string;
}

export async function updateTripExpense(expenseId: string, expectedUpdatedAt: string, input: ExpenseInput): Promise<string> {
  const client = await getClient();
  const { data, error } = await client.rpc("update_trip_expense", {
    p_expense_id: expenseId, p_expected_updated_at: expectedUpdatedAt, p_title: input.title,
    p_amount_paise: input.amount_paise.toString(), p_category: input.category, p_expense_at: input.expense_at,
    p_paid_by_member_id: input.paid_by_member_id, p_split_type: input.split_type, p_is_fixed_cost: input.is_fixed_cost,
    p_notes: input.notes || null, p_shares: rpcShares(input.shares),
  });
  throwOnError(error);
  return data as string;
}

export async function deleteTripExpense(expenseId: string): Promise<void> {
  const client = await getClient();
  const { error } = await client.rpc("delete_trip_expense", { p_expense_id: expenseId });
  throwOnError(error);
}
