-- Run after profiles.sql and entries_add_photos.sql.
begin;

alter table public.profiles
  add column if not exists avatar_path text;

alter table public.profiles drop constraint if exists profiles_avatar_path_check;
alter table public.profiles add constraint profiles_avatar_path_check
  check (avatar_path is null or split_part(avatar_path, '/', 1) = user_id::text);

drop policy if exists diary_photos_select on storage.objects;
create policy diary_photos_select on storage.objects for select to authenticated
using (
  bucket_id = 'diary-photos'
  and lower(auth.jwt()->>'email') in ('billlidc0427@gmail.com', 'cathy326717@gmail.com')
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.profiles as profile where profile.avatar_path = objects.name)
    or exists (
      select 1 from public.entries as entry
      where not entry.is_draft and entry.photo_paths @> array[objects.name]
    )
  )
);

drop policy if exists diary_photos_delete on storage.objects;
create policy diary_photos_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'diary-photos'
  and lower(auth.jwt()->>'email') in ('billlidc0427@gmail.com', 'cathy326717@gmail.com')
  and (storage.foldername(name))[1] = auth.uid()::text
  and not exists (select 1 from public.profiles as profile where profile.avatar_path = objects.name)
  and not exists (
    select 1 from public.entries as entry where entry.photo_paths @> array[objects.name]
  )
);

commit;
