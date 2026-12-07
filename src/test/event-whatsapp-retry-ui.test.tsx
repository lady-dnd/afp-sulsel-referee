import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { EventWhatsAppStatusTab } from "@/components/events/EventWhatsAppStatusTab";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), errorToast: vi.fn(), successToast: vi.fn() }));
vi.mock("@/lib/server-tasks", () => ({ invokeServerTask: mocks.invoke }));
vi.mock("sonner", () => ({ toast: { error: mocks.errorToast, success: mocks.successToast } }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("handles a rejected retry without an unhandled promise and re-enables the action", async () => {
  const eventId = "e7b092f3-5bf7-4929-85dc-66f1b3518e42";
  const refereeId = "a0000005-0000-0000-0000-000000000005";
  mocks.invoke.mockResolvedValueOnce({ data: {
    success: true, eventId,
    summary: { total: 1, sent: 0, pending: 0, failed: 1, skipped: 0, needsAttention: 1 },
    items: [{ id: "completion:test", notificationType: "completion", assignmentId: null,
      refereeId, refereeName: "Test Referee", whatsappNumber: null, status: "failed" }],
  }, error: null }).mockResolvedValueOnce({ data: null, error: { message: "Invalid refereeId" } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><EventWhatsAppStatusTab eventId={eventId} eventName="Test Event" enabled /></QueryClientProvider>);
  const retryButton = await screen.findByRole("button", { name: "Kirim Ulang" });
  fireEvent.click(retryButton);
  await waitFor(() => expect(mocks.errorToast).toHaveBeenCalledOnce());
  expect(mocks.invoke).toHaveBeenLastCalledWith("event-whatsapp-status", { body: {
    eventId, action: "retry", notificationType: "completion", refereeId,
  } });
  await waitFor(() => expect(retryButton).toBeEnabled());
  expect(mocks.successToast).not.toHaveBeenCalled();
  client.clear();
});