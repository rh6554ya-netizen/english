import {
  canUseCloudTts,
  playCloudTts,
  prefetchCloudTts,
  stopCloudTts,
  unlockCloudAudio,
  type CloudTtsVoice,
  type CloudZhTtsVoice,
} from './cloudTts';

/**
 * Bilingual Speech Synthesis engine for Echo AI Tutor.
 * Splits mixed Traditional Chinese & English replies into natural segments:
 * - Chinese parts use Google Cloud WaveNet Taiwanese Mandarin (`cmn-TW-Wavenet-A`) with browser fallback
 * - English phrases use Cloudflare Workers AI Deepgram Aura-2 (`thalia`) with browser fallback
 */

interface SpeechSegment {
  text: string;
  lang: 'zh-TW' | 'en-US';
}

let activeRunId = 0;
let activeTimer: number | null = null;
let speakingNow = false;

export function isTutorSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function isTutorSpeaking(): boolean {
  return speakingNow;
}

/**
 * Unlock browser SpeechSynthesis inside a user gesture (especially important for iOS Safari).
 */
export function unlockTutorSpeech(): void {
  unlockCloudAudio();
  if (!isTutorSpeechSupported()) return;
  try {
    window.speechSynthesis.getVoices();
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    u.rate = 2;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore unlock failures
  }
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(
      /\/(?:studio|scenarios|loop-player|quick-drill|patterns|survival|challenges|srs|ai-roleplay|admin)[a-z0-9/-]*/gi,
      ''
    )
    // Strip emojis, variation selectors, and decorative UI symbols that cause weird TTS pauses
    .replace(/[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D]/gu, ' ')
    .replace(/[➜→➔▶►｜|•·★☆✨⚡🎙🔊🔇💼🎯📅🗣️📊]/g, ' ')
    .replace(/^[\s\-*•]+/gm, '')
    .replace(/[「」『』【】]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split mixed zh-TW / en-US text into clean segments.
 * Only switches to en-US for meaningful English spans (>= 2 words or >= 4 Latin chars),
 * keeping short abbreviations like "SRS" or "PWA" fluent inside the surrounding Chinese flow.
 */
function segmentBilingualText(text: string): SpeechSegment[] {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return [];

  // Match English phrases (letters, numbers, spaces, apostrophes, hyphens, common punctuation)
  const regex = /([A-Za-z][A-Za-z0-9''\-.,!?;: ]{2,}[A-Za-z0-9!?."'])/g;
  const rawSegments: SpeechSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleaned)) !== null) {
    const start = match.index;
    const matchedText = match[0].trim();
    const before = cleaned.slice(lastIndex, start).trim();
    if (before) {
      rawSegments.push({ text: before, lang: 'zh-TW' });
    }

    // Keep short abbreviations or EchoSpeak UI terms inside Chinese flow to avoid jarring voice switches
    const wordCount = matchedText.split(/\s+/).filter(Boolean).length;
    const isShortOrBrand =
      (wordCount === 1 && matchedText.length <= 4 && /^[A-Z0-9-]+$/.test(matchedText)) ||
      /^(EchoSpeak|Echo|Step\s*[1-4]|Google|Chrome|Safari|Edge|Email|Check-in)$/i.test(matchedText);
    if (isShortOrBrand && rawSegments.length > 0 && rawSegments[rawSegments.length - 1].lang === 'zh-TW') {
      rawSegments[rawSegments.length - 1].text += ` ${matchedText}`;
    } else {
      rawSegments.push({ text: matchedText, lang: 'en-US' });
    }

    lastIndex = start + match[0].length;
  }

  const tail = cleaned.slice(lastIndex).trim();
  if (tail) {
    rawSegments.push({ text: tail, lang: 'zh-TW' });
  }

  // Merge adjacent segments with same lang and break overly long segments at sentence boundaries
  const merged: SpeechSegment[] = [];
  for (const seg of rawSegments) {
    const trimmed = seg.text.trim();
    if (!trimmed) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.lang === seg.lang && prev.text.length + trimmed.length < 110) {
      prev.text = `${prev.text} ${trimmed}`;
    } else {
      merged.push({ text: trimmed, lang: seg.lang });
    }
  }

  // Further split very long Chinese segments at punctuation so Chrome speechSynthesis never stalls
  const finalSegments: SpeechSegment[] = [];
  for (const seg of merged) {
    if (seg.lang === 'zh-TW' && seg.text.length > 90) {
      const parts = seg.text.split(/(?<=[。！？；\n])/);
      for (const p of parts) {
        const pt = p.trim();
        if (pt) finalSegments.push({ text: pt, lang: 'zh-TW' });
      }
    } else {
      finalSegments.push(seg);
    }
  }

  return finalSegments;
}

function ensureVoicesLoaded(timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
  if (!isTutorSpeechSupported()) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', onChanged);
      resolve(window.speechSynthesis.getVoices());
    };
    const onChanged = () => finish();
    window.speechSynthesis.addEventListener?.('voiceschanged', onChanged);
    window.setTimeout(finish, timeoutMs);
  });
}

function scoreZhTwVoice(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase().replace('_', '-');
  const name = v.name.toLowerCase();
  if (!lang.startsWith('zh')) return -1000;

  let score = 0;
  if (lang === 'zh-tw') score += 50;
  else if (lang.startsWith('zh-hant')) score += 35;
  else if (lang === 'zh-hk') score += 10;
  else score += 5;

  if (/hsiaochen|hsiaoyu|yunjhe/.test(name)) score += 110;
  if (/google.*(國語|台灣|臺灣|zh-tw|mandarin)/i.test(v.name)) score += 105;
  if (/meijia|mei-jia/.test(name)) score += 95;
  if (/natural|neural|online|enhanced|premium/.test(name)) score += 30;
  if (/chrome os.*(台灣|臺灣|國語)/i.test(v.name)) score += 45;
  if (!v.localService) score += 10;

  // Strongly penalize robotic fallback synthesizers
  if (/espeak|festival|compact|pico|eloquence/.test(name)) score -= 200;
  return score;
}

function pickVoice(lang: 'zh-TW' | 'en-US'): SpeechSynthesisVoice | null {
  if (!isTutorSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const target = lang.toLowerCase();
  const normalized = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');

  if (lang === 'zh-TW') {
    const zhVoices = voices.filter((v) => normalized(v).startsWith('zh'));
    if (!zhVoices.length) return null;
    zhVoices.sort((a, b) => scoreZhTwVoice(b) - scoreZhTwVoice(a));
    return zhVoices[0];
  }

  return (
    voices.find(
      (v) =>
        normalized(v) === target &&
        /aria|jenny|samantha|ava|allison|google us english|natural|online|enhanced/i.test(v.name)
    ) ||
    voices.find((v) => normalized(v) === target) ||
    voices.find((v) => normalized(v).startsWith('en')) ||
    null
  );
}

export function stopTutorSpeech(): void {
  activeRunId += 1;
  if (activeTimer !== null) {
    window.clearTimeout(activeTimer);
    activeTimer = null;
  }
  speakingNow = false;
  stopCloudTts();
  if (isTutorSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export interface SpeakTutorOptions {
  rate?: number;
  zhRate?: number;
  enRate?: number;
  useCloudEnglish?: boolean;
  useCloudChinese?: boolean;
  englishVoice?: CloudTtsVoice;
  chineseVoice?: CloudZhTtsVoice;
  onStart?: () => void;
  onEnd?: () => void;
}

export function speakTutorReply(text: string, opts: SpeakTutorOptions = {}): Promise<void> {
  stopTutorSpeech();

  const useCloudEnglish = opts.useCloudEnglish ?? true;
  const useCloudChinese = opts.useCloudChinese ?? useCloudEnglish;
  const englishVoice: CloudTtsVoice = opts.englishVoice ?? 'thalia';
  const chineseVoice: CloudZhTtsVoice = opts.chineseVoice ?? 'cmn-TW-Wavenet-A';
  const browserSupported = isTutorSpeechSupported();
  const cloudEnReady = useCloudEnglish && canUseCloudTts('en-US');
  const cloudZhReady = useCloudChinese && canUseCloudTts('zh-TW');

  if (!browserSupported && !cloudEnReady && !cloudZhReady) {
    opts.onEnd?.();
    return Promise.resolve();
  }

  const segments = segmentBilingualText(text);
  if (segments.length === 0) {
    opts.onEnd?.();
    return Promise.resolve();
  }

  // Prefetch all Cloud TTS segments in parallel so transitions have 0ms pause
  for (const seg of segments) {
    if (seg.lang === 'en-US' && cloudEnReady) {
      prefetchCloudTts(seg.text, englishVoice, 'en-US');
    } else if (seg.lang === 'zh-TW' && cloudZhReady) {
      prefetchCloudTts(seg.text, chineseVoice, 'zh-TW');
    }
  }

  const runId = ++activeRunId;
  const zhRate = opts.zhRate ?? opts.rate ?? 1.25;
  // Google WaveNet cmn-TW-Wavenet-A is synthesized at speakingRate 1.12; map user speed gently
  const cloudZhPlaybackRate = zhRate >= 1.4 ? 1.15 : zhRate <= 1.05 ? 0.92 : 1.02;
  const enRate = opts.enRate ?? 1.0;
  speakingNow = true;
  opts.onStart?.();

  return new Promise((resolve) => {
    let idx = 0;

    const finish = () => {
      if (activeTimer !== null) {
        window.clearTimeout(activeTimer);
        activeTimer = null;
      }
      if (runId === activeRunId) {
        speakingNow = false;
      }
      opts.onEnd?.();
      resolve();
    };

    const speakNext = () => {
      if (runId !== activeRunId) {
        finish();
        return;
      }
      if (idx >= segments.length) {
        finish();
        return;
      }

      const seg = segments[idx++];

      // High-quality Cloud Neural TTS for English segments (Workers AI Deepgram Aura-2)
      if (seg.lang === 'en-US' && useCloudEnglish && canUseCloudTts('en-US')) {
        void playCloudTts(seg.text, {
          lang: 'en-US',
          voice: englishVoice,
          rate: enRate,
          fallbackRate: enRate,
          stopExisting: false,
          allowFallback: browserSupported,
        }).then(() => {
          if (runId !== activeRunId) {
            finish();
            return;
          }
          speakNext();
        });
        return;
      }

      // High-quality Cloud Neural TTS for Chinese segments (Google Cloud WaveNet cmn-TW-Wavenet-A)
      if (seg.lang === 'zh-TW' && useCloudChinese && canUseCloudTts('zh-TW')) {
        void playCloudTts(seg.text, {
          lang: 'zh-TW',
          voice: chineseVoice,
          rate: cloudZhPlaybackRate,
          fallbackRate: zhRate,
          stopExisting: false,
          allowFallback: browserSupported,
        }).then(() => {
          if (runId !== activeRunId) {
            finish();
            return;
          }
          speakNext();
        });
        return;
      }

      if (!browserSupported) {
        speakNext();
        return;
      }

      const utter = new SpeechSynthesisUtterance(seg.text);
      utter.lang = seg.lang;
      utter.rate = seg.lang === 'en-US' ? enRate : zhRate;
      const voice = pickVoice(seg.lang);
      if (voice) utter.voice = voice;

      let advanced = false;
      const advance = () => {
        if (advanced) return;
        advanced = true;
        if (activeTimer !== null) {
          window.clearTimeout(activeTimer);
          activeTimer = null;
        }
        speakNext();
      };

      utter.onend = advance;
      utter.onerror = advance;

      // Watchdog timeout in case browser speechSynthesis drops onend
      const estMs = Math.max(4500, seg.text.length * (seg.lang === 'zh-TW' ? 300 : 140));
      activeTimer = window.setTimeout(advance, Math.min(estMs, 24000));

      try {
        window.speechSynthesis.speak(utter);
      } catch {
        advance();
      }
    };

    // Wait briefly for browser voices list to be ready so zh-TW picks the highest-quality voice
    void ensureVoicesLoaded(350).then(() => {
      if (runId !== activeRunId) {
        finish();
        return;
      }
      activeTimer = window.setTimeout(speakNext, 40);
    });
  });
}
