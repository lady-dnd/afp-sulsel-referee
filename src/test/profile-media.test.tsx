import { createElement, type PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAvatarExtension } from "@/lib/profileImage";
import { uploadProfileImage, useUpdateBankAccount } from "@/hooks/useProfile";

const mocks = vi.hoisted(() => ({
  supabaseFrom: vi.fn(),
  storageFrom: vi.fn(),
  storageUpload: vi.fn(),
  storageGetPublicUrl: vi.fn(),
  profileUpdate: vi.fn(),
  profileEq: vi.fn(),
  profileSelect: vi.fn(),
  profileSingle: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: mocks.supabaseFrom,
    storage: { from: mocks.storageFrom },
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/lib/server-tasks", () => ({ invokeServerTask: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.supabaseFrom.mockReturnValue({ update: mocks.profileUpdate });
  mocks.profileUpdate.mockReturnValue({ eq: mocks.profileEq });
  mocks.profileEq.mockReturnValue({ select: mocks.profileSelect });
  mocks.profileSelect.mockReturnValue({ single: mocks.profileSingle });
  mocks.storageFrom.mockReturnValue({
    upload: mocks.storageUpload,
    getPublicUrl: mocks.storageGetPublicUrl,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return function Wrapper({ children }: PropsWithChildren) {
    return createElement(QueryClientProvider, { client }, children);
  };
}

describe("profile media and bank account updates", () => {
  it("maps only avatar formats served by the public avatar route", () => {
    expect(getAvatarExtension("image/jpeg")).toBe("jpg");
    expect(getAvatarExtension("image/png")).toBe("png");
    expect(getAvatarExtension("image/webp")).toBe("webp");
    expect(getAvatarExtension("image/gif")).toBe("gif");
    expect(getAvatarExtension("image/heic")).toBeNull();
    expect(getAvatarExtension("image/svg+xml")).toBeNull();
  });

  it("uploads avatars with a route-compatible extension and without upsert", async () => {
    mocks.storageUpload.mockResolvedValue({ error: null });
    vi.spyOn(Date, "now").mockReturnValue(123);

    const url = await uploadProfileImage(
      "user-1",
      new File(["image"], "portrait.jpeg", { type: "image/jpeg" }),
      "avatars",
      "profile",
    );

    expect(url).toBe("/api/public/avatars/user-1/profile-123.jpg");
    expect(mocks.storageUpload).toHaveBeenCalledWith(
      "user-1/profile-123.jpg",
      expect.any(File),
      { upsert: false },
    );
  });

  it("rejects unsupported avatar formats before uploading", async () => {
    await expect(uploadProfileImage(
      "user-1",
      new File(["image"], "portrait.heic", { type: "image/heic" }),
      "avatars",
      "profile",
    )).rejects.toThrow("Format foto profil");
    expect(mocks.storageFrom).not.toHaveBeenCalled();
  });

  it("requires a returned profile row before reporting a bank update as successful", async () => {
    const noUpdatedRow = { message: "No rows found" };
    mocks.profileSingle.mockResolvedValue({ data: null, error: noUpdatedRow });
    const { result } = renderHook(() => useUpdateBankAccount(), { wrapper: createWrapper() });

    await expect(result.current.mutateAsync({
      bank_name: "BCA",
      bank_account_number: "1234567890",
      bank_account_holder: "Nama Wasit",
    })).rejects.toEqual(noUpdatedRow);

    expect(mocks.profileSelect).toHaveBeenCalledWith("id");
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalled();
  });

  it("reports success when the bank update returns the user's profile row", async () => {
    mocks.profileSingle.mockResolvedValue({ data: { id: "user-1" }, error: null });
    const { result } = renderHook(() => useUpdateBankAccount(), { wrapper: createWrapper() });

    await result.current.mutateAsync({
      bank_name: "BCA",
      bank_account_number: "1234567890",
      bank_account_holder: "Nama Wasit",
    });

    expect(mocks.profileSelect).toHaveBeenCalledWith("id");
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Informasi rekening berhasil diperbarui");
  });
});