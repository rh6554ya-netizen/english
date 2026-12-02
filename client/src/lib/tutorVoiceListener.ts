/**
 * Always-Listening Hands-Free Voice Controller for Echo AI Tutor.
 *
 * Primary engine: Browser Web SpeechRecognition (`zh-TW`, continuous, interimResults)
 * with automatic 1.35s silence-to-send endpointing, optional wake-word filtering
 * ("Echo" / "助教" / "小幫手"), and automatic restart on browser idle disconnects.
 *
 * Designed to cleanly pause while the tutor is speaking or thinking (anti-echo),
 * then automatically resume listening right after the tutor finishes speaking.
 */

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isAlwaysListenSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

const WAKE_WORD_RE = /^(?:hey\s+|hi\s+|哈囉\s*|嗨\s*|喂\s*)?(?:echo|艾可|愛可|助教|ai\s*助教|小幫手)[,，、。\s:：]*/i;

export function stripWakeWord(text: string): { matched: boolean; cleaned: string } {
  const trimmed = text.trim();
  if (!WAKE_WORD_RE.test(trimmed)) {
    return { matched: false, cleaned: trimmed };
  }
  const cleaned = trimmed.replace(WAKE_WORD_RE, '').trim();
  return { matched: true, cleaned };
}

export interface AlwaysVoiceListenerCallbacks {
  onInterimText: (text: string) => void;
  onFinalUtterance: (text: string) => void;
  onListeningChange: (active: boolean) => void;
  onError: (message: string, fatal?: boolean) => void;
}

export class AlwaysVoiceListener {
  private rec: BrowserSpeechRecognitionLike | null = null;
  private enabled = false;
  private paused = false;
  private wakeWordOnly = false;
  private silenceMs: number;
  private callbacks: AlwaysVoiceListenerCallbacks;

  private bufferFinal = '';
  private bufferInterim = '';
  private silenceTimer: number | null = null;
  private restartTimer: number | null = null;
  private running = false;

  constructor(callbacks: AlwaysVoiceListenerCallbacks, opts?: { silenceMs?: number; wakeWordOnly?: boolean }) {
    this.callbacks = callbacks;
    this.silenceMs = opts?.silenceMs ?? 1350;
    this.wakeWordOnly = Boolean(opts?.wakeWordOnly);
  }

  setWakeWordOnly(val: boolean) {
    this.wakeWordOnly = val;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  start(): boolean {
    if (!isAlwaysListenSupported()) {
      this.callbacks.onError('此瀏覽器不支援免手持連續語音辨識，請改用 Chrome / Edge / Safari 或使用麥克風按鈕提問。', true);
      return false;
    }
    this.enabled = true;
    this.paused = false;
    this.clearBuffers();
    this.spawnRecognition();
    return true;
  }

  /** Temporarily pause listening (e.g. while tutor is thinking or speaking to prevent echo). */
  pause(): void {
    this.paused = true;
    this.clearTimers();
    this.clearBuffers();
    this.stopRecognitionInstance();
    this.callbacks.onListeningChange(false);
  }

  /** Resume listening after tutor finishes speaking. */
  resume(delayMs = 350): void {
    if (!this.enabled) return;
    this.paused = false;
    this.clearBuffers();
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
    }
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      if (this.enabled && !this.paused && !this.running) {
        this.spawnRecognition();
      }
    }, delayMs);
  }

  stop(): void {
    this.enabled = false;
    this.paused = false;
    this.clearTimers();
    this.clearBuffers();
    this.stopRecognitionInstance();
    this.callbacks.onListeningChange(false);
  }

  private clearTimers() {
    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private clearBuffers() {
    this.bufferFinal = '';
    this.bufferInterim = '';
    this.callbacks.onInterimText('');
  }

  private stopRecognitionInstance() {
    const inst = this.rec;
    this.rec = null;
    this.running = false;
    if (inst) {
      try {
        inst.onresult = null;
        inst.onerror = null;
        inst.onend = null;
        inst.onstart = null;
        inst.abort();
      } catch {
        // ignore
      }
    }
  }

  private flushUtterance() {
    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    const combined = `${this.bufferFinal} ${this.bufferInterim}`.replace(/\s+/g, ' ').trim();
    this.clearBuffers();

    // Ignore ultra-short accidental noise (< 2 chars)
    if (combined.length < 2) return;

    if (this.wakeWordOnly) {
      const { matched, cleaned } = stripWakeWord(combined);
      if (!matched || cleaned.length < 2) {
        return;
      }
      this.pause();
      this.callbacks.onFinalUtterance(cleaned);
      return;
    }

    // Even in free mode, gently strip leading wake word if the user naturally said "Echo 幫我..."
    const { matched, cleaned } = stripWakeWord(combined);
    const finalQuery = matched && cleaned.length >= 2 ? cleaned : combined;

    this.pause();
    this.callbacks.onFinalUtterance(finalQuery);
  }

  private scheduleSilenceFlush() {
    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
    }
    this.silenceTimer = window.setTimeout(() => {
      this.silenceTimer = null;
      this.flushUtterance();
    }, this.silenceMs);
  }

  private spawnRecognition() {
    if (!this.enabled || this.paused) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    this.stopRecognitionInstance();

    const rec = new Ctor();
    rec.lang = 'zh-TW';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    this.rec = rec;

    rec.onstart = () => {
      if (this.rec !== rec) return;
      this.running = true;
      this.callbacks.onListeningChange(true);
    };

    rec.onresult = (event) => {
      if (this.rec !== rec || !this.enabled || this.paused) return;

      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += txt;
        } else {
          interimChunk += txt;
        }
      }

      if (finalChunk.trim()) {
        this.bufferFinal = `${this.bufferFinal} ${finalChunk.trim()}`.trim();
      }
      this.bufferInterim = interimChunk.trim();

      const preview = `${this.bufferFinal} ${this.bufferInterim}`.trim();
      this.callbacks.onInterimText(preview);

      if (preview.length >= 2) {
        this.scheduleSilenceFlush();
      }
    };

    rec.onerror = (ev) => {
      if (this.rec !== rec) return;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.stop();
        this.callbacks.onError('請允許瀏覽器使用麥克風權限，才能開啟隨時聆聽模式。', true);
      } else if (ev.error === 'audio-capture') {
        this.stop();
        this.callbacks.onError('找不到可用的麥克風裝置，請確認設備連線後重試。', true);
      }
      // 'no-speech', 'network', 'aborted' are transient — let onend handle graceful restart
    };

    rec.onend = () => {
      if (this.rec !== rec) return;
      this.running = false;
      this.rec = null;

      // If there was buffered speech right when browser ended the session, flush it immediately
      const pending = `${this.bufferFinal} ${this.bufferInterim}`.trim();
      if (pending.length >= 2 && this.enabled && !this.paused) {
        this.flushUtterance();
        return;
      }

      if (this.enabled && !this.paused) {
        // Auto-restart continuous listening seamlessly
        this.restartTimer = window.setTimeout(() => {
          this.restartTimer = null;
          if (this.enabled && !this.paused && !this.running) {
            this.spawnRecognition();
          }
        }, 300);
      } else {
        this.callbacks.onListeningChange(false);
      }
    };

    try {
      rec.start();
    } catch {
      this.running = false;
      if (this.enabled && !this.paused) {
        this.restartTimer = window.setTimeout(() => {
          this.restartTimer = null;
          this.spawnRecognition();
        }, 600);
      }
    }
  }
}
