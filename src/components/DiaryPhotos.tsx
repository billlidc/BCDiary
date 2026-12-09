"use client";

import { useEffect, useRef, useState } from "react";
import { diaryPhotos, maxPhotosPerMemory, photoFileError } from "@/lib/diaryPhotos";

const photoAccept = "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif";

export function DiaryQuickPhotoPicker({ count, disabled, onAdd }: {
  count: number;
  disabled: boolean;
  onAdd: (files: File[]) => Promise<void>;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const limitReached = count >= maxPhotosPerMemory;
  const unavailable = disabled || uploading || limitReached;

  return (
    <div className="diary-photo-picker">
      <button type="button" className="btn btn-primary" disabled={unavailable} onClick={() => input.current?.click()}>
        {uploading ? "Adding photos…" : "Add photos"}
      </button>
      <input
        ref={input}
        hidden
        type="file"
        accept={photoAccept}
        multiple
        disabled={unavailable}
        onChange={async (event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (!files.length) return;
          const validationError = files.map(photoFileError).find(Boolean);
          if (validationError || count + files.length > maxPhotosPerMemory) {
            setError(validationError || `Choose up to ${maxPhotosPerMemory} photos per memory.`);
            return;
          }
          setError("");
          setUploading(true);
          try {
            await onAdd(files);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to add photos.");
          } finally {
            setUploading(false);
          }
        }}
      />
      {limitReached && !disabled ? <span className="diary-photo-count">Photo limit reached</span> : null}
      {error ? <p className="text-xs text-rose-700" role="alert">{error}</p> : null}
    </div>
  );
}

function LocalPhoto({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = image.current;
    if (!element) return;
    const preview = URL.createObjectURL(file);
    element.src = preview;
    return () => {
      element.removeAttribute("src");
      URL.revokeObjectURL(preview);
    };
  }, [file]);

  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={image} alt={file.name} />;
}

function StoredPhoto({ path, description = "" }: { path: string; description?: string }) {
  const container = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let active = true;
    let objectUrl: string | undefined;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const { data, error } = await diaryPhotos.download(path);
        if (!active) return;
        if (error || !data) setFailed(true);
        else {
          objectUrl = URL.createObjectURL(data);
          setUrl(objectUrl);
        }
      } catch {
        if (active) setFailed(true);
      }
    });
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  return (
    <span ref={container} className="diary-photo-image">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={description} />
      ) : failed ? <span>Unavailable</span> : null}
    </span>
  );
}

type PhotoPickerProps = {
  savedPaths?: string[];
  files: File[];
  onFilesChange: (files: File[]) => void;
  onRemoveSaved?: (path: string) => void;
  disabled: boolean;
};

export function DiaryPhotoPicker({ savedPaths = [], files, onFilesChange, onRemoveSaved, disabled }: PhotoPickerProps) {
  const [error, setError] = useState<string | null>(null);
  const total = savedPaths.length + files.length;

  return (
    <div className="diary-photo-picker">
      <label className="btn btn-soft diary-photo-picker-label">
        Add photos
        <input
          className="sr-only"
          type="file"
          accept={photoAccept}
          multiple
          disabled={disabled || total >= maxPhotosPerMemory}
          onChange={(event) => {
            const chosen = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            if (!chosen.length) return;
            const validationError = chosen.map(photoFileError).find(Boolean);
            if (validationError || total + chosen.length > maxPhotosPerMemory) {
              setError(validationError || `Choose up to ${maxPhotosPerMemory} photos per memory.`);
              return;
            }
            setError(null);
            onFilesChange([...files, ...chosen]);
          }}
        />
      </label>
      <span className="diary-photo-count">{total}/{maxPhotosPerMemory} photos</span>
      {total ? (
        <ul className="diary-photo-strip diary-photo-previews">
          {savedPaths.map((path, index) => (
            <li key={path}>
              <StoredPhoto path={path} />
              <button type="button" className="diary-photo-remove" aria-label={`Remove saved photo ${index + 1}`} disabled={disabled} onClick={() => onRemoveSaved?.(path)}>×</button>
            </li>
          ))}
          {files.map((file, index) => (
            <li key={`${file.name}-${file.lastModified}-${index}`}>
              <LocalPhoto file={file} />
              <button type="button" className="diary-photo-remove" aria-label={`Remove ${file.name}`} disabled={disabled} onClick={() => onFilesChange(files.filter((_, photoIndex) => photoIndex !== index))}>×</button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="text-xs text-rose-700" role="alert">{error}</p> : null}
    </div>
  );
}

function PhotoViewer({ paths, index, onChange, onClose }: { paths: string[]; index: number; onChange: (index: number) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const startTouch = useRef<number | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  function shift(direction: -1 | 1) {
    onChange((index + direction + paths.length) % paths.length);
  }

  return (
    <dialog className="diary-photo-viewer" ref={dialog} aria-label="Diary photos" onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          shift(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}>
      <div className="diary-photo-viewer-content">
        <button className="btn btn-soft" type="button" onClick={() => dialog.current?.close()} autoFocus>Close</button>
        <div className="diary-photo-stage" onTouchStart={(event) => { startTouch.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => {
          if (startTouch.current === null) return;
          const end = event.changedTouches[0]?.clientX ?? startTouch.current;
          const distance = end - startTouch.current;
          startTouch.current = null;
          if (Math.abs(distance) > 45) shift(distance > 0 ? -1 : 1);
        }}>
          <StoredPhoto key={paths[index]} path={paths[index]} description={`Diary photo ${index + 1}`} />
        </div>
        <div className="diary-photo-navigation">
          {paths.length > 1 ? <button type="button" className="btn btn-soft" onClick={() => shift(-1)}>Previous</button> : null}
          <span aria-live="polite">{index + 1} / {paths.length}</span>
          {paths.length > 1 ? <button type="button" className="btn btn-soft" onClick={() => shift(1)}>Next</button> : null}
        </div>
      </div>
    </dialog>
  );
}

export function DiaryPhotoGallery({ paths }: { paths: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  if (!paths.length) return null;

  return (
    <details className="diary-photo-gallery" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        <span className="diary-photo-preview"><StoredPhoto key={paths[0]} path={paths[0]} /></span>
        {paths.length} {paths.length === 1 ? "photo" : "photos"}
      </summary>
      {expanded ? (
        <ul className="diary-photo-strip">
          {paths.map((path, index) => (
            <li key={path}>
              <button className="diary-photo-tile" type="button" aria-label={`Open photo ${index + 1}`} onClick={() => setActiveIndex(index)}>
                <StoredPhoto path={path} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {activeIndex !== null && paths[activeIndex] ? (
        <PhotoViewer paths={paths} index={activeIndex} onChange={setActiveIndex} onClose={() => setActiveIndex(null)} />
      ) : null}
    </details>
  );
}
