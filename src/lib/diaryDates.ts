export function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseDateOnlyAsLocal(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0);
}

const chineseDigits = "〇一二三四五六七八九";
export const chineseWeekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "long" });

function formatChineseDayNumber(value: number): string {
  if (value < 10) return chineseDigits[value];
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return `${tens === 1 ? "" : chineseDigits[tens]}十${ones ? chineseDigits[ones] : ""}`;
}

export function formatChineseDate(value: string): string {
  const [year, month, day] = value.split("-");
  const yearText = Array.from(year, (digit) => chineseDigits[Number(digit)]).join("");
  return `${yearText}年${formatChineseDayNumber(Number(month))}月${formatChineseDayNumber(Number(day))}日`;
}

export function formatPrettyDate(value: string, includeWeekday = false): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? parseDateOnlyAsLocal(value)
    : new Date(value);
  return date.toLocaleDateString(undefined, {
    weekday: includeWeekday ? "long" : undefined,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
