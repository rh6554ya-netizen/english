import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bot,
  Compass,
  Headphones,
  Loader2,
  LogIn,
  Maximize2,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type {
  AiQuotaStatus,
  AiTutorActionLink,
  AiTutorCommand,
  AiTutorMessage,
} from '../../../shared/types';
import { aiApi, isAiApiConfigured } from '../lib/aiApi';
import { stopAllAudio } from '../lib/audio';
import { useAuth } from '../lib/auth';
import { getTutorCloudVoiceEnabled, setTutorCloudVoiceEnabled } from '../lib/cloudTts';
import { usePwa } from '../lib/pwa';
import { blobToBase64, isAudioRecordingSupported, VoiceRecorder } from '../lib/recorder';
import { buildCommandRouteUrl, dispatchTutorCommand } from '../lib/tutorCommandBus';
import {
  getQuickQuestionsForPage,
  resolveTutorPageContext,
  searchCurriculumSnippets,
} from '../lib/tutorSearch';
import {
  cleanTextForSpeech,
  isTutorSpeechSupported,
  speakTutorReply,
  stopTutorSpeech,
  unlockTutorSpeech,
} from '../lib/tutorSpeech';
import {
  AlwaysVoiceListener,
  isAlwaysListenSupported,
} from '../lib/tutorVoiceListener';

const SESSION_STORAGE_PREFIX = 'echospeak_ai_tutor_msgs_v1_';
const PREF_AUTO_SPEAK_KEY = 'echospeak_ai_tutor_auto_speak_v1';
const PREF_WAKE_WORD_KEY = 'echospeak_ai_tutor_wake_word_v1';
const PREF_ZH_RATE_KEY = 'echospeak_ai_tutor_zh_rate_v1';
const ZH_RATE_PRESETS = [1.05, 1.25, 1.45] as const;

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readBoolPref(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  const raw = localStorage.getItem(key);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function isMediaPlaybackCommand(cmd: AiTutorCommand): boolean {
  if (cmd.type === 'quick_drill_start') return true;
  if (cmd.type === 'studio_play' && cmd.params?.action !== 'stop') return true;
  if (cmd.type === 'loop_control' && cmd.params?.action !== 'stop' && cmd.params?.auto_play !== false) {
    return true;
  }
  if (cmd.type === 'navigate' && cmd.params?.auto_play) return true;
  return false;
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

  // Voice assistant settings & live state
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => readBoolPref(PREF_AUTO_SPEAK_KEY, true));
  const [wakeWordOnly, setWakeWordOnly] = useState<boolean>(() => readBoolPref(PREF_WAKE_WORD_KEY, false));
  const [cloudVoiceEnabled, setCloudVoiceEnabled] = useState<boolean>(() => getTutorCloudVoiceEnabled());
  const [zhSpeechRate, setZhSpeechRate] = useState<number>(() => {
    if (typeof window === 'undefined') return 1.25;
    const saved = Number(localStorage.getItem(PREF_ZH_RATE_KEY));
    return ZH_RATE_PRESETS.includes(saved as (typeof ZH_RATE_PRESETS)[number]) ? saved : 1.25;
  });
  const [alwaysListen, setAlwaysListen] = useState(false);
  const [isListeningLive, setIsListeningLive] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [speakingPreview, setSpeakingPreview] = useState<string>('');
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Manual Whisper recording state (fallback / precision mode)
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const listenerRef = useRef<AlwaysVoiceListener | null>(null);
  const actionToastTimerRef = useRef<number | null>(null);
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
  const canAlwaysListen = useMemo(() => isAlwaysListenSupported(), []);
  const canSpeak = useMemo(() => isTutorSpeechSupported(), []);
  const apiConfigured = isAiApiConfigured();
  const storageKey = user ? `${SESSION_STORAGE_PREFIX}${user.uid}` : null;

  // Refs to avoid stale closures in async voice callbacks
  const stateRef = useRef({
    user,
    sending,
    isOnline,
    apiConfigured,
    alwaysListen,
    autoSpeak,
    cloudVoiceEnabled,
    zhSpeechRate,
    wakeWordOnly,
    pageContext,
    messages,
  });
  stateRef.current = {
    user,
    sending,
    isOnline,
    apiConfigured,
    alwaysListen,
    autoSpeak,
    cloudVoiceEnabled,
    zhSpeechRate,
    wakeWordOnly,
    pageContext,
    messages,
  };

  const showActionBanner = (text: string) => {
    setActionToast(text);
    if (actionToastTimerRef.current) {
      window.clearTimeout(actionToastTimerRef.current);
    }
    actionToastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
    }, 3600);
  };

  // Persist voice prefs
  useEffect(() => {
    try {
      localStorage.setItem(PREF_AUTO_SPEAK_KEY, String(autoSpeak));
    } catch {
      // ignore
    }
  }, [autoSpeak]);

  useEffect(() => {
    try {
      localStorage.setItem(PREF_WAKE_WORD_KEY, String(wakeWordOnly));
    } catch {
      // ignore
    }
    listenerRef.current?.setWakeWordOnly(wakeWordOnly);
  }, [wakeWordOnly]);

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

  // Fetch quota once when opened or voice mode activated by a logged-in user
  useEffect(() => {
    if ((!isOpen && !alwaysListen) || !user || !isOnline || !apiConfigured) return;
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
  }, [isOpen, alwaysListen, user, isOnline, apiConfigured]);

  // Auto-scroll to newest message
  useEffect(() => {
    if (!isOpen) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, isOpen]);

  // Stop voice mode cleanly if user logs out or goes offline
  useEffect(() => {
    if (!user || !isOnline) {
      if (alwaysListen) {
        listenerRef.current?.stop();
        setAlwaysListen(false);
        setIsListeningLive(false);
        setLiveTranscript('');
      }
      stopTutorSpeech();
      setSpeakingMsgId(null);
      setSpeakingPreview('');
    }
  }, [user, isOnline, alwaysListen]);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (actionToastTimerRef.current) window.clearTimeout(actionToastTimerRef.current);
      recorderRef.current?.cancel();
      listenerRef.current?.stop();
      stopTutorSpeech();
    };
  }, []);

  const stopTimer = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  /** Execute a validated website command from the AI tutor. */
  const executeClientCommand = (cmd: AiTutorCommand) => {
    switch (cmd.type) {
      case 'navigate': {
        const dest = buildCommandRouteUrl(cmd);
        if (dest) {
          navigate(dest);
          showActionBanner(`⚡ 已自動開啟：${cmd.label}`);
          // On mobile or hands-free voice mode, collapse chat panel so learner immediately sees the opened lesson
          if (typeof window !== 'undefined' && window.innerWidth < 640) {
            setIsOpen(false);
          }
        }
        break;
      }
      case 'studio_step': {
        if (cmd.path && cmd.path !== stateRef.current.pageContext.path) {
          const dest = buildCommandRouteUrl(cmd);
          if (dest) navigate(dest);
        } else if (stateRef.current.pageContext.path.startsWith('/studio/')) {
          dispatchTutorCommand(cmd);
        }
        showActionBanner(`⚡ ${cmd.label}`);
        break;
      }
      case 'studio_play': {
        if (cmd.path && cmd.path !== stateRef.current.pageContext.path) {
          const dest = buildCommandRouteUrl({
            ...cmd,
            params: { ...cmd.params, auto_play: cmd.params?.action !== 'stop' },
          });
          if (dest) navigate(dest);
        } else {
          dispatchTutorCommand(cmd);
        }
        showActionBanner(`⚡ ${cmd.label}`);
        break;
      }
      case 'loop_control': {
        if (stateRef.current.pageContext.path !== '/loop-player') {
          const dest = buildCommandRouteUrl({
            ...cmd,
            path: '/loop-player',
            params: {
              ...cmd.params,
              auto_play: cmd.params?.action === 'stop' ? false : cmd.params?.auto_play ?? true,
            },
          });
          if (dest) navigate(dest);
        } else {
          dispatchTutorCommand(cmd);
        }
        showActionBanner(`⚡ ${cmd.label}`);
        break;
      }
      case 'quick_drill_start': {
        if (stateRef.current.pageContext.path !== '/quick-drill') {
          navigate('/quick-drill?autoplay=1');
        } else {
          dispatchTutorCommand(cmd);
        }
        showActionBanner(`⚡ ${cmd.label}`);
        break;
      }
      case 'scroll': {
        if (typeof window !== 'undefined') {
          const dir = cmd.params?.direction || 'down';
          if (dir === 'top') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            const delta = Math.round(window.innerHeight * 0.72) * (dir === 'up' ? -1 : 1);
            window.scrollBy({ top: delta, behavior: 'smooth' });
          }
          showActionBanner(`⚡ ${cmd.label}`);
        }
        break;
      }
      case 'go_back': {
        navigate(-1);
        showActionBanner(`⚡ ${cmd.label}`);
        break;
      }
      case 'stop_audio': {
        stopAllAudio();
        stopTutorSpeech();
        setSpeakingMsgId(null);
        setSpeakingPreview('');
        showActionBanner('⚡ 已停止語音播放');
        break;
      }
      case 'minimize_tutor': {
        setIsOpen(false);
        showActionBanner('⚡ 已收合助教視窗');
        break;
      }
    }
  };

  const speakMessage = (msgId: string, spokenText: string, onAfterEnd?: () => void) => {
    if (!canSpeak) {
      onAfterEnd?.();
      return;
    }
    const clean = cleanTextForSpeech(spokenText);
    if (!clean) {
      onAfterEnd?.();
      return;
    }

    // Pause continuous listener while speaking to prevent echo loops
    listenerRef.current?.pause();
    setSpeakingMsgId(msgId);
    setSpeakingPreview(clean);

    const currentZhRate = stateRef.current.zhSpeechRate;
    void speakTutorReply(clean, {
      zhRate: currentZhRate,
      enRate: currentZhRate >= 1.4 ? 1.1 : currentZhRate <= 1.05 ? 0.95 : 1.0,
      useCloudEnglish: stateRef.current.cloudVoiceEnabled,
      useCloudChinese: stateRef.current.cloudVoiceEnabled,
      englishVoice: 'thalia',
      chineseVoice: 'cmn-TW-Wavenet-A',
      onEnd: () => {
        setSpeakingMsgId((curr) => (curr === msgId ? null : curr));
        setSpeakingPreview('');
        onAfterEnd?.();
        if (stateRef.current.alwaysListen && !stateRef.current.sending) {
          listenerRef.current?.resume(400);
        }
      },
    });
  };

  const handleStopSpeakingAndListen = () => {
    stopTutorSpeech();
    setSpeakingMsgId(null);
    setSpeakingPreview('');
    if (stateRef.current.alwaysListen && !stateRef.current.sending) {
      listenerRef.current?.resume(150);
    }
  };

  const handleToggleAlwaysListen = () => {
    if (!user) {
      setIsOpen(true);
      return;
    }
    if (!isOnline || !apiConfigured) {
      setIsOpen(true);
      setError(!isOnline ? '離線狀態無法啟用 AI 助教語音對話。' : '尚未設定 Cloudflare Worker AI 網址。');
      return;
    }

    if (alwaysListen) {
      listenerRef.current?.stop();
      setAlwaysListen(false);
      setIsListeningLive(false);
      setLiveTranscript('');
      showActionBanner('🎙️ 已關閉隨時聆聽模式');
      return;
    }

    if (!canAlwaysListen) {
      setIsOpen(true);
      setError('此瀏覽器不支援免手持連續語音辨識，請改用下方麥克風按鈕進行語音提問。');
      return;
    }

    // Unlock SpeechSynthesis inside the user's tap gesture so voice replies work on iOS/Chrome
    unlockTutorSpeech();
    stopTutorSpeech();
    setSpeakingMsgId(null);
    setSpeakingPreview('');
    setError(null);

    if (!listenerRef.current) {
      listenerRef.current = new AlwaysVoiceListener(
        {
          onInterimText: (txt) => setLiveTranscript(txt),
          onFinalUtterance: (utterance) => {
            setLiveTranscript('');
            void sendQuestionRef.current({ text: utterance, fromLiveVoice: true });
          },
          onListeningChange: (active) => setIsListeningLive(active),
          onError: (msg, fatal) => {
            setError(msg);
            if (fatal) {
              setAlwaysListen(false);
              setIsListeningLive(false);
              setLiveTranscript('');
              setIsOpen(true);
            }
          },
        },
        { silenceMs: 1350, wakeWordOnly }
      );
    } else {
      listenerRef.current.setWakeWordOnly(wakeWordOnly);
    }

    const started = listenerRef.current.start();
    if (started) {
      setAlwaysListen(true);
      showActionBanner(
        wakeWordOnly
          ? '🎙️ 隨時聆聽已開啟（請喊「Echo」或「助教」開頭）'
          : '🎙️ 隨時聆聽已開啟！直接開口問或下達指令（如「幫我打開餐廳點餐課」）'
      );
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
    stopTutorSpeech();
    setSpeakingMsgId(null);
    setSpeakingPreview('');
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
    fromLiveVoice?: boolean;
  }) => {
    const snap = stateRef.current;
    if (!snap.user || snap.sending) return;
    setError(null);

    const trimmedText = (opts.text || '').trim();
    const isAudio = Boolean(opts.audioBase64);
    if (!trimmedText && !isAudio) return;

    // Stop any previous tutor speech & pause continuous listener while thinking
    stopTutorSpeech();
    setSpeakingMsgId(null);
    setSpeakingPreview('');
    listenerRef.current?.pause();

    const historyPayload = snap.messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const pendingUserId = makeId();
    const optimisticUserMsg: AiTutorMessage = {
      id: pendingUserId,
      role: 'user',
      text: isAudio ? '🎙️ 語音辨識中...' : trimmedText,
      used_audio: isAudio || Boolean(opts.fromLiveVoice),
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    if (!isAudio && !opts.fromLiveVoice) setInput('');
    setSending(true);

    try {
      const matchedSnippets = trimmedText ? searchCurriculumSnippets(trimmedText, 6) : [];
      const res = await aiApi.askTutor({
        history: historyPayload,
        userText: trimmedText || null,
        audioBase64: opts.audioBase64 || null,
        audioMimeType: opts.audioMimeType || null,
        pageContext: snap.pageContext,
        matchedSnippets,
      });

      setQuota(res.quota);

      const commands = Array.isArray(res.client_commands) ? res.client_commands : [];
      const spokenText = res.spoken_reply || cleanTextForSpeech(res.reply_md);
      const assistantId = makeId();

      const assistantMsg: AiTutorMessage = {
        id: assistantId,
        role: 'assistant',
        text: res.reply_md,
        spoken_reply: spokenText,
        actions: res.suggested_actions,
        executed_commands: commands,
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

      // Split immediate commands (navigation/step/scroll/stop) vs media playback commands
      // so course MP3 playback doesn't collide with tutor voice confirmation
      const immediateCmds: AiTutorCommand[] = [];
      const deferredPlaybackCmds: AiTutorCommand[] = [];
      let hasStopAudio = false;

      for (const cmd of commands) {
        if (cmd.type === 'stop_audio') {
          hasStopAudio = true;
          immediateCmds.push(cmd);
        } else if (isMediaPlaybackCommand(cmd)) {
          deferredPlaybackCmds.push(cmd);
        } else {
          immediateCmds.push(cmd);
        }
      }

      for (const cmd of immediateCmds) {
        executeClientCommand(cmd);
      }

      const runDeferredPlayback = () => {
        for (const cmd of deferredPlaybackCmds) {
          executeClientCommand(cmd);
        }
      };

      const shouldSpeakNow =
        !hasStopAudio &&
        canSpeak &&
        (stateRef.current.autoSpeak || Boolean(opts.fromLiveVoice));

      if (shouldSpeakNow && spokenText) {
        speakMessage(assistantId, spokenText, runDeferredPlayback);
      } else {
        runDeferredPlayback();
        if (stateRef.current.alwaysListen) {
          listenerRef.current?.resume(300);
        }
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== pendingUserId));
      if (!isAudio && !opts.fromLiveVoice && trimmedText) setInput(trimmedText);
      setError((err as Error).message || 'AI 助教暫時無法回應，請稍後再試。');
      if (stateRef.current.alwaysListen) {
        listenerRef.current?.resume(500);
      }
    } finally {
      setSending(false);
    }
  };

  const sendQuestionRef = useRef(sendQuestion);
  sendQuestionRef.current = sendQuestion;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending || recording) return;
    unlockTutorSpeech();
    void sendQuestion({ text: input });
  };

  const handleStartRecording = async () => {
    if (!user || sending || recording || !isOnline) return;
    unlockTutorSpeech();
    stopTutorSpeech();
    setSpeakingMsgId(null);
    setSpeakingPreview('');
    listenerRef.current?.pause();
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
      if (stateRef.current.alwaysListen) {
        listenerRef.current?.resume(300);
      }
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
      if (stateRef.current.alwaysListen) {
        listenerRef.current?.resume(300);
      }
    }
  };

  const handleCancelRecording = () => {
    stopTimer();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
    if (stateRef.current.alwaysListen) {
      listenerRef.current?.resume(250);
    }
  };

  const formatSec = (s: number) => `0:${String(s).padStart(2, '0')}`;

  const isSpeakingNow = Boolean(speakingMsgId);

  // Floating Action Toast (visible even when widget is minimized)
  const toastNode = actionToast ? (
    <div className="fixed bottom-20 right-5 z-50 max-w-xs px-3.5 py-2 rounded-xl bg-slate-900/95 text-white text-xs font-semibold shadow-xl border border-white/10 backdrop-blur flex items-center gap-2 animate-fade-in">
      <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span className="leading-snug">{actionToast}</span>
    </div>
  ) : null;

  // Collapsed State
  if (!isOpen) {
    // Active Always-Listening / Speaking Mini Voice Dock
    if (alwaysListen || isSpeakingNow || sending) {
      return (
        <>
          {toastNode}
          <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[360px] z-40 rounded-2xl bg-slate-900/95 text-white shadow-2xl border border-indigo-400/30 backdrop-blur-md p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {sending ? (
                  <span className="w-7 h-7 rounded-full bg-indigo-500/25 flex items-center justify-center shrink-0">
                    <Loader2 className="w-4 h-4 text-indigo-300 animate-spin" />
                  </span>
                ) : isSpeakingNow ? (
                  <span className="w-7 h-7 rounded-full bg-violet-500/30 flex items-center justify-center shrink-0">
                    <Volume2 className="w-4 h-4 text-violet-200 animate-pulse" />
                  </span>
                ) : (
                  <span className="relative w-7 h-7 rounded-full bg-emerald-500/25 flex items-center justify-center shrink-0">
                    <Radio className="w-4 h-4 text-emerald-300" />
                    {isListeningLive && (
                      <span className="absolute inset-0 rounded-full bg-emerald-400/30 animate-ping" />
                    )}
                  </span>
                )}

                <div className="min-w-0">
                  <div className="text-xs font-extrabold tracking-tight flex items-center gap-1.5">
                    <span>
                      {sending
                        ? 'Echo 助教處理中...'
                        : isSpeakingNow
                        ? 'Echo 語音回覆中'
                        : wakeWordOnly
                        ? '待機中（喊「Echo / 助教」）'
                        : '隨時聆聽中・直接開口問'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300 truncate">
                    {liveTranscript
                      ? `🎙️「${liveTranscript}」`
                      : speakingPreview
                      ? speakingPreview
                      : `目前頁面：${pageContext.page_name_zh}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isSpeakingNow && (
                  <button
                    type="button"
                    onClick={handleStopSpeakingAndListen}
                    className="px-2 py-1.5 rounded-lg bg-rose-500/90 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 transition"
                    title="停止朗讀並立即插話"
                  >
                    <Square className="w-3 h-3 fill-current" /> 插話
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(true)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
                  title="展開完整對話視窗"
                  aria-label="展開完整對話視窗"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (alwaysListen) handleToggleAlwaysListen();
                    stopTutorSpeech();
                    setSpeakingMsgId(null);
                    setSpeakingPreview('');
                  }}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/80 text-slate-200 hover:text-white transition"
                  title="關閉語音待機"
                  aria-label="關閉語音待機"
                >
                  <MicOff className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      );
    }

    // Standard Collapsed Entry Buttons (Hands-Free Voice Quick Launch + Chat Open)
    return (
      <>
        {toastNode}
        <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2">
          {canAlwaysListen && (
            <button
              type="button"
              onClick={handleToggleAlwaysListen}
              className="flex items-center gap-1.5 px-3.5 py-3 rounded-full bg-white hover:bg-emerald-50 text-slate-800 hover:text-emerald-700 border border-slate-200/90 hover:border-emerald-300 shadow-lg transition-all active:scale-95"
              title="開啟免手持隨時聆聽：直接開口提問、語音回覆並操作網站"
              aria-label="開啟隨時語音對話模式"
            >
              <Mic className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-extrabold hidden sm:inline">隨時對話</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              unlockTutorSpeech();
              setIsOpen(true);
            }}
            className="group flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-lg shadow-indigo-600/30 hover:shadow-xl hover:shadow-indigo-600/40 transition-all active:scale-95"
            aria-label="開啟 EchoSpeak AI 助教"
          >
            <span className="relative flex items-center justify-center w-7 h-7 rounded-full bg-white/15">
              <Bot className="w-4 h-4" />
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-indigo-600" />
            </span>
            <span className="text-sm font-extrabold tracking-tight">AI 助教</span>
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {toastNode}
      <div
        className="fixed inset-x-3 bottom-3 top-16 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[410px] sm:h-[620px] sm:max-h-[calc(100vh-2.5rem)] z-50 flex flex-col bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden"
        role="dialog"
        aria-label="EchoSpeak AI 助教對話視窗"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shrink-0 space-y-2.5">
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
                title={alwaysListen ? '縮小為語音待機條' : '收合視窗'}
                aria-label="收合 AI 助教視窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Voice Assistant Quick Controls Bar */}
          {user && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/15">
              {canAlwaysListen && (
                <button
                  type="button"
                  onClick={handleToggleAlwaysListen}
                  disabled={!isOnline || !apiConfigured}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition disabled:opacity-50 ${
                    alwaysListen
                      ? 'bg-emerald-400 text-slate-950 shadow-sm'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                  title="開啟後免按按鈕，說完話自動提問與操作網站"
                >
                  {alwaysListen ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-slate-950 animate-ping" />
                      隨時聆聽中
                    </>
                  ) : (
                    <>
                      <Headphones className="w-3 h-3" />
                      開啟隨時聆聽
                    </>
                  )}
                </button>
              )}

              {canSpeak && (
                <button
                  type="button"
                  onClick={() => {
                    unlockTutorSpeech();
                    setAutoSpeak((v) => {
                      const next = !v;
                      if (!next) {
                        stopTutorSpeech();
                        setSpeakingMsgId(null);
                        setSpeakingPreview('');
                      }
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                    autoSpeak
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'bg-white/15 hover:bg-white/25 text-indigo-100'
                  }`}
                  title="助教回覆後自動用語音唸出解答"
                >
                  {autoSpeak ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                  {autoSpeak ? '語音回覆：開' : '語音回覆：關'}
                </button>
              )}

              {canSpeak && apiConfigured && (
                <button
                  type="button"
                  onClick={() => {
                    unlockTutorSpeech();
                    setCloudVoiceEnabled((v) => {
                      const next = !v;
                      setTutorCloudVoiceEnabled(next);
                      showActionBanner(
                        next
                          ? '✨ 已啟用中英雙語雲端神經真人語音'
                          : '🔊 已切換為瀏覽器內建語音'
                      );
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                    cloudVoiceEnabled
                      ? 'bg-amber-300/95 text-slate-950 shadow-sm'
                      : 'bg-white/15 hover:bg-white/25 text-indigo-100'
                  }`}
                  title="中英雙語皆使用雲端神經真人語音朗讀（台灣女聲 + 美式英文）"
                >
                  <Sparkles className="w-3 h-3" />
                  {cloudVoiceEnabled ? '雲端語音：開' : '內建語音'}
                </button>
              )}

              {canSpeak && (
                <button
                  type="button"
                  onClick={() => {
                    setZhSpeechRate((curr) => {
                      const nextIdx =
                        (ZH_RATE_PRESETS.indexOf(curr as (typeof ZH_RATE_PRESETS)[number]) + 1) %
                        ZH_RATE_PRESETS.length;
                      const next = ZH_RATE_PRESETS[nextIdx];
                      try {
                        localStorage.setItem(PREF_ZH_RATE_KEY, String(next));
                      } catch {
                        // ignore
                      }
                      showActionBanner(`⚡ 中文語速已切換為 ${next}x`);
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-white/15 hover:bg-white/25 text-white transition"
                  title="點擊切換中文朗讀速度（1.05x / 1.25x / 1.45x）"
                >
                  {zhSpeechRate}x
                </button>
              )}

              {alwaysListen && (
                <button
                  type="button"
                  onClick={() => setWakeWordOnly((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-white/15 hover:bg-white/25 text-indigo-50 transition ml-auto"
                  title="切換自由對話，或需要喊「Echo / 助教」才觸發（邊聽課程 MP3 時推薦）"
                >
                  {wakeWordOnly ? '需喊 Echo/助教' : '自由對話'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Live Page-Aware Quick Questions Strip */}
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
                      unlockTutorSpeech();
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
                <span>你的全能語音 AI 網站助教</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                支援 <strong>免手持隨時聆聽</strong>、<strong>中英雙語語音回覆</strong>，還能用講的直接
                <strong>操作網站</strong>（例如「幫我打開餐廳點餐課」、「切到步驟三跟讀」、「去磨耳朵播職場歌單」）！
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
                  {isOnline ? '使用 Google 帳號登入並啟用' : '離線暫停登入'}
                </button>
              )}
              <div className="pt-1 border-t border-slate-100">
                <div className="text-[11px] font-bold text-slate-500 mb-2">
                  登入後你可以直接開口這樣說：
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs text-slate-600 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70">
                    「幫我打開餐廳點餐與過敏說明課程」
                  </div>
                  {quickQuestions.slice(0, 2).map((q) => (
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
                  嗨 {user.displayName || '同學'}！我現在可以隨時聽你說＆幫你操作網站
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  點上方<strong>「開啟隨時聆聽」</strong>後，不需按任何按鍵就能直接開口問英文、聽語音回覆，或直接叫我
                  <strong>打開指定課程、切換步驟、播磨耳朵歌單</strong>！
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-500 px-1 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-500" />
                  試試直接叫我操作網站：
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    '幫我打開餐廳點餐課程',
                    '帶我去職場開會課程',
                    '打開隨身急救卡',
                  ].map((cmdPrompt) => (
                    <button
                      key={cmdPrompt}
                      type="button"
                      disabled={sending || !isOnline || !apiConfigured}
                      onClick={() => {
                        unlockTutorSpeech();
                        void sendQuestion({ text: cmdPrompt });
                      }}
                      className="text-[11px] font-bold text-indigo-700 bg-indigo-50/90 hover:bg-indigo-100 border border-indigo-200/80 rounded-full px-3 py-1.5 transition disabled:opacity-50"
                    >
                      ⚡ {cmdPrompt}
                    </button>
                  ))}
                </div>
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
                    onClick={() => {
                      unlockTutorSpeech();
                      void sendQuestion({ text: q });
                    }}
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
                const isThisSpeaking = speakingMsgId === msg.id;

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
                        <div className="space-y-2">
                          <FormattedReply text={msg.text} />

                          {canSpeak && (
                            <div className="flex items-center justify-end pt-1 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => {
                                  unlockTutorSpeech();
                                  if (isThisSpeaking) {
                                    handleStopSpeakingAndListen();
                                  } else {
                                    speakMessage(msg.id, msg.spoken_reply || msg.text);
                                  }
                                }}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold transition ${
                                  isThisSpeaking
                                    ? 'bg-rose-50 text-rose-600 border border-rose-200'
                                    : 'text-slate-500 hover:text-indigo-700 hover:bg-indigo-50'
                                }`}
                                title={isThisSpeaking ? '停止語音播放' : '朗讀這則回覆'}
                              >
                                {isThisSpeaking ? (
                                  <>
                                    <Square className="w-2.5 h-2.5 fill-current" /> 停止朗讀
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="w-3 h-3" /> 語音朗讀
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Executed Website Commands Badges */}
                    {msg.role === 'assistant' &&
                      msg.executed_commands &&
                      msg.executed_commands.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[92%]">
                          {msg.executed_commands.map((cmd, cIdx) => (
                            <button
                              key={`${msg.id}-cmd-${cIdx}`}
                              type="button"
                              onClick={() => executeClientCommand(cmd)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 text-[11px] font-bold transition"
                              title="點擊可再次執行此操作"
                            >
                              <Zap className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span>已執行：{cmd.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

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
                              onClick={() => {
                                unlockTutorSpeech();
                                void sendQuestion({ text: fq });
                              }}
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

        {/* Live Always-Listening / Speaking Status Strip above Footer */}
        {user && (alwaysListen || isSpeakingNow) && (
          <div
            className={`px-3.5 py-2 border-t text-xs flex items-center justify-between gap-2 shrink-0 ${
              isSpeakingNow
                ? 'bg-violet-50 border-violet-200 text-violet-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isSpeakingNow ? (
                <Volume2 className="w-4 h-4 text-violet-600 animate-pulse shrink-0" />
              ) : (
                <span className="relative flex w-2.5 h-2.5 shrink-0">
                  {isListeningLive && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  )}
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                </span>
              )}
              <span className="truncate font-semibold">
                {isSpeakingNow
                  ? '助教語音回覆中...'
                  : liveTranscript
                  ? `🎙️「${liveTranscript}」`
                  : wakeWordOnly
                  ? '待機聆聽中（請以「Echo」或「助教」開頭）'
                  : '隨時聆聽中，說完停頓一下自動送出...'}
              </span>
            </div>

            {isSpeakingNow ? (
              <button
                type="button"
                onClick={handleStopSpeakingAndListen}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold shrink-0 transition"
              >
                停止 / 插話
              </button>
            ) : liveTranscript.trim().length >= 2 ? (
              <button
                type="button"
                onClick={() => {
                  const txt = liveTranscript.trim();
                  setLiveTranscript('');
                  listenerRef.current?.pause();
                  void sendQuestion({ text: txt, fromLiveVoice: true });
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0 transition"
              >
                立即送出
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 shrink-0 underline underline-offset-2"
              >
                縮小邊聽邊逛
              </button>
            )}
          </div>
        )}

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
                    高精準錄音提問中 {formatSec(recordSeconds)}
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
                    title="手動高精準錄音提問（Groq Whisper 中英雙語辨識）"
                    aria-label="手動錄音提問"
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
                  placeholder={
                    isOnline
                      ? '問問題，或說「打開餐廳點餐課」操作網站...'
                      : '離線狀態暫停提問'
                  }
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
              <span>支援隨時語音提問、語音回覆與聲控操作網站</span>
              <span>與 AI 口說共用額度</span>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
