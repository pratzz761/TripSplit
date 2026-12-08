import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useSearchParams } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/auth/AuthProvider";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { HomePage, DemoPage, JoinPage } from "@/pages/PublicPages";

vi.mock("@/features/trips/trip-service", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/trips/trip-service")>(),
  validateInvite: vi.fn().mockResolvedValue("valid"),
}));

function renderRoute(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><Routes><Route path="/" element={<HomePage />} /><Route path="/dashboard" element={<div>Private dashboard</div>} /><Route path="/login" element={<SignInMock />} /><Route path="/demo" element={<DemoPage />} /><Route path="/join" element={<JoinPage />} /><Route element={<ProtectedRoute />}><Route path="/trips/new" element={<div>Create trip</div>} /></Route></Routes></AuthProvider></MemoryRouter>);
}

function SignInMock() {
  const [params] = useSearchParams();
  return <div><p>Sign in required</p><p data-testid="next-path">{params.get("next")}</p></div>;
}

describe("public and protected entry routes", () => {
  it("shows the public homepage without requiring auth", () => {
    renderRoute("/");
    expect(screen.getByRole("heading", { name: /plan together/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /explore demo/i })).toHaveAttribute("href", "/demo");
  });

  it("renders the isolated demo without auth", () => {
    renderRoute("/demo");
    expect(screen.getByText(/demo · read only/i)).toBeInTheDocument();
    expect(screen.getByText(/none of these entries belong to a signed-in member/i)).toBeInTheDocument();
  });

  it("redirects a guest away from a private trip creation route", async () => {
    renderRoute("/trips/new");
    expect(await screen.findByText("Sign in required")).toBeInTheDocument();
    expect(screen.getByTestId("next-path")).toHaveTextContent("/trips/new");
    expect(screen.queryByText("Create trip")).not.toBeInTheDocument();
  });

  it("sends a guest from Create Trip to sign in with the create destination", async () => {
    renderRoute("/");
    fireEvent.click(screen.getByRole("button", { name: /create a trip/i }));
    expect(await screen.findByText("Sign in required")).toBeInTheDocument();
    expect(screen.getByTestId("next-path")).toHaveTextContent("/trips/new");
  });

  it("keeps an invite code for the authenticated confirmation handoff", async () => {
    localStorage.clear(); sessionStorage.clear();
    renderRoute("/join");
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "Rajasthan-Code_42" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(await screen.findByText("Sign in required")).toBeInTheDocument();
    expect(screen.getByTestId("next-path")).toHaveTextContent("/join/pending");
    expect(localStorage.getItem("tripsplit:pending-action:v1")).toContain("Rajasthan-Code_42");
  });
});
