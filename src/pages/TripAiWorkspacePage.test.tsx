import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TripAiArtifactSchema } from "@/features/ai/ai-contract";
import type { TripAiMessage } from "@/features/ai/ai-service";
import { TripAiWorkspacePage } from "./TripAiWorkspacePage";

const ai = vi.hoisted(() => ({ listTripAiConversations: vi.fn(), listTripAiMessages: vi.fn(), saveTripAiDraft: vi.fn() }));
vi.mock("@/features/ai/ai-service", () => ({
  listTripAiConversations: ai.listTripAiConversations,
  listTripAiMessages: ai.listTripAiMessages,
  saveTripAiDraft: ai.saveTripAiDraft,
  requestTripAiDisclosure: vi.fn(),
  acceptTripAiDisclosure: vi.fn(),
  sendTripAiMessage: vi.fn(),
}));

const conversationId = "90000000-0000-4000-8000-000000000011";
const itinerary = {
  type: "itinerary" as const,
  destination: "Jaipur",
  days: [{ dayNumber: 1, date: null, stops: [{
    id: "90000000-0000-4000-8000-000000000021", name: "Hawa Mahal", locationDescription: "Old City", notes: "", evidence: { label: "suggestion" as const, sourceIds: [] },
    activities: [{ id: "90000000-0000-4000-8000-000000000031", title: "Visit the palace", timeBlock: "Morning", notes: "", suggestedTransport: "walking" as const, estimatedTravelMinutes: 20, costEstimate: null, evidence: { label: "suggestion" as const, sourceIds: [] } }],
  }] }],
};
const message: TripAiMessage = {
  id: "90000000-0000-4000-8000-000000000041", conversation_id: conversationId, role: "assistant", content: "Here is an editable draft.", intent: "itinerary", sources: [], artifact: itinerary, created_at: "2026-12-08T12:00:00Z",
};

describe("Trip AI workspace draft editing", () => {
  beforeEach(() => {
    ai.listTripAiConversations.mockResolvedValue([{ id: conversationId, trip_id: null, disclosure_accepted_at: "2026-12-08T12:00:00Z", created_at: "2026-12-08T12:00:00Z", updated_at: "2026-12-08T12:00:00Z" }]);
    ai.listTripAiMessages.mockResolvedValue([message]);
    ai.saveTripAiDraft.mockResolvedValue(undefined);
  });

  it("validates an itinerary draft, supports activity edits, and saves the owner-scoped draft", async () => {
    expect(TripAiArtifactSchema.safeParse(itinerary).success).toBe(true);
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/assistant/${conversationId}`]}><Routes><Route path="/assistant/:conversationId" element={<TripAiWorkspacePage />} /></Routes></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByDisplayValue("Visit the palace")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add activity" }));
    expect(screen.getByDisplayValue("New activity")).toBeInTheDocument();
    await user.clear(screen.getByDisplayValue("Visit the palace"));
    const newActivity = screen.getByDisplayValue("New activity");
    await user.clear(newActivity);
    await user.type(newActivity, "Museum visit");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(ai.saveTripAiDraft).toHaveBeenCalledWith(message.id, expect.objectContaining({ type: "itinerary", destination: "Jaipur" })));
    expect(await screen.findByRole("button", { name: "Saved" })).toBeInTheDocument();
    client.clear();
  });
});
