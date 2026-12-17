import type { BankInfo } from '@shared/types';

const TOKEN_KEY = 'hoixuan_player_token';
const PROFILE_KEY = 'hoixuan_player_profile';

export interface SavedProfile {
  name: string;
  avatarId: string;
  bankInfo?: BankInfo;
}

export function getPlayerToken(): string {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    token =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `tk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(TOKEN_KEY, token);
  }
  return token;
}

export function getSavedProfile(): SavedProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedProfile;
      return {
        name: parsed.name || '',
        avatarId: parsed.avatarId || 'ga',
        bankInfo: parsed.bankInfo,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { name: '', avatarId: 'ga' };
}

export function saveProfile(profile: SavedProfile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}
