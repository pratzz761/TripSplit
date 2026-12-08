import { describe, expect, it } from "vitest";
import { calculateBalances, getAnalyticsTotals, suggestSettlements } from "@/features/settlement/settlement-domain";

describe("balance aggregation", () => {
  it("credits the payer after their own consumption and never suggests self-debt", () => {
    const balances = calculateBalances([
      { memberId: "payer", name: "Payer", paidPaise: 10000n, consumedPaise: 2500n, sentPaise: 0n, receivedPaise: 0n },
      { memberId: "guest-b", name: "Guest B", paidPaise: 0n, consumedPaise: 2500n, sentPaise: 0n, receivedPaise: 0n },
      { memberId: "guest-c", name: "Guest C", paidPaise: 0n, consumedPaise: 5000n, sentPaise: 0n, receivedPaise: 0n },
    ]);
    expect(balances.map(({ memberId, netPaise }) => [memberId, netPaise])).toEqual([["payer", 7500n], ["guest-b", -2500n], ["guest-c", -5000n]]);
    const suggestions = suggestSettlements(balances);
    expect(suggestions).toEqual([
      { fromMemberId: "guest-b", toMemberId: "payer", amountPaise: 2500n },
      { fromMemberId: "guest-c", toMemberId: "payer", amountPaise: 5000n },
    ]);
    expect(suggestions.every((transfer) => transfer.fromMemberId !== transfer.toMemberId)).toBe(true);
  });
  it("credits multiple payers, includes payer consumption, and stays zero sum", () => {
    const rows = calculateBalances([
      { memberId: "a", name: "A", paidPaise: 10000n, consumedPaise: 4000n, sentPaise: 0n, receivedPaise: 2000n },
      { memberId: "b", name: "B", paidPaise: 3000n, consumedPaise: 5000n, sentPaise: 1000n, receivedPaise: 0n },
      { memberId: "c", name: "C", paidPaise: 0n, consumedPaise: 4000n, sentPaise: 1000n, receivedPaise: 0n },
    ]);
    expect(rows.map((row) => row.netPaise)).toEqual([4000n, -1000n, -3000n]);
    expect(rows.reduce((sum, row) => sum + row.netPaise, 0n)).toBe(0n);
  });
  it("reconciles combined custom shares and a partial transfer without self-debt", () => {
    const balances = calculateBalances([
      // Aggregated custom shares from two expenses; the payer's own consumption stays in the total.
      { memberId: "a", name: "A", paidPaise: 14000n, consumedPaise: 3500n, sentPaise: 0n, receivedPaise: 1000n },
      { memberId: "b", name: "B", paidPaise: 4000n, consumedPaise: 3500n, sentPaise: 0n, receivedPaise: 0n },
      { memberId: "c", name: "C", paidPaise: 0n, consumedPaise: 3500n, sentPaise: 1000n, receivedPaise: 0n },
      { memberId: "d", name: "D", paidPaise: 0n, consumedPaise: 7500n, sentPaise: 0n, receivedPaise: 0n },
    ]);
    expect(balances.map(({ memberId, netPaise }) => [memberId, netPaise])).toEqual([["a", 9500n], ["b", 500n], ["c", -2500n], ["d", -7500n]]);
    const suggestions = suggestSettlements(balances);
    expect(suggestions).toEqual([
      { fromMemberId: "c", toMemberId: "a", amountPaise: 2500n },
      { fromMemberId: "d", toMemberId: "a", amountPaise: 7000n },
      { fromMemberId: "d", toMemberId: "b", amountPaise: 500n },
    ]);
    expect(suggestions.every((transfer) => transfer.fromMemberId !== transfer.toMemberId)).toBe(true);
  });
  it("rejects inconsistent zero-sum inputs", () => {
    expect(() => suggestSettlements([{ memberId: "a", netPaise: -1n }])).toThrow(/reconcile/);
  });
});

describe("settlement suggestions", () => {
  it("settles two members in one transfer", () => {
    expect(suggestSettlements([{ memberId: "b", netPaise: -500n }, { memberId: "a", netPaise: 500n }])).toEqual([{ fromMemberId: "b", toMemberId: "a", amountPaise: 500n }]);
  });
  it("uses zero-sum subsets to minimize transfers for circular balances", () => {
    const plan = suggestSettlements([
      { memberId: "a", netPaise: 5n }, { memberId: "b", netPaise: -5n },
      { memberId: "c", netPaise: 7n }, { memberId: "d", netPaise: -7n },
    ]);
    expect(plan).toHaveLength(2);
    expect(suggestSettlements([
      { memberId: "a", netPaise: 5n }, { memberId: "b", netPaise: -5n },
      { memberId: "c", netPaise: 7n }, { memberId: "d", netPaise: -7n },
    ])).toEqual(plan);
  });
  it("solves exact partitions at the 14-member boundary", () => {
    const balances = Array.from({ length: 14 }, (_, i) => ({ memberId: `member-${String(i).padStart(2, "0")}`, netPaise: i % 2 ? -1n : 1n }));
    expect(suggestSettlements(balances)).toHaveLength(7);
  });
  it("uses deterministic greedy settlement above 14 members", () => {
    const balances = Array.from({ length: 16 }, (_, i) => ({ memberId: `member-${String(i).padStart(2, "0")}`, netPaise: i < 8 ? -1n : 1n }));
    expect(suggestSettlements(balances)).toEqual(suggestSettlements(balances));
    expect(suggestSettlements(balances)).toHaveLength(8);
  });
});

describe("analytics", () => {
  it("reconciles categories and groups by trip-local calendar day", () => {
    const totals = getAnalyticsTotals([
      { amount_paise: "100", category: "food", expense_at: "2026-05-01T20:00:00.000Z" },
      { amount_paise: "250", category: "stay", expense_at: "2026-05-02T20:00:00.000Z" },
    ], "Asia/Kolkata");
    expect(totals.totalPaise).toBe(350n);
    expect(totals.categoryTotals.reduce((sum, row) => sum + row.amountPaise, 0n)).toBe(350n);
    expect(totals.dailyTotals.map((row) => row.day)).toEqual(["2026-05-02", "2026-05-03"]);
  });
  it("supports an empty trip", () => {
    expect(getAnalyticsTotals([], "UTC")).toEqual({ totalPaise: 0n, categoryTotals: [], dailyTotals: [] });
  });
});
