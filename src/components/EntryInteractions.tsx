"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { diaryDisplayName } from "@/lib/auth";
import { supabase } from "@/lib/supabaseClient";
import type { Comment } from "@/lib/types";

type EntryInteractionsProps = {
  entryId: string;
  userId: string;
  displayName: string;
  editAction?: ReactNode;
};

function formatCommentTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function EntryInteractions({
  entryId,
  userId,
  displayName,
  editAction,
}: EntryInteractionsProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentInput, setCommentInput] = useState("");
  const [savingComment, setSavingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    const { data } = await supabase
      .from("comments")
      .select("*")
      .eq("entry_id", entryId)
      .order("created_at", { ascending: true });
    setComments((data as Comment[]) ?? []);
  }, [entryId]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  async function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commentInput.trim() || savingComment || deletingCommentId) return;

    try {
      setSavingComment(true);
      setCommentError(null);
      const { error } = await supabase.from("comments").insert({
        entry_id: entryId,
        user_id: userId,
        author_name: displayName,
        content: commentInput.trim(),
      });
      if (error) {
        setCommentError(error.message);
        return;
      }
      setCommentInput("");
      await loadComments();
    } catch {
      setCommentError("Unable to send the note.");
    } finally {
      setSavingComment(false);
    }
  }

  async function deleteComment(comment: Comment) {
    if (comment.user_id !== userId || deletingCommentId || savingComment) return;
    if (!window.confirm("Permanently delete this comment? This cannot be undone.")) return;
    setDeletingCommentId(comment.id);
    setCommentError(null);
    try {
      const { data, error } = await supabase.from("comments").delete()
        .eq("id", comment.id)
        .eq("entry_id", entryId)
        .eq("user_id", userId)
        .select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("Unable to delete this comment. Refresh and try again.");
      setComments((current) => current.filter((item) => item.id !== comment.id));
    } catch (error) {
      setCommentError(error instanceof Error ? error.message : "Unable to delete this comment.");
    } finally {
      setDeletingCommentId(null);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      {editAction ? <div className="diary-entry-actions">{editAction}</div> : null}
      <section className="diary-comments" aria-label="Comments">
        <h5 className="diary-comments-heading">Comments</h5>
        {comments.length > 0 ? (
          <ul className="space-y-2">
            {comments.map((comment) => (
              <li key={comment.id}>
                <span className="diary-author-name">
                  {diaryDisplayName(comment.author_name)}
                </span>{" "}
                <time className="diary-timestamp" dateTime={comment.created_at}>
                  {formatCommentTime(comment.created_at)}
                </time>
                {comment.user_id === userId && (
                  <button type="button" className="diary-comment-delete" onClick={() => deleteComment(comment)} disabled={savingComment || Boolean(deletingCommentId)}>
                    {deletingCommentId === comment.id ? "Deleting..." : "Delete comment"}
                  </button>
                )}
                <p className="diary-content-text diary-comment-text whitespace-pre-wrap">{comment.content}</p>
              </li>
            ))}
          </ul>
        ) : null}

        <form onSubmit={addComment} className="diary-note-form">
          <input
            className="input diary-control diary-note-input"
            value={commentInput}
            onChange={(event) => setCommentInput(event.target.value)}
            placeholder="Leave a note..."
            aria-label="Leave a note"
            required
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={savingComment || Boolean(deletingCommentId) || !commentInput.trim()}
          >
            {savingComment ? "..." : "Send"}
          </button>
        </form>
        {commentError ? <p className="text-right text-xs text-rose-600" role="alert">{commentError}</p> : null}
      </section>
    </div>
  );
}
