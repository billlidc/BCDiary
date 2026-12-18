-- Run once in the Supabase SQL Editor to enable passage highlights and comments.
-- Existing end-of-entry comments have a null annotation.
alter table public.comments
  add column if not exists annotation jsonb;

alter table public.comments
  drop constraint if exists comments_annotation_check;
alter table public.comments
  add constraint comments_annotation_check check (
    annotation is null or (
      jsonb_typeof(annotation) = 'object'
      and annotation ?& array['kind', 'field', 'start', 'end', 'quote']
      and annotation->>'kind' in ('highlight', 'comment')
      and annotation->>'field' in ('title', 'content')
      and jsonb_typeof(annotation->'start') = 'number'
      and jsonb_typeof(annotation->'end') = 'number'
      and (annotation->>'start')::numeric >= 0
      and (annotation->>'end')::numeric > (annotation->>'start')::numeric
      and jsonb_typeof(annotation->'quote') = 'string'
      and char_length(annotation->>'quote') > 0
    ) is true
  );

-- Passage quotes can contain entry text. Respect entry visibility, including drafts.
drop policy if exists "comments_visible_entry_select" on public.comments;
create policy "comments_visible_entry_select"
on public.comments as restrictive for select to authenticated
using (exists (select 1 from public.entries where id = comments.entry_id));

drop policy if exists "comments_visible_entry_insert" on public.comments;
create policy "comments_visible_entry_insert"
on public.comments as restrictive for insert to authenticated
with check (exists (select 1 from public.entries where id = comments.entry_id));
