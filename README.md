# Cozy Shared Diary (Supabase + Next.js)

A soft, minimalist diary app for two people with:

- private login (only two allowed emails)
- timeline of memories
- "Add memory" button + form
- pastel aesthetic

## 1) Install and run

```bash
npm install
npm run dev
```

App runs at `http://localhost:3000`.

## 2) Connect Supabase

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and fill values:

```env
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
NEXT_PUBLIC_ALLOWED_EMAILS=you@example.com,cathy326717@gmail.com
```

## 3) Create the `entries` table + policies

1. Open Supabase SQL Editor.
2. Open `supabase/entries.sql`.
3. Replace:
   - `you@example.com`
4. Run the SQL.

This creates:

- `entries` table
- indexes
- Row Level Security policies so only your two emails can access rows

## 3.1) Enable edited timestamp (recommended)

If your table already exists from an earlier setup, run this once:

1. Open Supabase SQL Editor.
2. Open `supabase/entries_add_updated_at.sql`.
3. Run the SQL.

This adds `updated_at` and automatically refreshes it whenever an entry is edited.

## 3.2) Enable custom profile names + avatars

Run this once:

1. Open Supabase SQL Editor.
2. Open `supabase/profiles.sql`.
3. Run the SQL.

This creates a `profiles` table so each account can set a nickname and avatar URL.

## 3.3) Enable reactions + comments

Run this once:

1. Open Supabase SQL Editor.
2. Open `supabase/comments.sql`.
3. Run the SQL.

This creates a `comments` table so you can leave notes on each other's memories.

Run `supabase/comments_add_annotations.sql` after creating the comments table to enable shared highlights and comments on selected passages. Existing comments are preserved.

## 3.4) Enable drafts

Run this once:

1. Open Supabase SQL Editor.
2. Open `supabase/entries_add_is_draft.sql`.
3. Run the SQL.

This adds an `is_draft` column so you can save entries privately before publishing. Drafts are only visible to their author.

## 3.5) Enable diary photos

Run `supabase/entries_add_photos.sql` in the Supabase SQL Editor after enabling drafts. Use the same two emails as in the entry policies. The migration adds photo paths to entries and creates a private Storage bucket. Published photos are available to both accounts, and draft photos are available to their author.

Use **Add photos** when writing or editing a memory. Each memory supports up to 12 photos, each up to 15 MB. The diary groups photos by author and date in collapsible galleries. HEIC photos are converted to JPEG when the browser can decode them.

## 4) Set up Auth for just the two of you

In Supabase dashboard:

1. Go to **Authentication -> Providers -> Email** and keep Email enabled.
2. Optionally disable open signups if you prefer pre-created users only.
3. Invite/create users for exactly the two emails from `NEXT_PUBLIC_ALLOWED_EMAILS`.

The app also checks the allowlist in UI, so any non-allowed email is blocked.

## 5) Using v0 UI

If you are generating UI pieces in v0:

- keep `src/components/DiaryApp.tsx` as your behavior/data layer
- paste generated visual sections into this component
- keep button handlers wired:
  - add memory button -> `setShowAddMemory(true)`
  - form submit -> `addMemory`
  - refresh -> `loadEntries`

## File map

- `src/app/page.tsx`: app entry
- `src/components/LoginScreen.tsx`: auth screen
- `src/components/DiaryApp.tsx`: timeline + add memory
- `src/lib/supabaseClient.ts`: Supabase client
- `src/lib/auth.ts`: allowed email logic
- `supabase/entries.sql`: table and RLS policies
- `supabase/entries_add_updated_at.sql`: one-time edited timestamp migration
- `supabase/profiles.sql`: nickname/avatar profile table + RLS
- `supabase/comments.sql`: comments table + RLS
- `supabase/entries_add_is_draft.sql`: one-time draft support migration
- `supabase/entries_add_photos.sql`: private diary photo storage and policies
