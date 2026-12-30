import { handleSchedule } from '@vercel/schedules';
import { metric } from '@vercel/functions';
import { getRoomStore } from '../../server/store.js';

function parseRetentionDays(): number {
  const raw = Number(process.env.ROOM_RETENTION_DAYS);
  if (!Number.isFinite(raw) || raw < 1) return 30;
  return Math.min(365, Math.round(raw));
}

/**
 * Private Vercel Schedule function (triggered via `schedule/v1beta` in vercel.json).
 * Runs daily at 09:00 Asia/Ho_Chi_Minh:
 * 1. Pings Supabase Data API externally so Supabase Free never auto-pauses after 7 idle days.
 * 2. Prunes stale rooms inactive for > ROOM_RETENTION_DAYS (default 30 days) in short batches.
 */
export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  const store = getRoomStore();
  const staleDays = parseRetentionDays();

  if (process.env.VERCEL && store.mode !== 'supabase') {
    metric('supabase.keepalive.run', 1, { outcome: 'misconfigured', mode: store.mode });
    throw new Error(
      'SUPABASE_URL / SUPABASE_SECRET_KEY chưa được cấu hình trên Vercel Environment Variables.'
    );
  }

  try {
    const res = await store.keepAliveAndPrune({ staleDays, batchLimit: 200 });
    const durationMs = Math.round(performance.now() - startedAt);

    metric('supabase.keepalive.run', 1, { outcome: 'success', mode: res.mode });
    metric('supabase.keepalive.duration_ms', durationMs, {
      outcome: 'success',
      mode: res.mode,
    });
    metric('supabase.keepalive.rooms_pruned', res.prunedRooms, { mode: res.mode });

    console.log(
      `[supabase-keepalive] ok executionId=${metadata.executionId} scheduledAt=${metadata.scheduledAt.toISOString()} mode=${res.mode} activeRooms=${res.activeRooms} prunedRooms=${res.prunedRooms} staleDays=${staleDays} durationMs=${durationMs}`
    );
  } catch (err) {
    const durationMs = Math.round(performance.now() - startedAt);
    metric('supabase.keepalive.run', 1, { outcome: 'error', mode: store.mode });
    metric('supabase.keepalive.duration_ms', durationMs, {
      outcome: 'error',
      mode: store.mode,
    });
    throw err;
  }
});
