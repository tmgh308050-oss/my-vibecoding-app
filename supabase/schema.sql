create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'employee',
  is_active boolean not null default false,
  email text not null default '',
  created_at timestamptz not null default now()
);

alter table public.user_roles
  add column if not exists is_active boolean not null default false,
  add column if not exists email text not null default '',
  add column if not exists created_at timestamptz not null default now();

alter table public.user_roles drop constraint if exists user_roles_role_check;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_roles_role_allowed'
      and conrelid = 'public.user_roles'::regclass
  ) then
    alter table public.user_roles
      add constraint user_roles_role_allowed check (role in ('admin', 'employee'));
  end if;
end
$$;

create table if not exists public.certification_records (
  id uuid primary key default gen_random_uuid(),
  location text not null check (char_length(trim(location)) between 1 and 160),
  performed_on date not null,
  appliance_name text not null default '未指定' check (char_length(trim(appliance_name)) between 1 and 160),
  notes text check (notes is null or char_length(notes) <= 1000),
  photo_path text not null,
  photo_name text not null,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

alter table public.certification_records
  add column if not exists appliance_name text;

update public.certification_records
set appliance_name = '未指定'
where appliance_name is null;

alter table public.certification_records
  alter column appliance_name set default '未指定',
  alter column appliance_name set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'certification_records_appliance_name_length'
      and conrelid = 'public.certification_records'::regclass
  ) then
    alter table public.certification_records
      add constraint certification_records_appliance_name_length
      check (char_length(trim(appliance_name)) between 1 and 160);
  end if;
end
$$;

create index if not exists certification_records_performed_on_idx
  on public.certification_records (performed_on desc, created_at desc);
create index if not exists certification_records_created_by_idx
  on public.certification_records (created_by);

update public.user_roles
set is_active = true
where role = 'admin';

update public.user_roles roles
set email = coalesce(users.email, '')
from auth.users users
where roles.user_id = users.id
  and roles.email = '';

create or replace function public.register_new_employee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_roles (user_id, role, is_active, email)
  values (new.id, 'employee', false, coalesce(new.email, ''))
  on conflict (user_id) do update
    set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.register_new_employee();

insert into public.user_roles (user_id, role, is_active, email)
select id, 'employee', false, coalesce(email, '')
from auth.users
on conflict (user_id) do update
  set email = case
    when public.user_roles.email = '' then excluded.email
    else public.user_roles.email
  end;

alter table public.user_roles enable row level security;
alter table public.certification_records enable row level security;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and is_active
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = 'admin'
      and is_active
  );
$$;

revoke all on function public.is_active_user() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_admin() to authenticated;

drop policy if exists "Admins can read their own role" on public.user_roles;
drop policy if exists "Users can read permitted roles" on public.user_roles;
create policy "Users can read permitted roles"
  on public.user_roles for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "Admins can update employee access" on public.user_roles;
create policy "Admins can update employee access"
  on public.user_roles for update
  to authenticated
  using (
    (select public.is_admin())
    and role = 'employee'
    and user_id <> (select auth.uid())
  )
  with check (
    (select public.is_admin())
    and role = 'employee'
    and user_id <> (select auth.uid())
  );

drop policy if exists "Admins can manage certification records" on public.certification_records;
drop policy if exists "Active users can read permitted records" on public.certification_records;
create policy "Active users can read permitted records"
  on public.certification_records for select
  to authenticated
  using (
    (select public.is_active_user())
    and (created_by = (select auth.uid()) or (select public.is_admin()))
  );

drop policy if exists "Active users can create own records" on public.certification_records;
create policy "Active users can create own records"
  on public.certification_records for insert
  to authenticated
  with check (
    (select public.is_active_user())
    and created_by = (select auth.uid())
  );

drop policy if exists "Active users can update permitted records" on public.certification_records;
create policy "Active users can update permitted records"
  on public.certification_records for update
  to authenticated
  using (
    (select public.is_active_user())
    and (created_by = (select auth.uid()) or (select public.is_admin()))
  )
  with check (
    (select public.is_active_user())
    and (created_by = (select auth.uid()) or (select public.is_admin()))
  );

drop policy if exists "Active users can delete permitted records" on public.certification_records;
create policy "Active users can delete permitted records"
  on public.certification_records for delete
  to authenticated
  using (
    (select public.is_active_user())
    and (created_by = (select auth.uid()) or (select public.is_admin()))
  );

grant select, update on public.user_roles to authenticated;
grant select, insert, update, delete on public.certification_records to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'certification-photos',
  'certification-photos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can read certification photos" on storage.objects;
drop policy if exists "Admins can upload certification photos" on storage.objects;
drop policy if exists "Admins can delete certification photos" on storage.objects;
drop policy if exists "Active users can read permitted certification photos" on storage.objects;
drop policy if exists "Active users can upload own certification photos" on storage.objects;
drop policy if exists "Active users can delete permitted certification photos" on storage.objects;

create policy "Active users can read permitted certification photos"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'certification-photos'
    and (select public.is_active_user())
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

create policy "Active users can upload own certification photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'certification-photos'
    and (select public.is_active_user())
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

create policy "Active users can delete permitted certification photos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'certification-photos'
    and (select public.is_active_user())
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );
