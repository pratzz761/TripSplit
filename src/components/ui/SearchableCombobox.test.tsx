import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { currencyOptions, locationOptions, timezoneOptions } from "@/data/autocomplete-options";
import { SearchableCombobox } from "@/components/ui/SearchableCombobox";

function Controlled({ name, options, allowCustom = false, initial = "" }: { name: string; options: typeof currencyOptions; allowCustom?: boolean; initial?: string }) {
  const [value, setValue] = useState(initial);
  return <><SearchableCombobox id={name} name={name} ariaLabel={name} value={value} options={options} allowCustom={allowCustom} onChange={setValue} /><output data-testid="selected">{value}</output></>;
}

describe("SearchableCombobox", () => {
  it("finds currencies by ISO code and saves the code", async () => {
    const user = userEvent.setup(); render(<Controlled name="currency" options={currencyOptions} />);
    const input = screen.getByRole("combobox", { name: "currency" }); await user.type(input, "INR");
    await user.click(within(await screen.findByRole("option", { name: /INR.*Indian Rupee/ })).getByRole("button"));
    expect(screen.getByTestId("selected")).toHaveTextContent("INR");
    expect(document.querySelector<HTMLInputElement>('input[type="hidden"][name="currency"]')?.value).toBe("INR");
  });

  it("finds currencies by name", async () => {
    const user = userEvent.setup(); render(<Controlled name="currency" options={currencyOptions} />);
    await user.type(screen.getByRole("combobox", { name: "currency" }), "US Dollar");
    expect(await screen.findByRole("option", { name: /USD.*US Dollar/ })).toBeInTheDocument();
  });

  it("finds Delhi with a partial case-insensitive search and accepts the suggestion", async () => {
    const user = userEvent.setup(); render(<Controlled name="place" options={locationOptions} allowCustom />);
    const input = screen.getByRole("combobox", { name: "place" }); await user.type(input, "del");
    await user.click(within(await screen.findByRole("option", { name: "Delhi, India" })).getByRole("button"));
    expect(screen.getByTestId("selected")).toHaveTextContent("Delhi, India");
  });

  it("keeps a completely custom location exactly as typed", async () => {
    const user = userEvent.setup(); render(<Controlled name="place" options={locationOptions} allowCustom />);
    const input = screen.getByRole("combobox", { name: "place" }); await user.type(input, "  Camp near the lake  ");
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("selected").textContent).toBe("  Camp near the lake  ");
  });

  it("filters canonical IANA timezones and supports arrow plus Enter selection", async () => {
    const user = userEvent.setup(); render(<Controlled name="timezone" options={timezoneOptions} />);
    const input = screen.getByRole("combobox", { name: "timezone" }); await user.type(input, "Europe/London");
    await waitFor(() => expect(screen.getByRole("option", { name: /Europe\/London/ })).toBeInTheDocument());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByTestId("selected")).toHaveTextContent("Europe/London");
  });

  it("supports pointer selection and closes on Escape", async () => {
    const user = userEvent.setup(); render(<Controlled name="place" options={locationOptions} allowCustom />);
    const input = screen.getByRole("combobox", { name: "place" }); await user.type(input, "lon");
    await user.click(within(await screen.findByRole("option", { name: "London, United Kingdom" })).getByRole("button"));
    expect(screen.getByTestId("selected")).toHaveTextContent("London, United Kingdom");
    fireEvent.focus(input); await user.keyboard("{Escape}");
    expect(screen.getByRole("combobox", { name: "place" })).toHaveAttribute("aria-expanded", "false");
  });

  it("rehydrates selected currency and custom place values after a component remount", async () => {
    const user = userEvent.setup(); const currency = render(<Controlled name="currency" options={currencyOptions} />);
    await user.type(screen.getByRole("combobox", { name: "currency" }), "GBP");
    await user.click(within(await screen.findByRole("option", { name: /GBP.*British Pound/ })).getByRole("button"));
    expect(document.querySelector<HTMLInputElement>('input[type="hidden"][name="currency"]')?.value).toBe("GBP");
    currency.unmount(); render(<Controlled name="currency" options={currencyOptions} initial="GBP" />);
    expect(document.querySelector<HTMLInputElement>('input[type="hidden"][name="currency"]')?.value).toBe("GBP");

    const place = render(<Controlled name="place" options={locationOptions} allowCustom />);
    await user.type(screen.getByRole("combobox", { name: "place" }), "North camp"); await user.keyboard("{Enter}");
    expect(document.querySelector<HTMLInputElement>('input[type="hidden"][name="place"]')?.value).toBe("North camp");
    place.unmount(); render(<Controlled name="place" options={locationOptions} allowCustom initial="North camp" />);
    expect(document.querySelector<HTMLInputElement>('input[type="hidden"][name="place"]')?.value).toBe("North camp");
  });

  it("selects a suggestion through the touch-generated click path", async () => {
    const user = userEvent.setup(); render(<Controlled name="place" options={locationOptions} allowCustom />);
    await user.type(screen.getByRole("combobox", { name: "place" }), "lon");
    const optionButton = within(await screen.findByRole("option", { name: "London, United Kingdom" })).getByRole("button");
    fireEvent.pointerDown(optionButton, { pointerType: "touch" }); fireEvent.pointerUp(optionButton, { pointerType: "touch" });
    fireEvent.click(optionButton);
    expect(screen.getByTestId("selected")).toHaveTextContent("London, United Kingdom");
  });
});
