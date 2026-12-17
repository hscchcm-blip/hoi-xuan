import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fetchServerInfo } from './api';

let supabaseBrowserClient: SupabaseClient | null = null;
let supabaseClientKey = '';

async function resolveSupabaseClient(): Promise<SupabaseClient | null> {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const envKey = (
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
  )?.trim();

  let url = envUrl || '';
  let key = envKey || '';

  if (!url || !key) {
    const info = await fetchServerInfo();
    if (info?.supabasePublicConfig) {
      url = info.supabasePublicConfig.url;
      key = info.supabasePublicConfig.publishableKey;
    }
  }

  if (!url || !key) return null;

  const combo = `${url}|${key}`;
  if (!supabaseBrowserClient || supabaseClientKey !== combo) {
    supabaseBrowserClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 10 } },
    });
    supabaseClientKey = combo;
  }
  return supabaseBrowserClient;
}

/**
 * Subscribes to realtime room updates:
 * - Production / Vercel / Supabase: Supabase Realtime Broadcast channel `room:<CODE>`
 * - Offline Home Wi-Fi (no Supabase env vars): Local SSE `/api/rooms/<CODE>/events`
 * Also automatically refreshes on mobile screen wake (`visibilitychange`) and `online`.
 */
export function subscribeToRoom(
  roomCode: string,
  onUpdate: () => void,
  onConnectionChange: (connected: boolean) => void
): () => void {
  const upper = roomCode.toUpperCase();
  let disposed = false;
  let cleanupTransport: (() => void) | null = null;
  let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
  let isRealtimeHealthy = false;

  const triggerUpdate = () => {
    if (!disposed) onUpdate();
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      triggerUpdate();
    }
  };

  const handleOnline = () => {
    triggerUpdate();
  };

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('online', handleOnline);

  // Safety fallback sync only if realtime transport drops momentarily
  fallbackPollTimer = setInterval(() => {
    if (!disposed && !isRealtimeHealthy && document.visibilityState === 'visible') {
      triggerUpdate();
    }
  }, 6000);

  resolveSupabaseClient().then((supabase) => {
    if (disposed) return;

    if (supabase) {
      const channel = supabase
        .channel(`room:${upper}`, {
          config: { broadcast: { self: false } },
        })
        .on('broadcast', { event: 'room_updated' }, () => {
          triggerUpdate();
        })
        .subscribe((status) => {
          if (disposed) return;
          const ok = status === 'SUBSCRIBED';
          isRealtimeHealthy = ok;
          onConnectionChange(ok);
          if (ok) triggerUpdate();
        });

      cleanupTransport = () => {
        supabase.removeChannel(channel).catch(() => {});
      };
    } else {
      // Offline Home Wi-Fi fallback: Native Server-Sent Events
      const es = new EventSource(`/api/rooms/${encodeURIComponent(upper)}/events`);
      es.addEventListener('connected', () => {
        if (disposed) return;
        isRealtimeHealthy = true;
        onConnectionChange(true);
      });
      es.addEventListener('room_updated', () => {
        triggerUpdate();
      });
      es.onerror = () => {
        if (disposed) return;
        isRealtimeHealthy = false;
        onConnectionChange(false);
      };
      cleanupTransport = () => {
        es.close();
      };
    }
  });

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('online', handleOnline);
    if (fallbackPollTimer) clearInterval(fallbackPollTimer);
    if (cleanupTransport) cleanupTransport();
  };
}
