"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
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
  const [showComments, setShowComments] = useState(false);
  const [savingComment, setSavingComment] = useState(false);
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
    if (!commentInput.trim()) return;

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

  const commentsLabel = showComments ? "Hide comments" : "Show comments";

  return (
    <div className="mt-3 space-y-3">
      <div className="diary-entry-actions">
        {editAction}
        <button
          type="button"
          className="btn btn-soft diary-comments-toggle"
          aria-expanded={showComments}
          aria-label={comments.length ? `${commentsLabel} (${comments.length})` : commentsLabel}
          title={commentsLabel}
          onClick={() => setShowComments((current) => !current)}
        >
          <span className="diary-message-icon" aria-hidden="true" />
          {comments.length > 0 ? <span aria-hidden="true">{comments.length}</span> : null}
        </button>
      </div>

      {showComments ? (
        <div className="space-y-3">
          {comments.length > 0 ? (
            <ul className="space-y-2">
              {comments.map((comment) => (
                <li key={comment.id}>
                  <span className="diary-author-name">
                    {comment.author_name}
                  </span>{" "}
                  <time className="diary-timestamp" dateTime={comment.created_at}>
                    {formatCommentTime(comment.created_at)}
                  </time>
                  <p className="diary-content-text diary-comment-text whitespace-pre-wrap">{comment.content}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[10px] text-zinc-500">
              No comments yet. Be the first!
            </p>
          )}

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
              disabled={savingComment || !commentInput.trim()}
            >
              {savingComment ? "..." : "Send"}
            </button>
          </form>
          {commentError ? <p className="text-right text-xs text-rose-600" role="alert">{commentError}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
