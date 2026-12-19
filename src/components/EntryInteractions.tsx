"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useVisibleRefresh } from "@/hooks/useVisibleRefresh";
import { diaryDisplayName } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import type { Comment, DiaryAnnotation, Entry } from "@/lib/types";

type EntryInteractionsProps = {
  entry: Entry;
  userId: string;
  displayName: string;
  searchPattern: RegExp | null;
  children?: ReactNode;
  reading?: { comments: boolean; highlights: boolean };
};

type SelectedText = Omit<DiaryAnnotation, "kind">;
type SelectionMenu = { selection: SelectedText; left: number; top: number };

function formatCommentTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function annotationRange(text: string, annotation: SelectedText) {
  const { start, end, quote } = annotation;
  if (text.slice(start, end) === quote) return { start, end };
  // If an edit moved the passage, only attach it again when the quote is unambiguous.
  const movedStart = text.indexOf(quote);
  if (movedStart < 0 || text.indexOf(quote, movedStart + 1) !== -1) return null;
  return { start: movedStart, end: movedStart + quote.length };
}

function renderAnnotatedText(text: string, field: SelectedText["field"], comments: Comment[], searchPattern: RegExp | null, onOpenPassage?: (selection: SelectedText) => void) {
  const annotations = comments.flatMap((comment) => {
    if (comment.annotation?.field !== field) return [];
    const range = annotationRange(text, comment.annotation);
    return range ? [{ ...range, kind: comment.annotation.kind, comment }] : [];
  });
  const matches = searchPattern ? Array.from(text.matchAll(new RegExp(searchPattern.source, `${searchPattern.flags}g`)), (match) => ({
    start: match.index!, end: match.index! + match[0].length,
  })) : [];
  const boundaries = [...new Set([0, text.length, ...[...annotations, ...matches].flatMap(({ start, end }) => [start, end])])].sort((a, b) => a - b);
  return boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1];
    const active = annotations.filter((range) => range.start <= start && range.end >= end);
    const searchMatch = matches.some((range) => range.start <= start && range.end >= end);
    const classes = [
      active.some((range) => range.kind === "highlight") && "diary-annotation-highlight",
      active.some((range) => range.kind === "comment") && "diary-annotation-comment",
      searchMatch && "diary-search-match",
    ].filter(Boolean).join(" ");
    const segment = text.slice(start, end);
    const passage = active.find((range) => range.kind === "comment") ?? active[0];
    if (passage && onOpenPassage) {
      const openPassage = () => onOpenPassage({ field, start: passage.start, end: passage.end, quote: text.slice(passage.start, passage.end) });
      return (
        <mark key={start} className={classes} role="button" tabIndex={0} aria-label={`View annotations for ${segment}`} aria-haspopup="dialog"
          onClick={() => { if (window.getSelection()?.isCollapsed !== false) openPassage(); }}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openPassage(); } }}>
          {segment}
        </mark>
      );
    }
    return classes ? <mark key={start} className={classes}>{segment}</mark> : segment;
  });
}

export function EntryInteractions({ entry, userId, displayName, searchPattern, children, reading }: EntryInteractionsProps) {
  const entryId = entry.id;
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentInput, setCommentInput] = useState("");
  const [selectionMenu, setSelectionMenu] = useState<SelectionMenu | null>(null);
  const [commentSelection, setCommentSelection] = useState<SelectedText | null>(null);
  const [focusComposer, setFocusComposer] = useState(false);
  const [inlineInput, setInlineInput] = useState("");
  const [savingComment, setSavingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [annotationError, setAnnotationError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLParagraphElement>(null);
  const inlineInputRef = useRef<HTMLTextAreaElement>(null);
  const passageDialogRef = useRef<HTMLDialogElement>(null);
  const commentsRequest = useRef(0);
  const busy = savingComment || Boolean(deletingCommentId);

  const loadComments = useCallback(async () => {
    const request = ++commentsRequest.current;
    const { data, error } = await supabase
      .from("comments")
      .select("*")
      .eq("entry_id", entryId)
      .order("created_at", { ascending: true });
    if (request !== commentsRequest.current) return;
    if (error) {
      setCommentError(error.message);
      return;
    }
    setComments((data as Comment[]) ?? []);
  }, [entryId]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  useVisibleRefresh(() => {
    if (!busy && window.getSelection()?.isCollapsed !== false) void loadComments();
  });

  useEffect(() => {
    if (reading) return;
    function readSelection() {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) {
        setSelectionMenu(null);
        return;
      }
      const range = selection.getRangeAt(0);
      const field = titleRef.current?.contains(range.startContainer) && titleRef.current.contains(range.endContainer) ? "title" : "content";
      const element = field === "title" ? titleRef.current : contentRef.current;
      if (!element || !element.contains(range.startContainer) || !element.contains(range.endContainer)) {
        setSelectionMenu(null);
        return;
      }
      const prefix = document.createRange();
      prefix.selectNodeContents(element);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length;
      const quote = range.toString();
      if (!quote.trim()) {
        setSelectionMenu(null);
        return;
      }
      const bounds = range.getBoundingClientRect();
      if (!element.getClientRects().length || bounds.bottom <= 0 || bounds.top >= window.innerHeight) {
        setSelectionMenu(null);
        return;
      }
      const width = Math.min(230, window.innerWidth - 16);
      const left = Math.max(width / 2 + 8, Math.min(window.innerWidth - width / 2 - 8, bounds.left + bounds.width / 2));
      const top = bounds.bottom + 54 < window.innerHeight ? bounds.bottom + 8 : Math.max(8, bounds.top - 54);
      setSelectionMenu({ selection: { field, start, end: start + quote.length, quote }, left, top });
    }
    function clearSelectionMenu(event: KeyboardEvent) {
      if (event.key === "Escape") setSelectionMenu(null);
    }
    document.addEventListener("selectionchange", readSelection);
    document.addEventListener("keydown", clearSelectionMenu);
    window.addEventListener("resize", readSelection);
    window.addEventListener("scroll", readSelection, true);
    return () => {
      document.removeEventListener("selectionchange", readSelection);
      document.removeEventListener("keydown", clearSelectionMenu);
      window.removeEventListener("resize", readSelection);
      window.removeEventListener("scroll", readSelection, true);
    };
  }, [reading]);

  useEffect(() => {
    const dialog = passageDialogRef.current;
    if (commentSelection && dialog && !dialog.open) {
      dialog.showModal();
      if (focusComposer) inlineInputRef.current?.focus();
    }
  }, [commentSelection, focusComposer]);

  function dismissSelection() {
    setSelectionMenu(null);
    window.getSelection()?.removeAllRanges();
  }

  async function saveComment(content: string, annotation?: DiaryAnnotation) {
    setSavingComment(true);
    try {
      const { error } = await supabase.from("comments").insert({
        entry_id: entryId,
        user_id: userId,
        author_name: displayName,
        content,
        ...(annotation ? { annotation } : {}),
      });
      if (error) throw error;
      await loadComments();
      return true;
    } catch (error) {
      const message = typeof error === "object" && error !== null && "message" in error ? String(error.message) : "Unable to save the note.";
      if (annotation) setAnnotationError(message);
      else setCommentError(message);
      return false;
    } finally {
      setSavingComment(false);
    }
  }

  async function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commentInput.trim() || busy) return;
    setCommentError(null);
    if (await saveComment(commentInput.trim())) setCommentInput("");
  }

  function ownHighlightsForSelection(selection: SelectedText) {
    return comments.filter((comment) => {
      if (comment.user_id !== userId || comment.annotation?.kind !== "highlight" || comment.annotation.field !== selection.field) return false;
      const range = annotationRange(entry[selection.field], comment.annotation);
      return range && range.start < selection.end && range.end > selection.start;
    });
  }

  async function addHighlight(selection: SelectedText) {
    if (busy) return;
    if (ownHighlightsForSelection(selection).length) {
      openInlineComment(selection, false);
      return;
    }
    setAnnotationError(null);
    dismissSelection();
    if (!(await saveComment("Highlight", { ...selection, kind: "highlight" }))) {
      setFocusComposer(false);
      setCommentSelection(selection);
    }
  }

  function openInlineComment(selection: SelectedText, focusInput = true) {
    setAnnotationError(null);
    setFocusComposer(focusInput);
    setCommentSelection(selection);
    dismissSelection();
  }

  async function addInlineComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commentSelection || !inlineInput.trim() || busy) return;
    setAnnotationError(null);
    if (await saveComment(inlineInput.trim(), { ...commentSelection, kind: "comment" })) {
      setInlineInput("");
    }
  }

  async function deleteComments(items: Comment[]) {
    if (!items.length || items.some((comment) => comment.user_id !== userId) || busy) return;
    const removingHighlights = items.every((comment) => comment.annotation?.kind === "highlight");
    const kind = removingHighlights ? "highlight" : "comment";
    if (!removingHighlights && !window.confirm("Permanently delete this comment? This cannot be undone.")) return;
    const ids = items.map((comment) => comment.id);
    setDeletingCommentId(ids[0]);
    setCommentError(null);
    setAnnotationError(null);
    try {
      const { data, error } = await supabase.from("comments").delete()
        .in("id", ids)
        .eq("entry_id", entryId)
        .eq("user_id", userId)
        .select("id");
      if (error) throw new Error(error.message);
      commentsRequest.current++;
      const deletedIds = new Set(data?.map((item) => item.id));
      setComments((current) => current.filter((item) => !deletedIds.has(item.id)));
      if (deletedIds.size !== ids.length) {
        await loadComments();
        throw new Error(`Unable to delete every selected ${kind}. Refresh and try again.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : `Unable to delete this ${kind}.`;
      if (removingHighlights || passageDialogRef.current?.open) setAnnotationError(message);
      else setCommentError(message);
    } finally {
      setDeletingCommentId(null);
    }
  }

  const visibleAnnotations = reading
    ? comments.filter((comment) => comment.annotation?.kind === "highlight" ? reading.highlights : reading.comments)
    : comments;
  const openPassage = reading ? undefined : (selection: SelectedText) => openInlineComment(selection, false);
  const selectedHighlights = selectionMenu ? ownHighlightsForSelection(selectionMenu.selection) : [];
  const notes = comments.filter((comment) => comment.annotation?.kind !== "highlight");
  const noteGroups = new Map<string, { quote?: string; comments: Comment[] }>();
  for (const comment of notes) {
    const annotation = comment.annotation;
    const range = annotation ? annotationRange(entry[annotation.field], annotation) : null;
    const key = annotation
      ? JSON.stringify([annotation.field, range?.start ?? annotation.start, range?.end ?? annotation.end, annotation.quote])
      : comment.id;
    const group = noteGroups.get(key) ?? { quote: annotation?.quote, comments: [] };
    group.comments.push(comment);
    noteGroups.set(key, group);
  }
  const passageAnnotations = commentSelection ? comments.filter((comment) => {
    if (comment.annotation?.field !== commentSelection.field) return false;
    const range = annotationRange(entry[commentSelection.field], comment.annotation);
    return range && range.start < commentSelection.end && range.end > commentSelection.start;
  }) : [];

  function renderNote(comment: Comment) {
    return (
      <li key={comment.id}>
        <span className="diary-author-name">{diaryDisplayName(comment.author_name)}</span>{" "}
        <time className="diary-timestamp" dateTime={comment.created_at}>{formatCommentTime(comment.created_at)}</time>
        {!reading && comment.user_id === userId && (
          <button type="button" className="diary-comment-delete" onClick={() => deleteComments([comment])} disabled={busy}>
            {deletingCommentId === comment.id ? "Deleting..." : "Delete comment"}
          </button>
        )}
        <p className="diary-content-text diary-comment-text whitespace-pre-wrap">{comment.content}</p>
      </li>
    );
  }

  return (
    <>
      <div className="diary-memory-copy">
        <h4 ref={titleRef}>{renderAnnotatedText(entry.title, "title", visibleAnnotations, searchPattern, openPassage)}</h4>
        <p ref={contentRef} className="diary-content-text whitespace-pre-wrap" lang="zh-CN">{renderAnnotatedText(entry.content, "content", visibleAnnotations, searchPattern, openPassage)}</p>
      </div>
      {!reading && selectionMenu && !commentSelection && (
        <div className="diary-selection-menu" role="group" aria-label="Selected text actions" style={{ left: selectionMenu.left, top: selectionMenu.top }} onPointerDown={(event) => event.preventDefault()}>
          {selectedHighlights.length ? (
            <button type="button" disabled={busy} onClick={() => { dismissSelection(); void deleteComments(selectedHighlights); }}>Unhighlight</button>
          ) : (
            <button type="button" disabled={busy} onClick={() => addHighlight(selectionMenu.selection)}>Highlight</button>
          )}
          <button type="button" disabled={busy} onClick={() => openInlineComment(selectionMenu.selection)}>Comment</button>
        </div>
      )}
      <dialog ref={passageDialogRef} className="diary-passage-dialog" aria-label="Passage annotations" onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={() => { setCommentSelection(null); setInlineInput(""); setAnnotationError(null); }}>
        {commentSelection && (
          <>
            <div className="diary-passage-header">
              <h5>Passage notes</h5>
              <button className="btn btn-soft" type="button" disabled={busy} onClick={() => passageDialogRef.current?.close()}>Close</button>
            </div>
            <blockquote className="diary-comment-quote">{commentSelection.quote}</blockquote>
            {!ownHighlightsForSelection(commentSelection).length && <button className="btn btn-soft diary-passage-highlight-button" type="button" disabled={busy} onClick={() => addHighlight(commentSelection)}>Highlight passage</button>}
            {passageAnnotations.length > 0 && (
              <ul className="diary-passage-notes space-y-3">
                {passageAnnotations.map((comment) => (
                  <li key={comment.id}>
                    <span className="diary-author-name">{diaryDisplayName(comment.author_name)}</span>{" "}
                    <time className="diary-timestamp" dateTime={comment.created_at}>{formatCommentTime(comment.created_at)}</time>
                    {comment.user_id === userId && <button type="button" className="diary-comment-delete" disabled={busy} onClick={() => deleteComments([comment])}>{deletingCommentId === comment.id ? "Removing…" : comment.annotation?.kind === "highlight" ? "Unhighlight" : "Delete comment"}</button>}
                    {comment.annotation?.quote !== commentSelection.quote && <blockquote className="diary-comment-quote">{comment.annotation?.quote}</blockquote>}
                    {comment.annotation?.kind === "highlight" ? <p className="diary-passage-highlight-label">Highlighted</p> : <p className="diary-content-text diary-comment-text whitespace-pre-wrap">{comment.content}</p>}
                  </li>
                ))}
              </ul>
            )}
            <form className="diary-inline-comment" onSubmit={addInlineComment}>
              <textarea ref={inlineInputRef} className="input diary-note-input" rows={3} value={inlineInput} onChange={(event) => setInlineInput(event.target.value)} placeholder="Comment on this passage…" aria-label="Comment on selected text" maxLength={2000} required />
              <div className="diary-inline-comment-actions">
                <button type="submit" className="btn btn-primary" disabled={busy || !inlineInput.trim()}>{savingComment ? "Saving…" : "Send"}</button>
              </div>
            </form>
            {annotationError && <p className="mt-2 text-xs text-rose-600" role="alert">{annotationError}</p>}
          </>
        )}
      </dialog>
      {annotationError && !commentSelection && <p className="mt-2 text-xs text-rose-600" role="alert">{annotationError}</p>}
      {children}
      {(!reading || (reading.comments && notes.length > 0)) && <div className="mt-3 space-y-3">
        <section className="diary-comments" aria-label="Comments">
          <h5 className="diary-comments-heading">Comments</h5>
          {notes.length > 0 && (
            <ul className="space-y-2">
              {Array.from(noteGroups, ([key, group]) => group.quote ? (
                <li key={key} className="diary-comment-thread">
                  <blockquote className="diary-comment-quote">{group.quote}</blockquote>
                  <ul className="space-y-2">{group.comments.map(renderNote)}</ul>
                </li>
              ) : renderNote(group.comments[0]))}
            </ul>
          )}
          {!reading && <form onSubmit={addComment} className="diary-note-form">
            <input className="input diary-control diary-note-input" value={commentInput} onChange={(event) => setCommentInput(event.target.value)} placeholder="Leave a note..." aria-label="Leave a note" maxLength={2000} required />
            <button type="submit" className="btn btn-primary" disabled={busy || !commentInput.trim()}>{savingComment ? "..." : "Send"}</button>
          </form>}
          {commentError && <p className="text-right text-xs text-rose-600" role="alert">{commentError}</p>}
        </section>
      </div>}
    </>
  );
}
