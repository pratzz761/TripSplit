import type { TripAiArtifact, TripAiModelBudget } from "./ai-contract.ts";

export function paisePerPerson(totalPaise: number, groupSize: number): number {
  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0 || !Number.isInteger(groupSize) || groupSize < 1) throw new RangeError("Budget amount and group size must be valid integers.");
  const total = BigInt(totalPaise);
  const count = BigInt(groupSize);
  return Number((total + count - 1n) / count);
}

export function recalculateBudgetTotals(artifact: TripAiModelBudget | Extract<TripAiArtifact, { type: "budget" }>): Extract<TripAiArtifact, { type: "budget" }> {
  const lowPaise = artifact.categories.reduce((sum, category) => sum + BigInt(category.estimate.lowPaise), 0n);
  const highPaise = artifact.categories.reduce((sum, category) => sum + BigInt(category.estimate.highPaise), 0n);
  if (lowPaise > 50_000_000_000n || highPaise > 50_000_000_000n) throw new RangeError("Budget total is outside the supported range.");
  const perPersonEstimate = artifact.groupSize === null ? null : {
    lowPaise: paisePerPerson(Number(lowPaise), artifact.groupSize),
    highPaise: paisePerPerson(Number(highPaise), artifact.groupSize),
    assumptions: `Per person for ${artifact.groupSize}; fractional paise rounded up.`,
  };
  return {
    ...artifact,
    totalEstimate: { lowPaise: Number(lowPaise), highPaise: Number(highPaise), assumptions: "Calculated from the five approximate category ranges." },
    perPersonEstimate,
  };
}
