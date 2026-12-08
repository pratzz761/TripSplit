import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/auth/AuthProvider";

const validateInviteMock = vi.hoisted(() => vi.fn());
vi.mock("@/features/trips/trip-service", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/trips/trip-service")>(),
  validateInvite: validateInviteMock,
}));

import { JoinPage } from "@/pages/PublicPages";

function LoginDestination() {
  const [params] = useSearchParams();
  const location = useLocation();
  return <div><p>Login requested</p><p data-testid="login-next">{params.get("next")}</p><p data-testid="location">{location.pathname}</p></div>;
}

function renderJoin(initialEntry = "/join") {
  return render(<MemoryRouter initialEntries={[initialEntry]}><AuthProvider><Routes>
    <Route path="/join" element={<JoinPage />} />
    <Route path="/login" element={<LoginDestination />} />
    <Route path="/join/pending" element={<p>Confirm invitation</p>} />
  </Routes></AuthProvider></MemoryRouter>);
}

describe("public invite validation flow", () => {
  beforeEach(() => { validateInviteMock.mockReset(); localStorage.clear(); sessionStorage.clear(); });

  it("shows invalid invite errors before authentication", async () => {
    validateInviteMock.mockResolvedValue("invalid");
    renderJoin();
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "bad-code" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This invite code is not valid");
    expect(screen.queryByText("Login requested")).not.toBeInTheDocument();
    expect(validateInviteMock).toHaveBeenCalledWith("bad-code");
  });

  it("preserves a validated code through the safe auth return destination", async () => {
    validateInviteMock.mockResolvedValue("valid");
    renderJoin();
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "a".repeat(64) } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(await screen.findByText("Login requested")).toBeInTheDocument();
    expect(screen.getByTestId("login-next")).toHaveTextContent("/join/pending");
    expect(localStorage.getItem("tripsplit:pending-action:v1")).toContain("a".repeat(64));
    await waitFor(() => expect(validateInviteMock).toHaveBeenCalledOnce());
  });

  it("loads a code from a shared invitation link", () => {
    renderJoin("/join?code=shared-code");
    expect(screen.getByLabelText("Code")).toHaveValue("shared-code");
  });
});
