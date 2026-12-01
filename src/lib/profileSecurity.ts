export function validatePasswordChange(newPassword: string, confirmation: string): string | null {
  if (newPassword.length < 8) return "Kata sandi harus memiliki minimal 8 karakter.";
  if (newPassword !== confirmation) return "Konfirmasi kata sandi tidak cocok.";
  return null;
}
