"use client";

import { memo, useMemo, useState } from "react";
import { formatPrettyDate, parseDateOnlyAsLocal, toLocalDateInputValue } from "@/lib/diaryDates";

const defaultMemorableDates = [
  "2024-10-09",
  "2025-02-20",
  "2026-02-14",
  "2026-05-17",
];
const memorableDatesKey = "bcdiary-memorable-dates";

function loadMemorableDates(): string[] {
  if (typeof window === "undefined") return defaultMemorableDates;
  try {
    const dates: unknown = JSON.parse(localStorage.getItem(memorableDatesKey) ?? "null");
    if (Array.isArray(dates) && dates.every((date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date))) {
      return Array.from(new Set(dates)).sort();
    }
  } catch {
    return defaultMemorableDates;
  }
  return defaultMemorableDates;
}

function ActivityHeart() {
  return (
    <span className="diary-activity-heart" aria-hidden="true">
      <svg viewBox="0 0 16 16">
        <path d="M8 14.5 2 8.4C-2 4.4 4 .1 8 4.3 12 .1 18 4.4 14 8.4Z" />
      </svg>
    </span>
  );
}

const activityMonthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });
const activityDayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });

export const DiaryActivity = memo(function DiaryActivity({ authorsByDate, authorList, userId, openActivityDate }: {
  authorsByDate: Map<string, Set<string>>;
  authorList: { id: string; name: string }[];
  userId: string;
  openActivityDate: (date: string, hasOwnMemory: boolean, fromKeyboard: boolean) => void;
}) {
  const [memorableDates, setMemorableDates] = useState(loadMemorableDates);
  const [showMemorableDates, setShowMemorableDates] = useState(false);
  const [newMemorableDate, setNewMemorableDate] = useState("");
  const [memorableDatesError, setMemorableDatesError] = useState("");
  const [selectedActivityYear, setActivityYear] = useState(() => new Date().getFullYear());
  const namesById = new Map(authorList.map(({ id, name }) => [id, name]));
  const activityYears = useMemo(() => {
    const years = new Set([new Date().getFullYear()]);
    for (const date of authorsByDate.keys()) years.add(Number(date.slice(0, 4)));
    for (const date of memorableDates) years.add(Number(date.slice(0, 4)));
    return [...years].sort((a, b) => b - a);
  }, [authorsByDate, memorableDates]);
  const activityYear = activityYears.includes(selectedActivityYear) ? selectedActivityYear : activityYears[0];
  const activityYearIndex = activityYears.indexOf(activityYear);
  const olderActivityYear = activityYears[activityYearIndex + 1];
  const newerActivityYear = activityYears[activityYearIndex - 1];

  const activityWeeks = useMemo(() => {
    const day = new Date(activityYear, 0, 1, 12);
    day.setDate(day.getDate() - day.getDay());
    const weeks: (string | null)[][] = [];
    while (day.getFullYear() <= activityYear) {
      const week = [];
      for (let weekday = 0; weekday < 7; weekday += 1) {
        week.push(day.getFullYear() === activityYear ? toLocalDateInputValue(day) : null);
        day.setDate(day.getDate() + 1);
      }
      weeks.push(week);
    }
    return weeks;
  }, [activityYear]);

  function saveMemorableDates(dates: string[]) {
    try {
      localStorage.setItem(memorableDatesKey, JSON.stringify(dates));
      setMemorableDates(dates);
      setMemorableDatesError("");
      return true;
    } catch {
      setMemorableDatesError("This browser could not save your special dates.");
      return false;
    }
  }

  return (
    <section className="diary-activity" aria-labelledby="diary-activity-title">
      <div className="diary-activity-header">
        <h3 id="diary-activity-title">Writing activity</h3>
        <div className="diary-activity-year-controls" role="group" aria-label="Choose activity year">
          <button
            type="button"
            className="btn btn-soft diary-activity-year-button"
            aria-label={olderActivityYear ? `Show ${olderActivityYear} activity` : "No older activity"}
            title={olderActivityYear ? `Older year: ${olderActivityYear}` : "No older activity"}
            onClick={() => olderActivityYear && setActivityYear(olderActivityYear)}
            disabled={!olderActivityYear}
          >
            ‹
          </button>
          <strong className="diary-activity-year" aria-live="polite">{activityYear}</strong>
          <button
            type="button"
            className="btn btn-soft diary-activity-year-button"
            aria-label={newerActivityYear ? `Show ${newerActivityYear} activity` : "No newer activity"}
            title={newerActivityYear ? `Newer year: ${newerActivityYear}` : "No newer activity"}
            onClick={() => newerActivityYear && setActivityYear(newerActivityYear)}
            disabled={!newerActivityYear}
          >
            ›
          </button>
          <button type="button" className="btn btn-soft diary-activity-year-button" aria-label="Configure special dates" title="Configure special dates" aria-expanded={showMemorableDates} aria-controls={showMemorableDates ? "diary-special-dates" : undefined} onClick={() => setShowMemorableDates((open) => !open)}>
            <ActivityHeart />
          </button>
        </div>
      </div>
      {showMemorableDates && (
        <div id="diary-special-dates" className="diary-special-dates">
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!newMemorableDate || memorableDates.includes(newMemorableDate)) return;
            if (saveMemorableDates([...memorableDates, newMemorableDate].sort())) {
              setActivityYear(Number(newMemorableDate.slice(0, 4)));
              setNewMemorableDate("");
            }
          }}>
            <input className="input diary-control" type="date" min="0001-01-01" max="9999-12-31" aria-label="Special date" value={newMemorableDate} onChange={(event) => setNewMemorableDate(event.target.value)} required />
            <button type="submit" className="btn btn-soft" disabled={!newMemorableDate || memorableDates.includes(newMemorableDate)}>Add date</button>
          </form>
          <ul>
            {memorableDates.map((date) => (
              <li key={date}>
                <span>{formatPrettyDate(date)}</span>
                <button type="button" className="btn btn-soft" aria-label={`Remove ${formatPrettyDate(date)}`} onClick={() => saveMemorableDates(memorableDates.filter((item) => item !== date))}>Remove</button>
              </li>
            ))}
          </ul>
          {memorableDatesError && <p role="alert">{memorableDatesError}</p>}
        </div>
      )}
      <div className="diary-activity-scroll">
        <div className="diary-activity-grid">
          {activityWeeks.map((week, index) => {
            const firstOfMonth = week.find((date) => date?.endsWith("-01"));
            return <div className="diary-activity-week" key={index}>
              <span className="diary-activity-month">{firstOfMonth && activityMonthFormat.format(parseDateOnlyAsLocal(firstOfMonth))}</span>
              {week.map((date, weekday) => {
                if (!date) return <span key={weekday} />;
                const authors = authorsByDate.get(date);
                const who = authors?.size === 2 ? "both" : authors?.has(authorList[0].id) ? "first" : authors?.has(authorList[1].id) ? "second" : "none";
                const hasOwnMemory = Boolean(userId && authors?.has(userId));
                const names = authors ? [...authors].map((id) => namesById.get(id)).join(" and ") : "No memories";
                const isMemorable = memorableDates.includes(date);
                const label = `${activityDayFormat.format(parseDateOnlyAsLocal(date))}. ${isMemorable ? "Memorable day. " : ""}${names}. ${hasOwnMemory ? "Read memories" : "Open diary page"}`;
                return <a key={date} href={hasOwnMemory ? "#diary-reading" : "#diary-write-memory"} className="diary-activity-day" data-authors={isMemorable ? undefined : who} data-memorable={isMemorable ? "true" : undefined} aria-label={label} title={label} onClick={(event) => {
                  event.preventDefault();
                  openActivityDate(date, hasOwnMemory, event.detail === 0);
                }}>{isMemorable && <ActivityHeart />}</a>;
              })}
            </div>;
          })}
        </div>
      </div>
      <div className="diary-activity-legend">
        <span><i data-authors="none" /> Neither</span>
        {authorList.map(({ id }, index) => <span key={id}><i data-authors={index === 0 ? "first" : "second"} /> {namesById.get(id)}</span>)}
        <span><i data-authors="both" /> Both</span>
        <span><ActivityHeart /> Memorable day</span>
      </div>
    </section>
  );
});
