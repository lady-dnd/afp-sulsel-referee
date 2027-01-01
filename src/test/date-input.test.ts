import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateInput } from "@/components/ui/date-input";
import { formatDateForInput, maskDisplayDateInput, parseDisplayDate } from "@/lib/dateInput";

describe("localized date input values", () => {
  it("formats numeric typing and emits the ISO date value", () => {
    const onChange = vi.fn();
    render(createElement(DateInput, { value: "", onChange, "aria-label": "Tanggal" }));

    const input = screen.getByRole("textbox", { name: "Tanggal" });
    fireEvent.change(input, { target: { value: "01" } });
    fireEvent.change(input, { target: { value: "010" } });
    expect(input).toHaveValue("01/0");
    expect((input as HTMLInputElement).selectionStart).toBe(4);
    fireEvent.change(input, { target: { value: "01022025" } });

    expect(input).toHaveValue("01/02/2025");
    expect(onChange).toHaveBeenLastCalledWith("2025-02-01");
  });

  it("masks typed date digits as day/month/year", () => {
    expect(maskDisplayDateInput("1")).toBe("1");
    expect(maskDisplayDateInput("0102")).toBe("01/02");
    expect(maskDisplayDateInput("01022025")).toBe("01/02/2025");
    expect(maskDisplayDateInput("01/02/2025")).toBe("01/02/2025");
    expect(maskDisplayDateInput("01a02b20256")).toBe("01/02/2025");
  });

  it("round-trips Indonesian day/month/year dates to ISO storage values", () => {
    expect(parseDisplayDate("31/12/2026")).toBe("2026-12-31");
    expect(formatDateForInput("2026-12-31")).toBe("31/12/2026");
  });

  it("accepts leap days and rejects impossible or unpadded dates", () => {
    expect(parseDisplayDate("29/02/2024")).toBe("2024-02-29");
    expect(parseDisplayDate("29/02/2025")).toBeNull();
    expect(parseDisplayDate("1/2/2025")).toBeNull();
  });

  it("rejects malformed ISO dates when formatting saved values", () => {
    expect(formatDateForInput("2026-02-30")).toBe("");
    expect(formatDateForInput("2026-2-03")).toBe("");
  });
});
