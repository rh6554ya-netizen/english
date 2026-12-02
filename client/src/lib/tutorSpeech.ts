/**
 * Bilingual Speech Synthesis engine for Echo AI Tutor.
 * Splits mixed Traditional Chinese & English replies into natural segments so
 * Chinese parts use a zh-TW voice and English phrases use a natural en-US voice.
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
    .replace(/^[\s\-*•]+/gm, '')
    .replace(/[「」『』【】]/g, ' ')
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

    // Check if English segment is meaningful enough to switch voice
    const wordCount = matchedText.split(/\s+/).filter(Boolean).length;
    const isShortAcronym = wordCount === 1 && matchedText.length <= 4 && /^[A-Z0-9-]+$/.test(matchedText);
    if (isShortAcronym && rawSegments.length > 0 && rawSegments[rawSegments.length - 1].lang === 'zh-TW') {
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

function pickVoice(lang: 'zh-TW' | 'en-US'): SpeechSynthesisVoice | null {
  if (!isTutorSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const target = lang.toLowerCase();
  const normalized = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');

  if (lang === 'zh-TW') {
    return (
      voices.find(
        (v) =>
          normalized(v) === 'zh-tw' &&
          /hsiaochen|yuny|meijia|google 國語|google 台灣|natural|online|enhanced/i.test(v.name)
      ) ||
      voices.find((v) => normalized(v) === 'zh-tw') ||
      voices.find((v) => normalized(v).startsWith('zh-hant')) ||
      voices.find((v) => normalized(v).startsWith('zh')) ||
      null
    );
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
  onStart?: () => void;
  onEnd?: () => void;
}

export function speakTutorReply(text: string, opts: SpeakTutorOptions = {}): Promise<void> {
  stopTutorSpeech();

  if (!isTutorSpeechSupported()) {
    opts.onEnd?.();
    return Promise.resolve();
  }

  const segments = segmentBilingualText(text);
  if (segments.length === 0) {
    opts.onEnd?.();
    return Promise.resolve();
  }

  const runId = ++activeRunId;
  const baseRate = opts.rate ?? 1.05;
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
      const utter = new SpeechSynthesisUtterance(seg.text);
      utter.lang = seg.lang;
      utter.rate = seg.lang === 'en-US' ? Math.max(0.85, baseRate - 0.08) : baseRate;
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
      const estMs = Math.max(4500, seg.text.length * (seg.lang === 'zh-TW' ? 320 : 140));
      activeTimer = window.setTimeout(advance, Math.min(estMs, 24000));

      try {
        window.speechSynthesis.speak(utter);
      } catch {
        advance();
      }
    };

    // Tiny delay after cancel() avoids Chrome dropping the first utterance
    activeTimer = window.setTimeout(speakNext, 40);
  });
}
