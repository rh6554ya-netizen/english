import { verifyFirebaseIdToken } from './auth';
import { callGroqJson, transcribeAudioWithGroq } from './groq';
import {
  buildEvaluatePrompt,
  buildPronunciationPrompt,
  buildStartPrompt,
  buildTurnPrompt,
  buildTutorPrompt,
  buildWritingAssessPrompt,
} from './prompts';
import { consumeQuota, consumeTtsQuota, getQuotaStatus } from './rateLimit';
import {
  ALLOWED_TTS_VOICES,
  ALLOWED_ZH_TTS_VOICES,
  normalizeTtsVoice,
  normalizeZhTtsVoice,
  sanitizeTtsText,
  synthesizeSpeechWithWorkersAi,
  synthesizeZhSpeechWithGoogle,
} from './tts';
import { sanitizeTutorActions, sanitizeTutorCommands, stripMarkdownForSpeech } from './tutorKnowledge';
import type {
  Env,
  PronunciationAssessResponse,
  QuotaStatus,
  RoleplayContextPayload,
  RoleplayEvaluateResponse,
  RoleplayHistoryItem,
  RoleplayStartResponse,
  RoleplayTurnResponse,
  TutorChatResponse,
  TutorHistoryItem,
  TutorPageContext,
  WritingAssessResponse,
} from './types';

const MAX_AUDIO_BASE64_LEN = 3_500_000; // ~2.6 MB raw audio
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/x-m4a',
  'audio/aac',
]);

function normalizeMimeType(raw?: string | null): string | null {
  if (!raw) return null;
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-m4a') return 'audio/mp4';
  return ALLOWED_AUDIO_MIMES.has(base) ? base : null;
}

function getCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const allowedList = (
    env.ALLOWED_ORIGINS ||
    'https://rh6554ya-netizen.github.io,http://localhost:5173,http://127.0.0.1:5173'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const matchedOrigin = allowedList.includes(origin) ? origin : allowedList[0] || '*';

  return {
    'Access-Control-Allow-Origin': matchedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Expose-Headers':
      'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-TTS-Model, X-TTS-Voice, X-TTS-Remaining',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
  quota?: QuotaStatus
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders,
  };
  if (quota) {
    headers['X-RateLimit-Limit'] = String(quota.limit);
    headers['X-RateLimit-Remaining'] = String(quota.remaining);
    headers['X-RateLimit-Reset'] = quota.reset_at;
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function clampScore(v: unknown, fallback = 75): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = getCorsHeaders(request, env);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // Public health check
    if (request.method === 'GET' && (path === '/api/ai/health' || path === '/health')) {
      return jsonResponse(
        {
          ok: true,
          service: 'echospeak-ai-worker',
          provider: 'groq',
          chat_model: env.GROQ_CHAT_MODEL || 'llama-3.3-70b-versatile',
          stt_model: env.GROQ_STT_MODEL || 'whisper-large-v3-turbo',
          tts_model: '@cf/deepgram/aura-2-en',
          tts_voices: ALLOWED_TTS_VOICES,
          zh_tts_model: 'cmn-TW-Wavenet-A',
          zh_tts_voices: ALLOWED_ZH_TTS_VOICES,
          groq_configured: Boolean(env.GROQ_API_KEY),
          kv_configured: Boolean(env.QUOTA_KV),
          tts_configured: Boolean(env.AI),
          zh_tts_configured: Boolean(env.GOOGLE_TTS_API_KEY),
        },
        200,
        cors
      );
    }

    // All other /api/ai/* routes require Firebase Auth ID Token
    const authHeader = request.headers.get('Authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return jsonResponse(
        { error: '請先登入 Google 帳號以使用 AI 口說功能（缺少驗證權杖）。' },
        401,
        cors
      );
    }

    let user;
    try {
      user = await verifyFirebaseIdToken(
        token,
        env.FIREBASE_PROJECT_ID || 'echospeak-english-studio'
      );
    } catch (err) {
      return jsonResponse(
        { error: `登入驗證失敗，請重新登入後再試：${(err as Error).message}` },
        401,
        cors
      );
    }

    try {
      // GET /api/ai/quota (does not consume quota)
      if (request.method === 'GET' && path === '/api/ai/quota') {
        const quota = await getQuotaStatus(env, user);
        return jsonResponse({ quota, is_admin: user.isAdmin }, 200, cors, quota);
      }

      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405, cors);
      }

      // 0. Cloud Neural TTS (uses dedicated generous TTS quota, does NOT drain AI chat quota)
      if (path === '/api/ai/tts') {
        const ttsPayload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        const rawText = typeof ttsPayload?.text === 'string' ? ttsPayload.text : '';
        const text = sanitizeTtsText(rawText);
        if (!text) {
          return jsonResponse({ error: '請提供要合成語音的文字內容（text）。' }, 400, cors);
        }

        const lang = ttsPayload?.lang === 'zh-TW' ? 'zh-TW' : 'en-US';
        if (lang === 'zh-TW' && !env.GOOGLE_TTS_API_KEY) {
          return jsonResponse(
            { error: 'GOOGLE_TTS_API_KEY not configured on Worker' },
            501,
            cors
          );
        }

        const { allowed: ttsAllowed, quota: ttsQuota } = await consumeTtsQuota(env, user);
        if (!ttsAllowed) {
          return jsonResponse(
            {
              error: `今日雲端語音合成額度已達上限（${ttsQuota.limit} 次/日），將自動切換回瀏覽器內建語音。`,
              quota: ttsQuota,
            },
            429,
            cors,
            ttsQuota
          );
        }

        const synthesized =
          lang === 'zh-TW'
            ? await synthesizeZhSpeechWithGoogle(
                env,
                text,
                normalizeZhTtsVoice(
                  typeof ttsPayload?.voice === 'string' ? ttsPayload.voice : undefined
                ),
                typeof ttsPayload?.speakingRate === 'number' ? ttsPayload.speakingRate : 1.12
              )
            : await synthesizeSpeechWithWorkersAi(
                env,
                text,
                normalizeTtsVoice(
                  typeof ttsPayload?.voice === 'string' ? ttsPayload.voice : undefined
                )
              );

        return new Response(synthesized.bytes, {
          status: 200,
          headers: {
            ...cors,
            'Content-Type': synthesized.contentType,
            'Cache-Control': 'private, max-age=86400',
            'X-TTS-Model': synthesized.model,
            'X-TTS-Voice': synthesized.voice,
            'X-TTS-Remaining': String(ttsQuota.remaining),
          },
        });
      }

      // Consume 1 daily quota unit for all AI generation endpoints
      const { allowed, quota } = await consumeQuota(env, user);
      if (!allowed) {
        return jsonResponse(
          {
            error: `今日 AI 口說額度已達上限（${quota.limit} 次/日），將於明日 UTC 00:00 自動重置！`,
            quota,
          },
          429,
          cors,
          quota
        );
      }

      const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!payload || typeof payload !== 'object') {
        return jsonResponse({ error: 'Invalid JSON request body' }, 400, cors, quota);
      }

      // 1. Start AI Roleplay
      if (path === '/api/ai/roleplay/start') {
        const ctx = payload.context as RoleplayContextPayload | undefined;
        if (!ctx?.scenario_title_en || !ctx?.ai_role || !Array.isArray(ctx.missions)) {
          return jsonResponse({ error: 'Missing roleplay context fields' }, 400, cors, quota);
        }

        const { systemInstruction, userPrompt } = buildStartPrompt(ctx);
        const result = await callGroqJson<Omit<RoleplayStartResponse, 'quota'>>(env, {
          systemInstruction,
          userPrompt,
          temperature: 0.7,
        });

        return jsonResponse(
          {
            ai_reply_en: result.ai_reply_en || 'Hi there! How can I help you today?',
            ai_reply_zh: result.ai_reply_zh || '嗨！今天有什麼我可以幫忙的嗎？',
            rescue_hints: Array.isArray(result.rescue_hints) ? result.rescue_hints.slice(0, 3) : [],
            quota,
          },
          200,
          cors,
          quota
        );
      }

      // 2. Roleplay Conversation Turn (Text or Audio via Groq Whisper + Llama 3.3)
      if (path === '/api/ai/roleplay/turn') {
        const ctx = payload.context as RoleplayContextPayload | undefined;
        const history = Array.isArray(payload.history)
          ? (payload.history as RoleplayHistoryItem[]).slice(-20)
          : [];
        const rawUserText = typeof payload.userText === 'string' ? payload.userText.trim() : '';
        const audioBase64 =
          typeof payload.audioBase64 === 'string' ? payload.audioBase64.trim() : null;
        const audioMimeType = normalizeMimeType(
          typeof payload.audioMimeType === 'string' ? payload.audioMimeType : null
        );

        if (!ctx?.scenario_title_en || !ctx?.ai_role) {
          return jsonResponse({ error: 'Missing roleplay context' }, 400, cors, quota);
        }
        if (!rawUserText && !audioBase64) {
          return jsonResponse({ error: '請提供文字或語音錄音內容' }, 400, cors, quota);
        }

        let spokenText = rawUserText;
        let audioMeta: { avgLogprob: number | null; durationSec: number | null } | null = null;

        if (audioBase64) {
          if (audioBase64.length > MAX_AUDIO_BASE64_LEN) {
            return jsonResponse(
              { error: '錄音檔案過大，請將單次錄音控制在 45 秒內' },
              413,
              cors,
              quota
            );
          }
          if (!audioMimeType) {
            return jsonResponse({ error: '不支援的音訊格式' }, 400, cors, quota);
          }

          const stt = await transcribeAudioWithGroq(env, audioBase64, audioMimeType);
          spokenText = stt.text || rawUserText;
          if (!spokenText) {
            return jsonResponse(
              { error: '沒有辨識到語音內容，請靠近麥克風再清楚說一次！' },
              400,
              cors,
              quota
            );
          }
          audioMeta = { avgLogprob: stt.avgLogprob, durationSec: stt.durationSec };
        }

        const { systemInstruction, userPrompt } = buildTurnPrompt(
          ctx,
          history,
          spokenText,
          audioMeta
        );
        const result = await callGroqJson<Omit<RoleplayTurnResponse, 'quota'>>(env, {
          systemInstruction,
          userPrompt,
          temperature: 0.6,
        });

        const safeFeedback = {
          naturalness_score: clampScore(result.turn_feedback?.naturalness_score, 78),
          grammar_correction: result.turn_feedback?.grammar_correction || null,
          native_upgrade_en: result.turn_feedback?.native_upgrade_en || spokenText,
          native_upgrade_reason_zh:
            result.turn_feedback?.native_upgrade_reason_zh || '這樣表達更貼近美國日常口語習慣。',
          pronunciation_tip_zh: audioMeta
            ? result.turn_feedback?.pronunciation_tip_zh || null
            : null,
        };

        return jsonResponse(
          {
            transcript: spokenText,
            ai_reply_en: result.ai_reply_en || 'Got it! Anything else I can help with?',
            ai_reply_zh: result.ai_reply_zh || '了解！還有其他需要幫忙的嗎？',
            turn_feedback: safeFeedback,
            completed_mission_indices: Array.isArray(result.completed_mission_indices)
              ? result.completed_mission_indices.filter((n) => typeof n === 'number')
              : [],
            rescue_hints: Array.isArray(result.rescue_hints) ? result.rescue_hints.slice(0, 3) : [],
            should_wrap_up: Boolean(result.should_wrap_up),
            quota,
          },
          200,
          cors,
          quota
        );
      }

      // 3. Roleplay Session Evaluation Report
      if (path === '/api/ai/roleplay/evaluate') {
        const ctx = payload.context as RoleplayContextPayload | undefined;
        const messages = Array.isArray(payload.messages)
          ? (payload.messages as { role: 'ai' | 'user'; text_en: string; used_audio?: boolean }[])
          : [];
        if (!ctx?.scenario_title_en || messages.length === 0) {
          return jsonResponse({ error: '缺少對話紀錄，無法產生總評' }, 400, cors, quota);
        }

        const { systemInstruction, userPrompt } = buildEvaluatePrompt(ctx, messages);
        const result = await callGroqJson<Omit<RoleplayEvaluateResponse, 'quota'>>(env, {
          systemInstruction,
          userPrompt,
          temperature: 0.5,
        });

        return jsonResponse(
          {
            overall_score: clampScore(result.overall_score, 80),
            naturalness_score: clampScore(result.naturalness_score, 80),
            grammar_score: clampScore(result.grammar_score, 80),
            task_completion_score: clampScore(result.task_completion_score, 80),
            pronunciation_score:
              typeof result.pronunciation_score === 'number'
                ? clampScore(result.pronunciation_score, 80)
                : null,
            summary_zh: result.summary_zh || '表現很棒！你已順利完成這次情境口說演練。',
            strengths_zh: Array.isArray(result.strengths_zh) ? result.strengths_zh : [],
            focus_areas_zh: Array.isArray(result.focus_areas_zh) ? result.focus_areas_zh : [],
            upgrade_cards: Array.isArray(result.upgrade_cards) ? result.upgrade_cards.slice(0, 5) : [],
            quota,
          },
          200,
          cors,
          quota
        );
      }

      // 4. Step 3 Pronunciation & Intonation Assessment (Groq Whisper STT + Llama 3.3 Coaching)
      if (path === '/api/ai/pronunciation/assess') {
        const targetTextEn =
          typeof payload.targetTextEn === 'string' ? payload.targetTextEn.trim() : '';
        const scenarioTitle =
          typeof payload.scenarioTitle === 'string' ? payload.scenarioTitle.trim() : undefined;
        const audioBase64 =
          typeof payload.audioBase64 === 'string' ? payload.audioBase64.trim() : '';
        const audioMimeType = normalizeMimeType(
          typeof payload.audioMimeType === 'string' ? payload.audioMimeType : null
        );

        if (!targetTextEn || !audioBase64 || !audioMimeType) {
          return jsonResponse({ error: '請提供目標英文句子與有效錄音檔' }, 400, cors, quota);
        }
        if (audioBase64.length > MAX_AUDIO_BASE64_LEN) {
          return jsonResponse({ error: '錄音檔案過大，請將單句跟讀控制在 30 秒內' }, 413, cors, quota);
        }

        const stt = await transcribeAudioWithGroq(env, audioBase64, audioMimeType);
        const { systemInstruction, userPrompt } = buildPronunciationPrompt(
          targetTextEn,
          stt.text,
          {
            avgLogprob: stt.avgLogprob,
            noSpeechProb: stt.noSpeechProb,
            durationSec: stt.durationSec,
          },
          scenarioTitle
        );

        const result = await callGroqJson<Omit<PronunciationAssessResponse, 'quota'>>(env, {
          systemInstruction,
          userPrompt,
          temperature: 0.4,
        });

        return jsonResponse(
          {
            overall_score: clampScore(result.overall_score, 80),
            accuracy_score: clampScore(result.accuracy_score, 80),
            fluency_score: clampScore(result.fluency_score, 80),
            intonation_score: clampScore(result.intonation_score, 80),
            heard_text: stt.text || result.heard_text || '',
            word_feedback: Array.isArray(result.word_feedback) ? result.word_feedback : [],
            linking_tips_zh: Array.isArray(result.linking_tips_zh) ? result.linking_tips_zh : [],
            encouragement_zh: result.encouragement_zh || '發音很清晰，多練幾次連音會更道地！',
            quota,
          },
          200,
          cors,
          quota
        );
      }

      // 5. AI Website Tutor Assistant (Text or Bilingual Voice via Groq Whisper + Llama 3.3)
      if (path === '/api/ai/tutor/chat') {
        const history = Array.isArray(payload.history)
          ? (payload.history as TutorHistoryItem[])
              .filter(
                (item) =>
                  item &&
                  (item.role === 'assistant' || item.role === 'user') &&
                  typeof item.text === 'string' &&
                  item.text.trim().length > 0
              )
              .slice(-10)
              .map((item) => ({ role: item.role, text: item.text.trim().slice(0, 600) }))
          : [];

        const rawUserText =
          typeof payload.userText === 'string' ? payload.userText.trim().slice(0, 800) : '';
        const audioBase64 =
          typeof payload.audioBase64 === 'string' ? payload.audioBase64.trim() : null;
        const audioMimeType = normalizeMimeType(
          typeof payload.audioMimeType === 'string' ? payload.audioMimeType : null
        );

        const rawPageCtx =
          payload.pageContext && typeof payload.pageContext === 'object'
            ? (payload.pageContext as Record<string, unknown>)
            : null;
        const pageContext: TutorPageContext | null = rawPageCtx
          ? {
              path: typeof rawPageCtx.path === 'string' ? rawPageCtx.path.slice(0, 120) : '/',
              page_name_zh:
                typeof rawPageCtx.page_name_zh === 'string'
                  ? rawPageCtx.page_name_zh.slice(0, 60)
                  : 'EchoSpeak 頁面',
              scenario_slug:
                typeof rawPageCtx.scenario_slug === 'string'
                  ? rawPageCtx.scenario_slug.slice(0, 80)
                  : null,
              scenario_title_zh:
                typeof rawPageCtx.scenario_title_zh === 'string'
                  ? rawPageCtx.scenario_title_zh.slice(0, 80)
                  : null,
              scenario_summary:
                typeof rawPageCtx.scenario_summary === 'string'
                  ? rawPageCtx.scenario_summary.slice(0, 1200)
                  : null,
            }
          : null;

        const matchedSnippets = Array.isArray(payload.matchedSnippets)
          ? payload.matchedSnippets
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 6)
              .map((s) => s.trim().slice(0, 260))
          : [];

        if (!rawUserText && !audioBase64) {
          return jsonResponse({ error: '請輸入問題或錄製語音提問' }, 400, cors, quota);
        }

        let questionText = rawUserText;
        if (audioBase64) {
          if (audioBase64.length > MAX_AUDIO_BASE64_LEN) {
            return jsonResponse(
              { error: '錄音檔案過大，請將語音提問控制在 45 秒內' },
              413,
              cors,
              quota
            );
          }
          if (!audioMimeType) {
            return jsonResponse({ error: '不支援的音訊格式' }, 400, cors, quota);
          }

          const stt = await transcribeAudioWithGroq(env, audioBase64, audioMimeType, {
            language: null,
            prompt:
              '這是台灣學員對 EchoSpeak 英文學習網站 AI 助教的繁體中文與英文混合提問，可能提到情境課程、磨耳朵、3秒反應訓練、SRS 複習庫、PWA 離線、AI 口說實戰、美式句型或英文單字。',
          });
          questionText = stt.text || rawUserText;
          if (!questionText) {
            return jsonResponse(
              { error: '沒有辨識到語音內容，請靠近麥克風再清楚問一次！' },
              400,
              cors,
              quota
            );
          }
        }

        const { systemInstruction, userPrompt } = buildTutorPrompt(
          questionText,
          history,
          pageContext,
          matchedSnippets
        );
        const result = await callGroqJson<Omit<TutorChatResponse, 'transcript' | 'quota'>>(env, {
          systemInstruction,
          userPrompt,
          temperature: 0.45,
        });

        const safeActions = sanitizeTutorActions(result.suggested_actions);
        const safeCommands = sanitizeTutorCommands(result.client_commands);
        const safeFollowUps = Array.isArray(result.follow_up_questions)
          ? result.follow_up_questions
              .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
              .slice(0, 3)
              .map((q) => q.trim().slice(0, 40))
          : [];

        const replyMd =
          typeof result.reply_md === 'string' && result.reply_md.trim()
            ? result.reply_md.trim()
            : '我收到你的問題了！你可以告訴我你想了解哪個網站功能或英文句型，我馬上幫你整理。';

        const spokenReply =
          typeof result.spoken_reply === 'string' && result.spoken_reply.trim()
            ? stripMarkdownForSpeech(result.spoken_reply.trim())
            : stripMarkdownForSpeech(replyMd);

        return jsonResponse(
          {
            transcript: questionText,
            reply_md: replyMd,
            spoken_reply: spokenReply,
            suggested_actions: safeActions,
            client_commands: safeCommands,
            follow_up_questions: safeFollowUps,
            quota,
          },
          200,
          cors,
          quota
        );
      }

      // 6. Writing Exam AI Grading (Four-Skill Assessment Center)
      if (path === '/api/ai/writing/assess') {
        const promptZh =
          typeof payload.promptZh === 'string' ? payload.promptZh.trim().slice(0, 600) : '';
        const userText =
          typeof payload.userText === 'string' ? payload.userText.trim().slice(0, 1500) : '';
        const scenarioTitle =
          typeof payload.scenarioTitle === 'string'
            ? payload.scenarioTitle.trim().slice(0, 120)
            : undefined;
        const difficultyLevel =
          payload.difficultyLevel === 'zero_basis' ||
          payload.difficultyLevel === 'beginner' ||
          payload.difficultyLevel === 'intermediate'
            ? payload.difficultyLevel
            : 'beginner';
        const taskRequirements = Array.isArray(payload.taskRequirements)
          ? payload.taskRequirements
              .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
              .slice(0, 6)
              .map((r) => r.trim().slice(0, 140))
          : [];
        const referenceAnswers = Array.isArray(payload.referenceAnswers)
          ? payload.referenceAnswers
              .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
              .slice(0, 3)
              .map((r) => r.trim().slice(0, 400))
          : [];
        const keyExpressions = Array.isArray(payload.keyExpressions)
          ? payload.keyExpressions
              .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
              .slice(0, 8)
              .map((r) => r.trim().slice(0, 80))
          : [];

        if (!promptZh || !userText) {
          return jsonResponse({ error: '缺少寫作題目或作答內容' }, 400, cors, quota);
        }

        const { systemInstruction, userPrompt } = buildWritingAssessPrompt({
          promptZh,
          taskRequirements,
          scenarioTitle,
          difficultyLevel,
          referenceAnswers,
          keyExpressions,
          userText,
        });

        const result = await callGroqJson<Omit<WritingAssessResponse, 'quota'>>(env, {
          systemInstruction,
          userPrompt,
          temperature: 0.3,
        });

        return jsonResponse(
          {
            overall_score: clampScore(result.overall_score, 75),
            grammar_score: clampScore(result.grammar_score, 75),
            naturalness_score: clampScore(result.naturalness_score, 75),
            task_score: clampScore(result.task_score, 75),
            corrected_en:
              typeof result.corrected_en === 'string' && result.corrected_en.trim()
                ? result.corrected_en.trim()
                : userText,
            native_upgrade_en:
              typeof result.native_upgrade_en === 'string' && result.native_upgrade_en.trim()
                ? result.native_upgrade_en.trim()
                : referenceAnswers[0] || userText,
            grammar_notes_zh: Array.isArray(result.grammar_notes_zh)
              ? result.grammar_notes_zh
                  .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
                  .slice(0, 4)
              : [],
            strengths_zh: Array.isArray(result.strengths_zh)
              ? result.strengths_zh
                  .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                  .slice(0, 3)
              : [],
            suggestion_zh:
              typeof result.suggestion_zh === 'string' && result.suggestion_zh.trim()
                ? result.suggestion_zh.trim()
                : '表達方向很清楚！多套用美式緩衝句型會讓語氣更自然流暢。',
            quota,
          },
          200,
          cors,
          quota
        );
      }

      return jsonResponse({ error: `Unknown AI endpoint: ${path}` }, 404, cors, quota);
    } catch (err) {
      return jsonResponse(
        { error: `AI 服務處理失敗：${(err as Error).message}` },
        502,
        cors
      );
    }
  },
};
