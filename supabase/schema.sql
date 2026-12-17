-- ============================================================================
-- HỘI XUÂN — Schema Supabase Postgres (An toàn RLS, chống gian lận soi bài)
-- ============================================================================
-- Hướng dẫn: Mở Supabase Dashboard -> SQL Editor -> New query -> Dán toàn bộ
-- nội dung file này và bấm Run.
-- ============================================================================

-- 1. Bảng lưu trạng thái phòng chơi realtime (có version cho optimistic locking)
create table if not exists public.rooms (
  code text primary key check (char_length(code) between 3 and 8),
  host_id text not null,
  dealer_id text not null,
  active_game text not null default 'lobby'
    check (active_game in ('lobby', 'baucua', 'loto', 'xidach', 'baicao')),
  point_value_vnd integer not null default 1000 check (point_value_vnd >= 100),
  state jsonb not null,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rooms_updated_at
  on public.rooms (updated_at desc);

-- 2. Bảng lịch sử từng ván đấu (lưu bền vững để tra cứu / thống kê cả mùa Tết)
create table if not exists public.round_history (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(code) on delete cascade,
  round_number integer not null,
  game text not null check (game in ('baucua', 'loto', 'xidach', 'baicao')),
  summary text not null,
  deltas jsonb not null,
  point_value_vnd integer not null default 1000,
  created_at timestamptz not null default now()
);

create index if not exists idx_round_history_room_created
  on public.round_history (room_code, created_at desc);

-- 3. Trigger tự động cập nhật updated_at (SECURITY INVOKER, khoá search_path)
create or replace function public.set_rooms_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_rooms_updated_at on public.rooms;
create trigger trg_rooms_updated_at
before update on public.rooms
for each row
execute function public.set_rooms_updated_at();

-- 4. Bật Row Level Security (RLS) bắt buộc trên mọi bảng public
alter table public.rooms enable row level security;
alter table public.round_history enable row level security;

-- LƯU Ý BẢO MẬT QUAN TRỌNG:
-- Không tạo policy cho role anon/authenticated trên bảng rooms & round_history!
-- Lý do: cột rooms.state chứa bộ bài chưa chia và bài úp của Xì Dách / Bài Cào.
-- Toàn bộ thao tác đọc/ghi đi qua Vercel API (dùng Secret Key / service_role),
-- lọc sạch bài bí mật cho từng người chơi trước khi trả về, và phát tín hiệu
-- cập nhật realtime qua Supabase Realtime Broadcast (không lộ nội dung bài).

revoke all on public.rooms from anon, authenticated;
revoke all on public.round_history from anon, authenticated;

-- Cấp quyền riêng cho role backend (`service_role` / `sb_secret_...`) qua Data API
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.rooms to service_role;
grant select, insert, update, delete on table public.round_history to service_role;
