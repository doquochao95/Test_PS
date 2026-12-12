-- Tạo bảng lưu cache đội hình & skill đối thủ Arena dùng chung cho mọi user
create table if not exists public.arena_opponent_cache (
  user_id text primary key,
  name text not null default '',
  elo integer not null default 0,
  rounds jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Bật Row Level Security: cho phép mọi người đọc, chỉ cho phép ghi qua RPC merge an toàn
alter table public.arena_opponent_cache enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.arena_opponent_cache to anon, authenticated;

drop policy if exists "public_read_arena_cache" on public.arena_opponent_cache;
create policy "public_read_arena_cache"
  on public.arena_opponent_cache
  for select
  to anon, authenticated
  using (true);

-- RPC merge từng round ('1', '2', '3') để trận thắng/thua 2-0 không làm mất dữ liệu Đội #3 đã lưu trước đó
create or replace function public.upsert_arena_opponent(
  p_user_id text,
  p_name text,
  p_elo integer,
  p_rounds jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := trim(coalesce(p_user_id, ''));
  v_clean_rounds jsonb := '{}'::jsonb;
  v_k text;
begin
  if v_uid = '' or length(v_uid) > 120 then
    raise exception 'Invalid user_id';
  end if;
  if p_rounds is null or jsonb_typeof(p_rounds) <> 'object' then
    raise exception 'Invalid rounds payload';
  end if;

  -- Chỉ giữ lại các key round hợp lệ ('1', '2', '3') có mảng rồng không rỗng
  foreach v_k in array array['1', '2', '3'] loop
    if (p_rounds ? v_k) and jsonb_typeof(p_rounds -> v_k) = 'array' and jsonb_array_length(p_rounds -> v_k) > 0 then
      v_clean_rounds := v_clean_rounds || jsonb_build_object(v_k, p_rounds -> v_k);
    end if;
  end loop;

  if v_clean_rounds = '{}'::jsonb then
    return;
  end if;

  insert into public.arena_opponent_cache (user_id, name, elo, rounds, updated_at)
  values (
    v_uid,
    left(coalesce(nullif(trim(p_name), ''), v_uid), 120),
    greatest(0, coalesce(p_elo, 0)),
    v_clean_rounds,
    now()
  )
  on conflict (user_id) do update
  set
    name = coalesce(nullif(trim(excluded.name), ''), arena_opponent_cache.name),
    elo = case when excluded.elo > 0 then excluded.elo else arena_opponent_cache.elo end,
    rounds = coalesce(arena_opponent_cache.rounds, '{}'::jsonb) || excluded.rounds,
    updated_at = now();
end;
$$;

grant execute on function public.upsert_arena_opponent(text, text, integer, jsonb) to anon, authenticated;

-- ============================================================================
-- TÙY CHỌN: Bucket nhạc nền BGM (Supabase Storage) cho Trợ Lý Dragon Realm
-- Sau khi chạy, vào Storage -> bucket "bgm" để upload file .mp3 / .ogg / .wav
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('bgm', 'bgm', true)
on conflict (id) do update set public = true;

drop policy if exists "public_list_bgm" on storage.objects;
create policy "public_list_bgm"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'bgm');
