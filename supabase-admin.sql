-- Stock Signal admin tools. Run this once in Supabase › SQL Editor, AFTER supabase-setup.sql.
-- Only accounts listed in public.admins can use these functions; everyone else gets "Not allowed".

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;
drop policy if exists "See own admin row" on public.admins;
create policy "See own admin row" on public.admins for select using (auth.uid() = user_id);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.admin_list_users()
returns table(id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
              confirmed boolean, banned boolean, is_admin boolean, holdings int, watchlist int, saved_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  return query
  select u.id, u.email::text, u.created_at, u.last_sign_in_at,
         u.email_confirmed_at is not null,
         coalesce(u.banned_until > now(), false),
         exists(select 1 from public.admins a where a.user_id = u.id),
         coalesce(jsonb_array_length(case when jsonb_typeof(d.data->'ss.port') = 'array' then d.data->'ss.port' end), 0),
         coalesce(jsonb_array_length(case when jsonb_typeof(d.data->'ss.list') = 'array' then d.data->'ss.list' end), 0),
         d.updated_at
  from auth.users u
  left join public.user_data d on d.user_id = u.id
  order by u.created_at desc;
end $$;

create or replace function public.admin_delete_user(target uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  if target = auth.uid() then raise exception 'You can''t delete your own admin account here'; end if;
  delete from auth.users where id = target;
end $$;

create or replace function public.admin_set_banned(target uuid, ban boolean) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  if target = auth.uid() then raise exception 'You can''t block your own admin account'; end if;
  update auth.users set banned_until = case when ban then now() + interval '100 years' else null end where id = target;
end $$;

create or replace function public.admin_clear_data(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  delete from public.user_data where user_id = target;
end $$;

revoke all on function public.admin_list_users() from public, anon;
revoke all on function public.admin_delete_user(uuid) from public, anon;
revoke all on function public.admin_set_banned(uuid, boolean) from public, anon;
revoke all on function public.admin_clear_data(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.admin_set_banned(uuid, boolean) to authenticated;
grant execute on function public.admin_clear_data(uuid) to authenticated;

-- Make yourself the admin: create your account in the app first, then put your email below and run just this line.
-- The admins list is only read through the functions above
revoke all on table public.admins from anon, authenticated;

-- insert into public.admins (user_id) select id from auth.users where email = 'YOUR-EMAIL@example.com';
