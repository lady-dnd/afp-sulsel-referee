const avatarExtensions: Record<string, string> = {
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function getAvatarExtension(mimeType: string): string | null {
  return avatarExtensions[mimeType.toLowerCase()] ?? null;
}