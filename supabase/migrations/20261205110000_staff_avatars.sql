-- Хранилище staff-avatars создаётся через Storage.
-- Private bucket.
-- Maximum file size: 2 MB.
-- MIME types: image/jpeg, image/png, image/webp.

begin;

create policy "staff_avatar_read"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'staff-avatars'
  and name = ((select auth.uid())::text || '/avatar')
  and (select public.is_active_staff())
);

create policy "staff_avatar_insert"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'staff-avatars'
  and name = ((select auth.uid())::text || '/avatar')
  and (select public.is_active_staff())
);

create policy "staff_avatar_update"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'staff-avatars'
  and name = ((select auth.uid())::text || '/avatar')
  and (select public.is_active_staff())
)
with check (
  bucket_id = 'staff-avatars'
  and name = ((select auth.uid())::text || '/avatar')
  and (select public.is_active_staff())
);

create policy "staff_avatar_delete"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'staff-avatars'
  and name = ((select auth.uid())::text || '/avatar')
  and (select public.is_active_staff())
);

commit;