import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TripAiContextPanel } from "@/features/ai/TripAiContextPanel";
import type { TripAiMessage } from "@/features/ai/ai-service";

const service = vi.hoisted(() => ({ listTripAiConversations: vi.fn(), listTripAiMessages: vi.fn(), applyTripAiRouteProposal: vi.fn() }));
vi.mock("@/features/ai/ai-service", () => ({
  listTripAiConversations: service.listTripAiConversations,
  listTripAiMessages: service.listTripAiMessages,
  applyTripAiRouteProposal: service.applyTripAiRouteProposal,
  requestTripAiDisclosure: vi.fn(), acceptTripAiDisclosure: vi.fn(), sendTripAiMessage: vi.fn(),
}));

const tripId = "90000000-0000-4000-8000-000000000010";
const conversationId = "90000000-0000-4000-8000-000000000011";
const messageId = "90000000-0000-4000-8000-000000000012";
const proposalMessage: TripAiMessage = {
  id: messageId, conversation_id: conversationId, role: "assistant", content: "Try reversing the route.", intent: "transport", sources: [],
  artifact: { type: "route_proposal", tripId, baseRouteVersion: 4, operation: { type: "reorder", stopIds: ["90000000-0000-4000-8000-000000000021", "90000000-0000-4000-8000-000000000022"], newSegmentModes: [] } },
  created_at: "2026-12-08T12:00:00Z",
};

describe("contextual TripSplit assistant route proposals", () => {
  it("requires confirmation, sends the proposal version, and reports a stale-version rejection", async () => {
    service.listTripAiConversations.mockResolvedValue([{ id: conversationId, trip_id: tripId, disclosure_accepted_at: "2026-12-08T12:00:00Z", created_at: "2026-12-08T12:00:00Z", updated_at: "2026-12-08T12:00:00Z" }]);
    service.listTripAiMessages.mockResolvedValue([proposalMessage]);
    service.applyTripAiRouteProposal.mockRejectedValue(new Error("This route changed since the proposal was prepared."));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();
    render(<QueryClientProvider client={client}><TripAiContextPanel tripId={tripId} tripName="Rajasthan" /></QueryClientProvider>);
    await user.click(screen.getByRole("button", { name: "Ask trip assistant" }));
    expect(await screen.findByText("Try reversing the route.")).toBeInTheDocument();
    const apply = screen.getByRole("button", { name: "Apply route change" });
    expect(apply).toBeDisabled();
    expect(service.applyTripAiRouteProposal).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox", { name: /I reviewed this route preview/ }));
    expect(apply).toBeEnabled();
    await user.click(apply);
    await waitFor(() => expect(service.applyTripAiRouteProposal).toHaveBeenCalledWith({ action: "apply_route_proposal", conversationId, messageId, expectedRouteVersion: 4, confirmed: true }));
    expect(await screen.findByText("This route changed since the proposal was prepared.")).toBeInTheDocument();
    client.clear();
  });
});
