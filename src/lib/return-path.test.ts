import { describe, expect, it } from "vitest";
import { authUrl, nextPathFromSearch, safeReturnPath } from "@/lib/return-path";

describe("safeReturnPath", () => {
  it.each(["/dashboard", "/trips/new", "/join/pending", "/auth/update-password", "/trips/123e4567-e89b-42d3-a456-426614174000/expenses"])("allows internal destination %s", (value) => {
    expect(safeReturnPath(value, "https://tripsplit.example")).toBe(value);
  });

  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "/dashboard?next=https://evil.example", "/login", "javascript:alert(1)", "/%2f%2fevil.example"])("rejects unsafe or unsupported destination %s", (value) => {
    expect(safeReturnPath(value, "https://tripsplit.example")).toBeNull();
  });

  it("falls back to the private trips page for a rejected next value", () => {
    expect(nextPathFromSearch("?next=https%3A%2F%2Fevil.example", "https://tripsplit.example")).toBe("/dashboard");
    expect(authUrl("//evil.example")).toBe("/login?next=%2Fdashboard");
  });
});
