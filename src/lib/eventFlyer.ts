import { supabase } from "@/integrations/supabase/client";

export const EVENT_FLYER_MAX_SIZE = 10 * 1024 * 1024;

const flyerExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function validateEventFlyer(file: File): string | null {
  if (!flyerExtensions[file.type]) return "Flyer harus berformat JPG, PNG, atau WebP.";
  if (file.size > EVENT_FLYER_MAX_SIZE) return "Ukuran flyer maksimal 10 MB.";
  return null;
}

export async function uploadEventFlyer(eventId: string, file: File): Promise<string> {
  const validationError = validateEventFlyer(file);
  if (validationError) throw new Error(validationError);

  const path = `${eventId}/flyer-${crypto.randomUUID()}.${flyerExtensions[file.type]}`;
  const { error } = await supabase.storage.from("event-flyers").upload(path, file, {
    cacheControl: "300",
    contentType: file.type,
  });
  if (error) throw new Error("Flyer gagal diunggah.");
  return path;
}

export async function removeEventFlyer(path: string): Promise<void> {
  const { error } = await supabase.storage.from("event-flyers").remove([path]);
  if (error) throw new Error("Flyer lama gagal dihapus dari penyimpanan.");
}