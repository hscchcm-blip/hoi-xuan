import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoundRecord } from '../shared/types.js';
import type { StoredRoom } from './roomEngine.js';

export type LocalUpdateListener = (meta: { version: number; activeGame: string }) => void;

export interface KeepAliveResult {
  mode: 'supabase' | 'memory';
  activeRooms: number;
  prunedRooms: number;
  cutoffIso: string;
  checkedAt: string;
}

export interface RoomStore {
  readonly mode: 'supabase' | 'memory';
  readonly realtimeMode: 'supabase' | 'sse';
  getSupabasePublicConfig(): { url: string; publishableKey: string } | null;
  hasRoom(code: string): Promise<boolean>;
  getRoom(code: string): Promise<StoredRoom | null>;
  createRoom(room: StoredRoom): Promise<StoredRoom>;
  mutateRoom<T>(
    code: string,
    mutator: (room: StoredRoom) => { result: T; newRound?: RoundRecord }
  ): Promise<{ room: StoredRoom; result: T }>;
  keepAliveAndPrune(options?: {
    staleDays?: number;
    batchLimit?: number;
  }): Promise<KeepAliveResult>;
  subscribeLocal(code: string, listener: LocalUpdateListener): () => void;
}

/* ============================================================================
 * 1. SUPABASE POSTGRES + REALTIME BROADCAST STORE (Production on Vercel & Dev)
 * ============================================================================ */

interface RoomDbRow {
  code: string;
  version: number;
  state: StoredRoom;
}

export class SupabaseRoomStore implements RoomStore {
  public readonly mode = 'supabase' as const;
  public readonly realtimeMode = 'supabase' as const;

  private client: SupabaseClient;
  private url: string;
  private publishableKey: string;
  private localListeners = new Map<string, Set<LocalUpdateListener>>();

  constructor(url: string, secretKey: string, publishableKey: string) {
    this.url = url;
    this.publishableKey = publishableKey;
    this.client = createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  public getSupabasePublicConfig() {
    if (!this.url || !this.publishableKey) return null;
    return { url: this.url, publishableKey: this.publishableKey };
  }

  public async hasRoom(code: string): Promise<boolean> {
    const { data, error } = await this.client
      .from('rooms')
      .select('code')
      .eq('code', code.toUpperCase())
      .maybeSingle();
    if (error) {
      throw new Error(`Lỗi kết nối Supabase (rooms): ${error.message}`);
    }
    return Boolean(data);
  }

  public async getRoom(code: string): Promise<StoredRoom | null> {
    const { data, error } = await this.client
      .from('rooms')
      .select('code, version, state')
      .eq('code', code.toUpperCase())
      .maybeSingle<RoomDbRow>();
    if (error) {
      throw new Error(`Không đọc được phòng từ Supabase: ${error.message}`);
    }
    if (!data) return null;
    return { ...data.state, version: Number(data.version) };
  }

  public async createRoom(room: StoredRoom): Promise<StoredRoom> {
    const { error } = await this.client.from('rooms').insert({
      code: room.code,
      host_id: room.hostId,
      dealer_id: room.dealerId,
      active_game: room.activeGame,
      point_value_vnd: room.pointValueVnd,
      state: room,
      version: room.version,
    });
    if (error) {
      throw new Error(`Không tạo được phòng trong Supabase: ${error.message}`);
    }
    await this.broadcastRoomUpdate(room.code, room.version, room.activeGame);
    return room;
  }

  /**
   * Optimistic concurrency loop: safely handles simultaneous taps from multiple
   * phones without losing bets or corrupting balances.
   */
  public async mutateRoom<T>(
    code: string,
    mutator: (room: StoredRoom) => { result: T; newRound?: RoundRecord }
  ): Promise<{ room: StoredRoom; result: T }> {
    const upper = code.toUpperCase();
    const maxAttempts = 6;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const current = await this.getRoom(upper);
      if (!current) {
        throw new Error(`Không tìm thấy phòng ${upper}. Hãy kiểm tra lại mã phòng.`);
      }

      const expectedVersion = current.version;
      const working = structuredClone(current);
      const { result, newRound } = mutator(working);
      const nextVersion = expectedVersion + 1;
      working.version = nextVersion;

      const { data, error } = await this.client
        .from('rooms')
        .update({
          host_id: working.hostId,
          dealer_id: working.dealerId,
          active_game: working.activeGame,
          point_value_vnd: working.pointValueVnd,
          state: working,
          version: nextVersion,
        })
        .eq('code', upper)
        .eq('version', expectedVersion)
        .select('version')
        .maybeSingle();

      if (error) {
        throw new Error(`Lỗi lưu dữ liệu Supabase: ${error.message}`);
      }

      if (data) {
        // Persist completed round to normalized `round_history` table (best effort)
        if (newRound) {
          this.client
            .from('round_history')
            .insert({
              id: newRound.id,
              room_code: upper,
              round_number: newRound.roundNumber,
              game: newRound.game,
              summary: newRound.summary,
              deltas: newRound.deltas,
              point_value_vnd: working.pointValueVnd,
            })
            .then(({ error: histErr }) => {
              if (histErr) {
                console.warn('[round_history] insert warning:', histErr.message);
              }
            });
        }

        await this.broadcastRoomUpdate(upper, nextVersion, working.activeGame);
        return { room: working, result };
      }

      // Version conflict (another player updated at the exact same millisecond): brief backoff & retry
      await new Promise((r) => setTimeout(r, 25 + attempt * 20));
    }

    throw new Error('Phòng đang có nhiều thao tác cùng lúc, hãy bấm lại nhé!');
  }

  private async broadcastRoomUpdate(code: string, version: number, activeGame: string) {
    // Also notify any in-process SSE listeners (useful in local hybrid testing)
    const listeners = this.localListeners.get(code);
    if (listeners) {
      for (const fn of listeners) fn({ version, activeGame });
    }

    const channel = this.client.channel(`room:${code}`);
    try {
      await channel.httpSend('room_updated', {
        version,
        activeGame,
        updatedAt: Date.now(),
      });
    } catch (err) {
      console.warn(
        '[Supabase Realtime] broadcast failed:',
        err instanceof Error ? err.message : err
      );
    } finally {
      await this.client.removeChannel(channel).catch(() => {});
    }
  }

  public async keepAliveAndPrune(
    options: { staleDays?: number; batchLimit?: number } = {}
  ): Promise<KeepAliveResult> {
    const staleDays = Math.max(1, Math.min(365, Math.round(options.staleDays ?? 30)));
    const batchLimit = Math.max(1, Math.min(500, Math.round(options.batchLimit ?? 200)));
    const cutoffIso = new Date(Date.now() - staleDays * 86_400_000).toISOString();

    // 1. Find stale rooms via idx_rooms_updated_at (also counts as external PostgREST activity)
    const { data: staleRows, error: findErr } = await this.client
      .from('rooms')
      .select('code')
      .lt('updated_at', cutoffIso)
      .order('updated_at', { ascending: true })
      .limit(batchLimit);

    if (findErr) {
      throw new Error(`Supabase keep-alive query failed: ${findErr.message}`);
    }

    // 2. Delete up to batchLimit stale rooms in one short transaction (cascades to round_history)
    let prunedRooms = 0;
    const staleCodes = (staleRows ?? []).map((r) => String(r.code));
    if (staleCodes.length > 0) {
      const { count: deletedCount, error: delErr } = await this.client
        .from('rooms')
        .delete({ count: 'exact' })
        .in('code', staleCodes);
      if (delErr) {
        throw new Error(`Supabase stale room cleanup failed: ${delErr.message}`);
      }
      prunedRooms = deletedCount ?? staleCodes.length;
    }

    // 3. Lightweight HEAD count to verify DB health & active room tally
    const { count: activeCount, error: countErr } = await this.client
      .from('rooms')
      .select('code', { count: 'exact', head: true });

    if (countErr) {
      throw new Error(`Supabase active room count failed: ${countErr.message}`);
    }

    return {
      mode: 'supabase',
      activeRooms: activeCount ?? 0,
      prunedRooms,
      cutoffIso,
      checkedAt: new Date().toISOString(),
    };
  }

  public subscribeLocal(code: string, listener: LocalUpdateListener): () => void {
    const upper = code.toUpperCase();
    if (!this.localListeners.has(upper)) this.localListeners.set(upper, new Set());
    this.localListeners.get(upper)!.add(listener);
    return () => {
      this.localListeners.get(upper)?.delete(listener);
    };
  }
}

/* ============================================================================
 * 2. IN-MEMORY + SSE FALLBACK STORE (Offline Home Wi-Fi / Unit Tests)
 * ============================================================================ */

export class MemoryRoomStore implements RoomStore {
  public readonly mode = 'memory' as const;
  public readonly realtimeMode = 'sse' as const;

  private rooms = new Map<string, StoredRoom>();
  private listeners = new Map<string, Set<LocalUpdateListener>>();

  public getSupabasePublicConfig() {
    return null;
  }

  public async hasRoom(code: string): Promise<boolean> {
    return this.rooms.has(code.toUpperCase());
  }

  public async getRoom(code: string): Promise<StoredRoom | null> {
    const found = this.rooms.get(code.toUpperCase());
    return found ? structuredClone(found) : null;
  }

  public async createRoom(room: StoredRoom): Promise<StoredRoom> {
    const copy = structuredClone(room);
    this.rooms.set(copy.code.toUpperCase(), copy);
    this.notify(copy.code, copy.version, copy.activeGame);
    return structuredClone(copy);
  }

  public async mutateRoom<T>(
    code: string,
    mutator: (room: StoredRoom) => { result: T; newRound?: RoundRecord }
  ): Promise<{ room: StoredRoom; result: T }> {
    const upper = code.toUpperCase();
    const existing = this.rooms.get(upper);
    if (!existing) {
      throw new Error(`Không tìm thấy phòng ${upper}. Hãy kiểm tra lại mã phòng.`);
    }

    const working = structuredClone(existing);
    const { result } = mutator(working);
    working.version += 1;
    this.rooms.set(upper, working);
    this.notify(upper, working.version, working.activeGame);
    return { room: structuredClone(working), result };
  }

  private notify(code: string, version: number, activeGame: string) {
    const set = this.listeners.get(code.toUpperCase());
    if (!set) return;
    for (const fn of set) fn({ version, activeGame });
  }

  public async keepAliveAndPrune(
    options: { staleDays?: number; batchLimit?: number } = {}
  ): Promise<KeepAliveResult> {
    const staleDays = Math.max(1, Math.min(365, Math.round(options.staleDays ?? 30)));
    const batchLimit = Math.max(1, Math.min(500, Math.round(options.batchLimit ?? 200)));
    const cutoffMs = Date.now() - staleDays * 86_400_000;
    const cutoffIso = new Date(cutoffMs).toISOString();

    let prunedRooms = 0;
    for (const [code, room] of this.rooms.entries()) {
      if (prunedRooms >= batchLimit) break;
      if (room.lastActivityAt < cutoffMs) {
        this.rooms.delete(code);
        this.listeners.delete(code);
        prunedRooms += 1;
      }
    }

    return {
      mode: 'memory',
      activeRooms: this.rooms.size,
      prunedRooms,
      cutoffIso,
      checkedAt: new Date().toISOString(),
    };
  }

  public subscribeLocal(code: string, listener: LocalUpdateListener): () => void {
    const upper = code.toUpperCase();
    if (!this.listeners.has(upper)) this.listeners.set(upper, new Set());
    this.listeners.get(upper)!.add(listener);
    return () => {
      this.listeners.get(upper)?.delete(listener);
    };
  }
}

/* ============================================================================
 * FACTORY (Auto-detects Supabase env vars, falls back to Memory + SSE offline)
 * ============================================================================ */

let cachedStore: RoomStore | null = null;

export function getRoomStore(): RoomStore {
  if (cachedStore) return cachedStore;

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (url && secretKey) {
    cachedStore = new SupabaseRoomStore(url, secretKey, publishableKey);
  } else {
    cachedStore = new MemoryRoomStore();
  }

  return cachedStore;
}
