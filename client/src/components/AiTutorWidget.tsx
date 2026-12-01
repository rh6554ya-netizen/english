import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bot,
  Compass,
  Loader2,
  LogIn,
  Mic,
  Send,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type { AiQuotaStatus, AiTutorActionLink, AiTutorMessage } from '../../../shared/types';
import { aiApi, isAiApiConfigured } from '../lib/aiApi';
import { useAuth } from '../lib/auth';
import { usePwa } from '../lib/pwa';
import { blobToBase64, isAudioRecordingSupported, VoiceRecorder } from '../lib/recorder';
import {
  getQuickQuestionsForPage,
  resolveTutorPageContext,
  searchCurriculumSnippets,
} from '../lib/tutorSearch';

const SESSION_STORAGE_PREFIX = 'echospeak_ai_tutor_msgs_v1_';

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedReply({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-slate-700 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;

        const bulletMatch = /^([-*•])\s+(.*)$/.exec(line);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-0.5">
              <span className="text-indigo-500 font-bold leading-5">•</span>
              <span className="flex-1">{renderInlineMarkdown(bulletMatch[2])}</span>
            </div>
          );
        }

        const numMatch = /^(\d+\.)\s+(.*)$/.exec(line);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-0.5">
              <span className="text-indigo-600 font-bold text-xs leading-5 shrink-0">
                {numMatch[1]}
              </span>
              <span className="flex-1">{renderInlineMarkdown(numMatch[2])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function AiTutorWidget() {
  const { user, isFirebaseEnabled, signInWithGoogle } = useAuth();
  const { isOnline } = usePwa();
  const location = useLocation();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [showPagePrompts, setShowPagePrompts] = useState(false);
  const [messages, setMessages] = useState<AiTutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<AiQuotaStatus | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const pageContext = useMemo(
    () => resolveTutorPageContext(location.pathname),
    [location.pathname]
  );
  const quickQuestions = useMemo(
    () => getQuickQuestionsForPage(location.pathname),
    [location.pathname]
  );
  const canRecord = useMemo(() => isAudioRecordingSupported(), []);
  const apiConfigured = isAiApiConfigured();
  const storageKey = user ? `${SESSION_STORAGE_PREFIX}${user.uid}` : null;

  // Automatically reveal page-specific quick prompts bar when navigating to a new page mid-conversation
  const prevPathRef = useRef<string>(pageContext.path);
  useEffect(() => {
    if (prevPathRef.current !== pageContext.path) {
      prevPathRef.current = pageContext.path;
      setShowPagePrompts(true);
    }
  }, [pageContext.path]);

  // Load session messages when user changes
  useEffect(() => {
    if (!storageKey) {
      setMessages([]);
      setQuota(null);
      return;
    }
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as AiTutorMessage[];
        if (Array.isArray(parsed)) setMessages(parsed.slice(-24));
      } else {
        setMessages([]);
      }
    } catch {
      setMessages([]);
    }
  }, [storageKey]);

  // Persist session messages
  useEffect(() => {
    if (!storageKey) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-24)));
    } catch {
      // ignore storage quota errors
    }
  }, [messages, storageKey]);

  // Fetch quota once when opened by a logged-in user
  useEffect(() => {
    if (!isOpen || !user || !isOnline || !apiConfigured) return;
    let cancelled = false;
    aiApi
      .getQuota()
      .then((res) => {
        if (!cancelled) setQuota(res.quota);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, user, isOnline, apiConfigured]);

  // Auto-scroll to newest message
  useEffect(() => {
    if (!isOpen) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, isOpen]);

  // Cleanup recorder on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      recorderRef.current?.cancel();
    };
  }, []);

  const stopTimer = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  const handleClose = () => {
    if (recording) {
      stopTimer();
      recorderRef.current?.cancel();
      setRecording(false);
      setRecordSeconds(0);
    }
    setIsOpen(false);
  };

  const handleClear = () => {
    setMessages([]);
    setError(null);
    if (storageKey) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    }
  };

  const handleActionClick = (action: AiTutorActionLink) => {
    navigate(action.path);
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setIsOpen(false);
    }
  };

  const sendQuestion = async (opts: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) => {
    if (!user || sending) return;
    setError(null);

    const trimmedText = (opts.text || '').trim();
    const isAudio = Boolean(opts.audioBase64);
    if (!trimmedText && !isAudio) return;

    const historyPayload = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const pendingUserId = makeId();
    const optimisticUserMsg: AiTutorMessage = {
      id: pendingUserId,
      role: 'user',
      text: isAudio ? '🎙️ 語音辨識中...' : trimmedText,
      used_audio: isAudio,
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    if (!isAudio) setInput('');
    setSending(true);

    try {
      const matchedSnippets = trimmedText ? searchCurriculumSnippets(trimmedText, 6) : [];
      const res = await aiApi.askTutor({
        history: historyPayload,
        userText: trimmedText || null,
        audioBase64: opts.audioBase64 || null,
        audioMimeType: opts.audioMimeType || null,
        pageContext,
        matchedSnippets,
      });

      setQuota(res.quota);

      const assistantMsg: AiTutorMessage = {
        id: makeId(),
        role: 'assistant',
        text: res.reply_md,
        actions: res.suggested_actions,
        follow_ups: res.follow_up_questions,
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === pendingUserId
            ? { ...m, text: res.transcript || m.text }
            : m
        ),
        assistantMsg,
      ]);
    } catch (err) {
      // Remove optimistic message on failure so user can retry cleanly
      setMessages((prev) => prev.filter((m) => m.id !== pendingUserId));
      if (!isAudio && trimmedText) setInput(trimmedText);
      setError((err as Error).message || 'AI 助教暫時無法回應，請稍後再試。');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending || recording) return;
    void sendQuestion({ text: input });
  };

  const handleStartRecording = async () => {
    if (!user || sending || recording || !isOnline) return;
    setError(null);
    try {
      const rec = new VoiceRecorder();
      await rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setRecordSeconds(0);
      stopTimer();
      let elapsed = 0;
      recordTimerRef.current = window.setInterval(() => {
        elapsed += 1;
        setRecordSeconds(elapsed);
        if (elapsed >= 45) {
          void handleStopRecording();
        }
      }, 1000);
    } catch (err) {
      setError((err as Error).message || '無法啟動麥克風，請確認瀏覽器權限。');
    }
  };

  const handleStopRecording = async () => {
    const rec = recorderRef.current;
    if (!rec) return;
    stopTimer();
    setRecording(false);
    setRecordSeconds(0);
    recorderRef.current = null;

    try {
      const recorded = await rec.stop();
      URL.revokeObjectURL(recorded.objectUrl);
      const base64 = await blobToBase64(recorded.blob);
      await sendQuestion({
        audioBase64: base64,
        audioMimeType: recorded.mimeType,
      });
    } catch (err) {
      setError((err as Error).message || '語音處理失敗，請再試一次。');
    }
  };

  const handleCancelRecording = () => {
    stopTimer();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
  };

  const formatSec = (s: number) => `0:${String(s).padStart(2, '0')}`;

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-5 right-5 z-40 group flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-lg shadow-indigo-600/30 hover:shadow-xl hover:shadow-indigo-600/40 transition-all active:scale-95"
        aria-label="開啟 EchoSpeak AI 助教"
      >
        <span className="relative flex items-center justify-center w-7 h-7 rounded-full bg-white/15">
          <Bot className="w-4 h-4" />
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-indigo-600" />
        </span>
        <span className="text-sm font-extrabold tracking-tight">AI 助教</span>
      </button>
    );
  }

  return (
    <div
      className="fixed inset-x-3 bottom-3 top-16 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[400px] sm:h-[600px] sm:max-h-[calc(100vh-2.5rem)] z-50 flex flex-col bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden"
      role="dialog"
      aria-label="EchoSpeak AI 助教對話視窗"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-extrabold leading-tight truncate">Echo AI 助教</h2>
                {quota && (
                  <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold whitespace-nowrap">
                    今日剩 {quota.remaining}/{quota.limit}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-indigo-100 flex items-center gap-1 truncate mt-0.5">
                <Compass className="w-3 h-3 shrink-0" />
                <span className="truncate">目前頁面：{pageContext.page_name_zh}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="p-1.5 rounded-lg hover:bg-white/15 text-indigo-100 hover:text-white transition"
                title="清除對話紀錄"
                aria-label="清除對話紀錄"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-lg hover:bg-white/15 text-indigo-100 hover:text-white transition"
              title="收合視窗"
              aria-label="收合 AI 助教視窗"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Live Page-Aware Quick Questions Strip (always available even mid-conversation) */}
      {user && messages.length > 0 && (
        <div className="px-3 py-2 bg-indigo-50/80 border-b border-indigo-100 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-indigo-800 truncate flex items-center gap-1">
              <Sparkles className="w-3 h-3 shrink-0 text-indigo-600" />
              本頁推薦提問（{pageContext.page_name_zh}）
            </span>
            <button
              type="button"
              onClick={() => setShowPagePrompts((v) => !v)}
              className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 shrink-0"
            >
              {showPagePrompts ? '收合' : '展開'}
            </button>
          </div>
          {showPagePrompts && (
            <div className="mt-2 flex flex-col gap-1.5">
              {quickQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending || !isOnline || !apiConfigured}
                  onClick={() => {
                    setShowPagePrompts(false);
                    void sendQuestion({ text: q });
                  }}
                  className="text-left text-[11px] font-medium text-indigo-900 bg-white hover:bg-indigo-100/70 border border-indigo-200/80 rounded-lg px-2.5 py-1.5 transition disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-50/70">
        {!isOnline && (
          <div className="p-3 rounded-xl bg-slate-900 text-white text-xs flex items-start gap-2">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">目前為離線狀態</div>
              <p className="text-slate-300 leading-relaxed">
                AI 助教需要連網才能回答問題；離線時仍可使用隨身急救卡與已下載的課程語音。
              </p>
            </div>
          </div>
        )}

        {!user ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5 shadow-sm">
            <div className="flex items-center gap-2 text-indigo-700 font-extrabold text-sm">
              <Sparkles className="w-4 h-4" />
              <span>你的專屬 EchoSpeak 網站助教</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              我可以回答任何關於 <strong>EchoSpeak 功能操作</strong>、<strong>課程挑選建議</strong>、
              <strong>站內句型單字與美式語氣</strong> 的問題，並支援 <strong>中英雙語語音提問</strong>！
            </p>
            <div className="p-2.5 rounded-xl bg-indigo-50/80 border border-indigo-100 text-[11px] text-indigo-800 leading-relaxed">
              登入 Google 帳號即可啟用 AI 助教（與 AI 口說實戰共用每日免費額度）。
            </div>
            {isFirebaseEnabled && (
              <button
                type="button"
                onClick={signInWithGoogle}
                disabled={!isOnline}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold shadow-sm transition"
              >
                <LogIn className="w-4 h-4" />
                {isOnline ? '使用 Google 帳號登入並提問' : '離線暫停登入'}
              </button>
            )}
            <div className="pt-1 border-t border-slate-100">
              <div className="text-[11px] font-bold text-slate-500 mb-2">
                登入後你可以直接這樣問我：
              </div>
              <div className="space-y-1.5">
                {quickQuestions.map((q) => (
                  <div
                    key={q}
                    className="text-xs text-slate-600 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70"
                  >
                    「{q}」
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="space-y-3.5">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-sm space-y-2">
              <div className="text-xs font-extrabold text-indigo-700 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                嗨 {user.displayName || '同學'}！有什麼我可以幫你的？
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                無論是<strong>網站功能怎麼用</strong>、<strong>推薦從哪課開始</strong>，或是
                <strong>單字句型／文化禮儀解惑</strong>，都可以打字或按麥克風直接問我。
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500 px-1">
                針對「{pageContext.page_name_zh}」推薦提問：
              </div>
              {quickQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending || !isOnline || !apiConfigured}
                  onClick={() => void sendQuestion({ text: q })}
                  className="w-full text-left text-xs font-medium text-slate-700 hover:text-indigo-700 bg-white hover:bg-indigo-50/70 border border-slate-200 hover:border-indigo-200 rounded-xl px-3.5 py-2.5 transition shadow-sm disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg, index) => {
              const isLatestAssistant =
                msg.role === 'assistant' && index === messages.length - 1;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white rounded-br-md text-[13px] leading-relaxed'
                        : 'bg-white border border-slate-200/90 text-slate-800 rounded-bl-md'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <div className="flex items-start gap-1.5 break-words">
                        {msg.used_audio && (
                          <Mic className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-200" />
                        )}
                        <span>{msg.text}</span>
                      </div>
                    ) : (
                      <FormattedReply text={msg.text} />
                    )}
                  </div>

                  {/* Clickable site navigation actions */}
                  {msg.role === 'assistant' && msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 max-w-[92%]">
                      {msg.actions.map((act) => (
                        <button
                          key={`${msg.id}-${act.path}`}
                          type="button"
                          onClick={() => handleActionClick(act)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition shadow-sm"
                          title={act.reason_zh || act.path}
                        >
                          <span>{act.label}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Follow-up question chips (only on latest assistant turn) */}
                  {isLatestAssistant &&
                    !sending &&
                    msg.follow_ups &&
                    msg.follow_ups.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 max-w-[95%]">
                        {msg.follow_ups.map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            disabled={!isOnline}
                            onClick={() => void sendQuestion({ text: fq })}
                            className="text-[11px] font-semibold text-slate-600 hover:text-indigo-700 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-full px-2.5 py-1 transition"
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl rounded-bl-md bg-white border border-slate-200 text-xs text-slate-500 shadow-sm">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                  <span>Echo 助教思考中...</span>
                </div>
              </div>
            )}
          </>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-2">
            <span className="leading-relaxed">⚠️ {error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-500 hover:text-rose-800 shrink-0"
              aria-label="關閉錯誤提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Input Footer */}
      {user && (
        <div className="p-3 bg-white border-t border-slate-200/90 shrink-0">
          {!apiConfigured ? (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 leading-relaxed">
              尚未設定 Cloudflare Worker AI 網址（VITE_AI_API_BASE），請先至「AI 口說實戰」確認 Worker 設定。
            </div>
          ) : recording ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                <span className="text-xs font-bold text-rose-700 truncate">
                  語音提問錄音中 {formatSec(recordSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleStopRecording()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shadow-sm"
                >
                  <Square className="w-3 h-3 fill-current" /> 送出
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
              {canRecord && (
                <button
                  type="button"
                  onClick={() => void handleStartRecording()}
                  disabled={sending || !isOnline}
                  className="p-2.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 disabled:opacity-40 transition shrink-0"
                  title="語音提問（支援中英雙語）"
                  aria-label="開始語音提問"
                >
                  <Mic className="w-4 h-4" />
                </button>
              )}
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending || !isOnline}
                placeholder={isOnline ? '問網站功能、課程推薦或英文用法...' : '離線狀態暫停提問'}
                maxLength={500}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-100/90 focus:bg-white border border-transparent focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition"
              />
              <button
                type="submit"
                disabled={sending || !isOnline || !input.trim()}
                className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white transition shrink-0 shadow-sm"
                aria-label="送出問題"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 px-0.5">
            <span>支援中英雙語文字與語音提問</span>
            <span>與 AI 口說共用每日額度</span>
          </div>
        </div>
      )}
    </div>
  );
}
