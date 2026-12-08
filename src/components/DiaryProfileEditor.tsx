"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { diaryPhotos, photoFileError, removeUnusedPhotos, uploadDiaryPhotos } from "@/lib/diaryPhotos";
import { supabase } from "@/lib/supabaseClient";
import type { Profile } from "@/lib/types";

export function DiaryProfileEditor({ userId, name, avatar, profile, onSave, onClose, onSignOut, canSignOut }: {
  userId: string;
  name: string;
  avatar: string | null;
  profile?: Profile;
  onSave: (profile: Profile) => void;
  onClose: () => void;
  onSignOut: () => void;
  canSignOut: boolean;
}) {
  const [nickname, setNickname] = useState(name);
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !nickname.trim()) return;
    setSaving(true);
    setError("");
    let uploadedPath: string | undefined;
    try {
      const changes: { nickname: string; avatar_path?: string; avatar_url?: null } = { nickname: nickname.trim() };
      let nextAvatar = avatar;
      if (photo) {
        [uploadedPath] = await uploadDiaryPhotos([photo], userId);
        const { data, error: signingError } = await diaryPhotos.createSignedUrl(uploadedPath, 3600);
        if (signingError || !data) throw new Error("Could not open the uploaded photo.");
        changes.avatar_path = uploadedPath;
        changes.avatar_url = null;
        nextAvatar = data.signedUrl;
      }
      const query = profile
        ? supabase.from("profiles").update(changes).eq("user_id", userId).eq("updated_at", profile.updated_at)
        : supabase.from("profiles").insert({ user_id: userId, ...changes });
      const { data, error: saveError } = await query.select().maybeSingle();
      if (saveError) throw new Error(saveError.message);
      if (!data) throw new Error("Your profile changed elsewhere. Refresh and try again.");
      const previousPath = uploadedPath ? profile?.avatar_path : null;
      uploadedPath = undefined;
      if (previousPath) await removeUnusedPhotos([previousPath]);
      onSave({ ...data, avatar_url: nextAvatar } as Profile);
    } catch (failure) {
      if (uploadedPath) await removeUnusedPhotos([uploadedPath]);
      setError(failure instanceof Error ? failure.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="diary-profile-editor" onSubmit={saveProfile}>
      <label>
        Display name
        <input className="input" value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={40} required />
      </label>
      <label>
        Profile photo
        <input className="input" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif" disabled={saving} onChange={(event) => {
          const file = event.target.files?.[0];
          const validationError = file ? photoFileError(file) : null;
          setError(validationError ?? "");
          setPhoto(file && !validationError ? file : null);
          if (validationError) event.target.value = "";
        }} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="diary-profile-actions">
        <button type="submit" className="btn btn-primary" disabled={saving || !nickname.trim()}>{saving ? "Saving…" : "Save profile"}</button>
        <button type="button" className="btn btn-soft" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="button" className="btn btn-soft" onClick={onSignOut} disabled={saving || !canSignOut}>Sign out</button>
      </div>
    </form>
  );
}
