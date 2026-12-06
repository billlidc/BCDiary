-- Run once in the Supabase SQL Editor to enable comment deletion.
drop policy if exists "comments_delete_policy" on public.comments;
create policy "comments_delete_policy"
on public.comments
for delete
to authenticated
using (
  auth.uid() = user_id
  and lower(auth.jwt()->>'email') in (
    'billlidc0427@gmail.com',
    'cathy326717@gmail.com'
  )
);
