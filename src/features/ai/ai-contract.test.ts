import { describe, expect, it } from "vitest";
import {
  AI_PRIVACY_DISCLOSURE,
  TripAiApiResponseSchema,
  TripAiArtifactSchema,
  TripAiRequestSchema,
  TripAiResponseSchema,
} from "./ai-contract";

const conversationId = "90000000-0000-4000-8000-000000000001";

describe("TripSplit AI contract", () => {
  it("accepts only the declared request actions and fields", () => {
    expect(TripAiRequestSchema.safeParse({ action: "disclosure" }).success).toBe(true);
    expect(TripAiRequestSchema.safeParse({ action: "chat", conversationId, message: "Plan a trip" }).success).toBe(true);
    expect(TripAiRequestSchema.safeParse({ action: "chat", conversationId, message: "  " }).success).toBe(false);
    expect(TripAiRequestSchema.safeParse({ action: "chat", conversationId, message: "Plan", sql: "select *" }).success).toBe(false);
    expect(TripAiRequestSchema.safeParse({ action: "execute_sql", sql: "select *" }).success).toBe(false);
    const creation = { action: "create_trip", conversationId, messageId: "90000000-0000-4000-8000-000000000002", idempotencyKey: "90000000-0000-4000-8000-000000000003", confirmed: true, trip: { name: "Rajasthan trip", origin: "Delhi", destination: "Jaipur", startDate: "2027-01-01", endDate: "2027-01-04", baseCurrency: "INR", timezone: "Asia/Kolkata", groupSize: 3, travelPreferences: "Relaxed pace", estimatedBudget: null, stops: [], travelModes: ["train"] } };
    expect(TripAiRequestSchema.safeParse(creation).success).toBe(true);
    expect(TripAiRequestSchema.safeParse({ ...creation, confirmed: false }).success).toBe(false);
  });

  it("validates structured itinerary and budget drafts", () => {
    const response = { conversationId, intent: "itinerary", message: "Try a two-day plan.", sources: [], artifact: null, status: "complete" };
    expect(TripAiResponseSchema.safeParse(response).success).toBe(true);
    expect(TripAiResponseSchema.safeParse({ ...response, sources: [{ id: "source-1", title: "Park", url: "https://example.org/park", retrievedAt: "2026-01-01T12:00:00Z" }] }).success).toBe(true);
    const itinerary = { type: "itinerary", destination: "Jaipur", days: [{ dayNumber: 1, date: null, stops: [{ id: "90000000-0000-4000-8000-000000000001", name: "Old City", locationDescription: "", notes: "", activities: [], evidence: { label: "suggestion", sourceIds: [] } }] }] };
    expect(TripAiArtifactSchema.safeParse(itinerary).success).toBe(true);
    expect(TripAiArtifactSchema.safeParse({ ...itinerary, days: [{ ...itinerary.days[0], stops: [{ ...itinerary.days[0].stops[0], evidence: { label: "source_backed", sourceIds: [] } }] }] }).success).toBe(false);
    expect(TripAiApiResponseSchema.safeParse({ type: "disclosure", conversationId, disclosure: AI_PRIVACY_DISCLOSURE }).success).toBe(true);
  });

  it("states provider processing, storage, sensitive-data guidance and accuracy limits", () => {
    expect(AI_PRIVACY_DISCLOSURE).toMatch(/Gemini API/);
    expect(AI_PRIVACY_DISCLOSURE).toMatch(/Google Search/);
    expect(AI_PRIVACY_DISCLOSURE).toMatch(/stored privately/);
    expect(AI_PRIVACY_DISCLOSURE).toMatch(/route stop names, location descriptions, stop notes, and transport modes/);
    expect(AI_PRIVACY_DISCLOSURE).toMatch(/expenses, balances, and settlements are not sent/);
    expect(AI_PRIVACY_DISCLOSURE).toMatch(/Do not include passwords/);
    expect(AI_PRIVACY_DISCLOSURE).toMatch(/inaccurate/);
  });
});
