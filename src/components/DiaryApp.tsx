"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { diaryDisplayName, displayNameFromEmail, isAllowedEmail } from "@/lib/auth";
import { diaryPhotos, removeUnusedPhotos, uploadDiaryPhotos } from "@/lib/diaryPhotos";
import { supabase } from "@/lib/supabaseClient";
import type { Entry, Profile } from "@/lib/types";
import { EntryInteractions } from "./EntryInteractions";
import { DiaryPhotoGallery, DiaryPhotoPicker, DiaryQuickPhotoPicker } from "./DiaryPhotos";
import { DiaryInbox } from "./DiaryInbox";
import { DiaryProfileEditor } from "./DiaryProfileEditor";
import { DiaryStatistics } from "./DiaryStatistics";
import { summarizeDiary } from "@/lib/diaryStatistics";
import { LoginScreen } from "./LoginScreen";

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

function DiaryBookLoading({ isToday }: { isToday: boolean }) {
  return (
    <div className="diary-book diary-book-loading" data-today={isToday || undefined} role="status">
      <div className="diary-toolbar" aria-hidden="true">
        <div className="diary-loading-bar diary-loading-toolbar-block" />
        <div className="diary-loading-bar diary-loading-toolbar-block" />
      </div>
      <div className="diary-spread-heading">
        <p>Loading memories…</p>
      </div>
      <div className="diary-page-navigation" aria-hidden="true">
        <div className="diary-loading-bar diary-loading-nav-block" />
        <div className="diary-loading-bar diary-loading-nav-block" />
      </div>
      <div className="diary-mobile-tabs" aria-hidden="true">
        <div className="diary-loading-bar" />
        <div className="diary-loading-bar" />
      </div>
      <div className="diary-spread" aria-hidden="true">
        {[0, 1].map((page) => (
          <div className={`diary-page${page === 0 ? " is-mobile-active" : ""}`} key={page}>
            <div className="diary-page-author">
              <div className="diary-author-avatar diary-loading-bar" />
            </div>
            <div className="diary-loading-lines">
              <div className="diary-loading-bar diary-loading-title" />
              <div className="diary-loading-bar" />
              <div className="diary-loading-bar" />
              <div className="diary-loading-bar" />
              <div className="diary-loading-bar" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const activityMonthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });
const activityDayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });

function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateOnlyAsLocal(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0);
}

const chineseDigits = "〇一二三四五六七八九";
const chineseWeekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "long" });

function formatChineseDayNumber(value: number): string {
  if (value < 10) return chineseDigits[value];
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return `${tens === 1 ? "" : chineseDigits[tens]}十${ones ? chineseDigits[ones] : ""}`;
}

function formatChineseDate(value: string): string {
  const [year, month, day] = value.split("-");
  const yearText = Array.from(year, (digit) => chineseDigits[Number(digit)]).join("");
  return `${yearText}年${formatChineseDayNumber(Number(month))}月${formatChineseDayNumber(Number(day))}日`;
}

function formatPrettyDate(value: string, includeWeekday = false): string {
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

function hasBeenEdited(entry: Entry): boolean {
  if (!entry.updated_at) return false;
  return (
    new Date(entry.updated_at).getTime() -
      new Date(entry.created_at).getTime() >
    1000
  );
}

function highlightSearchMatches(text: string, pattern: RegExp | null) {
  if (!pattern) return text;
  const parts = text.split(pattern);
  if (parts.length === 1) return text;

  return parts.map((part, index) => index % 2 === 0
    ? part
    : <mark className="diary-search-match" key={index}>{part}</mark>);
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function autoResizeTextarea(textarea: HTMLTextAreaElement): void {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function initialsFromName(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (words.length === 0) return "?";
  return words.map((word) => word[0]?.toUpperCase() ?? "").join("");
}

function DiaryAuthorAvatar({ name, url }: { name: string; url?: string | null }) {
  return (
    <span className="diary-author-avatar" aria-hidden="true">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" />
      ) : initialsFromName(name)}
    </span>
  );
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getSubmitAction(event: FormEvent<HTMLFormElement>): "publish" | "draft" {
  const native = event.nativeEvent as Event & {
    submitter?: HTMLButtonElement;
  };
  return native.submitter?.value === "draft" ? "draft" : "publish";
}

function authorDisplayName(
  authorId: string,
  currentUserId: string | null,
  currentUserName: string,
  profilesById: Record<string, Profile>,
  entries: Entry[],
): string {
  if (authorId === currentUserId) return currentUserName;
  return diaryDisplayName(
    profilesById[authorId]?.nickname ||
    entries.find((entry) => entry.author_id === authorId)?.author_name ||
    "Your partner"
  );
}

export function DiaryApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, Profile>>({});
  const [showProfile, setShowProfile] = useState(false);
  const [showAddMemory, setShowAddMemory] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [memoryDate, setMemoryDate] = useState(toLocalDateInputValue(new Date()));
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [savingEntry, setSavingEntry] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [draftActionLoading, setDraftActionLoading] = useState<string | null>(null);
  const [addPhotoFiles, setAddPhotoFiles] = useState<File[]>([]);
  const [editPhotoFiles, setEditPhotoFiles] = useState<File[]>([]);
  const [retainedPhotoPaths, setRetainedPhotoPaths] = useState<string[]>([]);
  const [addSaveError, setAddSaveError] = useState<string | null>(null);
  const [editSaveError, setEditSaveError] = useState<string | null>(null);
  const [draftActionError, setDraftActionError] = useState<string | null>(null);
  const originalPhotoEdit = useRef<{ paths: string[]; updatedAt?: string }>({ paths: [] });
  const [error, setError] = useState<string | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editMemoryDate, setEditMemoryDate] = useState("");
  const [bookOpen, setBookOpen] = useState(false);
  const [selectedBookDate, setSelectedBookDate] = useState("");
  const [shareFeedback, setShareFeedback] = useState<{ date: string; message: string } | null>(null);
  const isTodayPage = selectedBookDate === toLocalDateInputValue(new Date());
  const [showBlankDays, setShowBlankDays] = useState(true);
  const [mobileBookAuthor, setMobileBookAuthor] = useState<string | null>(null);
  const [memorableDates, setMemorableDates] = useState(loadMemorableDates);
  const [showMemorableDates, setShowMemorableDates] = useState(false);
  const [newMemorableDate, setNewMemorableDate] = useState("");
  const [memorableDatesError, setMemorableDatesError] = useState("");
  const [selectedActivityYear, setActivityYear] = useState(() => new Date().getFullYear());
  const [searchQuery, setSearchQuery] = useState("");
  const [authorFilter, setAuthorFilter] = useState<"all" | "me" | string>("all");
  const [exporting, setExporting] = useState<boolean>(false);
  const addMemoryTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editMemoryTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const addMemorySectionRef = useRef<HTMLElement | null>(null);
  const bookHeadingRef = useRef<HTMLDivElement | null>(null);
  const writeMemoryButtonRef = useRef<HTMLButtonElement | null>(null);

  const userEmail = session?.user?.email ?? null;
  const userId = session?.user?.id ?? null;
  const blockedUser = session && !isAllowedEmail(userEmail);

  const currentProfile = userId ? profilesById[userId] : undefined;
  const welcomeName = diaryDisplayName(currentProfile?.nickname || displayNameFromEmail(userEmail));
  const welcomeAvatar = currentProfile?.avatar_url || null;

  const getEntryDisplayName = useCallback(
    (entry: Entry): string =>
      diaryDisplayName(profilesById[entry.author_id]?.nickname || entry.author_name),
    [profilesById],
  );

  function openAddMemory(date = toLocalDateInputValue(new Date())) {
    if (!userId || showAddMemory) return;
    setAddSaveError(null);
    let draft: { title: string; content: string; date: string } | null = null;
    try {
      const saved = JSON.parse(localStorage.getItem(`bcdiary-unfinished:${userId}`) ?? "null");
      if (typeof saved?.title === "string" && typeof saved?.content === "string" && typeof saved?.date === "string") {
        draft = saved;
      }
    } catch {
      setAddSaveError("Could not read the unfinished memory from this browser.");
    }
    setTitle(draft?.title ?? "");
    setContent(draft?.content ?? "");
    setMemoryDate(draft?.date || date);
    setShowAddMemory(true);
  }

  function saveUnfinishedMemory(nextTitle: string, nextContent: string, date: string) {
    if (!userId) return;
    const key = `bcdiary-unfinished:${userId}`;
    try {
      if (nextTitle || nextContent) {
        localStorage.setItem(key, JSON.stringify({ title: nextTitle, content: nextContent, date }));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      setAddSaveError("Could not save your unfinished memory on this device.");
    }
  }

  const loadEntries = useCallback(async (quiet = false) => {
    if (!quiet) {
      setLoadingEntries(true);
      setError(null);
    }
    const allEntries: Entry[] = [];
    const pageSize = 500;
    let total: number | null = null;
    while (total === null || allEntries.length < total) {
      const offset = allEntries.length;
      const { data, count, error: fetchError } = await supabase
        .from("entries")
        .select("*", offset === 0 ? { count: "exact" } : undefined)
        .order("memory_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (fetchError) {
        if (quiet) return;
        setError(fetchError.message);
        setLoadingEntries(false);
        return;
      }
      const page = (data as Entry[]) ?? [];
      if (count !== null) total = count;
      allEntries.push(...page);
      if (!page.length || (total === null && page.length < pageSize)) break;
    }

    setEntries(Array.from(new Map(allEntries.map((entry) => [entry.id, entry])).values()));
    if (!quiet) setLoadingEntries(false);
  }, []);

  const loadProfiles = useCallback(async () => {
    const { data, error: profilesError } = await supabase
      .from("profiles")
      .select("*");
    if (profilesError) {
      setError(profilesError.message);
      return;
    }

    const profiles = await Promise.all(((data as Profile[]) ?? []).map(async (profile) => {
      if (!profile.avatar_path) return profile;
      const { data: photo } = await diaryPhotos.createSignedUrl(profile.avatar_path, 3600);
      return { ...profile, avatar_url: photo?.signedUrl ?? null };
    }));
    const nextMap = Object.fromEntries(profiles.map((profile) => [profile.user_id, profile]));
    setProfilesById(nextMap);
  }, []);

  async function addMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.user?.id || savingEntry) return;
    const action = getSubmitAction(event);
    if (!title.trim() || !content.trim()) return;

    let uploaded: string[] = [];
    try {
      setSavingEntry(true);
      setAddSaveError(null);
      uploaded = await uploadDiaryPhotos(addPhotoFiles, session.user.id);

      const { error: insertError } = await supabase.from("entries").insert({
        title: title.trim(),
        content: content.trim(),
        is_draft: action === "draft",
        memory_date: memoryDate,
        author_id: session.user.id,
        author_name: welcomeName,
        ...(uploaded.length ? { photo_paths: uploaded } : {}),
      });

      if (insertError) throw new Error(insertError.message);
      uploaded = [];
      saveUnfinishedMemory("", "", memoryDate);

      setTitle("");
      setContent("");
      setAddPhotoFiles([]);
      setMemoryDate(toLocalDateInputValue(new Date()));
      setShowAddMemory(false);
      await loadEntries();
    } catch (err) {
      await removeUnusedPhotos(uploaded);
      const message =
        err instanceof Error ? err.message : "Unable to save memory.";
      setAddSaveError(message);
    } finally {
      setSavingEntry(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setEntries([]);
    setProfilesById({});
    setShowProfile(false);
    setShowAddMemory(false);
    setAddPhotoFiles([]);
    setAddSaveError(null);
    cancelEdit();
  }

  async function appendEntryPhotos(entry: Entry, files: File[]) {
    const authorId = session?.user.id;
    if (!authorId || entry.author_id !== authorId) throw new Error("Only the author can add photos.");

    const originalPaths = entry.photo_paths ?? [];
    let uploaded: string[] = [];
    try {
      uploaded = await uploadDiaryPhotos(files, authorId);
      const { data: updated, error: updateError } = await supabase
        .from("entries")
        .update({ photo_paths: [...originalPaths, ...uploaded] })
        .eq("id", entry.id)
        .eq("author_id", authorId)
        .eq("photo_paths", `{${originalPaths.join(",")}}`)
        .select("photo_paths, updated_at")
        .maybeSingle();
      if (updateError) throw new Error(updateError.message);
      if (!updated) {
        await loadEntries(true);
        throw new Error("The memory changed while photos were uploading. Choose the photos again.");
      }
      setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, ...updated } : item));
    } catch (err) {
      await removeUnusedPhotos(uploaded);
      throw err;
    }
  }

  function startEdit(entry: Entry) {
    if (savingEdit) return;
    setEditingEntryId(entry.id);
    setEditTitle(entry.title);
    setEditContent(entry.content);
    setEditMemoryDate(entry.memory_date);
    const paths = entry.photo_paths ?? [];
    originalPhotoEdit.current = { paths, updatedAt: entry.updated_at };
    setRetainedPhotoPaths(paths);
    setEditPhotoFiles([]);
    setEditSaveError(null);
    setError(null);
  }

  function cancelEdit() {
    setEditingEntryId(null);
    setEditTitle("");
    setEditContent("");
    setEditMemoryDate("");
    setEditPhotoFiles([]);
    setRetainedPhotoPaths([]);
    setEditSaveError(null);
    originalPhotoEdit.current = { paths: [] };
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>, entryId: string) {
    event.preventDefault();
    if (!session?.user?.id || savingEdit) return;
    const action = getSubmitAction(event);
    if (!editTitle.trim() || !editContent.trim() || !editMemoryDate) return;

    let uploaded: string[] = [];
    try {
      setSavingEdit(true);
      setEditSaveError(null);
      const original = originalPhotoEdit.current;
      const removed = original.paths.filter((path) => !retainedPhotoPaths.includes(path));
      uploaded = await uploadDiaryPhotos(editPhotoFiles, session.user.id);
      const photosChanged = Boolean(removed.length || uploaded.length);

      let update = supabase
        .from("entries")
        .update({
          title: editTitle.trim(),
          content: editContent.trim(),
          is_draft: action === "draft",
          memory_date: editMemoryDate,
          ...(photosChanged ? { photo_paths: [...retainedPhotoPaths, ...uploaded] } : {}),
        })
        .eq("id", entryId)
        .eq("author_id", session.user.id);

      if (photosChanged && original.updatedAt) update = update.eq("updated_at", original.updatedAt);
      const { data: updatedEntries, error: updateError } = await update.select("id");
      if (updateError) throw new Error(updateError.message);
      if (!updatedEntries?.length) {
        await loadEntries();
        throw new Error("This memory changed while you were editing. Reopen it before saving again.");
      }
      uploaded = [];
      await removeUnusedPhotos(removed);

      cancelEdit();
      await loadEntries();
    } catch (err) {
      await removeUnusedPhotos(uploaded);
      const message =
        err instanceof Error ? err.message : "Unable to update memory.";
      setEditSaveError(message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function publishDraft(entryId: string) {
    if (!session?.user?.id || savingEdit) return;
    try {
      setSavingEdit(true);
      setDraftActionLoading(`publish:${entryId}`);
      setDraftActionError(null);
      setError(null);
      const { error: publishError } = await supabase
        .from("entries")
        .update({ is_draft: false })
        .eq("id", entryId)
        .eq("author_id", session.user.id);
      if (publishError) throw publishError;
      await loadEntries();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to publish draft.";
      setDraftActionError(message);
    } finally {
      setDraftActionLoading(null);
      setSavingEdit(false);
    }
  }

  async function publishAllDrafts() {
    if (!session?.user?.id || savingEdit || editingEntryId || !filteredDrafts.length) return;
    const count = filteredDrafts.length;
    if (!window.confirm(`Publish all ${count} shown ${count === 1 ? "draft" : "drafts"}? They will be visible to both diary authors.`)) return;

    try {
      setSavingEdit(true);
      setDraftActionLoading("publish-all");
      setDraftActionError(null);
      const { data: publishedEntries, error: publishError } = await supabase
        .from("entries")
        .update({ is_draft: false })
        .in("id", filteredDrafts.map((entry) => entry.id))
        .eq("author_id", session.user.id)
        .eq("is_draft", true)
        .select("id");
      if (publishError) throw publishError;

      await loadEntries();
      if ((publishedEntries?.length ?? 0) !== count) {
        setDraftActionError(`Published ${publishedEntries?.length ?? 0} of ${count} shown drafts. Refresh the list and check the remaining drafts.`);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to publish all drafts.";
      setDraftActionError(message);
    } finally {
      setDraftActionLoading(null);
      setSavingEdit(false);
    }
  }

  async function deleteEntry(entry: Entry) {
    if (!userId || entry.author_id !== userId || savingEdit) return;
    const isDraft = Boolean(entry.is_draft);
    const kind = isDraft ? "draft" : "entry";
    if (!window.confirm(`Permanently delete “${entry.title}” from ${formatPrettyDate(entry.memory_date)}?${isDraft ? "" : " Its comments will also be deleted."} This cannot be undone.`)) return;

    try {
      setSavingEdit(true);
      setDraftActionLoading(`delete:${entry.id}`);
      if (isDraft) setDraftActionError(null);
      else setError(null);
      const { data: deletedEntries, error: deleteError } = await supabase
        .from("entries")
        .delete()
        .eq("id", entry.id)
        .eq("author_id", userId)
        .eq("is_draft", isDraft)
        .select("id");
      if (deleteError) throw new Error(deleteError.message);
      if (!deletedEntries?.length) throw new Error(`This ${kind} is no longer available. Refresh and try again.`);

      await removeUnusedPhotos(entry.photo_paths ?? []);
      await loadEntries();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : `Unable to delete ${kind}.`;
      if (isDraft) setDraftActionError(message);
      else setError(message);
    } finally {
      setDraftActionLoading(null);
      setSavingEdit(false);
    }
  }

  function renderEditForm(entry: Entry) {
    return (
      <form className="space-y-3" onSubmit={(event) => saveEdit(event, entry.id)}>
        <label className="block text-sm">Title<input className="input diary-content-text mt-1" value={editTitle} onChange={(event) => setEditTitle(event.target.value)} required /></label>
        <label className="block text-sm">Memory<textarea ref={editMemoryTextareaRef} className="input diary-content-text mt-1 resize-y" rows={4} value={editContent} onChange={(event) => setEditContent(event.target.value)} required /></label>
        <label className="block text-sm">Date<input className="input mt-1" type="date" value={editMemoryDate} onChange={(event) => setEditMemoryDate(event.target.value)} required /></label>
        <DiaryPhotoPicker
          savedPaths={retainedPhotoPaths}
          files={editPhotoFiles}
          onFilesChange={setEditPhotoFiles}
          onRemoveSaved={(path) => setRetainedPhotoPaths((paths) => paths.filter((item) => item !== path))}
          disabled={savingEdit}
        />
        {editSaveError ? <p className="text-sm text-rose-700" role="alert">{editSaveError}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" type="submit" value="publish" disabled={savingEdit}>{savingEdit ? "Saving..." : entry.is_draft ? "Publish" : "Save changes"}</button>
          <button className="btn btn-soft" type="submit" value="draft" disabled={savingEdit}>Save draft</button>
          <button className="btn btn-soft" type="button" onClick={cancelEdit} disabled={savingEdit}>Cancel</button>
        </div>
      </form>
    );
  }

  useEffect(() => {
    const sharedDate = new URLSearchParams(window.location.search).get("date");
    if (sharedDate && /^\d{4}-\d{2}-\d{2}$/.test(sharedDate)
      && toLocalDateInputValue(parseDateOnlyAsLocal(sharedDate)) === sharedDate) {
      setSelectedBookDate(sharedDate);
      setBookOpen(true);
    }

    supabase.auth.getSession().then(({ data }) => {
      const nextSession = data.session;
      setSession(nextSession);

      if (nextSession && isAllowedEmail(nextSession.user.email)) {
        loadProfiles();
        loadEntries();
      } else {
        setLoadingEntries(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);

      if (nextSession && isAllowedEmail(nextSession.user.email)) {
        loadProfiles();
        loadEntries();
      } else {
        setEntries([]);
        setProfilesById({});
      }
    });

    return () => subscription.unsubscribe();
  }, [loadEntries, loadProfiles]);

  useEffect(() => {
    if (!userId || blockedUser) return;
    function refreshUpdates() {
      if (document.visibilityState === "visible") void loadEntries(true);
    }
    const timer = window.setInterval(refreshUpdates, 30_000);
    window.addEventListener("focus", refreshUpdates);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshUpdates);
    };
  }, [blockedUser, loadEntries, userId]);

  useEffect(() => {
    if (addMemoryTextareaRef.current) {
      autoResizeTextarea(addMemoryTextareaRef.current);
    }
  }, [content, showAddMemory]);

  useEffect(() => {
    if (!showAddMemory) return;
    const frame = window.requestAnimationFrame(() => {
      const section = addMemorySectionRef.current;
      if (!section) return;
      const top = section.getBoundingClientRect().top + window.scrollY - 16;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [showAddMemory]);

  useEffect(() => {
    if (editMemoryTextareaRef.current) {
      autoResizeTextarea(editMemoryTextareaRef.current);
    }
  }, [editContent, editingEntryId]);

  const authorOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const entry of entries) {
      if (!byId.has(entry.author_id)) {
        byId.set(entry.author_id, getEntryDisplayName(entry));
      }
    }
    return Array.from(byId.entries()).map(([id, name]) => ({ id, name }));
  }, [entries, getEntryDisplayName]);

  const searchKeyword = searchQuery.trim();
  const searchPattern = useMemo(() => {
    if (!searchKeyword) return null;
    const literal = searchKeyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(${literal})`, "iu");
  }, [searchKeyword]);

  const matchesSearch = useCallback((entry: Entry) => (
    !searchPattern || searchPattern.test(entry.title) ||
    searchPattern.test(entry.content) || searchPattern.test(getEntryDisplayName(entry))
  ), [searchPattern, getEntryDisplayName]);

  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (entry.is_draft) return false;
      const matchesAuthor =
        authorFilter === "all"
          ? true
          : authorFilter === "me"
            ? entry.author_id === userId
            : entry.author_id === authorFilter;
      return matchesAuthor && matchesSearch(entry);
    });
  }, [entries, authorFilter, userId, matchesSearch]);

  const statistics = useMemo(() => summarizeDiary(entries), [entries]);
  const characterCount = useMemo(
    () => filteredEntries.reduce((total, entry) => total + (statistics.characterCounts.get(entry.id) ?? 0), 0),
    [filteredEntries, statistics],
  );

  const filteredDrafts = useMemo(() => {
    if (authorFilter !== "all" && authorFilter !== "me") return [];
    return entries.filter((entry) => entry.is_draft && entry.author_id === userId && matchesSearch(entry));
  }, [entries, authorFilter, userId, matchesSearch]);

  const bookDates = useMemo(() => {
    const dates = Array.from(new Set(filteredEntries.map((entry) => entry.memory_date))).sort();
    return dates;
  }, [filteredEntries]);

  useEffect(() => {
    if (!bookDates.length) {
      if (!showBlankDays) setSelectedBookDate("");
      return;
    }
    if (!selectedBookDate || (!showBlankDays && !bookDates.includes(selectedBookDate))) {
      setSelectedBookDate(bookDates[bookDates.length - 1]);
    }
  }, [bookDates, selectedBookDate, showBlankDays]);

  const selectedDateEntries = useMemo(
    () => filteredEntries.filter((entry) => entry.memory_date === selectedBookDate),
    [filteredEntries, selectedBookDate],
  );

  const selectedDateByAuthor = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const entry of selectedDateEntries) {
      const authorEntries = map.get(entry.author_id) ?? [];
      authorEntries.push(entry);
      map.set(entry.author_id, authorEntries);
    }
    return map;
  }, [selectedDateEntries]);

  const bookAuthors = useMemo(() => {
    const ids = Array.from(new Set([
      ...(userId ? [userId] : []),
      ...Object.keys(profilesById),
      ...entries.filter((entry) => !entry.is_draft).map((entry) => entry.author_id),
    ]));
    while (ids.length < 2) ids.push(`partner-page-${ids.length}`);
    return ids.slice(0, 2);
  }, [entries, profilesById, userId]);

  const activeBookAuthor = mobileBookAuthor && bookAuthors.includes(mobileBookAuthor)
    ? mobileBookAuthor
    : bookAuthors[0];

  // The phone tabs start with the signed-in author. The spread and heatmap start with Bill.
  const authorsInSpreadOrder = userEmail?.toLowerCase().startsWith("cathy326717@")
    ? [...bookAuthors].reverse()
    : bookAuthors;
  const [, cathyId] = authorsInSpreadOrder;
  const { authorsByDate, activityYears } = useMemo(() => {
    const authorsByDate = new Map<string, Set<string>>();
    const years = new Set([new Date().getFullYear(), ...Array.from(memorableDates, (date) => Number(date.slice(0, 4)))]);
    for (const entry of entries) {
      if (entry.is_draft) continue;
      const authors = authorsByDate.get(entry.memory_date) ?? new Set<string>();
      authors.add(entry.author_id);
      authorsByDate.set(entry.memory_date, authors);
      years.add(Number(entry.memory_date.slice(0, 4)));
    }
    return { authorsByDate, activityYears: [...years].sort((a, b) => b - a) };
  }, [entries, memorableDates]);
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

  function openActivityDate(date: string, hasOwnMemory: boolean, fromKeyboard: boolean) {
    setSearchQuery("");
    setAuthorFilter("all");
    if (!authorsByDate.has(date)) setShowBlankDays(true);
    setSelectedBookDate(date);
    setMobileBookAuthor(userId);
    setBookOpen(true);
    window.requestAnimationFrame(() => {
      const writeButton = hasOwnMemory ? null : writeMemoryButtonRef.current;
      const target = writeButton ?? bookHeadingRef.current;
      target?.scrollIntoView({ block: writeButton ? "center" : "start" });
      if (!writeButton || fromKeyboard) target?.focus({ preventScroll: true });
    });
  }

  function openRandomMemory() {
    const dates = [...authorsByDate.keys()].filter((date) => date !== selectedBookDate && date <= toLocalDateInputValue(new Date()));
    if (!dates.length) return;
    const date = dates[Math.floor(Math.random() * dates.length)];
    openActivityDate(date, true, false);
    const authors = authorsByDate.get(date);
    if (userId && !authors?.has(userId)) setMobileBookAuthor(authors?.values().next().value ?? null);
  }

  async function shareDay() {
    if (!selectedBookDate) return;
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("date", selectedBookDate);
    try {
      await navigator.clipboard.writeText(url.href);
      setShareFeedback({ date: selectedBookDate, message: "Day link copied" });
    } catch {
      window.prompt("Copy this diary day link:", url.href);
    }
  }

  function chooseBookDate(date: string) {
    if (date && !bookDates.includes(date)) setShowBlankDays(true);
    setSelectedBookDate(date);
  }

  function shiftBookDate(direction: -1 | 1, fromBottom = false) {
    if (!selectedBookDate) return;
    function turnTo(date: string) {
      setSelectedBookDate(date);
      if (fromBottom) {
        window.requestAnimationFrame(() => {
          bookHeadingRef.current?.scrollIntoView({ block: "start" });
          bookHeadingRef.current?.focus({ preventScroll: true });
        });
      }
    }

    if (showBlankDays) {
      const next = parseDateOnlyAsLocal(selectedBookDate);
      next.setDate(next.getDate() + direction);
      turnTo(toLocalDateInputValue(next));
      return;
    }
    const index = bookDates.indexOf(selectedBookDate);
    if (direction > 0 && index === bookDates.length - 1 && bookDates.length > 0) {
      const today = toLocalDateInputValue(new Date());
      setSelectedBookDate(today);
      openAddMemory(today);
      return;
    }
    if (index < 0) {
      const neighbor = direction > 0
        ? bookDates.find((date) => date > selectedBookDate)
        : [...bookDates].reverse().find((date) => date < selectedBookDate);
      if (neighbor) turnTo(neighbor);
      else if (direction > 0) {
        const today = toLocalDateInputValue(new Date());
        setSelectedBookDate(today);
        openAddMemory(today);
      }
      return;
    }
    const nextIndex = index + direction;
    if (nextIndex >= 0 && nextIndex < bookDates.length) turnTo(bookDates[nextIndex]);
  }

  function renderPageNavigation(fromBottom = false) {
    const opensNewEntry = !showBlankDays && bookDates.length > 0 && bookDates.indexOf(selectedBookDate) === bookDates.length - 1;
    return (
      <nav className="diary-page-navigation" aria-label={fromBottom ? "Browse diary dates from the bottom" : "Browse diary dates"}>
        <button type="button" className="diary-page-turn" onClick={() => shiftBookDate(-1, fromBottom)} disabled={!selectedBookDate || (!showBlankDays && !bookDates.some((date) => date < selectedBookDate))}>
          <span className="diary-page-turn-arrow" aria-hidden="true">‹</span> Previous
        </button>
        {!fromBottom ? <button type="button" className="diary-share-day" onClick={shareDay} disabled={!selectedBookDate} aria-label="Copy link to this diary day">Copy link</button> : null}
        <button type="button" className="diary-page-turn diary-page-turn-next" onClick={() => shiftBookDate(1, fromBottom)} disabled={!selectedBookDate || (!showBlankDays && bookDates.length === 0)}>
          {opensNewEntry ? "New entry" : "Next"} <span className="diary-page-turn-arrow" aria-hidden="true">›</span>
        </button>
      </nav>
    );
  }

  function buildExportBaseFilename(): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    return `memory-export-${stamp}`;
  }

  function exportAsMarkdown() {
    try {
      setExporting(true);
      const lines: string[] = [];
      lines.push("# Shared Diary Export");
      lines.push("");
      lines.push(`Exported at: ${new Date().toLocaleString()}`);
      lines.push(`Entries: ${filteredEntries.length}`);
      lines.push("");
      if (searchKeyword) lines.push(`Search filter: ${searchKeyword}`);
      if (authorFilter !== "all") {
        const authorName =
          authorFilter === "me"
            ? "Me"
            : authorOptions.find((option) => option.id === authorFilter)?.name ??
              "Selected author";
        lines.push(`Author filter: ${authorName}`);
      }
      if (searchKeyword || authorFilter !== "all") lines.push("");

      for (const entry of filteredEntries) {
        lines.push(`## ${entry.title}`);
        lines.push(
          `Date: ${formatPrettyDate(entry.memory_date)} | Author: ${getEntryDisplayName(entry)}`,
        );
        if (hasBeenEdited(entry) && entry.updated_at) {
          lines.push(`Edited: ${formatDateTime(entry.updated_at)}`);
        }
        lines.push("");
        lines.push(entry.content);
        lines.push("");
      }

      downloadTextFile(
        `${buildExportBaseFilename()}.md`,
        lines.join("\n"),
        "text/markdown;charset=utf-8",
      );
    } finally {
      setExporting(false);
    }
  }

  if (!session) {
    return (
      <main className="pixel-bg min-h-screen flex items-center justify-center p-6">
        <LoginScreen onSuccess={loadEntries} />
      </main>
    );
  }

  if (blockedUser) {
    return (
      <main className="pixel-bg min-h-screen flex items-center justify-center p-6">
        <div className="card max-w-lg w-full p-8 text-center">
          <h1 className="text-xl font-semibold text-zinc-800">
            Access restricted
          </h1>
          <p className="mt-2 text-zinc-600 text-sm">
            This diary is private for the two invited accounts.
          </p>
          <button className="btn btn-primary mt-5" onClick={signOut}>
            Sign out
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="pixel-bg min-h-screen p-5 md:p-10">
      <section className="max-w-4xl lg:max-w-6xl mx-auto diary-layout">
        <header className="card diary-topbar diary-topbar-with-inbox p-3 md:p-4">
          <button type="button" className="btn btn-soft diary-profile-toggle" aria-label="Edit profile" aria-expanded={showProfile} onClick={() => {
            if (userId && (currentProfile || !loadingEntries)) setShowProfile(true);
          }}>
            <span className="avatar-box diary-topbar-avatar">
              {welcomeAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={welcomeAvatar}
                  alt={`${welcomeName} avatar`}
                />
              ) : (
                <span>{initialsFromName(welcomeName)}</span>
              )}
            </span>
            <span className="diary-profile-name">{welcomeName}<small>Edit profile</small></span>
          </button>
          <div className="diary-profile-actions">
            <button type="button" className="btn btn-soft diary-surprise-button" onClick={openRandomMemory}
              disabled={![...authorsByDate.keys()].some((date) => date !== selectedBookDate && date <= toLocalDateInputValue(new Date()))}>
              Random memory
            </button>
          {userId && <DiaryInbox key={userId} userId={userId} entries={entries} ready={!loadingEntries && !error} onOpenDay={(date, authorId) => {
            openActivityDate(date, true, false);
            setMobileBookAuthor(authorId);
          }} />}
          </div>
        </header>
        {showProfile && userId && (
          <DiaryProfileEditor key={userId} userId={userId} name={welcomeName} avatar={welcomeAvatar} profile={currentProfile}
            onSave={(profile) => {
              setProfilesById((current) => ({ ...current, [profile.user_id]: profile }));
              setShowProfile(false);
            }}
            onClose={() => setShowProfile(false)}
            onSignOut={signOut}
            canSignOut={!savingEntry && !savingEdit}
          />
        )}

        <section className="diary-book-section mt-4 space-y-4">
          {error ? <p className="text-sm text-rose-600">{error}</p> : null}
          {!bookOpen ? (
            <button type="button" className="diary-cover" onClick={() => {
              setSelectedBookDate(toLocalDateInputValue(new Date()));
              setBookOpen(true);
            }} aria-label="Open the diary">
              <span className="diary-cover-title" lang="zh-CN">姐姐和小狗的日记</span>
              <span className="diary-cover-illustration" aria-hidden="true" />
              <span className="diary-cover-note" lang="zh-CN">始于 <time dateTime="2024-10-09">2024/10/09</time></span>
              <span className="diary-cover-open">Open the diary <span aria-hidden="true">→</span></span>
            </button>
          ) : loadingEntries ? (
            <DiaryBookLoading isToday={isTodayPage} />
          ) : (
            <div className="diary-book" data-today={isTodayPage || undefined}>
              <div className="diary-toolbar">
                <div className="diary-date-controls" role="group" aria-label="Diary navigation">
                  <button className="btn btn-soft" type="button" onClick={() => setBookOpen(false)}>‹ Cover</button>
                    <input className="input diary-control" type="date" value={selectedBookDate} aria-label="Choose diary date" onChange={(event) => chooseBookDate(event.target.value)} />
                    <button className="btn btn-soft diary-today-button" type="button" aria-current={isTodayPage ? "date" : undefined} onClick={() => chooseBookDate(toLocalDateInputValue(new Date()))}>
                    Today
                    </button>
                </div>
                <div className="diary-toolbar-filters" role="group" aria-label="Search and filters">
                  <input className="input diary-control diary-search" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search entries" aria-label="Search memories by title, text, or author name" />
                  <div className="diary-filter-controls">
                    <select className="input diary-control diary-author-filter" value={authorFilter} onChange={(event) => setAuthorFilter(event.target.value)} aria-label="Filter by author">
                      <option value="all">Both authors</option>
                      <option value="me">My entries</option>
                      {authorOptions.filter((option) => option.id !== userId).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                    </select>
                    <label className="diary-blank-toggle"><input type="checkbox" checked={!showBlankDays} onChange={(event) => setShowBlankDays(!event.target.checked)} /> Written days only</label>
                  </div>
                </div>
              </div>
              <div id="diary-reading" ref={bookHeadingRef} tabIndex={-1} className="diary-spread-heading">
                <div className="diary-date-label" lang={selectedBookDate ? "zh-CN" : undefined}>
                  <h3>{selectedBookDate ? formatChineseDate(selectedBookDate) : "Choose a date"}</h3>
                  {selectedBookDate && (
                    <p className="diary-weekday">{chineseWeekdayFormat.format(parseDateOnlyAsLocal(selectedBookDate))}</p>
                  )}
                </div>
              </div>
              {renderPageNavigation()}
              <p className="text-center text-xs text-zinc-600" role="status">
                {shareFeedback?.date === selectedBookDate ? shareFeedback.message : ""}
              </p>
              <div className="diary-mobile-tabs" role="tablist" aria-label="Diary pages">
                {bookAuthors.map((authorId) => {
                  const authorName = authorDisplayName(authorId, userId, welcomeName, profilesById, entries);
                  const isActive = activeBookAuthor === authorId;
                  return (
                    <button key={authorId} type="button" role="tab" aria-selected={isActive} className={isActive ? "diary-mobile-tab active" : "diary-mobile-tab"} onClick={() => setMobileBookAuthor(authorId)}>
                      <DiaryAuthorAvatar name={authorName} url={profilesById[authorId]?.avatar_url} />
                      <span>{authorName}</span>
                    </button>
                  );
                })}
              </div>
              {searchKeyword ? <p className="px-5 pb-3 text-xs text-zinc-500">{filteredEntries.length} matching {filteredEntries.length === 1 ? "memory" : "memories"} across {bookDates.length} {bookDates.length === 1 ? "date" : "dates"}</p> : null}
              <div className="diary-spread">
                {authorsInSpreadOrder.map((authorId) => {
                  const authorName = authorDisplayName(authorId, userId, welcomeName, profilesById, entries);
                  const authorEntries = selectedDateByAuthor.get(authorId) ?? [];
                  return <article className={`diary-page${activeBookAuthor === authorId ? " is-mobile-active" : ""}`} key={authorId}>
                    <div className="diary-page-author">
                      <DiaryAuthorAvatar name={authorName} url={profilesById[authorId]?.avatar_url} />
                      <span className="diary-author-name">{authorName}</span>
                    </div>
                    {authorEntries.length ? authorEntries.map((entry) => <div className="diary-memory" id={`diary-memory-${entry.id}`} tabIndex={-1} key={entry.id}>
                      {editingEntryId === entry.id ? renderEditForm(entry) : <>
                        <div
                          className="diary-entry-actions diary-reading-actions mb-3"
                          tabIndex={entry.author_id !== userId ? 0 : undefined}
                          aria-describedby={entry.author_id !== userId ? `entry-permission-${entry.id}` : undefined}
                        >
                          <DiaryQuickPhotoPicker count={entry.photo_paths?.length ?? 0} disabled={savingEdit || entry.author_id !== userId} onAdd={(files) => appendEntryPhotos(entry, files)} />
                          <button className="btn btn-soft" type="button" onClick={() => startEdit(entry)} disabled={savingEdit || entry.author_id !== userId} aria-label={`Edit ${entry.title}`}>
                            Edit
                          </button>
                          <button className="btn btn-soft text-rose-700" type="button" onClick={() => deleteEntry(entry)} disabled={savingEdit || entry.author_id !== userId} aria-label={`Delete entry ${entry.title}`}>
                            {draftActionLoading === `delete:${entry.id}` ? "Deleting..." : "Delete entry"}
                          </button>
                          {entry.author_id !== userId ? (
                            <span id={`entry-permission-${entry.id}`} role="tooltip" className="diary-entry-permission">
                              Only {authorName} can edit this entry, add photos, or delete it.
                            </span>
                          ) : null}
                        </div>
                        {userId ? (
                          <EntryInteractions
                            entry={entry}
                            userId={userId}
                            displayName={welcomeName}
                            searchPattern={searchPattern}
                          >
                            {entry.updated_at && hasBeenEdited(entry) ? (
                              <time className="diary-timestamp diary-memory-edited" dateTime={entry.updated_at}>Edited {formatDateTime(entry.updated_at)}</time>
                            ) : null}
                            {entry.photo_paths?.length ? <DiaryPhotoGallery paths={entry.photo_paths} /> : null}
                          </EntryInteractions>
                        ) : null}
                      </>}
                    </div>) : (
                      <div className="diary-empty">
                        <span className="diary-empty-flower">✿</span>
                        <p>{!selectedBookDate
                          ? "Choose a date to open this page."
                          : authorId === userId
                            ? "You haven’t written a memory for this day yet."
                            : `${authorName} hasn’t written a memory for this day yet.`}</p>
                        {selectedBookDate && authorId === userId ? (
                          <button id="diary-write-memory" ref={writeMemoryButtonRef} className="btn btn-primary" type="button" onClick={() => openAddMemory(selectedBookDate)}>
                            Write a memory
                          </button>
                        ) : null}
                      </div>
                    )}
                    {authorEntries.length > 0 && authorEntries.every((entry) => entry.author_id === userId) ? <button className="btn btn-primary mt-3" type="button" onClick={() => openAddMemory(selectedBookDate)}>+ Add another memory</button> : null}
                  </article>;
                })}
              </div>
              {renderPageNavigation(true)}
              <div className="diary-book-footer">
                <span>
                  {bookDates.length} {bookDates.length === 1 ? "written day" : "written days"},{" "}
                  {filteredEntries.length} {filteredEntries.length === 1 ? "memory" : "memories"},{" "}
                  {characterCount.toLocaleString()} {characterCount === 1 ? "character" : "characters"}
                </span>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={exportAsMarkdown}
                  disabled={loadingEntries || filteredEntries.length === 0 || exporting}
                >
                  {exporting ? "Exporting..." : "Export Markdown"}
                </button>
              </div>
            </div>
          )}
          {!loadingEntries && (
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
                        const who = authors?.size === 2 ? "both" : authors?.has(authorsInSpreadOrder[0]) ? "first" : authors?.has(cathyId) ? "second" : "none";
                        const hasOwnMemory = Boolean(userId && authors?.has(userId));
                        const names = authors ? [...authors].map((id) => authorDisplayName(id, userId, welcomeName, profilesById, entries)).join(" and ") : "No memories";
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
                {authorsInSpreadOrder.map((id, index) => <span key={id}><i data-authors={index === 0 ? "first" : "second"} /> {authorDisplayName(id, userId, welcomeName, profilesById, entries)}</span>)}
                <span><i data-authors="both" /> Both</span>
                <span><ActivityHeart /> Memorable day</span>
              </div>
            </section>
          )}
        </section>

        {showAddMemory ? (
          <section ref={addMemorySectionRef} className="diary-add-panel card p-5 md:p-6 mt-5">
            <h2 className="text-lg font-medium text-zinc-800">
              Add a new memory
            </h2>
            <form className="mt-4 space-y-4" onSubmit={addMemory}>
              <label className="block text-sm text-zinc-700">
                Date
                <input
                  type="date"
                  className="input mt-1"
                  value={memoryDate}
                  onChange={(event) => {
                    setMemoryDate(event.target.value);
                    saveUnfinishedMemory(title, content, event.target.value);
                  }}
                  required
                />
              </label>
              <label className="block text-sm text-zinc-700">
                Title
                <input
                  className="input diary-content-text mt-1"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    saveUnfinishedMemory(event.target.value, content, memoryDate);
                  }}
                  placeholder="A sweet little headline"
                  required
                />
              </label>
              <label className="block text-sm text-zinc-700">
                Memory
                <textarea
                  ref={addMemoryTextareaRef}
                  className="input diary-content-text diary-add-memory-textarea mt-1 resize-none overflow-hidden"
                  rows={4}
                  value={content}
                  onChange={(event) => {
                    setContent(event.target.value);
                    saveUnfinishedMemory(title, event.target.value, memoryDate);
                  }}
                  onInput={(event) => autoResizeTextarea(event.currentTarget)}
                  placeholder="What happened today?"
                  required
                />
              </label>
              <DiaryPhotoPicker files={addPhotoFiles} onFilesChange={setAddPhotoFiles} disabled={savingEntry} />
              <p className="text-xs text-zinc-600">Unfinished text is saved on this device. Save draft to access it from another device.</p>
              {addSaveError ? <p className="text-sm text-rose-700" role="alert">{addSaveError}</p> : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  value="publish"
                  className="btn btn-primary"
                  disabled={savingEntry}
                >
                  {savingEntry ? "Saving..." : "Publish"}
                </button>
                <button
                  type="submit"
                  value="draft"
                  className="btn btn-soft"
                  disabled={savingEntry}
                >
                  {savingEntry ? "Saving..." : "Save draft"}
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => setShowAddMemory(false)}
                  disabled={savingEntry}
                >
                  Close
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {authorFilter === "all" || authorFilter === "me" ? (
          <section className="diary-drafts-panel card p-5 md:p-6 mt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-medium text-zinc-800">My drafts</h2>
                <p className="text-[10px] text-zinc-500">
                  Private to your account until published
                </p>
              </div>
              {filteredDrafts.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={publishAllDrafts}
                  disabled={savingEdit || Boolean(editingEntryId)}
                >
                  {draftActionLoading === "publish-all" ? "Publishing..." : `Publish all shown (${filteredDrafts.length})`}
                </button>
              ) : null}
            </div>
            {draftActionError ? <p className="mt-3 text-sm text-rose-700" role="alert">{draftActionError}</p> : null}
            {filteredDrafts.length ? (
              <ul className="mt-4 space-y-3">
                {filteredDrafts.map((entry) => (
                  <li key={entry.id} className="border border-zinc-200 rounded-lg p-3">
                    <p className="text-xs uppercase tracking-wide text-amber-600">
                      Draft saved {formatDateTime(entry.updated_at ?? entry.created_at)}
                    </p>
                    {editingEntryId === entry.id ? renderEditForm(entry) : (
                      <>
                        <h3 className="mt-1 text-base font-medium text-zinc-800">
                          {highlightSearchMatches(entry.title, searchPattern)}
                        </h3>
                        <p className="diary-content-text text-zinc-600 mt-2 line-clamp-3 whitespace-pre-wrap">
                          {highlightSearchMatches(entry.content, searchPattern)}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" className="btn btn-soft" onClick={() => startEdit(entry)} disabled={savingEdit}>
                            Edit draft
                          </button>
                          <button type="button" className="btn btn-primary" onClick={() => publishDraft(entry.id)} disabled={savingEdit}>
                            {draftActionLoading === `publish:${entry.id}` ? "Publishing..." : "Publish now"}
                          </button>
                          <button type="button" className="btn btn-soft text-rose-700" onClick={() => deleteEntry(entry)} disabled={savingEdit}>
                            {draftActionLoading === `delete:${entry.id}` ? "Deleting..." : "Delete draft"}
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-zinc-500">
                {searchKeyword ? "No drafts match your search." : "No drafts yet. Save an entry as a draft to keep it private until you’re ready to publish."}
              </p>
            )}
          </section>
        ) : null}

        {!loadingEntries && (entries.length > 0 || !error) && (
          <DiaryStatistics stats={statistics} authors={authorsInSpreadOrder.map((id) => ({ id, name: authorDisplayName(id, userId, welcomeName, profilesById, entries) }))} onOpenMemory={(entry) => {
            openActivityDate(entry.memory_date, true, true);
            setMobileBookAuthor(entry.author_id);
            window.requestAnimationFrame(() => {
              const target = document.getElementById(`diary-memory-${entry.id}`);
              target?.scrollIntoView({ block: "start" });
              target?.focus({ preventScroll: true });
            });
          }} />
        )}
      </section>
    </main>
  );
}
