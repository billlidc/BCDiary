export function getAllowedEmails(): string[] {
  const value = process.env.NEXT_PUBLIC_ALLOWED_EMAILS ?? "";
  return value
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedEmail(email?: string | null): boolean {
  if (!email) return false;
  return getAllowedEmails().includes(email.toLowerCase());
}

export function diaryDisplayName(name: string): string {
  switch (name.trim().toLowerCase()) {
    case "bill":
    case "billlidc0427":
    case "billlidc0427@gmail.com":
      return "林冬初";
    case "cathy":
    case "cathy326717":
    case "cathy326717@gmail.com":
      return "吃一碗";
    default:
      return name;
  }
}

export function displayNameFromEmail(email?: string | null): string {
  if (!email) return "Memory Keeper";
  return diaryDisplayName(email.split("@")[0].replace(/[._-]/g, " "));
}
