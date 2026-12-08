import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TripCreationPreview } from "@/features/ai/TripCreationPreview";

const itinerary = {
  type: "itinerary" as const,
  destination: "Jaipur",
  days: [{ dayNumber: 1, date: "2027-01-03", stops: [{
    id: "90000000-0000-4000-8000-000000000021", name: "Hawa Mahal", locationDescription: "Old City", notes: "", evidence: { label: "suggestion" as const, sourceIds: [] },
    activities: [{ id: "90000000-0000-4000-8000-000000000031", title: "Visit the palace", timeBlock: "Morning", notes: "", suggestedTransport: null, estimatedTravelMinutes: null, costEstimate: null, evidence: { label: "suggestion" as const, sourceIds: [] } }],
  }] }],
};

describe("AI trip creation preview", () => {
  it("requires review confirmation and complete trip details before submitting", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    render(<TripCreationPreview itinerary={itinerary} onCancel={vi.fn()} onCreate={onCreate} pending={false} error="" />);

    const createButton = screen.getByRole("button", { name: "Confirm and create trip" });
    expect(createButton).toBeDisabled();
    expect(onCreate).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox"));
    expect(createButton).toBeEnabled();
    await user.click(createButton);
    expect(onCreate).not.toHaveBeenCalled();
    expect(await screen.findByText(/Add the trip name, origin, destination, and valid dates/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Origin"), { target: { value: "Delhi" } });
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2027-01-03" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2027-01-03" } });
    await user.click(createButton);
    expect(await screen.findByText("Choose a transport mode for every route segment.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Origin to Hawa Mahal"), "train");
    await user.selectOptions(screen.getByLabelText("Hawa Mahal to destination"), "walking");
    await user.click(createButton);
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({
      trip: expect.objectContaining({ origin: "Delhi", destination: "Jaipur", startDate: "2027-01-03", travelModes: ["train", "walking"] }),
    }));
  });
});
