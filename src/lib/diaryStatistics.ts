import type { Entry } from "./types";

const graphemeSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
  : null;

export function countDiaryCharacters(text: string): number {
  let count = 0;
  const characters = graphemeSegmenter ? graphemeSegmenter.segment(text) : text;
  const iterator = characters[Symbol.iterator]();
  while (!iterator.next().done) count += 1;
  return count;
}

export function summarizeDiary(entries: Entry[]) {
  const characterCounts = new Map<string, number>();
  const days = new Map<string, Set<string>>();
  const monthly = new Map<string, { total: number; byAuthor: Map<string, number> }>();
  const authorNames = new Map<string, string>();
  const authorTotals = new Map<string, { memories: number; characters: number }>();
  let memories = 0;
  let characters = 0;
  let photos = 0;
  let longestMemory: { entry: Entry; characters: number } | null = null;

  for (const entry of entries) {
    if (entry.is_draft) continue;
    const length = countDiaryCharacters(entry.content);
    characterCounts.set(entry.id, length);
    memories += 1;
    characters += length;
    photos += entry.photo_paths?.length ?? 0;
    authorNames.set(entry.author_id, entry.author_name);
    const totals = authorTotals.get(entry.author_id) ?? { memories: 0, characters: 0 };
    totals.memories += 1;
    totals.characters += length;
    authorTotals.set(entry.author_id, totals);
    if (!longestMemory || length > longestMemory.characters) longestMemory = { entry, characters: length };

    const authors = days.get(entry.memory_date) ?? new Set<string>();
    authors.add(entry.author_id);
    days.set(entry.memory_date, authors);

    const month = entry.memory_date.slice(0, 7);
    const bucket = monthly.get(month) ?? { total: 0, byAuthor: new Map<string, number>() };
    bucket.total += 1;
    bucket.byAuthor.set(entry.author_id, (bucket.byAuthor.get(entry.author_id) ?? 0) + 1);
    monthly.set(month, bucket);
  }

  const dates = [...days.keys()].sort();
  const weekdays = Array<number>(7).fill(0);
  const soloDays = new Map<string, number>();
  let sharedDays = 0;
  let previousDay = -Infinity;
  let streak = 0;
  let streakStart = "";
  let longestStreak = { days: 0, start: "", end: "" };

  for (const date of dates) {
    const authors = days.get(date)!;
    if (authors.size > 1) sharedDays += 1;
    else {
      for (const author of authors) soloDays.set(author, (soloDays.get(author) ?? 0) + 1);
    }

    // UTC date arithmetic keeps consecutive diary dates independent of time zones and daylight saving.
    const day = new Date(`${date}T00:00:00Z`);
    weekdays[(day.getUTCDay() + 6) % 7] += 1;
    const dayNumber = day.getTime() / 86_400_000;
    if (dayNumber === previousDay + 1) streak += 1;
    else {
      streak = 1;
      streakStart = date;
    }
    if (streak > longestStreak.days) longestStreak = { days: streak, start: streakStart, end: date };
    previousDay = dayNumber;
  }

  const busiestMonth = [...monthly.entries()].sort(([a, first], [b, second]) => second.total - first.total || a.localeCompare(b))[0];

  return {
    authorsByDate: days, memories, characters, characterCounts, photos, writtenDays: dates.length, sharedDays, soloDays,
    weekdays, monthly, authorNames, authorTotals, longestStreak, longestMemory, busiestMonth,
    years: [...new Set(dates.map((date) => Number(date.slice(0, 4))))].sort((a, b) => b - a),
  };
}
