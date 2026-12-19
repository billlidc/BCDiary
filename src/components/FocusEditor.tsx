"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { countDiaryCharacters } from "@/lib/diaryStatistics";

export type MemoryText = { title: string; content: string; date: string };

export function FocusEditor({ value, onChange, onClose, status, children }: {
  value: MemoryText;
  onChange: (value: MemoryText) => void;
  onClose: () => void;
  status: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    body.current?.focus();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="focus-editor" aria-label="Focus editor"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="focus-sheet">
        <header>
          <input type="date" aria-label="Memory date" value={value.date}
            onChange={(event) => onChange({ ...value, date: event.target.value })} />
          <button type="button" className="paper-button" onClick={onClose}>Done</button>
        </header>
        <input className="focus-title" aria-label="Title" placeholder="Title" value={value.title}
          onChange={(event) => onChange({ ...value, title: event.target.value })} />
        <textarea ref={body} aria-label="Memory" placeholder="What happened today?" value={value.content}
          onChange={(event) => onChange({ ...value, content: event.target.value })} />
        <footer>
          {children}
          <div className="focus-status">
            <span role="status">{status}</span>
            <span>{countDiaryCharacters(value.content).toLocaleString()} characters</span>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
