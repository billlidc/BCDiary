"use client";

import { memo, useState } from "react";
import type { Entry } from "@/lib/types";
import type { summarizeDiary } from "@/lib/diaryStatistics";

type StatsAuthor = { id: string; name: string };

const authorColors = ["#e8dc72", "#a28bb8", "#d69aa9", "#93b4cd"];
const sharedColor = "#5e9fa3";
const weekdayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthShort = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

function monthDate(month: string) {
  return new Date(`${month}-01T00:00:00Z`);
}

function formatDay(date: string) {
  return dateLabel.format(new Date(`${date}T00:00:00Z`));
}

function number(value: number) {
  return value.toLocaleString();
}

function plural(value: number, singular: string, pluralForm = `${singular}s`) {
  return `${number(value)} ${value === 1 ? singular : pluralForm}`;
}

export const DiaryStatistics = memo(function DiaryStatistics({ stats, authors, onOpenMemory }: {
  stats: ReturnType<typeof summarizeDiary>;
  authors: StatsAuthor[];
  onOpenMemory: (entry: Entry) => void;
}) {
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const year = selectedYear !== null && stats.years.includes(selectedYear)
    ? selectedYear
    : stats.years[0] ?? new Date().getFullYear();
  const authorList = [...authors, ...Array.from(stats.authorNames, ([id, name]) => ({ id, name })).filter((author) => !authors.some(({ id }) => id === author.id))]
    .map((author, index) => ({ ...author, color: authorColors[index % authorColors.length] }));
  const months = Array.from({ length: 12 }, (_, index) => {
    const key = `${String(year).padStart(4, "0")}-${String(index + 1).padStart(2, "0")}`;
    const data = stats.monthly.get(key);
    return { key, date: monthDate(key), total: data?.total ?? 0, counts: authorList.map((author) => data?.byAuthor.get(author.id) ?? 0) };
  });
  const monthIndex = selectedMonth ?? Math.max(0, months.findLastIndex((month) => month.total > 0));
  const activeMonth = months[monthIndex];
  const yearTotal = months.reduce((total, month) => total + month.total, 0);
  const monthMax = Math.max(1, ...months.map((month) => month.total));
  const weekdayMax = Math.max(1, ...stats.weekdays);
  const daySegments = [
    ...authorList.map((author) => ({ id: author.id, label: `${author.name} only`, count: stats.soloDays.get(author.id) ?? 0, color: author.color })),
    { id: "shared", label: "Together", count: stats.sharedDays, color: sharedColor },
  ];
  let ringPosition = 0;
  const ringStops = daySegments.filter(({ count }) => count > 0).map(({ count, color }) => {
    const start = ringPosition;
    ringPosition += count / stats.writtenDays * 100;
    return `${color} ${start}% ${ringPosition}%`;
  });
  const ringBackground = ringStops.length ? `conic-gradient(${ringStops.join(", ")})` : "#ede5dc";
  const togetherPercentage = stats.writtenDays ? Math.round(stats.sharedDays / stats.writtenDays * 100) : 0;

  return (
    <section className="diary-statistics" aria-labelledby="diary-statistics-title">
      <header className="diary-statistics-header">
        <div>
          <h2 id="diary-statistics-title">Our diary in numbers</h2>
          <p>Every published memory in our diary.</p>
        </div>
        <span className="diary-statistics-period">All time</span>
      </header>
      <dl className="diary-stats-totals">
        {[
          { label: "Memories", value: stats.memories },
          { label: "Written days", value: stats.writtenDays },
          { label: "Characters", value: stats.characters },
          { label: "Photos", value: stats.photos },
        ].map(({ label, value }) => (
          <div className="diary-stats-total" key={label}>
            <dt>{label}</dt>
            <dd>{number(value)}</dd>
          </div>
        ))}
      </dl>
      {stats.memories > 0 ? (
        <>
          <div className="diary-stats-charts">
            <article className="diary-stats-card diary-stats-monthly">
              <div className="diary-stats-card-header">
                <div>
                  <h3>Monthly memories</h3>
                  <p>{plural(yearTotal, "memory", "memories")} in {year}</p>
                </div>
                <label className="diary-stats-year">
                  <span className="sr-only">Writing year</span>
                  <select value={year} onChange={(event) => { setSelectedYear(Number(event.target.value)); setSelectedMonth(null); }}>
                    {stats.years.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
              </div>
              <div className="diary-stats-legend">
                {authorList.map((author) => <span key={author.id}><i style={{ backgroundColor: author.color }} />{author.name}</span>)}
              </div>
              <div className="diary-stats-month-grid" role="group" aria-label="Select a month">
                {months.map((month, index) => (
                  <button type="button" className="diary-stats-month" key={month.key} aria-pressed={monthIndex === index} aria-label={`${monthLong.format(month.date)}: ${plural(month.total, "memory", "memories")}. ${authorList.map((author, authorIndex) => `${author.name}: ${number(month.counts[authorIndex])}`).join(", ")}`} onClick={() => setSelectedMonth(index)}>
                    <span className="diary-stats-month-total" aria-hidden="true">{number(month.total)}</span>
                    <span className="diary-stats-bar-track" aria-hidden="true">
                      <span className="diary-stats-bar" style={{ height: `${month.total / monthMax * 100}%` }}>
                        {month.counts.map((count, authorIndex) => count > 0 && <span key={authorList[authorIndex].id} style={{ height: `${count / month.total * 100}%`, backgroundColor: authorList[authorIndex].color }} />)}
                      </span>
                    </span>
                    <span className="diary-stats-month-label">{monthShort.format(month.date)}</span>
                  </button>
                ))}
              </div>
              <div className="diary-stats-month-detail" aria-live="polite">
                <strong>{monthLong.format(activeMonth.date)}</strong>
                <span>{plural(activeMonth.total, "memory", "memories")}</span>
                {authorList.map((author, index) => <span key={author.id}><i style={{ background: author.color }} />{author.name} <b>{number(activeMonth.counts[index])}</b></span>)}
              </div>
            </article>
            <article className="diary-stats-card diary-stats-contribution">
              <h3>Our contributions</h3>
              <p>Each writer’s share of the diary, across all years.</p>
              <div className="diary-stats-share-grid">
                {([
                  { key: "memories", label: "Memories", total: stats.memories },
                  { key: "characters", label: "Characters", total: stats.characters },
                ] as const).map(({ key, label, total }) => (
                  <div className="diary-stats-share" key={key}>
                    <h4>{label}</h4>
                    <div className="diary-stats-share-bar" aria-hidden="true">
                      {authorList.map((author) => <span key={author.id} style={{ width: `${total ? (stats.authorTotals.get(author.id)?.[key] ?? 0) / total * 100 : 0}%`, background: author.color }} />)}
                    </div>
                    <dl>
                      {authorList.map((author) => {
                        const count = stats.authorTotals.get(author.id)?.[key] ?? 0;
                        return <div key={author.id}><dt><i style={{ background: author.color }} />{author.name}</dt><dd>{number(count)} <span>({total ? Math.round(count / total * 100) : 0}%)</span></dd></div>;
                      })}
                    </dl>
                  </div>
                ))}
              </div>
            </article>
            <article className="diary-stats-card">
              <h3>Written together</h3>
              <p>Both of us wrote on {number(stats.sharedDays)} of {plural(stats.writtenDays, "day")} ({togetherPercentage}%).</p>
              <div className="diary-stats-ring-layout">
                <div className="diary-stats-ring" style={{ background: ringBackground }} aria-hidden="true">
                  <div className="diary-stats-ring-center"><strong>{togetherPercentage}%</strong><span>together</span></div>
                </div>
                <dl className="diary-stats-ring-legend">
                  {daySegments.map(({ id, label, color, count }) => <div key={id}><dt><i style={{ background: color }} />{label}</dt><dd>{number(count)} <span>{count === 1 ? "day" : "days"}</span></dd></div>)}
                </dl>
              </div>
            </article>
            <article className="diary-stats-card">
              <h3>Our weekly rhythm</h3>
              <p>Each date counts once, even when we both wrote.</p>
              <div className="diary-stats-weekdays">
                {stats.weekdays.map((count, index) => (
                  <div className="diary-stats-weekday" key={weekdayNames[index]}>
                    <span>{weekdayNames[index]}</span>
                    <span className="diary-stats-weekday-track" aria-hidden="true"><span data-peak={count > 0 && count === weekdayMax} style={{ width: `${count / weekdayMax * 100}%` }} /></span>
                    <strong>{number(count)}</strong>
                  </div>
                ))}
              </div>
            </article>
          </div>
          <div className="diary-stats-insights">
            <article>
              <h3>Longest streak</h3>
              <strong>{plural(stats.longestStreak.days, "day")}</strong>
              <p>{formatDay(stats.longestStreak.start)}{stats.longestStreak.end !== stats.longestStreak.start ? ` – ${formatDay(stats.longestStreak.end)}` : ""}</p>
            </article>
            {stats.busiestMonth && (
              <article>
                <h3>Busiest month</h3>
                <strong>{monthLong.format(monthDate(stats.busiestMonth[0]))}</strong>
                <p>{plural(stats.busiestMonth[1].total, "memory", "memories")} written</p>
              </article>
            )}
            {stats.longestMemory && (
              <article className="diary-stats-longest-memory">
                <h3>Longest memory</h3>
                <button type="button" onClick={() => onOpenMemory(stats.longestMemory!.entry)}>{stats.longestMemory.entry.title} <span aria-hidden="true">↗</span></button>
                <p>{plural(stats.longestMemory.characters, "character")} · {formatDay(stats.longestMemory.entry.memory_date)}</p>
              </article>
            )}
          </div>
        </>
      ) : <p className="diary-stats-empty">Your first published memory will bring these charts to life.</p>}
    </section>
  );
});
