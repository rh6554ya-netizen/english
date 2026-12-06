import type { Env } from './types';

export const ALLOWED_TTS_VOICES = [
  'thalia',
  'luna',
  'asteria',
  'apollo',
  'orion',
  'arcas',
] as const;

export const ALLOWED_ZH_TTS_VOICES = [
  'cmn-TW-Wavenet-A',
  'cmn-TW-Wavenet-B',
  'cmn-TW-Wavenet-C',
  'cmn-TW-Standard-A',
] as const;

export type CloudTtsVoice = (typeof ALLOWED_TTS_VOICES)[number];
export type CloudZhTtsVoice = (typeof ALLOWED_ZH_TTS_VOICES)[number];

const VOICE_SET = new Set<string>(ALLOWED_TTS_VOICES);
const ZH_VOICE_SET = new Set<string>(ALLOWED_ZH_TTS_VOICES);

// Fallback speaker mapping if @cf/deepgram/aura-2-en fails and we fall back to @cf/deepgram/aura-1
const AURA1_FALLBACK_SPEAKER: Record<CloudTtsVoice, string> = {
  thalia: 'luna',
  luna: 'luna',
  asteria: 'asteria',
  apollo: 'orion',
  orion: 'orion',
  arcas: 'arcas',
};

export function normalizeTtsVoice(raw?: string | null): CloudTtsVoice {
  if (!raw) return 'thalia';
  const clean = raw.trim().toLowerCase();
  return VOICE_SET.has(clean) ? (clean as CloudTtsVoice) : 'thalia';
}

export function normalizeZhTtsVoice(raw?: string | null): CloudZhTtsVoice {
  if (!raw) return 'cmn-TW-Wavenet-A';
  const clean = raw.trim();
  return ZH_VOICE_SET.has(clean) ? (clean as CloudZhTtsVoice) : 'cmn-TW-Wavenet-A';
}

export function sanitizeTtsText(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

async function extractAudioBytes(result: unknown): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  if (result instanceof Response) {
    if (!result.ok) {
      const errText = await result.text().catch(() => '');
      throw new Error(`Workers AI TTS HTTP ${result.status}: ${errText.slice(0, 180)}`);
    }
    const contentType = result.headers.get('content-type') || 'audio/mpeg';
    const bytes = await result.arrayBuffer();
    if (bytes.byteLength < 64) {
      throw new Error('Workers AI TTS returned empty audio payload');
    }
    return { bytes, contentType };
  }

  if (result instanceof ArrayBuffer) {
    if (result.byteLength < 64) throw new Error('Workers AI TTS returned empty ArrayBuffer');
    return { bytes: result, contentType: 'audio/mpeg' };
  }

  if (result instanceof Uint8Array) {
    if (result.byteLength < 64) throw new Error('Workers AI TTS returned empty Uint8Array');
    const copy = new Uint8Array(result.byteLength);
    copy.set(result);
    return { bytes: copy.buffer, contentType: 'audio/mpeg' };
  }

  if (result && typeof (result as ReadableStream).getReader === 'function') {
    const resp = new Response(result as ReadableStream);
    const bytes = await resp.arrayBuffer();
    if (bytes.byteLength < 64) throw new Error('Workers AI TTS stream was empty');
    return { bytes, contentType: 'audio/mpeg' };
  }

  // Some Workers AI models wrap base64 audio inside { audio: "..." }
  if (result && typeof result === 'object' && 'audio' in result && typeof (result as { audio?: unknown }).audio === 'string') {
    const b64 = (result as { audio: string }).audio;
    const binary = atob(b64);
    const arr = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      arr[i] = binary.charCodeAt(i);
    }
    return { bytes: arr.buffer, contentType: 'audio/mpeg' };
  }

  throw new Error('Unsupported Workers AI TTS response format');
}

export async function synthesizeSpeechWithWorkersAi(
  env: Env,
  text: string,
  voice: CloudTtsVoice
): Promise<{ bytes: ArrayBuffer; contentType: string; model: string; voice: CloudTtsVoice }> {
  if (!env.AI) {
    throw new Error('Workers AI binding (AI) is not configured on this Worker');
  }

  const attempts: { model: string; speaker: string }[] = [
    { model: '@cf/deepgram/aura-2-en', speaker: voice },
    { model: '@cf/deepgram/aura-1', speaker: AURA1_FALLBACK_SPEAKER[voice] || 'luna' },
  ];

  let lastError: Error | null = null;
  for (const attempt of attempts) {
    try {
      const raw = await env.AI.run(
        attempt.model,
        {
          text,
          speaker: attempt.speaker,
          encoding: 'mp3',
        },
        { returnRawResponse: true }
      );
      const { bytes, contentType } = await extractAudioBytes(raw);
      return {
        bytes,
        contentType: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
        model: attempt.model,
        voice,
      };
    } catch (err) {
      lastError = err as Error;
    }
  }

  throw lastError || new Error('Cloud TTS synthesis failed');
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function synthesizeZhSpeechWithGoogle(
  env: Env,
  text: string,
  voice: CloudZhTtsVoice = 'cmn-TW-Wavenet-A',
  speakingRate = 1.12
): Promise<{ bytes: ArrayBuffer; contentType: string; model: string; voice: string }> {
  if (!env.GOOGLE_TTS_API_KEY) {
    const err = new Error('GOOGLE_TTS_API_KEY secret is not configured on this Worker') as Error & {
      status?: number;
    };
    err.status = 501;
    throw err;
  }

  const clampedRate = Math.max(0.7, Math.min(1.6, Number.isFinite(speakingRate) ? speakingRate : 1.12));
  const candidates: CloudZhTtsVoice[] =
    voice === 'cmn-TW-Standard-A' ? ['cmn-TW-Standard-A'] : [voice, 'cmn-TW-Standard-A'];

  let lastError: Error | null = null;
  for (const cand of candidates) {
    try {
      const res = await fetch(
        `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(
          env.GOOGLE_TTS_API_KEY
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input: { text },
            voice: {
              languageCode: 'cmn-TW',
              name: cand,
            },
            audioConfig: {
              audioEncoding: 'MP3',
              speakingRate: clampedRate,
              pitch: 0,
            },
          }),
        }
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Google Cloud TTS HTTP ${res.status}: ${errText.slice(0, 220)}`);
      }

      const data = (await res.json()) as { audioContent?: string };
      if (!data?.audioContent) {
        throw new Error('Google Cloud TTS returned empty audioContent');
      }

      const bytes = base64ToArrayBuffer(data.audioContent);
      if (bytes.byteLength < 64) {
        throw new Error('Google Cloud TTS returned invalid MP3 payload');
      }

      return {
        bytes,
        contentType: 'audio/mpeg',
        model: 'google-cloud-tts',
        voice: cand,
      };
    } catch (err) {
      lastError = err as Error;
    }
  }

  throw lastError || new Error('Google Cloud zh-TW TTS synthesis failed');
}
