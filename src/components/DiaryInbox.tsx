"use client";

import { useEffect, useState } from "react";
import type { Entry } from "@/lib/types";

export function DiaryInbox({ entries, userId, ready, onOpenDay }: {
  entries: Entry[];
  userId: string;
  ready: boolean;
  onOpenDay: (date: string, authorId: string) => void;
}) {
  const key = `bcdiary-inbox:${userId}`;
  const [readIds, setReadIds] = useState<string[] | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!ready || readIds !== null) return;
    const baseline = entries.filter((entry) => !entry.is_draft && entry.author_id !== userId).map((entry) => entry.id);
    let initial = baseline;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Array.isArray(saved) && saved.every((id) => typeof id === "string")) initial = saved;
      else localStorage.setItem(key, JSON.stringify(baseline));
    } catch {
      // The inbox still works for this session if browser storage is unavailable.
    }
    setReadIds(initial);
  }, [entries, key, readIds, ready, userId]);

  function markRead(ids: string[]) {
    const next = [...new Set([...(readIds ?? []), ...ids])];
    setReadIds(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Keep the read state in memory for this session.
    }
  }

  const unread = readIds === null ? [] : entries.filter((entry) =>
    !entry.is_draft && entry.author_id !== userId && !readIds.includes(entry.id),
  );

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
