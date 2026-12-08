import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearPendingAction, consumePendingAction, savePendingAction } from "@/lib/pending-action";

describe("pending invite handoff", () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it("preserves the entered invite code until it is consumed", () => {
    savePendingAction({ kind: "invite", code: "Jaipur-Invite_42" });
    expect(consumePendingAction()).toMatchObject({ kind: "invite", code: "Jaipur-Invite_42" });
    expect(consumePendingAction()).toBeNull();
  });

  it("drops expired and malformed pending values", () => {
    localStorage.setItem("tripsplit:pending-action:v1", JSON.stringify({ kind: "invite", code: "x", createdAt: Date.now() - 31 * 60 * 1000 }));
    expect(consumePendingAction()).toBeNull();
    localStorage.setItem("tripsplit:pending-action:v1", "not-json");
    expect(consumePendingAction()).toBeNull();
  });

  it("clears a pending action", () => {
    savePendingAction({ kind: "invite", code: "code" });
    clearPendingAction();
    expect(consumePendingAction()).toBeNull();
  });
});
