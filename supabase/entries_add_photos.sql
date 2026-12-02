-- Run after entries.sql and entries_add_is_draft.sql. Use the same two emails as entries.sql.
begin;

alter table public.entries
  add column if not exists photo_paths text[] not null default '{}';

create or replace function public.valid_entry_photo_paths(paths text[], author uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(paths) <= 12 and not exists (
    select 1 from unnest(paths) as photo(path)
    where path is null or split_part(path, '/', 1) <> author::text
  );
$$;

alter table public.entries drop constraint if exists entries_photo_paths_check;
alter table public.entries add constraint entries_photo_paths_check
  check (public.valid_entry_photo_paths(photo_paths, author_id));

create index if not exists entries_photo_paths_idx on public.entries using gin (photo_paths);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diary-photos', 'diary-photos', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists diary_photos_select on storage.objects;
create policy diary_photos_select on storage.objects for select to authenticated
using (
  bucket_id = 'diary-photos'
  and lower(auth.jwt()->>'email') in ('billlidc0427@gmail.com', 'cathy326717@gmail.com')
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (
      select 1 from public.entries as entry
      where not entry.is_draft and entry.photo_paths @> array[objects.name]
    )
  )
);

drop policy if exists diary_photos_insert on storage.objects;
create policy diary_photos_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'diary-photos'
  and lower(auth.jwt()->>'email') in ('billlidc0427@gmail.com', 'cathy326717@gmail.com')
  and storage.foldername(name) = array[auth.uid()::text]
);

drop policy if exists diary_photos_delete on storage.objects;
create policy diary_photos_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'diary-photos'
  and lower(auth.jwt()->>'email') in ('billlidc0427@gmail.com', 'cathy326717@gmail.com')
  and (storage.foldername(name))[1] = auth.uid()::text
  and not exists (
    select 1 from public.entries as entry where entry.photo_paths @> array[objects.name]
  )
);

commit;
