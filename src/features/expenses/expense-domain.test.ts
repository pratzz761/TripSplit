import { describe, expect, it } from "vitest";
import { calculateExpenseShares, expenseSplitTypes, isExpenseEligible, parseAmountToPaise, type ExpenseMember } from "@/features/expenses/expense-domain";

const members: ExpenseMember[] = [
  { id: "a", name: "Aman", joined_at: "2026-12-01T00:00:00.000Z", left_at: null },
  { id: "b", name: "Riya", joined_at: "2026-12-01T00:00:00.000Z", left_at: "2026-12-05T00:00:00.000Z" },
  { id: "c", name: "Neha", joined_at: "2026-12-03T00:00:00.000Z", left_at: null },
];
const base = { members, localExpenseAt: "2026-12-02T10:00", timezone: "Asia/Kolkata", isAdmin: true, isFixedCost: false };

describe("expense domain", () => {
  it("offers only Equal and Exact as new split methods", () => {
    expect(expenseSplitTypes).toEqual([{ value: "equal", label: "Equal split" }, { value: "exact", label: "Exact amounts" }]);
  });
  it("parses rupees to integer paise without floating point", () => {
    expect(parseAmountToPaise("100.09")).toBe(10009n);
    expect(() => parseAmountToPaise("1.239")).toThrow();
    expect(() => parseAmountToPaise("0")).toThrow();
  });

  it("splits equally and allocates uneven paise deterministically by member id", () => {
    const shares = calculateExpenseShares({ ...base, localExpenseAt: "2026-12-04T10:00", amountPaise: 10000n, splitType: "equal", participants: [{ member_id: "c" }, { member_id: "a" }, { member_id: "b" }] });
    expect(shares.map(({ member_id, share_paise }) => [member_id, share_paise])).toEqual([["a", 3334n], ["b", 3333n], ["c", 3333n]]);
    expect(shares.reduce((sum, share) => sum + share.share_paise, 0n)).toBe(10000n);
  });

  it("accepts exact shares only when they total the expense", () => {
    expect(calculateExpenseShares({ ...base, amountPaise: 10000n, splitType: "exact", participants: [{ member_id: "a", exact_paise: 7000n }, { member_id: "b", exact_paise: 3000n }] })).toHaveLength(2);
    expect(() => calculateExpenseShares({ ...base, amountPaise: 10000n, splitType: "exact", participants: [{ member_id: "a", exact_paise: 7000n }, { member_id: "b", exact_paise: 2000n }] })).toThrow(/add up exactly/);
  });

  it("rejects negative shares, empty participants and duplicate members", () => {
    expect(() => calculateExpenseShares({ ...base, amountPaise: 100n, splitType: "exact", participants: [{ member_id: "a", exact_paise: -1n }, { member_id: "b", exact_paise: 101n }] })).toThrow(/non-negative/);
    expect(() => calculateExpenseShares({ ...base, amountPaise: 100n, splitType: "equal", participants: [] })).toThrow(/at least one/);
    expect(() => calculateExpenseShares({ ...base, amountPaise: 100n, splitType: "equal", participants: [{ member_id: "a" }, { member_id: "a" }] })).toThrow(/once/);
  });

  it("excludes late joiners and early leavers at the membership time boundaries", () => {
    expect(isExpenseEligible(members[2], "2026-12-02T10:00", "Asia/Kolkata")).toBe(false);
    expect(isExpenseEligible(members[2], "2026-12-03T10:00", "Asia/Kolkata")).toBe(true);
    expect(isExpenseEligible(members[1], "2026-12-04T23:59", "Asia/Kolkata")).toBe(true);
    expect(isExpenseEligible(members[1], "2026-12-05T05:30", "Asia/Kolkata")).toBe(false);
  });

  it("requires and records Admin override reasons for otherwise ineligible members", () => {
    const shares = calculateExpenseShares({ ...base, amountPaise: 5000n, splitType: "equal", participants: [{ member_id: "a" }, { member_id: "c", admin_override: true, override_reason: "Hotel booked in advance" }], isFixedCost: true });
    expect(shares.find((share) => share.member_id === "c")).toMatchObject({ admin_override: true, override_reason: "Hotel booked in advance" });
    expect(() => calculateExpenseShares({ ...base, amountPaise: 5000n, splitType: "equal", participants: [{ member_id: "a" }, { member_id: "c" }] })).toThrow(/outside their membership dates/);
    expect(() => calculateExpenseShares({ ...base, isAdmin: false, amountPaise: 5000n, splitType: "equal", participants: [{ member_id: "a" }, { member_id: "c", admin_override: true, override_reason: "Advance" }] })).toThrow(/Only an Admin/);
  });

  it("supports a fixed expense with an explicitly selected participant set", () => {
    const shares = calculateExpenseShares({ ...base, localExpenseAt: "2026-12-04T10:00", amountPaise: 900000n, splitType: "equal", participants: [{ member_id: "a" }, { member_id: "b" }], isFixedCost: true });
    expect(shares.map((share) => share.member_id)).toEqual(["a", "b"]);
    expect(() => calculateExpenseShares({ ...base, amountPaise: 100n, splitType: "equal", participants: [{ member_id: "a" }], isFixedCost: true, isAdmin: false })).toThrow(/Only an Admin/);
  });

  it("keeps the payer's own participant share as consumption data", () => {
    const shares = calculateExpenseShares({ ...base, amountPaise: 300n, splitType: "equal", participants: [{ member_id: "a" }, { member_id: "b" }] });
    expect(shares.find((share) => share.member_id === "a")?.share_paise).toBe(150n);
  });
});
