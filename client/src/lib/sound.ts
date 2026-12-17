import { fetchServerInfo } from './api';

export interface VoiceOption {
  id: string;
  label: string;
  group: 'troupe' | 'south' | 'central' | 'north';
}

export const VOICE_OPTIONS: VoiceOption[] = [
  // Chế độ xoay tua nhiều MC (khuyên dùng)
  { id: 'auto', label: 'Đổi 20 MC (3 Miền · Tự động)', group: 'troupe' },
  { id: 'mix-fun', label: 'Đội Tấu Hài (Cực lầy · Vui nhộn)', group: 'troupe' },
  { id: 'mix-south', label: 'Gánh Lô Tô Miền Nam & Tây', group: 'troupe' },
  { id: 'mix-central', label: 'Đội MC Miền Trung & Huế', group: 'troupe' },
  { id: 'mix-north', label: 'Đội MC Miền Bắc', group: 'troupe' },

  // Miền Nam & Miền Tây
  { id: 'tram-anh', label: 'Trâm Anh · Miền Tây', group: 'south' },
  { id: 'mai-be-phuong', label: 'Mai Bé Phương · Nam vui nhộn', group: 'south' },
  { id: 'adam-top-top', label: 'Adam Tốp Tốp · Nam tấu hề', group: 'south' },
  { id: 'adam-2', label: 'Adam Hài · Nam pha trò', group: 'south' },
  { id: 'the-anh', label: 'Thế Anh · Nam hùng hồn', group: 'south' },
  { id: 'dang-quan', label: 'Đăng Quân · Nam sôi động', group: 'south' },
  { id: 'tuong-vy', label: 'Tưởng Vy · Nam ngọt ngào', group: 'south' },
  { id: 'binh-bon', label: 'Bình Bon · Nam lầy lội', group: 'south' },
  { id: 'my-meo', label: 'My Méo · Nam nhí nhảnh', group: 'south' },

  // Miền Trung
  { id: 'yen-nhi-hue', label: 'Yến Nhi · Giọng Huế dịu dàng', group: 'central' },
  { id: 'trung-anh', label: 'Trung Anh · Giọng Huế lanh lợi', group: 'central' },
  { id: 'trung-dung', label: 'Trung Dũng · Bình Định', group: 'central' },
  { id: 'thanh-sen', label: 'Thành Sen · Hà Tĩnh', group: 'central' },

  // Miền Bắc
  { id: 'chau-thao', label: 'Châu Thảo · Bắc hoạt ngôn', group: 'north' },
  { id: 'ban-mai', label: 'Ban Mai · Bắc chuẩn MC', group: 'north' },
  { id: 'nho-ngot-ngao', label: 'Nhỏ Ngọt Ngào · Bắc siêu vui', group: 'north' },
  { id: 'nam-nung-niu', label: 'Nam Bựa · Bắc cà khịa hài', group: 'north' },
  { id: 'thien-minh', label: 'Thiện Minh · Bắc truyền cảm', group: 'north' },
  { id: 'thai-duy-binh', label: 'Thái Duy Bình · Bắc khí thế', group: 'north' },
  { id: 'ngoc-tuan', label: 'Ngọc Tuấn · Bắc trầm ấm', group: 'north' },
];

const TROUPE_IDS = new Set(['auto', 'mix-fun', 'mix-south', 'mix-central', 'mix-north']);

interface StaticVoiceManifest {
  engine: string;
  voice: string;
  lotoCount: number;
  cues: string[];
}

const VOICE_PREF_KEY = 'hoixuan_vieneu_voice';
const LOTO_BGM_KEY = 'hoixuan_loto_bgm';
const LOTO_BGM_VOL_KEY = 'hoixuan_loto_bgm_vol';
const MAX_BLOB_CACHE = 120;

let audioCtx: AudioContext | null = null;
let muted = false;
let voiceEnabled = true;
let activeAudioEl: HTMLAudioElement | null = null;
let speakSeq = 0;
let previewCounter = 0;

// Lô Tô looping BGM with automatic voice ducking
let lotoBgmEl: HTMLAudioElement | null = null;
let lotoBgmWantPlay = false;
let lotoBgmDucked = false;
let lotoBgmFadeTimer: number | null = null;
let lotoBgmUnlockAttached = false;

let staticManifestPromise: Promise<StaticVoiceManifest | null> | null = null;
const blobCache = new Map<string, string>();

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted(): boolean {
  return muted;
}

export function setSoundMuted(value: boolean) {
  muted = value;
  if (value) {
    stopCurrentVoice();
    if (lotoBgmEl) {
      try {
        lotoBgmEl.pause();
      } catch {
        // ignore
      }
    }
  } else if (lotoBgmWantPlay && isLotoBgmEnabled()) {
    tryPlayLotoBgm();
  }
}

export function isLotoBgmEnabled(): boolean {
  try {
    const raw = localStorage.getItem(LOTO_BGM_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setLotoBgmEnabled(enabled: boolean) {
  try {
    localStorage.setItem(LOTO_BGM_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
  if (!enabled) {
    if (lotoBgmEl) {
      try {
        lotoBgmEl.pause();
      } catch {
        // ignore
      }
    }
  } else if (lotoBgmWantPlay && !muted) {
    tryPlayLotoBgm();
  }
}

export function getLotoBgmVolume(): number {
  try {
    const raw = Number(localStorage.getItem(LOTO_BGM_VOL_KEY));
    if (Number.isFinite(raw) && raw >= 0.05 && raw <= 0.85) return raw;
  } catch {
    // ignore
  }
  return 0.26;
}

export function setLotoBgmVolume(vol: number) {
  const clamped = Math.max(0.05, Math.min(0.85, vol));
  try {
    localStorage.setItem(LOTO_BGM_VOL_KEY, String(clamped));
  } catch {
    // ignore
  }
  if (lotoBgmEl && !lotoBgmDucked) {
    fadeLotoBgmTo(clamped, 120);
  }
}

function getOrCreateLotoBgmEl(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!lotoBgmEl) {
    const el = new Audio('/audio/loto-bgm.mp3');
    el.loop = true;
    el.preload = 'none';
    el.volume = getLotoBgmVolume();
    lotoBgmEl = el;
  }
  return lotoBgmEl;
}

function fadeLotoBgmTo(targetVol: number, durationMs = 280) {
  if (!lotoBgmEl || typeof window === 'undefined') return;
  if (lotoBgmFadeTimer !== null) {
    window.clearInterval(lotoBgmFadeTimer);
    lotoBgmFadeTimer = null;
  }
  const el = lotoBgmEl;
  const startVol = el.volume;
  const diff = targetVol - startVol;
  if (Math.abs(diff) < 0.01) {
    el.volume = Math.max(0, Math.min(1, targetVol));
    return;
  }
  const steps = Math.max(4, Math.round(durationMs / 35));
  let step = 0;
  lotoBgmFadeTimer = window.setInterval(() => {
    step++;
    const next = startVol + (diff * step) / steps;
    el.volume = Math.max(0, Math.min(1, next));
    if (step >= steps && lotoBgmFadeTimer !== null) {
      window.clearInterval(lotoBgmFadeTimer);
      lotoBgmFadeTimer = null;
    }
  }, 35);
}

function setLotoBgmDuck(ducked: boolean) {
  lotoBgmDucked = ducked;
  if (!lotoBgmEl || lotoBgmEl.paused) return;
  const base = getLotoBgmVolume();
  const target = ducked ? Math.min(0.07, base * 0.25) : base;
  fadeLotoBgmTo(target, ducked ? 140 : 380);
}

function attachBgmUnlockOnGesture() {
  if (lotoBgmUnlockAttached || typeof window === 'undefined') return;
  lotoBgmUnlockAttached = true;
  const unlock = () => {
    lotoBgmUnlockAttached = false;
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    if (lotoBgmWantPlay && isLotoBgmEnabled() && !muted) {
      tryPlayLotoBgm();
    }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

function tryPlayLotoBgm() {
  if (muted || !isLotoBgmEnabled()) return;
  const el = getOrCreateLotoBgmEl();
  if (!el) return;
  const base = getLotoBgmVolume();
  el.volume = lotoBgmDucked ? Math.min(0.07, base * 0.25) : base;
  if (!el.paused) return;
  el.play().catch(() => {
    attachBgmUnlockOnGesture();
  });
}

/**
 * Starts or stops the looping Lô Tô carnival BGM.
 * Automatically ducks volume whenever a VieNeu MC voice speaks!
 */
export function syncLotoBgmPlayback(shouldPlay: boolean) {
  lotoBgmWantPlay = shouldPlay;
  if (!shouldPlay) {
    if (lotoBgmEl) {
      try {
        lotoBgmEl.pause();
        lotoBgmEl.currentTime = 0;
      } catch {
        // ignore
      }
    }
    return;
  }
  if (!muted && isLotoBgmEnabled()) {
    tryPlayLotoBgm();
  }
}

export function isVoiceEnabled(): boolean {
  return voiceEnabled;
}

export function setVoiceEnabled(value: boolean) {
  voiceEnabled = value;
  if (!value) stopCurrentVoice();
}

export function getSelectedVoiceId(): string {
  try {
    return localStorage.getItem(VOICE_PREF_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

export function setSelectedVoiceId(voiceId: string) {
  try {
    if (voiceId) localStorage.setItem(VOICE_PREF_KEY, voiceId);
    else localStorage.setItem(VOICE_PREF_KEY, 'auto');
  } catch {
    // ignore storage errors
  }
}

export function stopCurrentVoice() {
  speakSeq++;
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  setLotoBgmDuck(false);
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function getStaticManifest(): Promise<StaticVoiceManifest | null> {
  if (!staticManifestPromise) {
    staticManifestPromise = fetch('/audio/manifest.json')
      .then((r) => (r.ok ? (r.json() as Promise<StaticVoiceManifest>) : null))
      .catch(() => null);
  }
  return staticManifestPromise;
}

export async function getVoiceEngineStatus(): Promise<{
  mode: 'static' | 'vieneu-live' | 'browser';
  voice: string;
  canChooseVoice: boolean;
}> {
  const [manifest, serverInfo] = await Promise.all([
    getStaticManifest(),
    fetchServerInfo(),
  ]);
  const liveEnabled = Boolean(serverInfo?.tts?.vieneuEnabled);
  const preferred = getSelectedVoiceId();

  if (liveEnabled) {
    return {
      mode: 'vieneu-live',
      voice: preferred || 'auto',
      canChooseVoice: true,
    };
  }
  if (manifest && manifest.lotoCount >= 90) {
    return {
      mode: 'static',
      voice: manifest.voice,
      canChooseVoice: false,
    };
  }
  return {
    mode: 'browser',
    voice: manifest?.voice || 'tram-anh',
    canChooseVoice: false,
  };
}

function putBlobCache(url: string, objectUrl: string) {
  if (blobCache.size >= MAX_BLOB_CACHE) {
    const oldestKey = blobCache.keys().next().value;
    if (oldestKey) {
      const oldestVal = blobCache.get(oldestKey);
      blobCache.delete(oldestKey);
      if (oldestVal) {
        try {
          URL.revokeObjectURL(oldestVal);
        } catch {
          // ignore
        }
      }
    }
  }
  blobCache.set(url, objectUrl);
}

async function playAudioUrl(url: string, seq: number): Promise<boolean> {
  try {
    let playableUrl = blobCache.get(url);
    if (!playableUrl) {
      const res = await fetch(url);
      if (!res.ok) return false;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('audio') && !ct.includes('octet-stream')) return false;
      const blob = await res.blob();
      if (blob.size < 100) return false;
      playableUrl = URL.createObjectURL(blob);
      putBlobCache(url, playableUrl);
    }

    if (seq !== speakSeq || muted || !voiceEnabled) return true;

    const audio = new Audio(playableUrl);
    activeAudioEl = audio;
    setLotoBgmDuck(true);
    const restoreDuck = () => {
      if (activeAudioEl === audio) {
        activeAudioEl = null;
        setLotoBgmDuck(false);
      }
    };
    audio.addEventListener('ended', restoreDuck, { once: true });
    audio.addEventListener('error', restoreDuck, { once: true });
    await audio.play();
    return true;
  } catch {
    setLotoBgmDuck(false);
    return false;
  }
}

function speakWithBrowserVietnameseOnly(text: string) {
  if (muted || !voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    const voices = window.speechSynthesis.getVoices();
    // Only speak via browser TTS if a genuine Vietnamese voice exists (avoids robotic English accent!)
    const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
    if (!viVoice) return;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'vi-VN';
    utter.voice = viVoice;
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore
  }
}

/**
 * Smart multi-voice Vietnamese Lô Tô announcer:
 * - In `auto` / troupe modes with VieNeu live enabled: deterministically rotates across
 *   20 regional MCs and 4 lively Tết chant styles per (roundNumber, num) so ALL phones & TV
 *   in the room hit the exact same Vercel Edge CDN cached MP3 (1 API call, 0 duplication!).
 * - Automatically falls back to the instant static `/audio/loto/{num}.mp3` pack if offline or unavailable.
 */
export async function speakLotoNumber(num: number, chant: string, roundNumber = 1) {
  if (muted || !voiceEnabled || typeof window === 'undefined') return;
  stopCurrentVoice();
  const seq = speakSeq;

  const [manifest, serverInfo] = await Promise.all([
    getStaticManifest(),
    fetchServerInfo(),
  ]);
  if (seq !== speakSeq) return;

  const selected = getSelectedVoiceId() || 'auto';
  const liveEnabled = Boolean(serverInfo?.tts?.vieneuEnabled);
  const variant = Math.abs(roundNumber + num) % 4;
  const seed = Math.abs(roundNumber * 7 + num) % 20;

  // Fast path: if user pinned the static pack's exact voice and variant 0, play static MP3 immediately ($0)
  if (
    manifest &&
    manifest.lotoCount >= 90 &&
    selected === manifest.voice &&
    variant === 0
  ) {
    const ok = await playAudioUrl(`/audio/loto/${num}.mp3`, seq);
    if (ok) return;
  }

  // Live VieNeu multi-voice + multi-variant endpoint (Edge CDN cached immutable forever!)
  if (liveEnabled) {
    const ok = await playAudioUrl(
      `/api/tts/loto/${num}?voice=${encodeURIComponent(selected)}&v=${variant}&seed=${seed}`,
      seq
    );
    if (ok) return;
  }

  // Fallback to pre-generated static pack (instant, offline-safe)
  if (manifest && manifest.lotoCount >= 90) {
    const ok = await playAudioUrl(`/audio/loto/${num}.mp3`, seq);
    if (ok) return;
  }

  // Final fallback: genuine vi-VN browser voice
  if (seq === speakSeq) {
    speakWithBrowserVietnameseOnly(chant);
  }
}

export type GameAudioCueId =
  | 'welcome-tet'
  | 'welcome-tet-2'
  | 'welcome-tet-3'
  | 'welcome-tet-4'
  | 'start-loto'
  | 'start-loto-2'
  | 'start-loto-3'
  | 'kinh'
  | 'kinh-2'
  | 'baucua-shake-1'
  | 'baucua-shake-2'
  | 'baucua-shake-3'
  | 'baucua-shake-4'
  | 'mo-bat'
  | 'mo-bat-2'
  | 'xidach-deal-1'
  | 'xidach-deal-2'
  | 'xidach-deal-3'
  | 'xidach-deal-4'
  | 'xidach-instant'
  | 'xidach-instant-2'
  | 'xidach-ngulinh'
  | 'xidach-ngulinh-2'
  | 'baicao-deal-1'
  | 'baicao-deal-2'
  | 'baicao-deal-3'
  | 'baicao-deal-4'
  | 'loto-approved';

const CUE_GROUPS: Record<string, GameAudioCueId[]> = {
  welcome: ['welcome-tet', 'welcome-tet-2', 'welcome-tet-3', 'welcome-tet-4'],
  'start-loto': ['start-loto', 'start-loto-2', 'start-loto-3'],
  kinh: ['kinh', 'kinh-2'],
  'baucua-shake': ['baucua-shake-1', 'baucua-shake-2', 'baucua-shake-3', 'baucua-shake-4'],
  'mo-bat': ['mo-bat', 'mo-bat-2'],
  'xidach-deal': ['xidach-deal-1', 'xidach-deal-2', 'xidach-deal-3', 'xidach-deal-4'],
  'xidach-instant': ['xidach-instant', 'xidach-instant-2'],
  'xidach-ngulinh': ['xidach-ngulinh', 'xidach-ngulinh-2'],
  'baicao-deal': ['baicao-deal-1', 'baicao-deal-2', 'baicao-deal-3', 'baicao-deal-4'],
  'loto-approved': ['loto-approved'],
};

export type GameAudioCueGroup = keyof typeof CUE_GROUPS;

export type AnnouncementTemplate =
  | 'loto_kinh'
  | 'loto_waiting'
  | 'loto_false_kinh'
  | 'loto_ticket_approved'
  | 'loto_paid_claimed'
  | 'baucua_reveal'
  | 'xidach_settle'
  | 'baicao_reveal'
  | 'dealer_changed';

/**
 * Dynamic name-calling announcer via VieNeu v4 (`/api/tts/say`), deduplicated
 * and Edge-CDN cached per room so all phones in the room share 1 single VieNeu call.
 */
export async function speakAnnouncement(
  roomCode: string,
  template: AnnouncementTemplate,
  params: Record<string, string | number | boolean | undefined>,
  fallbackCue?: GameAudioCueId
) {
  if (muted || !voiceEnabled || typeof window === 'undefined') return;
  const serverInfo = await fetchServerInfo();

  if (serverInfo?.tts?.vieneuEnabled) {
    stopCurrentVoice();
    const seq = speakSeq;
    const voice = getSelectedVoiceId() || 'auto';
    const qs = new URLSearchParams({
      code: roomCode.toUpperCase(),
      tpl: template,
      voice,
    });
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
      }
    }
    const ok = await playAudioUrl(`/api/tts/say?${qs.toString()}`, seq);
    if (ok) return;
  }

  if (fallbackCue) {
    await speakGameCue(fallbackCue);
  }
}

export async function speakGameCue(cueId: GameAudioCueId, seed = 0) {
  if (muted || !voiceEnabled || typeof window === 'undefined') return;
  stopCurrentVoice();
  const seq = speakSeq;

  const [manifest, serverInfo] = await Promise.all([
    getStaticManifest(),
    fetchServerInfo(),
  ]);
  if (seq !== speakSeq) return;

  const selected = getSelectedVoiceId() || 'auto';
  const hasStaticCue = Boolean(manifest?.cues?.includes(cueId));

  // In `auto` mode, static cues are ALREADY pre-generated with diverse 3-region MC voices ($0 & instant!)
  if (hasStaticCue && selected === 'auto') {
    const ok = await playAudioUrl(`/audio/cues/${cueId}.mp3`, seq);
    if (ok) return;
  }

  if (serverInfo?.tts?.vieneuEnabled) {
    const vParam = Math.abs(Math.round(seed)) % 20;
    const ok = await playAudioUrl(
      `/api/tts/cue/${cueId}?voice=${encodeURIComponent(selected)}&v=${vParam}`,
      seq
    );
    if (ok) return;
  }

  if (hasStaticCue) {
    await playAudioUrl(`/audio/cues/${cueId}.mp3`, seq);
  }
}

export async function speakGameCueGroup(group: GameAudioCueGroup, seed = 0) {
  const list = CUE_GROUPS[group];
  if (!list || list.length === 0) return;
  const pick = list[Math.abs(Math.round(seed)) % list.length];
  await speakGameCue(pick, seed);
}

/** Let players preview whichever MC or troupe they picked in Settings / Profile */
export async function previewSelectedVoice() {
  if (muted) return;
  const prevVoiceEnabled = voiceEnabled;
  voiceEnabled = true;
  const step = ++previewCounter;
  const selected = getSelectedVoiceId() || 'auto';
  const cues = CUE_GROUPS.welcome;
  const cueId = cues[step % cues.length];

  if (TROUPE_IDS.has(selected) && selected !== 'auto') {
    await speakGameCue(cueId, step);
  } else {
    await speakGameCue(cueId, step);
  }
  voiceEnabled = prevVoiceEnabled;
}

/* =========================================================
 * TACTILE WEB AUDIO SOUND EFFECTS (soft, warm acoustic tones)
 * ========================================================= */

function tone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.12,
  delaySec = 0
) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playChipTap() {
  tone(780, 0.055, 'triangle', 0.09);
  tone(1180, 0.04, 'sine', 0.05, 0.015);
}

export function playCardFlip() {
  tone(360, 0.06, 'sine', 0.07);
  tone(540, 0.05, 'triangle', 0.045, 0.025);
}

export function playBowlShake() {
  const offsets = [0, 0.11, 0.22, 0.34, 0.45, 0.58, 0.72, 0.85, 0.98];
  offsets.forEach((d, idx) => {
    const base = idx % 2 === 0 ? 310 : 420;
    tone(base + (idx % 3) * 45, 0.07, 'triangle', 0.1, d);
  });
}

export function playBowlReveal() {
  tone(523.25, 0.35, 'triangle', 0.12, 0);
  tone(659.25, 0.35, 'triangle', 0.1, 0.07);
  tone(783.99, 0.45, 'sine', 0.12, 0.14);
}

export function playLotoBall() {
  tone(440, 0.09, 'sine', 0.1, 0);
  tone(660, 0.15, 'triangle', 0.11, 0.06);
}

export function playWinFanfare() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    tone(n, 0.42, 'triangle', 0.12, idx * 0.09);
  });
}

export function playErrorThud() {
  tone(190, 0.18, 'sawtooth', 0.07, 0);
  tone(145, 0.22, 'sawtooth', 0.06, 0.09);
}
