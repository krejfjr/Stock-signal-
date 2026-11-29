-- Stock Signal: one private row of saved data per account
create table if not exists public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
create policy "Read own data" on public.user_data for select using (auth.uid() = user_id);
create policy "Add own data" on public.user_data for insert with check (auth.uid() = user_id);
create policy "Change own data" on public.user_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Delete own data" on public.user_data for delete using (auth.uid() = user_id);

-- Newer Supabase projects don't grant table access automatically: signed-in users need it
-- (row-level security above still limits each person to their own row)
revoke all on table public.user_data from anon, authenticated;
grant select, insert, update, delete on table public.user_data to authenticated;

-- The server sets the save time, so a device with the wrong clock can't overwrite newer data
create or replace function public.user_data_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.user_data_touch() from public, anon, authenticated;
drop trigger if exists user_data_touch on public.user_data;
create trigger user_data_touch before insert or update on public.user_data
for each row execute function public.user_data_touch();

-- Each account's saved data must be a JSON object under about 1 MB
alter table public.user_data drop constraint if exists user_data_size;
alter table public.user_data add constraint user_data_size
  check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 1000000);
