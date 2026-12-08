import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  signOut: vi.fn<() => Promise<void>>(),
  user: { email: "traveler@example.com" },
}));

vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => auth }));

import { TallieShell } from "@/components/tallie/TallieShell";

describe("Tallie shell account navigation", () => {
  beforeEach(() => { auth.signOut.mockReset().mockResolvedValue(undefined); });

  it("returns to the public homepage after successful logout", async () => {
    render(<MemoryRouter initialEntries={["/dashboard"]}><TallieShell><Routes><Route path="/dashboard" element={<p>Private trips</p>} /><Route path="/" element={<p>Public homepage</p>} /></Routes></TallieShell></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("Public homepage")).toBeInTheDocument();
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledOnce());
  });

  it("shows an error and stays put when sign out fails", async () => {
    auth.signOut.mockRejectedValueOnce(new Error("network down"));
    render(<MemoryRouter initialEntries={["/dashboard"]}><TallieShell><Routes><Route path="/dashboard" element={<p>Private trips</p>} /><Route path="/" element={<p>Public homepage</p>} /></Routes></TallieShell></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("network down");
    expect(screen.getByText("Private trips")).toBeInTheDocument();
  });
});
