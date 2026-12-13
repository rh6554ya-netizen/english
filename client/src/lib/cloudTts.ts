import { aiApi, isAiApiConfigured } from './aiApi';
import { auth } from './firebase';
import { playAudio, registerAudioStopHook, stopAllAudio } from './audio';

export type CloudTtsVoice = 'thalia' | 'luna' | 'asteria' | 'apollo' | 'orion' | 'arcas';
export type CloudZhTtsVoice =
  | 'cmn-TW-Wavenet-A'
  | 'cmn-TW-Wavenet-B'
  | 'cmn-TW-Wavenet-C'
  | 'cmn-TW-Standard-A';
export type CloudTtsLang = 'en-US' | 'zh-TW';
export type VoicePreference = 'auto' | CloudTtsVoice | 'browser';

export interface VoiceOption {
  value: VoicePreference;
  label: string;
  shortLabel: string;
  gender?: 'female' | 'male';
}

export const CLOUD_TTS_VOICE_OPTIONS: VoiceOption[] = [
  { value: 'auto', label: '✨ 自動依角色配音（雲端神經語音）', shortLabel: '✨ 自動配音' },
  { value: 'thalia', label: '✨ Thalia・清晰自然美式女聲', shortLabel: '✨ Thalia 女', gender: 'female' },
  { value: 'luna', label: '✨ Luna・溫柔親切美式女聲', shortLabel: '✨ Luna 女', gender: 'female' },
  { value: 'asteria', label: '✨ Asteria・俐落專業美式女聲', shortLabel: '✨ Asteria 女', gender: 'female' },
  { value: 'apollo', label: '✨ Apollo・沉穩商務美式男聲', shortLabel: '✨ Apollo 男', gender: 'male' },
  { value: 'orion', label: '✨ Orion・輕鬆友善美式男聲', shortLabel: '✨ Orion 男', gender: 'male' },
  { value: 'arcas', label: '✨ Arcas・從容溫和美式男聲', shortLabel: '✨ Arcas 男', gender: 'male' },
  { value: 'browser', label: '🔊 瀏覽器內建語音（離線可用）', shortLabel: '🔊 內建語音' },
];

const ROLEPLAY_VOICE_KEY = 'echospeak_roleplay_tts_voice';
const TUTOR_CLOUD_TTS_KEY = 'echospeak_tutor_cloud_tts';
const MAX_CACHE_ENTRIES = 64;

// Minimal valid 44-byte silent WAV data URI for unlocking HTMLAudioElement inside iOS user gestures
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

// LRU cache: key -> object URL
const blobUrlCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string | null>>();

let sharedAudioEl: HTMLAudioElement | null = null;
let audioUnlocked = false;
let activePlayId = 0;
let activeResolve: (() => void) | null = null;
let quotaCooldownUntil = 0;
let zhTtsUnavailableUntil = 0;

function getSharedAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
  }
  return sharedAudioEl;
}

export function getRoleplayVoicePref(): VoicePreference {
  if (typeof window === 'undefined') return 'auto';
  const saved = localStorage.getItem(ROLEPLAY_VOICE_KEY) as VoicePreference | null;
  if (saved && CLOUD_TTS_VOICE_OPTIONS.some((o) => o.value === saved)) {
    return saved;
  }
  return 'auto';
}

export function setRoleplayVoicePref(pref: VoicePreference): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ROLEPLAY_VOICE_KEY, pref);
}

export function getTutorCloudVoiceEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const saved = localStorage.getItem(TUTOR_CLOUD_TTS_KEY);
  return saved === null ? true : saved === '1';
}

export function setTutorCloudVoiceEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TUTOR_CLOUD_TTS_KEY, enabled ? '1' : '0');
}

export function canUseCloudTts(lang: CloudTtsLang = 'en-US'): boolean {
  if (typeof window === 'undefined') return false;
  if (Date.now() < quotaCooldownUntil) return false;
  if (lang === 'zh-TW' && Date.now() < zhTtsUnavailableUntil) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!isAiApiConfigured()) return false;
  if (!auth?.currentUser) return false;
  return true;
}

/**
 * Unlock the shared HTMLAudioElement inside a user tap/click gesture so async
 * Cloud TTS playback succeeds on iOS Safari and mobile Chrome.
 */
export function unlockCloudAudio(): void {
  if (audioUnlocked) return;
  const el = getSharedAudioElement();
  if (!el) return;
  try {
    el.muted = true;
    el.src = SILENT_WAV_DATA_URI;
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        el.pause();
        el.currentTime = 0;
        el.muted = false;
        audioUnlocked = true;
      }).catch(() => {
        el.muted = false;
      });
    } else {
      el.muted = false;
      audioUnlocked = true;
    }
  } catch {
    el.muted = false;
  }
}

export function pickRoleplayVoice(
  aiRole?: string | null,
  scenarioId?: string | null
): CloudTtsVoice {
  const role = (aiRole || '').toLowerCase();
  const scn = (scenarioId || '').toLowerCase();

  // Explicit scenario matches for rich variety
  if (scn === 'scn-interview' || role.includes('david')) return 'apollo';
  if (scn === 'scn-meeting' || role.includes('morgan')) return 'apollo';
  if (scn === 'scn-project' || role.includes('jordan')) return 'orion';
  if (scn === 'scn-schedule' || role.includes('rachel')) return 'luna';
  if (scn === 'scn-phone' || role.includes('receptionist')) return 'asteria';
  if (scn === 'scn-kitchen' || role.includes('chris')) return 'arcas';
  if (scn === 'scn-morning' || role.includes('taylor')) return 'thalia';
  if (scn === 'scn-airport' || scn === 'scn-customs' || role.includes('officer')) return 'apollo';
  if (scn === 'scn-hotel') return 'luna';
  if (scn === 'scn-restaurant' || scn === 'scn-coffee') return 'orion';
  if (scn === 'scn-pharmacy' || scn === 'scn-health' || role.includes('pharmacist')) return 'arcas';
  if (scn === 'scn-car-rental' || role.includes('rental')) return 'orion';
  if (scn === 'scn-tickets' || role.includes('ticket')) return 'thalia';
  if (scn === 'scn-currency' || role.includes('teller') || role.includes('cashier')) return 'asteria';
  if (scn === 'scn-clinic' || role.includes('doctor') || role.includes('patel')) return 'arcas';
  if (scn === 'scn-grocery' || role.includes('associate') || role.includes('grocery')) return 'thalia';
  if (scn === 'scn-electronics' || role.includes('support') || role.includes('warranty')) return 'apollo';
  if (scn === 'scn-cosmetics' || role.includes('beauty') || role.includes('advisor')) return 'luna';
  if (scn === 'scn-returns' || role.includes('store manager')) return 'orion';
  if (scn === 'scn-shopping') return 'asteria';

  // Heuristic gender cues for custom scenarios
  if (/\b(mr\.|sir|father|dad|brother|boy|man|male|he|barista|waiter|driver|manager|boss)\b/i.test(role)) {
    return 'apollo';
  }
  if (/\b(ms\.|mrs\.|madam|mother|mom|sister|girl|woman|female|she|hostess|waitress|nurse|agent)\b/i.test(role)) {
    return 'luna';
  }

  return 'thalia';
}

function normalizeCacheKey(text: string, lang: CloudTtsLang, voice: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return `${lang}::${voice}::${clean}`;
}

function putInCache(key: string, objectUrl: string): void {
  if (blobUrlCache.has(key)) {
    blobUrlCache.delete(key);
  }
  blobUrlCache.set(key, objectUrl);
  while (blobUrlCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = blobUrlCache.keys().next().value;
    if (!oldestKey) break;
    const oldUrl = blobUrlCache.get(oldestKey);
    blobUrlCache.delete(oldestKey);
    if (oldUrl) {
      try {
        URL.revokeObjectURL(oldUrl);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Fetch and cache a Cloud TTS MP3 object URL for an English or Taiwanese Mandarin snippet.
 * Returns null if offline, logged out, unconfigured (501), quota-limited (429), or if synthesis fails.
 */
export async function fetchCloudTtsAudioUrl(
  text: string,
  voice?: CloudTtsVoice | CloudZhTtsVoice,
  lang: CloudTtsLang = 'en-US'
): Promise<string | null> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || !canUseCloudTts(lang)) return null;

  const resolvedVoice = voice || (lang === 'zh-TW' ? 'cmn-TW-Wavenet-A' : 'thalia');
  const key = normalizeCacheKey(clean, lang, resolvedVoice);
  const cached = blobUrlCache.get(key);
  if (cached) {
    // Refresh LRU recency
    blobUrlCache.delete(key);
    blobUrlCache.set(key, cached);
    return cached;
  }

  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const req = (async (): Promise<string | null> => {
    try {
      const { blob } = await aiApi.synthesizeSpeech({
        text: clean,
        lang,
        voice: resolvedVoice,
        speakingRate: lang === 'zh-TW' ? 1.12 : undefined,
      });
      const url = URL.createObjectURL(blob);
      putInCache(key, url);
      return url;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 429) {
        // Back off for 10 minutes before retrying cloud TTS
        quotaCooldownUntil = Date.now() + 10 * 60 * 1000;
      } else if (status === 501 && lang === 'zh-TW') {
        // Worker does not have GOOGLE_TTS_API_KEY configured yet; back off 2 min
        zhTtsUnavailableUntil = Date.now() + 2 * 60 * 1000;
      }
      return null;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, req);
  return req;
}

export function prefetchCloudTts(
  text: string,
  voice?: CloudTtsVoice | CloudZhTtsVoice,
  lang: CloudTtsLang = 'en-US'
): void {
  if (!canUseCloudTts(lang)) return;
  void fetchCloudTtsAudioUrl(text, voice, lang);
}

export function stopCloudTts(): void {
  activePlayId += 1;
  if (sharedAudioEl) {
    try {
      sharedAudioEl.onended = null;
      sharedAudioEl.onerror = null;
      sharedAudioEl.pause();
      sharedAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
  }
  if (activeResolve) {
    const done = activeResolve;
    activeResolve = null;
    done();
  }
}

// Keep global stopAllAudio() synchronized with Cloud TTS audio playback
registerAudioStopHook(() => {
  stopCloudTts();
});

export interface PlayCloudTtsOptions {
  lang?: CloudTtsLang;
  voice?: CloudTtsVoice | CloudZhTtsVoice;
  rate?: number;
  fallbackRate?: number;
  allowFallback?: boolean;
  stopExisting?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

/**
 * Play an English or Taiwanese Mandarin utterance via Cloud Neural TTS (MP3),
 * automatically falling back to browser SpeechSynthesis if unavailable.
 * Returns 'cloud' | 'browser' | 'cancelled' indicating which engine played it.
 */
export async function playCloudTts(
  text: string,
  opts: PlayCloudTtsOptions = {}
): Promise<'cloud' | 'browser' | 'cancelled'> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    opts.onEnd?.();
    return 'cancelled';
  }

  const lang: CloudTtsLang = opts.lang || 'en-US';
  const voice = opts.voice || (lang === 'zh-TW' ? 'cmn-TW-Wavenet-A' : 'thalia');
  const rate = opts.rate ?? 1.0;
  const fallbackRate = opts.fallbackRate ?? rate;
  const allowFallback = opts.allowFallback ?? true;
  const stopExisting = opts.stopExisting ?? true;

  if (stopExisting) {
    stopAllAudio();
  } else {
    stopCloudTts();
  }

  const myRunId = ++activePlayId;

  const playWithFallback = async (): Promise<'browser' | 'cancelled'> => {
    if (myRunId !== activePlayId) return 'cancelled';
    if (!allowFallback) {
      opts.onEnd?.();
      return 'cancelled';
    }
    opts.onStart?.();
    await playAudio({ fallbackText: clean, lang, rate: fallbackRate });
    opts.onEnd?.();
    return 'browser';
  };

  if (!canUseCloudTts(lang)) {
    return playWithFallback();
  }

  const audioUrl = await fetchCloudTtsAudioUrl(clean, voice, lang);
  if (myRunId !== activePlayId) {
    return 'cancelled';
  }
  if (!audioUrl) {
    return playWithFallback();
  }

  const el = getSharedAudioElement();
  if (!el) {
    return playWithFallback();
  }

  return new Promise<'cloud' | 'browser' | 'cancelled'>((resolve) => {
    let settled = false;
    const finish = (engine: 'cloud' | 'browser' | 'cancelled') => {
      if (settled) return;
      settled = true;
      if (activeResolve === cancelDone) activeResolve = null;
      el.onended = null;
      el.onerror = null;
      opts.onEnd?.();
      resolve(engine);
    };

    const cancelDone = () => finish('cancelled');
    activeResolve = cancelDone;

    el.muted = false;
    el.src = audioUrl;
    el.playbackRate = Math.max(0.5, Math.min(2.0, rate));
    // Preserve natural vocal pitch when playing at 0.75x slow speed
    const audioWithPitch = el as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ('preservesPitch' in audioWithPitch) audioWithPitch.preservesPitch = true;
    if ('mozPreservesPitch' in audioWithPitch) audioWithPitch.mozPreservesPitch = true;
    if ('webkitPreservesPitch' in audioWithPitch) audioWithPitch.webkitPreservesPitch = true;

    el.onended = () => finish('cloud');
    el.onerror = () => {
      if (settled) return;
      settled = true;
      if (activeResolve === cancelDone) activeResolve = null;
      el.onended = null;
      el.onerror = null;
      void playWithFallback().then(resolve);
    };

    opts.onStart?.();
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (settled) return;
        settled = true;
        if (activeResolve === cancelDone) activeResolve = null;
        el.onended = null;
        el.onerror = null;
        void playWithFallback().then(resolve);
      });
    }
  });
}
