"use client";

import { useEffect, useRef } from "react";

export type ReadingSettings = {
  size: number;
  spacing: number;
  warm: boolean;
  comments: boolean;
  highlights: boolean;
};

export function ReadingControls({ settings, onChange, onExit }: {
  settings: ReadingSettings;
  onChange: (settings: ReadingSettings) => void;
  onExit: () => void;
}) {
  const exit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    exit.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="reading-controls">
      <details>
        <summary className="paper-button">Aa · Appearance</summary>
        <div className="reading-options">
          <label>Text size
            <input type="range" min={16} max={30} value={settings.size}
              onChange={(event) => onChange({ ...settings, size: Number(event.target.value) })} />
          </label>
          <label>Line spacing
            <input type="range" min={1.4} max={2.4} step={0.1} value={settings.spacing}
              onChange={(event) => onChange({ ...settings, spacing: Number(event.target.value) })} />
          </label>
          {(["warm", "comments", "highlights"] as const).map((key) => (
            <label key={key}>
              {{ warm: "Warm paper", comments: "Comments", highlights: "Highlights" }[key]}
              <input type="checkbox" checked={settings[key]} onChange={(event) => onChange({ ...settings, [key]: event.target.checked })} />
            </label>
          ))}
        </div>
      </details>
      <button ref={exit} type="button" className="paper-button" onClick={onExit}>Exit reading</button>
    </div>
  );
}
