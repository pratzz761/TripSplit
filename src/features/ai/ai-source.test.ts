import { describe, expect, it } from "vitest";
import { TripAiSourceSchema } from "./ai-contract";

describe("retrieved source validation", () => {
  it("accepts only actual-shaped HTTPS source references with retrieval timestamps", () => {
    const source = { id: "source-1", title: "Official visitor information", url: "https://example.org/visit", retrievedAt: "2026-12-08T12:00:00Z" };
    expect(TripAiSourceSchema.safeParse(source).success).toBe(true);
    expect(TripAiSourceSchema.safeParse({ ...source, url: "javascript:alert(1)" }).success).toBe(false);
    expect(TripAiSourceSchema.safeParse({ ...source, url: "http://example.org/visit" }).success).toBe(false);
    expect(TripAiSourceSchema.safeParse({ ...source, retrievedAt: "not-a-time" }).success).toBe(false);
    expect(TripAiSourceSchema.safeParse({ ...source, unverified: true }).success).toBe(false);
  });
});
