import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import type { Entry } from "@/lib/types";
import { useVisibleRefresh } from "./useVisibleRefresh";

type Version = Pick<Entry, "id" | "updated_at">;

async function fetchPages(columns: "*", signal: AbortSignal): Promise<Entry[]>;
async function fetchPages(columns: "id,updated_at", signal: AbortSignal): Promise<Version[]>;
async function fetchPages(columns: "*" | "id,updated_at", signal: AbortSignal) {
  const rows: Version[] = [];
  const pageSize = 500;
  let total: number | null = null;
  do {
    const offset = rows.length;
    const options = offset === 0 ? { count: "exact" as const } : undefined;
    const table = supabase.from("entries");
    const query = columns === "*" ? table.select("*", options) : table.select("id,updated_at", options);
    const { data, count, error } = await query
      .order("memory_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + pageSize - 1)
      .abortSignal(signal);
    if (error) throw new Error(error.message);
    if (count !== null) total = count;
    if (!data.length) break;
    rows.push(...data);
    if (total === null && data.length < pageSize) break;
  } while (total === null || rows.length < total);
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

export function useDiaryEntries(setError: (message: string | null) => void) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const loadEntries = useCallback(async (quiet = false, previous?: Entry[]) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    if (!quiet) {
      setLoadingEntries(true);
      setError(null);
    }
    try {
      // Older databases without the updated_at trigger still need full refreshes.
      if (previous?.length && previous.every((entry) => entry.updated_at)) {
        const versions = await fetchPages("id,updated_at", request.signal);
        if (versions.length === previous.length && versions.every((row, index) =>
          row.id === previous[index].id && row.updated_at === previous[index].updated_at
        )) return;
      }
      const next = await fetchPages("*", request.signal);
      if (!request.signal.aborted) {
        setEntries(next);
        setHasLoaded(true);
      }
    } catch (error) {
      if (!quiet && !request.signal.aborted) {
        setError(error instanceof Error ? error.message : "Unable to load memories.");
      }
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setLoadingEntries(false);
      }
    }
  }, [setError]);

  useEffect(() => {
    void loadEntries();
    return () => pending.current?.abort();
  }, [loadEntries]);

  useVisibleRefresh(() => {
    if (!pending.current) void loadEntries(true, entries);
  });

  function updateEntryPhotos(id: string, changes: Pick<Entry, "photo_paths" | "updated_at">) {
    // A refresh started before this upload may still contain the old photo list.
    pending.current?.abort();
    setEntries((current) => current.map((entry) => entry.id === id ? { ...entry, ...changes } : entry));
  }

  return { entries, updateEntryPhotos, hasLoaded, loadingEntries, loadEntries };
}
