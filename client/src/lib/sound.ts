import { fetchServerInfo } from './api';

export interface VoiceOption {
  id: string;
  label: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'tram-anh', label: 'Trâm Anh (Miền Tây)' },
  { id: 'mai-be-phuong', label: 'Mai Bé Phương (Nam)' },
  { id: 'adam-top-top', label: 'Adam (Vui nhộn)' },
  { id: 'the-anh', label: 'Thế Anh (Hùng hồn)' },
  { id: 'chau-thao', label: 'Châu Thảo (Bắc)' },
  { id: 'ban-mai', label: 'Ban Mai (Bắc)' },
];

interface StaticVoiceManifest {
  engine: string;
  voice: string;
  lotoCount: number;
  cues: string[];
}

const VOICE_PREF_KEY = 'hoixuan_vieneu_voice';

let audioCtx: AudioContext | null = null;
let muted = false;
let voiceEnabled = true;
let activeAudioEl: HTMLAudioElement | null = null;
let speakSeq = 0;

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
  if (value) stopCurrentVoice();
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
    return localStorage.getItem(VOICE_PREF_KEY) || '';
  } catch {
    return '';
  }
}

export function setSelectedVoiceId(voiceId: string) {
  try {
    if (voiceId) localStorage.setItem(VOICE_PREF_KEY, voiceId);
    else localStorage.removeItem(VOICE_PREF_KEY);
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

  if (manifest && manifest.lotoCount >= 90 && (!preferred || preferred === manifest.voice)) {
    return {
      mode: 'static',
      voice: manifest.voice,
      canChooseVoice: liveEnabled,
    };
  }
  if (liveEnabled) {
    return {
      mode: 'vieneu-live',
      voice: preferred || serverInfo?.tts?.defaultVoice || 'tram-anh',
      canChooseVoice: true,
    };
  }
  return {
    mode: 'browser',
    voice: manifest?.voice || 'tram-anh',
    canChooseVoice: false,
  };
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
      blobCache.set(url, playableUrl);
    }

    if (seq !== speakSeq || muted || !voiceEnabled) return true;

    const audio = new Audio(playableUrl);
    activeAudioEl = audio;
    await audio.play();
    return true;
  } catch {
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
 * 3-Tier smart Vietnamese Lô Tô announcer:
 * 1. Pre-generated static VieNeu MP3 (`/audio/loto/{num}.mp3`) — instant, $0 runtime cost
 * 2. Live VieNeu v4 API via cached `/api/tts/loto/{num}` — CDN-cached forever per number
 * 3. Native Vietnamese browser TTS only if device has a real `vi-VN` voice
 */
export async function speakLotoNumber(num: number, chant: string) {
  if (muted || !voiceEnabled || typeof window === 'undefined') return;
  stopCurrentVoice();
  const seq = speakSeq;

  const [manifest, serverInfo] = await Promise.all([
    getStaticManifest(),
    fetchServerInfo(),
  ]);
  if (seq !== speakSeq) return;

  const preferredVoice = getSelectedVoiceId();
  const useStaticPack =
    Boolean(manifest && manifest.lotoCount >= 90) &&
    (!preferredVoice || preferredVoice === manifest?.voice);

  // Tier 1: Static pre-generated VieNeu pack
  if (useStaticPack) {
    const ok = await playAudioUrl(`/audio/loto/${num}.mp3`, seq);
    if (ok) return;
  }

  // Tier 2: Live VieNeu API endpoint (cached on Vercel Edge CDN)
  if (serverInfo?.tts?.vieneuEnabled) {
    const voiceParam = preferredVoice || serverInfo.tts.defaultVoice;
    const ok = await playAudioUrl(
      `/api/tts/loto/${num}?voice=${encodeURIComponent(voiceParam)}`,
      seq
    );
    if (ok) return;
  }

  // Fallback to static pack even if a different voice was chosen and live API failed
  if (manifest && manifest.lotoCount >= 90) {
    const ok = await playAudioUrl(`/audio/loto/${num}.mp3`, seq);
    if (ok) return;
  }

  // Tier 3: Genuine vi-VN browser voice fallback
  if (seq === speakSeq) {
    speakWithBrowserVietnameseOnly(chant);
  }
}

export type GameAudioCueId =
  | 'welcome-tet'
  | 'start-loto'
  | 'kinh'
  | 'baucua-shake-1'
  | 'baucua-shake-2'
  | 'mo-bat'
  | 'xidach-deal-1'
  | 'xidach-deal-2'
  | 'xidach-instant'
  | 'xidach-ngulinh'
  | 'baicao-deal-1'
  | 'baicao-deal-2';

export type AnnouncementTemplate =
  | 'loto_kinh'
  | 'loto_waiting'
  | 'loto_false_kinh'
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
    const voice = getSelectedVoiceId() || serverInfo.tts.defaultVoice;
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

export async function speakGameCue(cueId: GameAudioCueId) {
  if (muted || !voiceEnabled || typeof window === 'undefined') return;
  const seq = ++speakSeq;

  const [manifest, serverInfo] = await Promise.all([
    getStaticManifest(),
    fetchServerInfo(),
  ]);
  if (seq !== speakSeq) return;

  const preferredVoice = getSelectedVoiceId();
  const hasStaticCue = Boolean(manifest?.cues?.includes(cueId));

  if (hasStaticCue && (!preferredVoice || preferredVoice === manifest?.voice)) {
    const ok = await playAudioUrl(`/audio/cues/${cueId}.mp3`, seq);
    if (ok) return;
  }

  if (serverInfo?.tts?.vieneuEnabled) {
    const voiceParam = preferredVoice || serverInfo.tts.defaultVoice;
    await playAudioUrl(
      `/api/tts/cue/${cueId}?voice=${encodeURIComponent(voiceParam)}`,
      seq
    );
  }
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
