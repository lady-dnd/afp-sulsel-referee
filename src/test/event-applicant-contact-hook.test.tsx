import { createElement, type PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEventApplicantContact } from "@/hooks/useEventApplicantContact";

const query = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: query.from } }));

beforeEach(() => {
  vi.clearAllMocks();
  query.from.mockReturnValue(query);
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
});
afterEach(cleanup);

function mountContact(eventId?: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  function wrapper({ children }: PropsWithChildren) {
    return createElement(QueryClientProvider, { client }, children);
  }
  return renderHook(() => useEventApplicantContact(eventId), { wrapper });
}

describe("approval applicant contact query", () => {
  it("loads only the selected event's private contact projection", async () => {
    const contact = { applicant_phone: "081234567890", applicant_email: "pic@example.test" };
    query.maybeSingle.mockResolvedValue({ data: contact, error: null });
    const { result } = mountContact("event-1");
    await waitFor(() => expect(result.current.data).toEqual(contact));
    expect(query.from).toHaveBeenCalledWith("event_applicant_contacts");
    expect(query.select).toHaveBeenCalledWith("applicant_phone, applicant_email");
    expect(query.eq).toHaveBeenCalledWith("event_id", "event-1");
  });

  it("does not query contacts before an event is selected", () => {
    const { result } = mountContact(null);
    expect(result.current.fetchStatus).toBe("idle");
    expect(query.from).not.toHaveBeenCalled();
  });

  it("updates the contact when the selected event changes", async () => {
    query.maybeSingle
      .mockResolvedValueOnce({ data: { applicant_phone: "081111111111", applicant_email: null }, error: null })
      .mockResolvedValueOnce({ data: { applicant_phone: "082222222222", applicant_email: null }, error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    function wrapper({ children }: PropsWithChildren) {
      return createElement(QueryClientProvider, { client }, children);
    }
    const { result, rerender } = renderHook(({ eventId }) => useEventApplicantContact(eventId), {
      initialProps: { eventId: "event-1" }, wrapper,
    });
    await waitFor(() => expect(result.current.data?.applicant_phone).toBe("081111111111"));
    rerender({ eventId: "event-2" });
    await waitFor(() => expect(result.current.data?.applicant_phone).toBe("082222222222"));
    expect(query.eq).toHaveBeenLastCalledWith("event_id", "event-2");
  });
});