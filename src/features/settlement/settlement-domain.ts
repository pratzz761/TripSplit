export type BalanceEntry = { memberId: string; name: string; paidPaise: bigint; consumedPaise: bigint; sentPaise: bigint; receivedPaise: bigint };
export type NetBalance = BalanceEntry & { netPaise: bigint };
export type SuggestedTransfer = { fromMemberId: string; toMemberId: string; amountPaise: bigint };
export type SettlementPayment = { id: string; trip_id: string; from_member_id: string; to_member_id: string; amount_paise: string; paid_at: string; recorded_by: string };
export type CategoryTotal = { category: string; amountPaise: bigint };
export type DailyTotal = { day: string; amountPaise: bigint };

export function calculateBalances(entries: BalanceEntry[]): NetBalance[] {
  const seen = new Set<string>();
  const balances = entries.map((entry) => {
    if (!entry.memberId || seen.has(entry.memberId)) throw new Error("Each trip member must appear once in the balance data.");
    seen.add(entry.memberId);
    for (const value of [entry.paidPaise, entry.consumedPaise, entry.sentPaise, entry.receivedPaise]) if (value < 0n) throw new Error("Financial totals cannot be negative.");
    return { ...entry, netPaise: entry.paidPaise - entry.consumedPaise + entry.sentPaise - entry.receivedPaise };
  });
  if (balances.reduce((sum, row) => sum + row.netPaise, 0n) !== 0n) throw new Error("Trip balances do not reconcile to zero.");
  return balances;
}

function transferPlanForGroup(group: number[], values: bigint[], ids: string[]): SuggestedTransfer[] {
  const debtors = group.filter((i) => values[i] < 0n).map((i) => ({ i, left: -values[i] }));
  const creditors = group.filter((i) => values[i] > 0n).map((i) => ({ i, left: values[i] }));
  debtors.sort((a, b) => ids[a.i].localeCompare(ids[b.i]));
  creditors.sort((a, b) => ids[a.i].localeCompare(ids[b.i]));
  const result: SuggestedTransfer[] = [];
  let d = 0; let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amountPaise = debtors[d].left < creditors[c].left ? debtors[d].left : creditors[c].left;
    result.push({ fromMemberId: ids[debtors[d].i], toMemberId: ids[creditors[c].i], amountPaise });
    debtors[d].left -= amountPaise; creditors[c].left -= amountPaise;
    if (debtors[d].left === 0n) d += 1;
    if (creditors[c].left === 0n) c += 1;
  }
  return result;
}

export function suggestSettlements(balances: Pick<NetBalance, "memberId" | "netPaise">[], exactLimit = 14): SuggestedTransfer[] {
  const rows = [...balances].filter((row) => row.netPaise !== 0n).sort((a, b) => a.memberId.localeCompare(b.memberId));
  if (!rows.length) return [];
  if (rows.reduce((sum, row) => sum + row.netPaise, 0n) !== 0n) throw new Error("Trip balances do not reconcile to zero.");
  const ids = rows.map((row) => row.memberId); const values = rows.map((row) => row.netPaise);
  // Above the exact limit, ID-ordered debtor/creditor matching is deterministic and settles in at most n-1 transfers; it is not guaranteed to be minimum.
  if (rows.length > exactLimit) return transferPlanForGroup(rows.map((_, i) => i), values, ids);

  const full = (1 << rows.length) - 1;
  const sums = new Array<bigint>(1 << rows.length).fill(0n);
  for (let mask = 1; mask <= full; mask += 1) {
    const bit = mask & -mask; const index = 31 - Math.clz32(bit);
    sums[mask] = sums[mask ^ bit] + values[index];
  }
  const memo = new Map<number, number>(); const choice = new Map<number, number>();
  function maxGroups(mask: number): number {
    if (!mask) return 0;
    const cached = memo.get(mask); if (cached !== undefined) return cached;
    const anchor = mask & -mask; let best = -1; let bestGroup = 0;
    for (let sub = mask; sub; sub = (sub - 1) & mask) {
      if (!(sub & anchor) || sums[sub] !== 0n) continue;
      const score = 1 + maxGroups(mask ^ sub);
      if (score > best || (score === best && sub < bestGroup)) { best = score; bestGroup = sub; }
    }
    memo.set(mask, best); choice.set(mask, bestGroup); return best;
  }
  maxGroups(full);
  const transfers: SuggestedTransfer[] = []; let mask = full;
  while (mask) {
    const groupMask = choice.get(mask);
    if (!groupMask) throw new Error("Could not partition the trip balances.");
    const group = rows.map((_, index) => index).filter((index) => (groupMask & (1 << index)) !== 0);
    transfers.push(...transferPlanForGroup(group, values, ids)); mask ^= groupMask;
  }
  return transfers;
}

export function getAnalyticsTotals(expenses: { amount_paise: string; category: string; expense_at: string }[], timezone: string) {
  const categories = new Map<string, bigint>(); const days = new Map<string, bigint>();
  let totalPaise = 0n;
  for (const expense of expenses) {
    const amount = BigInt(expense.amount_paise);
    if (amount < 0n) throw new Error("Expense amounts cannot be negative.");
    totalPaise += amount;
    categories.set(expense.category, (categories.get(expense.category) ?? 0n) + amount);
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(expense.expense_at));
    const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const day = `${fields.year}-${fields.month}-${fields.day}`;
    days.set(day, (days.get(day) ?? 0n) + amount);
  }
  const categoryTotals: CategoryTotal[] = [...categories].map(([category, amountPaise]) => ({ category, amountPaise })).sort((a, b) => a.category.localeCompare(b.category));
  const dailyTotals: DailyTotal[] = [...days].map(([day, amountPaise]) => ({ day, amountPaise })).sort((a, b) => a.day.localeCompare(b.day));
  if (categoryTotals.reduce((sum, row) => sum + row.amountPaise, 0n) !== totalPaise || dailyTotals.reduce((sum, row) => sum + row.amountPaise, 0n) !== totalPaise) throw new Error("Analytics totals do not reconcile with the expense ledger.");
  return { totalPaise, categoryTotals, dailyTotals };
}
