import { createElement, type PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useAddRegionalAdvisoryNote,
  useEventRecommendationDocument,
  useReissueEventRecommendation,
} from "@/hooks/useEventApprovalActions";

const supabaseMock = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: supabaseMock.from,
    rpc: supabaseMock.rpc,
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  supabaseMock.from.mockReturnValue(supabaseMock);
  supabaseMock.select.mockReturnValue(supabaseMock);
  supabaseMock.eq.mockReturnValue(supabaseMock);
});
afterEach(cleanup);

function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return function Wrapper({ children }: PropsWithChildren) {
    return createElement(QueryClientProvider, { client }, children);
  };
}

describe("event approval actions leaf hooks", () => {
  it("loads the recommendation document for the selected event", async () => {
    const doc = {
      id: "doc-1",
      document_number: "AFP/2026/001",
      verification_token: "tok-1",
      document_type: "event_recommendation",
      source_entity_type: "events",
      source_entity_id: "event-1",
      snapshot: {},
      content_hash: "hash-1",
      status: "active",
      issued_at: "2026-12-07T00:00:00.000Z",
    };
    supabaseMock.maybeSingle.mockResolvedValue({ data: doc, error: null });

    const { result } = renderHook(() => useEventRecommendationDocument("event-1"), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.data).toEqual(doc));
    expect(supabaseMock.from).toHaveBeenCalledWith("issued_documents");
    expect(supabaseMock.eq).toHaveBeenCalledWith("source_entity_id", "event-1");
  });

  it("submits regional advisory notes through add_regional_advisory_note_rpc", async () => {
    supabaseMock.rpc.mockResolvedValue({ data: null, error: null });

    const { result } = renderHook(() => useAddRegionalAdvisoryNote(), {
      wrapper: createWrapper(),
    });

    await result.current.mutateAsync({ eventId: "event-1", note: "Catatan AFK Gowa" });
    expect(supabaseMock.rpc).toHaveBeenCalledWith("add_regional_advisory_note_rpc", {
      p_event_id: "event-1",
      p_note: "Catatan AFK Gowa",
    });
  });

  it("exports useReissueEventRecommendation as a callable mutation hook", () => {
    const { result } = renderHook(() => useReissueEventRecommendation(), {
      wrapper: createWrapper(),
    });
    expect(typeof result.current.mutateAsync).toBe("function");
  });
});