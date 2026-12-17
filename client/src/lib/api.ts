import type { BankInfo, RoomPublicState, ServerNetworkInfo } from '@shared/types';
import { getPlayerToken } from './session';

export interface ApiResult {
  ok: boolean;
  error?: string;
  code?: string;
  playerId?: string;
  state?: RoomPublicState;
}

type StateSink = (state: RoomPublicState) => void;
let activeStateSink: StateSink | null = null;
let cachedServerInfoPromise: Promise<ServerNetworkInfo | null> | null = null;

export function setRoomStateSink(sink: StateSink | null) {
  activeStateSink = sink;
}

export function fetchServerInfo(): Promise<ServerNetworkInfo | null> {
  if (!cachedServerInfoPromise) {
    cachedServerInfoPromise = fetch('/api/server-info')
      .then((r) => (r.ok ? (r.json() as Promise<ServerNetworkInfo>) : null))
      .catch(() => null);
  }
  return cachedServerInfoPromise;
}

async function requestJson(url: string, init?: RequestInit): Promise<ApiResult> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'x-player-token': getPlayerToken(),
        ...(init?.headers || {}),
      },
    });
    const data = (await res.json().catch(() => ({}))) as ApiResult;
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || `Lỗi máy chủ (${res.status})`,
      };
    }
    if (data.state && activeStateSink) {
      activeStateSink(data.state);
    }
    return data;
  } catch {
    return {
      ok: false,
      error: 'Không kết nối được tới máy chủ. Kiểm tra lại mạng nhé!',
    };
  }
}

export function apiCreateRoom(payload: {
  name: string;
  avatarId?: string;
  pointValueVnd?: number;
  bankInfo?: BankInfo;
}): Promise<ApiResult> {
  return requestJson('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      playerToken: getPlayerToken(),
    }),
  });
}

export function apiJoinRoom(
  code: string,
  payload: {
    name: string;
    avatarId?: string;
    bankInfo?: BankInfo;
  }
): Promise<ApiResult> {
  return requestJson(`/api/rooms/${encodeURIComponent(code.toUpperCase())}/join`, {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      playerToken: getPlayerToken(),
    }),
  });
}

export function apiFetchRoomState(
  code: string,
  mode: 'player' | 'tv' = 'player'
): Promise<ApiResult> {
  const qs = mode === 'tv' ? '?mode=tv' : '';
  return requestJson(`/api/rooms/${encodeURIComponent(code.toUpperCase())}/state${qs}`, {
    method: 'GET',
    cache: 'no-store',
  });
}

export function emitRoomAction(
  action: string,
  payload: Record<string, unknown>
): Promise<ApiResult> {
  const code = String(payload.code || '').toUpperCase();
  const rest = { ...payload };
  delete rest.code;
  return requestJson(`/api/rooms/${encodeURIComponent(code)}/action`, {
    method: 'POST',
    body: JSON.stringify({
      action,
      payload: rest,
      playerToken: getPlayerToken(),
    }),
  });
}
