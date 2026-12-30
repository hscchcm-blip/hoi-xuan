-- ============================================================================
-- HỘI XUÂN — Tuỳ chọn pg_cron dọn phòng cũ trực tiếp trong Supabase Postgres
-- ============================================================================
-- LƯU Ý QUAN TRỌNG VỀ GÓI SUPABASE FREE:
-- `pg_cron` chạy nội bộ bên trong Postgres nên KHÔNG ngăn Supabase tự pause
-- (ngủ đông) sau 7 ngày không có request từ bên ngoài.
-- Việc chống ngủ đông + dọn phòng cũ ĐÃ ĐƯỢC CẤU HÌNH TỰ ĐỘNG qua Vercel
-- Schedule (`api/jobs/supabase-keepalive.ts`, chạy mỗi ngày lúc 09:00 giờ VN).
--
-- Bạn CHỈ cần chạy file SQL này trong Supabase SQL Editor nếu muốn có thêm
-- tác vụ `pg_cron` dọn phòng trực tiếp ở tầng database (không bắt buộc).
-- ============================================================================

create extension if not exists pg_cron;

-- Hàm dọn phòng quá hạn theo từng lô ngắn (tránh lock lâu, khoá search_path)
create or replace function public.prune_stale_rooms(
  retention_days integer default 30,
  batch_limit integer default 200
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  safe_days integer := greatest(1, least(365, coalesce(retention_days, 30)));
  safe_limit integer := greatest(1, least(500, coalesce(batch_limit, 200)));
  deleted_count integer := 0;
begin
  set local statement_timeout = '10s';

  with stale as (
    select code
    from public.rooms
    where updated_at < now() - make_interval(days => safe_days)
    order by updated_at asc
    limit safe_limit
  )
  delete from public.rooms r
  using stale s
  where r.code = s.code;

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

-- Tuyệt đối không mở hàm dọn dữ liệu cho role công khai (anon / authenticated)
revoke all on function public.prune_stale_rooms(integer, integer) from public, anon, authenticated;
grant execute on function public.prune_stale_rooms(integer, integer) to service_role;

-- Đăng ký lịch pg_cron chạy mỗi ngày lúc 02:15 UTC (09:15 giờ VN), chạy lại an toàn
do $$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'hoi_xuan_prune_stale_rooms'
  limit 1;

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;
end;
$$;

select cron.schedule(
  'hoi_xuan_prune_stale_rooms',
  '15 2 * * *',
  $$ select public.prune_stale_rooms(30, 200); $$
);
