"use client";

import { useEffect, useMemo, useState } from "react";
import type { Entry } from "@/lib/types";

export function DiaryInbox({ entries, userId, onOpenDay }: {
  entries: Entry[];
  userId: string;
  onOpenDay: (date: string, authorId: string) => void;
}) {
  const key = `bcdiary-inbox:${userId}`;
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Array.isArray(saved) && saved.every((id) => typeof id === "string")) return new Set<string>(saved);
    } catch {
      // Use the current diary as the baseline when storage is unavailable.
    }
    return new Set(entries.filter((entry) => !entry.is_draft && entry.author_id !== userId).map((entry) => entry.id));
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify([...readIds]));
    } catch {
      // Keep the read state in memory for this session.
    }
  }, [key, readIds]);

  function markRead(ids: string[]) {
    setReadIds((current) => new Set([...current, ...ids]));
  }

  const unread = useMemo(() => entries.filter((entry) =>
    !entry.is_draft && entry.author_id !== userId && !readIds.has(entry.id),
  ), [entries, userId, readIds]);

  return (
    <div className="diary-inbox">
      <button type="button" className="btn btn-soft diary-inbox-toggle"
        aria-label={`Diary updates, ${unread.length} unread`} aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23">
          <path fill="currentColor" d="M5 3.5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-4.4 3.3A1 1 0 0 1 3 20V5.5a2 2 0 0 1 2-2Z" />
          <path d="M7.5 8.5h9m-9 4h6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        {unread.length > 0 && <span className="diary-inbox-count">{unread.length}</span>}
      </button>
      {open && (
        <section className="diary-inbox-panel" aria-label="Diary updates">
          {unread.length ? (
            <>
              <ul>
                {unread.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" onClick={() => {
                      markRead([entry.id]);
                      setOpen(false);
                      onOpenDay(entry.memory_date, entry.author_id);
                    }}>
                      <strong>{entry.title}</strong>
                      <time dateTime={entry.memory_date}>{entry.memory_date}</time>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="diary-inbox-read" onClick={() => markRead(unread.map((entry) => entry.id))}>Mark all as read</button>
            </>
          ) : <p>No unread updates</p>}
        </section>
      )}
    </div>
  );
}
