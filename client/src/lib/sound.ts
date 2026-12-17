import { fetchServerInfo } from './api';

export interface VoiceOption {
  id: string;
  label: string;
  group: 'troupe' | 'south' | 'central' | 'north';
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'tram-anh', label: 'Trâm Anh · Miền Tây', group: 'south' },
];

interface StaticVoiceManifest {
  engine: string;
  voice: string;
  lotoCount: number;
  cues: string[];
}

const VOICE_PREF_KEY = 'hoixuan_vieneu_voice';
const VOICE_ENABLED_KEY = 'hoixuan_voice_enabled_explicit';
const LOTO_BGM_KEY = 'hoixuan_loto_bgm_explicit';
const LOTO_BGM_VOL_KEY = 'hoixuan_loto_bgm_vol';
const MAX_BLOB_CACHE = 120;

let audioCtx: AudioContext | null = null;
let muted = false;
let voiceEnabled = true;
let lotoBgmRuntimeEnabled = true;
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
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    // ignore
  }
  return lotoBgmRuntimeEnabled;
}

export function setLotoBgmEnabled(enabled: boolean, persistExplicit = true) {
  lotoBgmRuntimeEnabled = enabled;
  if (persistExplicit) {
    try {
      localStorage.setItem(LOTO_BGM_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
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

/**
 * 1-Speaker Living-Room Audio Smart Default:
 * - Host phone & TV screen play Trâm Anh voice + Lô Tô BGM by default.
 * - Guest phones default voice & BGM OFF to prevent 12-phone echo in the same living room
 *   (guests can still tap 1 button to enable if playing remotely, saved in localStorage!).
 */
export function applyDefaultAudioForRole(role: 'host' | 'guest' | 'tv') {
  const defaultOn = role === 'host' || role === 'tv';
  let hasExplicitVoice = false;
  let hasExplicitBgm = false;
  try {
    const vRaw = localStorage.getItem(VOICE_ENABLED_KEY);
    if (vRaw === '1' || vRaw === '0') {
      hasExplicitVoice = true;
      voiceEnabled = vRaw === '1';
    }
    const bRaw = localStorage.getItem(LOTO_BGM_KEY);
    if (bRaw === '1' || bRaw === '0') {
      hasExplicitBgm = true;
      lotoBgmRuntimeEnabled = bRaw === '1';
    }
  } catch {
    // ignore
  }

  if (!hasExplicitVoice) {
    voiceEnabled = defaultOn;
    if (!defaultOn) stopCurrentVoice();
  }
  if (!hasExplicitBgm) {
    setLotoBgmEnabled(defaultOn, false);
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

export function setVoiceEnabled(value: boolean, persistExplicit = true) {
  voiceEnabled = value;
  if (persistExplicit) {
    try {
      localStorage.setItem(VOICE_ENABLED_KEY, value ? '1' : '0');
    } catch {
      // ignore
    }
  }
  if (!value) stopCurrentVoice();
}

export function getSelectedVoiceId(): string {
  return 'tram-anh';
}

export function setSelectedVoiceId(_voiceId: string) {
  try {
    localStorage.setItem(VOICE_PREF_KEY, 'tram-anh');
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

  if (liveEnabled) {
    return {
      mode: 'vieneu-live',
      voice: 'tram-anh',
      canChooseVoice: false,
    };
  }
  if (manifest && manifest.lotoCount >= 90) {
    return {
      mode: 'static',
      voice: 'tram-anh',
      canChooseVoice: false,
    };
  }
  return {
    mode: 'browser',
    voice: 'tram-anh',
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

  const liveEnabled = Boolean(serverInfo?.tts?.vieneuEnabled);
  const variant = Math.abs(roundNumber + num) % 4;

  // Variant 0 uses the instant $0 static Trâm Anh pack directly
  if (manifest && manifest.lotoCount >= 90 && variant === 0) {
    const ok = await playAudioUrl(`/audio/loto/${num}.mp3`, seq);
    if (ok) return;
  }

  // Variants 1..3 use Trâm Anh with varied Tết MC intros/outros (Edge CDN cached immutable!)
  if (liveEnabled) {
    const ok = await playAudioUrl(`/api/tts/loto/${num}?voice=tram-anh&v=${variant}`, seq);
    if (ok) return;
  }

  // Fallback to pre-generated static Trâm Anh pack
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
    const qs = new URLSearchParams({
      code: roomCode.toUpperCase(),
      tpl: template,
      voice: 'tram-anh',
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

export async function speakGameCue(cueId: GameAudioCueId, _seed = 0) {
  if (muted || !voiceEnabled || typeof window === 'undefined') return;
  stopCurrentVoice();
  const seq = speakSeq;

  const [manifest, serverInfo] = await Promise.all([
    getStaticManifest(),
    fetchServerInfo(),
  ]);
  if (seq !== speakSeq) return;

  const hasStaticCue = Boolean(manifest?.cues?.includes(cueId));

  // All 28 cues are pre-generated in Trâm Anh's voice ($0 & instant!)
  if (hasStaticCue) {
    const ok = await playAudioUrl(`/audio/cues/${cueId}.mp3`, seq);
    if (ok) return;
  }

  if (serverInfo?.tts?.vieneuEnabled) {
    await playAudioUrl(`/api/tts/cue/${cueId}?voice=tram-anh`, seq);
  }
}

export async function speakGameCueGroup(group: GameAudioCueGroup, seed = 0) {
  const list = CUE_GROUPS[group];
  if (!list || list.length === 0) return;
  const pick = list[Math.abs(Math.round(seed)) % list.length];
  await speakGameCue(pick, seed);
}

/** Preview Trâm Anh's festive welcome greeting */
export async function previewSelectedVoice() {
  if (muted) return;
  const prevVoiceEnabled = voiceEnabled;
  voiceEnabled = true;
  const step = ++previewCounter;
  const cues = CUE_GROUPS.welcome;
  await speakGameCue(cues[step % cues.length], step);
  voiceEnabled = prevVoiceEnabled;
}

/* =========================================================
 * REAL RECORDED CC0 CASINO SFX (Kenney.nl) + TACTILE WEB AUDIO
 * ========================================================= */

const sfxBufferCache = new Map<string, AudioBuffer>();
const sfxLoadingPromises = new Map<string, Promise<AudioBuffer | null>>();
let sfxStepCounter = 0;

async function loadSfxBuffer(name: string): Promise<AudioBuffer | null> {
  const ctx = getCtx();
  if (!ctx) return null;
  const cached = sfxBufferCache.get(name);
  if (cached) return cached;
  const inflight = sfxLoadingPromises.get(name);
  if (inflight) return inflight;

  const p = (async () => {
    try {
      const res = await fetch(`/audio/sfx/${name}.mp3`);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      sfxBufferCache.set(name, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      sfxLoadingPromises.delete(name);
    }
  })();

  sfxLoadingPromises.set(name, p);
  return p;
}

function playDecodedSfx(
  names: string[],
  opts: { gain?: number; delaySec?: number; pitchJitter?: number } = {}
): boolean {
  const ctx = getCtx();
  if (!ctx || muted || names.length === 0) return false;

  const pick = names[sfxStepCounter++ % names.length];
  const gainVal = opts.gain ?? 0.62;
  const delaySec = opts.delaySec ?? 0;
  const jitter = opts.pitchJitter ?? 0.04;

  const fire = (buffer: AudioBuffer) => {
    if (muted) return;
    try {
      const src = ctx.createBufferSource();
      const gainNode = ctx.createGain();
      src.buffer = buffer;
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
      gainNode.gain.setValueAtTime(gainVal, ctx.currentTime + delaySec);
      src.connect(gainNode);
      gainNode.connect(ctx.destination);
      src.start(ctx.currentTime + delaySec);
    } catch {
      // ignore audio context edge cases
    }
  };

  const cached = sfxBufferCache.get(pick);
  if (cached) {
    fire(cached);
    return true;
  }

  // Lazy-decode on first play and trigger immediately once ready
  loadSfxBuffer(pick).then((buf) => {
    if (buf) fire(buf);
  });
  return false;
}

/** Pre-decodes lightweight real card/chip/dice SFX (~215 KB total) so taps have <5ms latency */
export function preloadCardSfx() {
  if (muted || typeof window === 'undefined') return;
  const list = [
    'card-shuffle',
    'card-fan-1',
    'card-fan-2',
    'card-slide-1',
    'card-slide-2',
    'card-slide-3',
    'card-place-1',
    'card-place-2',
    'card-place-3',
    'card-shove-1',
    'chip-lay-1',
    'chip-lay-2',
    'chips-collide-1',
    'chips-stack-1',
    'dice-shake-1',
    'dice-throw-1',
  ];
  for (const name of list) {
    void loadSfxBuffer(name);
  }
}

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

/** Crisp real ceramic/casino chip clink when placing bets */
export function playChipTap() {
  playDecodedSfx(['chip-lay-1', 'chip-lay-2', 'chips-collide-1', 'chips-stack-1'], {
    gain: 0.55,
    pitchJitter: 0.06,
  });
}

/** Real crisp paper card placement/flip snap */
export function playCardFlip() {
  playDecodedSfx(['card-place-1', 'card-place-2', 'card-place-3'], {
    gain: 0.65,
    pitchJitter: 0.05,
  });
}

/** Real smooth paper friction slide when starting Nặn Bài or Hé Bát */
export function playCardSlide() {
  playDecodedSfx(['card-slide-1', 'card-slide-2', 'card-slide-3'], {
    gain: 0.52,
    pitchJitter: 0.05,
  });
}

/** Authentic paper riffle shuffle + deal when starting a new Xì Dách or Bài Cào hand */
export function playCardShuffle() {
  playDecodedSfx(['card-shuffle'], { gain: 0.65, pitchJitter: 0.02 });
  playDecodedSfx(['card-slide-1', 'card-slide-2'], { gain: 0.45, delaySec: 0.38 });
  playDecodedSfx(['card-place-1', 'card-place-2'], { gain: 0.45, delaySec: 0.54 });
}

/** Firm card tuck/shove when standing (Dằn bài) or clicking ready/reveal all */
export function playCardSlap() {
  playDecodedSfx(['card-shove-1'], { gain: 0.6, pitchJitter: 0.04 });
}

/** Dramatic card fan spread when revealing the whole table (Khui bài / Lật bài) */
export function playCardFan() {
  playDecodedSfx(['card-fan-1', 'card-fan-2'], { gain: 0.65, pitchJitter: 0.03 });
}

/** Playful descending "womp-womp" sting when busting (Quắc >21) or hitting 0 nút (Bù) */
export function playCardBust() {
  const ctx = getCtx();
  if (!ctx) return;
  const notes = [
    { start: 311, end: 294, delay: 0, dur: 0.16 },
    { start: 277, end: 262, delay: 0.17, dur: 0.16 },
    { start: 247, end: 185, delay: 0.34, dur: 0.36 },
  ];
  for (const n of notes) {
    const now = ctx.currentTime + n.delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(n.start, now);
    osc.frequency.exponentialRampToValueAtTime(n.end, now + n.dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.065, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + n.dur + 0.02);
  }
}

/** Celebratory Tết pentatonic chime + fanfare when hitting Xì Bàng / Xì Dách / Ngũ Linh / Sáp / Ba Tây */
export function playBigHandFanfare() {
  playCardFan();
  const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  notes.forEach((n, idx) => {
    tone(n, 0.34, 'triangle', 0.12, 0.05 + idx * 0.065);
  });
  tone(1046.5, 0.55, 'sine', 0.09, 0.45);
}

/** Real dice shaking in ceramic bowl for Bầu Cua */
export function playBowlShake() {
  playDecodedSfx(['dice-shake-1'], { gain: 0.7, delaySec: 0, pitchJitter: 0.03 });
  playDecodedSfx(['dice-shake-1'], { gain: 0.65, delaySec: 0.52, pitchJitter: 0.06 });
}

/** Real dice drop + warm celebratory chord when opening Bầu Cua bowl */
export function playBowlReveal() {
  playDecodedSfx(['dice-throw-1'], { gain: 0.68, pitchJitter: 0.04 });
  tone(523.25, 0.35, 'triangle', 0.1, 0.08);
  tone(659.25, 0.35, 'triangle', 0.09, 0.14);
  tone(783.99, 0.45, 'sine', 0.1, 0.21);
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

export function playChatPop() {
  tone(640, 0.045, 'sine', 0.055, 0);
  tone(920, 0.055, 'triangle', 0.045, 0.03);
}
