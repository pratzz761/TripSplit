import { describe, expect, it } from "vitest";
import { paisePerPerson, recalculateBudgetTotals } from "./budget-domain";
import type { TripAiArtifact } from "./ai-contract";

describe("AI budget estimate math", () => {
  it("sums category ranges and rounds integer paise per person upward", () => {
    expect(paisePerPerson(101, 2)).toBe(51);
    expect(paisePerPerson(100, 2)).toBe(50);
    const budget = {
      type: "budget" as const, currency: "INR" as const, groupSize: 3,
      categories: [
        [101, 201], [200, 400], [300, 500], [400, 600], [500, 800],
      ].map(([lowPaise, highPaise], index) => ({ category: ["accommodation", "transport", "food", "activities", "other"][index] as "accommodation" | "transport" | "food" | "activities" | "other", estimate: { lowPaise, highPaise, assumptions: "Approximate" }, evidence: { label: "estimate" as const, sourceIds: [] } })),
      totalEstimate: { lowPaise: 0, highPaise: 0, assumptions: "Calculated from categories" },
      perPersonEstimate: null, assumptions: [],
    } satisfies Extract<TripAiArtifact, { type: "budget" }>;
    const result = recalculateBudgetTotals(budget);
    expect(result.totalEstimate).toMatchObject({ lowPaise: 1501, highPaise: 2501 });
    expect(result.perPersonEstimate).toMatchObject({ lowPaise: 501, highPaise: 834 });
  });
});
