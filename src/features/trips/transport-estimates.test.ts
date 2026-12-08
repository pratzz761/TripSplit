import { describe, expect, it } from "vitest";
import { compareDecimalAmounts, formatEstimateDuration, googleMoneyAmount, parseProviderDuration } from "@/features/trips/transport-estimates";

describe("transport provider response helpers", () => {
  it("parses Google seconds and Amadeus ISO duration", () => {
    expect(parseProviderDuration("3723s")).toBe(3723);
    expect(parseProviderDuration("PT2H15M30S")).toBe(8130);
    expect(parseProviderDuration("not-a-duration")).toBeNull();
    expect(formatEstimateDuration(3723)).toBe("1 hr 2 min");
  });
  it("keeps provider fare decimals as strings without floating-point conversion", () => {
    expect(googleMoneyAmount({ units: "12", nanos: 500_000_000 })).toBe("12.5");
    expect(googleMoneyAmount({ units: "0", nanos: 0 })).toBe("0");
    expect(compareDecimalAmounts("12.100000000", "12.1")).toBe(0);
    expect(compareDecimalAmounts("12.09", "12.1")).toBe(-1);
    expect(compareDecimalAmounts("100000000000000.01", "100000000000000.00")).toBe(1);
  });
});
