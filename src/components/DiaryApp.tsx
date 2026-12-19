"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
import { DiaryActivity } from "./DiaryActivity";
import { useVisibleRefresh } from "@/hooks/useVisibleRefresh";
import { useDiaryEntries } from "@/hooks/useDiaryEntries";
import { chineseWeekdayFormat, formatChineseDate, formatPrettyDate, parseDateOnlyAsLocal, toLocalDateInputValue } from "@/lib/diaryDates";
import { FocusEditor, type MemoryText } from "./FocusEditor";
import { ReadingControls, type ReadingSettings } from "./ReadingControls";
import { LoginScreen } from "./LoginScreen";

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

function DayLink({ date }: { date: string }) {
  const [copied, setCopied] = useState(false);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyLink() {
    setShowHint(false);
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("date", date);
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
    } catch {
      window.prompt("Copy link to this day", url.href);
    }
  }

  return (
    <span className="diary-day-link" onMouseLeave={() => setShowHint(false)}>
      <button type="button" aria-label="Copy link to this day" onClick={copyLink}
        onMouseEnter={() => setShowHint(true)} onFocus={() => setShowHint(true)}
        onBlur={() => setShowHint(false)} onKeyDown={(event) => {
          if (event.key === "Escape") setShowHint(false);
        }}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
          {copied ? <path d="m3 9 4 4 8-9" /> : (
            <path d="M5 8 2 11v3l2 2h3l3-3M8 5l3-3h3l2 2v3l-3 3M6 12l6-6" />
          )}
        </svg>
      </button>
      {showHint && !copied && <span className="diary-link-hint" aria-hidden="true">Copy day link</span>}
      <span className="sr-only" role="status">{copied ? "Day link copied" : ""}</span>
    </span>
  );
}

function AuthorOnlyActions({ authorName }: { authorName: string }) {
  const hintId = useId();
  const [hint, setHint] = useState("");
  const actions = [
    ["Edit", "edit this entry"],
    ["Add photos", "add photos"],
    ["Delete", "delete this entry"],
  ];

  return (
    <div className="diary-entry-actions" onPointerLeave={() => setHint("")}
      onBlur={() => setHint("")} onKeyDown={(event) => {
        if (event.key === "Escape") setHint("");
      }}>
      {actions.map(([label, action]) => (
        <button key={label} type="button" aria-disabled="true"
          aria-describedby={hintId} onPointerEnter={() => setHint(action)}
          onFocus={() => setHint(action)} onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            setHint(action);
          }}>
          {label}
        </button>
      ))}
      <span id={hintId} role="tooltip" hidden={!hint} className="diary-action-hint">
        Only {authorName} can {hint || "change this entry"}.
      </span>
    </div>
  );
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

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, []);

  if (!session) {
    return (
      <main className="pixel-bg min-h-screen flex items-center justify-center p-6">
        <LoginScreen />
      </main>
    );
  }

  if (!isAllowedEmail(session.user.email)) {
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

  return <SignedInDiary key={session.user.id} session={session} />;
}

async function signOut() {
  await supabase.auth.signOut();
}

function SignedInDiary({ session }: { session: Session }) {
  const [profilesById, setProfilesById] = useState<Record<string, Profile>>({});
  const [reading, setReading] = useState(false);
  const [settings, setSettings] = useState<ReadingSettings>({
    size: 20, spacing: 1.85, warm: true, comments: false, highlights: false,
  });
  const readButton = useRef<HTMLButtonElement>(null);
  const [focusMode, setFocusMode] = useState<"add" | "edit" | null>(null);
  const [saveStatus, setSaveStatus] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const draftsButton = useRef<HTMLButtonElement>(null);
  const [showAddMemory, setShowAddMemory] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [memoryDate, setMemoryDate] = useState(toLocalDateInputValue(new Date()));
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
  const { entries, updateEntryPhotos, hasLoaded, loadingEntries, loadEntries } = useDiaryEntries(setError);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editMemoryDate, setEditMemoryDate] = useState("");
  const [bookOpen, setBookOpen] = useState(false);
  const [selectedBookDate, setSelectedBookDate] = useState("");
  const isTodayPage = selectedBookDate === toLocalDateInputValue(new Date());
  const [showBlankDays, setShowBlankDays] = useState(true);
  const [mobileBookAuthor, setMobileBookAuthor] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [authorFilter, setAuthorFilter] = useState<"all" | "me" | string>("all");
  const [exporting, setExporting] = useState<boolean>(false);
  const addMemoryTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editMemoryTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const addMemorySectionRef = useRef<HTMLElement | null>(null);
  const bookHeadingRef = useRef<HTMLDivElement | null>(null);
  const writeMemoryButtonRef = useRef<HTMLButtonElement | null>(null);

  const userEmail = session.user.email;
  const userId = session.user.id;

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

  function saveLocalText(key: string, value: MemoryText | null) {
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
      setSaveStatus(value ? "Text saved on this device" : "Text autosaves on this device");
    } catch {
      setSaveStatus("Local save failed");
      const message = "Could not update the local copy on this device.";
      if (key.startsWith("bcdiary-edit:")) setEditSaveError(message);
      else setAddSaveError(message);
    }
  }

  function saveUnfinishedMemory(nextTitle: string, nextContent: string, date: string) {
    const draft = nextTitle || nextContent ? { title: nextTitle, content: nextContent, date } : null;
    saveLocalText(`bcdiary-unfinished:${userId}`, draft);
  }

  const editText = { title: editTitle, content: editContent, date: editMemoryDate };

  function changeEdit(value: MemoryText) {
    setEditTitle(value.title);
    setEditContent(value.content);
    setEditMemoryDate(value.date);
    saveLocalText(`bcdiary-edit:${userId}:${editingEntryId}`, value);
  }

  function enterFocus(mode: "add" | "edit") {
    setFocusMode(mode);
    if (mode === "edit") saveLocalText(`bcdiary-edit:${userId}:${editingEntryId}`, editText);
    else saveUnfinishedMemory(title, content, memoryDate);
  }

  function exitReading() {
    setReading(false);
    window.requestAnimationFrame(() => readButton.current?.focus());
  }

  useEffect(() => {
    if (!reading) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      const options = document.querySelector<HTMLDetailsElement>(".reading-controls details[open]");
      if (options) options.open = false;
      else exitReading();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [reading]);

  const profileRequest = useRef(0);
  const loadProfiles = useCallback(async () => {
    const request = ++profileRequest.current;
    const { data, error: profilesError } = await supabase
      .from("profiles")
      .select("*");
    if (request !== profileRequest.current) return;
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
    if (request === profileRequest.current) setProfilesById(nextMap);
  }, []);

  async function addMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingEntry) return;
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

  async function appendEntryPhotos(entry: Entry, files: File[]) {
    const authorId = session.user.id;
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
      updateEntryPhotos(entry.id, updated);
    } catch (err) {
      await removeUnusedPhotos(uploaded);
      throw err;
    }
  }

  function startEdit(entry: Entry) {
    if (!userId || entry.author_id !== userId || savingEdit) return;
    setEditingEntryId(entry.id);
    let value = { title: entry.title, content: entry.content, date: entry.memory_date };
    const key = `bcdiary-edit:${userId}:${entry.id}`;
    setEditSaveError(null);
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (typeof saved?.title === "string" && typeof saved.content === "string" && typeof saved.date === "string"
        && (saved.title !== value.title || saved.content !== value.content || saved.date !== value.date)) {
        if (window.confirm("Restore your unfinished edits from this device? Cancel to use the current diary text.")) value = saved;
        else localStorage.removeItem(key);
      }
    } catch {
      setEditSaveError("Could not read the local copy on this device.");
    }
    setEditTitle(value.title);
    setEditContent(value.content);
    setEditMemoryDate(value.date);
    const paths = entry.photo_paths ?? [];
    originalPhotoEdit.current = { paths, updatedAt: entry.updated_at };
    setRetainedPhotoPaths(paths);
    setEditPhotoFiles([]);
    setError(null);
  }

  function cancelEdit() {
    saveLocalText(`bcdiary-edit:${userId}:${editingEntryId}`, null);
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
    if (savingEdit) return;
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

      if (original.updatedAt) update = update.eq("updated_at", original.updatedAt);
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
    if (savingEdit) return;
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
    if (savingEdit || editingEntryId || !filteredDrafts.length) return;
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

      saveLocalText(`bcdiary-edit:${userId}:${entry.id}`, null);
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
        <button type="button" className="paper-button" disabled={savingEdit} onClick={() => enterFocus("edit")}>Focus</button>
        <label className="block text-sm">Title<input className="input diary-content-text mt-1" value={editTitle} onChange={(event) => changeEdit({ ...editText, title: event.target.value })} required /></label>
        <label className="block text-sm">Memory<textarea ref={editMemoryTextareaRef} className="input diary-content-text mt-1 resize-y" rows={4} value={editContent} onChange={(event) => changeEdit({ ...editText, content: event.target.value })} required /></label>
        <label className="block text-sm">Date<input className="input mt-1" type="date" value={editMemoryDate} onChange={(event) => changeEdit({ ...editText, date: event.target.value })} required /></label>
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
    void loadProfiles();
  }, [loadProfiles]);

  // Refresh private avatar URLs before their one-hour expiry.
  useVisibleRefresh(loadProfiles, 50 * 60_000);

  useEffect(() => {
    if (addMemoryTextareaRef.current) autoResizeTextarea(addMemoryTextareaRef.current);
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
  }, [editContent, editingEntryId, draftsOpen]);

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
  const filterCount = Number(Boolean(searchKeyword)) + Number(authorFilter !== "all") + Number(!showBlankDays);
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

  const myDrafts = useMemo(
    () => entries.filter((entry) => entry.is_draft && entry.author_id === userId),
    [entries, userId],
  );
  const filteredDrafts = useMemo(() => myDrafts.filter(matchesSearch), [myDrafts, matchesSearch]);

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
      ...statistics.authorNames.keys(),
    ]));
    while (ids.length < 2) ids.push(`partner-page-${ids.length}`);
    return ids.slice(0, 2);
  }, [statistics, profilesById, userId]);

  const activeBookAuthor = mobileBookAuthor && bookAuthors.includes(mobileBookAuthor)
    ? mobileBookAuthor
    : bookAuthors[0];

  // The phone tabs start with the signed-in author. The spread and heatmap start with Bill.
  const authorsInSpreadOrder = useMemo(() =>
    userEmail?.toLowerCase().startsWith("cathy326717@") ? [...bookAuthors].reverse() : bookAuthors,
  [bookAuthors, userEmail]);
  const authorList = useMemo(() => authorsInSpreadOrder.map((id) => ({
    id, name: authorDisplayName(id, userId, welcomeName, profilesById, entries),
  })), [authorsInSpreadOrder, userId, welcomeName, profilesById, entries]);
  const { authorsByDate } = statistics;

  const openActivityDate = useCallback((date: string, hasOwnMemory: boolean, fromKeyboard: boolean) => {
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
  }, [authorsByDate, userId]);

  const openMemory = useCallback((entry: Entry) => {
    openActivityDate(entry.memory_date, true, true);
    setMobileBookAuthor(entry.author_id);
    window.requestAnimationFrame(() => {
      const target = document.getElementById(`diary-memory-${entry.id}`);
      target?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
    });
  }, [openActivityDate]);

  function openRandomMemory() {
    const dates = [...authorsByDate.keys()].filter((date) => date !== selectedBookDate && date <= toLocalDateInputValue(new Date()));
    if (!dates.length) return;
    const date = dates[Math.floor(Math.random() * dates.length)];
    openActivityDate(date, true, false);
    const authors = authorsByDate.get(date);
    if (userId && !authors?.has(userId)) setMobileBookAuthor(authors?.values().next().value ?? null);
  }

  function chooseBookDate(date: string) {
    if (date && !bookDates.includes(date)) setShowBlankDays(true);
    setSelectedBookDate(date);
  }

  function selectReadingDate(date: string) {
    setSelectedBookDate(date);
    const page = filteredEntries.filter((entry) => entry.memory_date === date);
    if (!page.some((entry) => entry.author_id === activeBookAuthor)) {
      setMobileBookAuthor(page[0]?.author_id ?? null);
    }
  }

  function shiftBookDate(direction: -1 | 1, fromBottom = false) {
    if (!selectedBookDate) return;
    function turnTo(date: string) {
      if (reading) selectReadingDate(date);
      else setSelectedBookDate(date);
      if (fromBottom) {
        window.requestAnimationFrame(() => {
          bookHeadingRef.current?.scrollIntoView({ block: "start" });
          bookHeadingRef.current?.focus({ preventScroll: true });
        });
      }
    }

    if (reading) {
      const next = direction > 0
        ? bookDates.find((date) => date > selectedBookDate)
        : [...bookDates].reverse().find((date) => date < selectedBookDate);
      if (next) turnTo(next);
      return;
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
    const opensNewEntry = !reading && !showBlankDays && bookDates.length > 0 && bookDates.indexOf(selectedBookDate) === bookDates.length - 1;
    return (
      <nav className="diary-page-navigation" aria-label={fromBottom ? "Browse diary dates from the bottom" : "Browse diary dates"}>
        <button type="button" className="diary-page-turn" onClick={() => shiftBookDate(-1, fromBottom)} disabled={!selectedBookDate || ((reading || !showBlankDays) && !bookDates.some((date) => date < selectedBookDate))}>
          <span className="diary-page-turn-arrow" aria-hidden="true">‹</span> Previous
        </button>
        <button type="button" className="diary-page-turn diary-page-turn-next" onClick={() => shiftBookDate(1, fromBottom)} disabled={!selectedBookDate || (reading ? !bookDates.some((date) => date > selectedBookDate) : !showBlankDays && bookDates.length === 0)}>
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

  return (
    <main className="pixel-bg min-h-screen px-3 pt-2 pb-5 md:px-10 md:pt-4 md:pb-10" data-reading={reading || undefined}
      data-warm={reading && settings.warm || undefined}
      style={reading ? { "--read-size": settings.size + "px", "--read-spacing": settings.spacing } as React.CSSProperties : undefined}>
      <section className="max-w-4xl lg:max-w-6xl mx-auto diary-layout">
        <header className="card diary-topbar diary-topbar-with-inbox">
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
            <button type="button" className="btn btn-soft diary-surprise-button" aria-label="Random memory" onClick={openRandomMemory}
              disabled={![...authorsByDate.keys()].some((date) => date !== selectedBookDate && date <= toLocalDateInputValue(new Date()))}>
              Random<span> memory</span>
            </button>
            <button type="button" className="btn btn-soft diary-drafts-toggle" ref={draftsButton}
              aria-expanded={draftsOpen} aria-controls={draftsOpen ? "my-drafts" : undefined}
              aria-label={`My drafts, ${myDrafts.length}`} disabled={!hasLoaded}
              onClick={() => setDraftsOpen(!draftsOpen)}>
              Drafts
              {myDrafts.length > 0 && <span className="diary-inbox-count">{myDrafts.length}</span>}
            </button>
          {hasLoaded && <DiaryInbox userId={userId} entries={entries} onOpenDay={(date, authorId) => {
            openActivityDate(date, true, false);
            setMobileBookAuthor(authorId);
          }} />}
          </div>
        </header>
        {showProfile && userId && (
          <DiaryProfileEditor key={userId} userId={userId} name={welcomeName} avatar={welcomeAvatar} profile={currentProfile}
            onSave={(profile) => {
              profileRequest.current++;
              setProfilesById((current) => ({ ...current, [profile.user_id]: profile }));
              setShowProfile(false);
            }}
            onClose={() => setShowProfile(false)}
            onSignOut={signOut}
            canSignOut={!savingEntry && !savingEdit}
          />
        )}

        {draftsOpen && (
          <section id="my-drafts" className="diary-drafts-panel card p-3 md:p-4 mt-3" aria-labelledby="drafts-heading"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.defaultPrevented) {
                setDraftsOpen(false);
                draftsButton.current?.focus();
              }
            }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="drafts-heading" className="text-base font-medium text-zinc-800">My drafts</h2>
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
            {searchKeyword && (
              <p className="mt-2 text-xs text-zinc-600 break-words">
                Showing {filteredDrafts.length} of {myDrafts.length} drafts for “{searchKeyword}”.{" "}
                <button type="button" className="underline" onClick={() => setSearchQuery("")}>Clear search</button>
              </p>
            )}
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
                        <h3 className="diary-content-text mt-1 text-base font-medium text-zinc-800">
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
        )}

        <section className="diary-book-section mt-2.5 flex flex-col gap-3">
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
              {reading && <ReadingControls settings={settings} onChange={setSettings} onExit={exitReading} />}
              <div className="diary-toolbar" onKeyDown={(event) => {
                if (event.key === "Escape" && filtersOpen) {
                  event.preventDefault();
                  setFiltersOpen(false);
                  filterButton.current?.focus();
                }
              }}>
                <button className="diary-tool-link diary-cover-link" type="button" onClick={() => setBookOpen(false)}>
                  <span aria-hidden="true">‹</span> Cover
                </button>
                <div className="diary-page-tools" role="group" aria-label="Reading and writing">
                  <button ref={readButton} className="btn btn-primary diary-mode-button diary-read-button" type="button" disabled={!bookDates.length}
                    onClick={() => {
                      const date = bookDates.includes(selectedBookDate) ? selectedBookDate : bookDates[bookDates.length - 1];
                      selectReadingDate(date);
                      setReading(true);
                    }}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                      <path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5Q16 3 12 6Zm0 0v14" />
                    </svg>
                    Read
                  </button>
                  <button className="btn btn-primary diary-mode-button" type="button" disabled={savingEntry}
                    onClick={() => {
                      if (!showAddMemory) openAddMemory(selectedBookDate || undefined);
                      else addMemoryTextareaRef.current?.focus();
                    }}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
                      <path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Zm10-10 4 4M13 21h8" />
                    </svg>
                    {showAddMemory ? "Resume" : "Write"}
                  </button>
                </div>
                <button ref={filterButton} className="diary-tool-link diary-filter-button" type="button"
                  aria-expanded={filtersOpen} aria-controls="diary-filters"
                  aria-label={filterCount ? `Search and filters, ${filterCount} active` : "Search and filters"}
                  onClick={() => setFiltersOpen(!filtersOpen)}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
                  </svg>
                  <span className="diary-filter-label">Search</span>
                  {filterCount > 0 && <span className="diary-filter-count">{filterCount}</span>}
                </button>
                <div id="diary-filters" className="diary-toolbar-filters" role="search" hidden={!filtersOpen}>
                  <input className="input diary-control diary-search" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search memories" aria-label="Search memories by title, text, or author name" />
                  <select className="input diary-control diary-author-filter" value={authorFilter} onChange={(event) => setAuthorFilter(event.target.value)} aria-label="Filter by author">
                    <option value="all">Both authors</option>
                    <option value="me">My entries</option>
                    {authorOptions.filter((option) => option.id !== userId).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                  </select>
                  <label className="diary-blank-toggle">
                    <input type="checkbox" checked={!showBlankDays} onChange={(event) => setShowBlankDays(!event.target.checked)} />
                    Written days only
                  </label>
                  <button type="button" className="diary-tool-link" disabled={!filterCount} onClick={() => {
                    setSearchQuery("");
                    setAuthorFilter("all");
                    setShowBlankDays(true);
                  }}>Clear</button>
                </div>
              </div>
              <div id="diary-reading" ref={bookHeadingRef} tabIndex={-1} className="diary-spread-heading">
                <div className="diary-date-label">
                  <div className="diary-date-tools">
                    <h3 className="diary-date-heading">
                      <span lang={selectedBookDate ? "zh-CN" : undefined}>{selectedBookDate ? formatChineseDate(selectedBookDate) : "Choose a date"}</span>
                      {!reading && (
                        <>
                          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                            <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18" />
                          </svg>
                          <input className="diary-date-picker" type="date" value={selectedBookDate} aria-label="Choose diary date"
                            onChange={(event) => chooseBookDate(event.target.value)} />
                        </>
                      )}
                    </h3>
                    {!reading && selectedBookDate && <DayLink key={selectedBookDate} date={selectedBookDate} />}
                  </div>
                  <div className="diary-date-meta">
                    {selectedBookDate && <span lang="zh-CN" className="diary-weekday">{chineseWeekdayFormat.format(parseDateOnlyAsLocal(selectedBookDate))}</span>}
                    {!reading && (isTodayPage ? (
                      <span className="diary-today-label" aria-current="date">Today</span>
                    ) : (
                      <button className="diary-today-button" type="button"
                        onClick={() => chooseBookDate(toLocalDateInputValue(new Date()))}>
                        Go to today
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {renderPageNavigation()}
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
              {!reading && searchKeyword ? <p className="px-5 pb-3 text-xs text-zinc-500">{filteredEntries.length} matching {filteredEntries.length === 1 ? "memory" : "memories"} across {bookDates.length} {bookDates.length === 1 ? "date" : "dates"}</p> : null}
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
                      {!reading && editingEntryId === entry.id ? renderEditForm(entry) : <>
                        {!reading && (entry.author_id !== userId ? (
                          <AuthorOnlyActions authorName={authorName} />
                        ) : (
                          <div className="diary-entry-actions">
                            <button type="button" onClick={() => startEdit(entry)} disabled={savingEdit} aria-label={`Edit ${entry.title}`}>
                              Edit
                            </button>
                            <DiaryQuickPhotoPicker count={entry.photo_paths?.length ?? 0} disabled={savingEdit} onAdd={(files) => appendEntryPhotos(entry, files)} />
                            <button type="button" onClick={() => deleteEntry(entry)} disabled={savingEdit} aria-label={`Delete entry ${entry.title}`}>
                              {draftActionLoading === `delete:${entry.id}` ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                        ))}
                        {userId ? (
                          <EntryInteractions
                            entry={entry}
                            userId={userId}
                            displayName={welcomeName}
                            searchPattern={reading ? null : searchPattern}
                            reading={reading ? settings : undefined}
                          >
                            {!reading && entry.updated_at && hasBeenEdited(entry) ? (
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
                        {!reading && selectedBookDate && authorId === userId ? (
                          <button id="diary-write-memory" ref={writeMemoryButtonRef} className="btn btn-primary" type="button" onClick={() => openAddMemory(selectedBookDate)}>
                            Write a memory
                          </button>
                        ) : null}
                      </div>
                    )}
                    {!reading && authorEntries.length > 0 && authorEntries.every((entry) => entry.author_id === userId) ? <button className="btn btn-primary mt-3" type="button" onClick={() => openAddMemory(selectedBookDate)}>+ Add another memory</button> : null}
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
          {hasLoaded && (
            <DiaryActivity authorsByDate={authorsByDate} authorList={authorList} userId={userId} openActivityDate={openActivityDate} />
          )}
        </section>

        {showAddMemory ? (
          <section ref={addMemorySectionRef} className="diary-add-panel card p-5 md:p-6 mt-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-medium text-zinc-800">Add a new memory</h2>
              <button type="button" className="paper-button" disabled={savingEntry} onClick={() => enterFocus("add")}>Focus</button>
            </div>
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

        {hasLoaded && (
          <DiaryStatistics stats={statistics} authors={authorList} onOpenMemory={openMemory} />
        )}
      </section>
      {focusMode && (
        <FocusEditor
          value={focusMode === "edit" ? editText : { title, content, date: memoryDate }}
          onChange={focusMode === "edit" ? changeEdit : (value) => {
            setTitle(value.title);
            setContent(value.content);
            setMemoryDate(value.date);
            saveUnfinishedMemory(value.title, value.content, value.date);
          }}
          onClose={() => setFocusMode(null)}
          status={saveStatus}
        >
          {focusMode === "edit" ? (
            <DiaryPhotoPicker savedPaths={retainedPhotoPaths} files={editPhotoFiles} onFilesChange={setEditPhotoFiles}
              onRemoveSaved={(path) => setRetainedPhotoPaths((paths) => paths.filter((item) => item !== path))} disabled={savingEdit} />
          ) : <DiaryPhotoPicker files={addPhotoFiles} onFilesChange={setAddPhotoFiles} disabled={savingEntry} />}
        </FocusEditor>
      )}
    </main>
  );
}
