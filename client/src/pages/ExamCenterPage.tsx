import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Headphones,
  Lightbulb,
  Loader2,
  LogIn,
  Mic,
  PenTool,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Target,
  Trophy,
  Volume2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  DifficultyLevel,
  ExamHistoryRecord,
  ExamMode,
  ExamSkill,
  ExamSkillBreakdown,
  ExamTopicFilter,
  PronunciationAssessment,
  PronunciationWordFeedback,
  WritingAssessment,
} from '../../../shared/types';
import { aiApi, isAiApiConfigured } from '../lib/aiApi';
import { api } from '../lib/api';
import { playAudio, stopAllAudio } from '../lib/audio';
import { useAuth } from '../lib/auth';
import {
  generateExamPaper,
  getExamBankStats,
  gradeSpeakingLocally,
  gradeWritingLocally,
  SKILL_META,
  type ExamQuestion,
  type ListeningQuestion,
  type ReadingQuestion,
  type SpeakingQuestion,
  type WritingQuestion,
} from '../lib/examEngine';
import { usePwa } from '../lib/pwa';
import {
  blobToBase64,
  isAudioRecordingSupported,
  VoiceRecorder,
  type RecordedAudio,
} from '../lib/recorder';

/* ===== Constants ===== */

const MODE_CARDS: {
  mode: ExamMode;
  title_zh: string;
  subtitle_zh: string;
  countLabel: string;
  badge: string;
  icon: typeof Target;
  accent: string;
}[] = [
  {
    mode: 'comprehensive',
    title_zh: '四合一綜合模擬考',
    subtitle_zh: '聽 3 題 ＋ 說 2 題 ＋ 讀 3 題 ＋ 寫 2 題，一次診斷四維英語實戰力',
    countLabel: '10 題完整模擬',
    badge: '推薦首選',
    icon: Target,
    accent: 'from-indigo-600 to-violet-600 text-white',
  },
  {
    mode: 'listening',
    title_zh: '聽力測驗 Listening',
    subtitle_zh: '直連全站 19 課真人 MP3：聽音辨義、聽力關鍵詞填空、聽問選答',
    countLabel: '6 題',
    badge: '真人語音',
    icon: Headphones,
    accent: 'from-sky-500 to-blue-600 text-white',
  },
  {
    mode: 'speaking',
    title_zh: '口說測驗 Speaking',
    subtitle_zh: '朗讀連音檢定＋看中文即時口譯，支援 AI 逐字發音評測與本機辨識',
    countLabel: '4 題',
    badge: 'AI / 本機雙軌',
    icon: Mic,
    accent: 'from-violet-500 to-purple-600 text-white',
  },
  {
    mode: 'reading',
    title_zh: '閱讀測驗 Reading',
    subtitle_zh: '機場公告、租車合約、職場 Email 與美式道地緩衝語氣判讀',
    countLabel: '6 題',
    badge: '實境短文',
    icon: BookOpen,
    accent: 'from-emerald-500 to-teal-600 text-white',
  },
  {
    mode: 'writing',
    title_zh: '寫作測驗 Writing',
    subtitle_zh: '出國／職場情境寫作＋中翻英造句，提供文法修正與道地美式範文',
    countLabel: '4 題',
    badge: 'AI / 本機精批',
    icon: PenTool,
    accent: 'from-amber-500 to-orange-600 text-white',
  },
];

const TOPIC_OPTIONS: { value: ExamTopicFilter; label: string }[] = [
  { value: 'all', label: '🌐 全部主題' },
  { value: 'travel', label: '✈️ 旅遊出行' },
  { value: 'daily', label: '🏡 居家日常' },
  { value: 'shopping', label: '🛍️ 逛街購物' },
  { value: 'social', label: '💬 社交閒聊' },
  { value: 'business-workplace', label: '💼 職場商務' },
];

const DIFFICULTY_OPTIONS: { value: 'all' | DifficultyLevel; label: string }[] = [
  { value: 'all', label: '全部難度' },
  { value: 'zero_basis', label: '零基礎 (A1)' },
  { value: 'beginner', label: '初級實戰 (A2)' },
  { value: 'intermediate', label: '道地進階 (B1-B2)' },
];

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

/* ===== Answer State Types ===== */

interface McqAnswer {
  kind: 'mcq';
  selectedIndex: number;
  isCorrect: boolean;
  score: number;
}

interface SpeakingAnswer {
  kind: 'speaking';
  assessment: PronunciationAssessment & { graded_by?: 'ai' | 'local' };
  score: number;
}

interface WritingAnswer {
  kind: 'writing';
  userText: string;
  assessment: WritingAssessment;
  score: number;
}

type QuestionAnswer = McqAnswer | SpeakingAnswer | WritingAnswer;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getGradeBadge(score: number): { grade: string; label: string; color: string } {
  if (score >= 90)
    return { grade: 'S', label: '道地實戰達人', color: 'from-emerald-500 to-teal-600 text-white' };
  if (score >= 80)
    return { grade: 'A', label: '表現亮眼穩健', color: 'from-indigo-600 to-violet-600 text-white' };
  if (score >= 70)
    return { grade: 'B', label: '基礎紮實可上陣', color: 'from-sky-500 to-blue-600 text-white' };
  if (score >= 60)
    return { grade: 'C', label: '及格過關繼續打磨', color: 'from-amber-500 to-orange-500 text-white' };
  return { grade: 'D', label: '暖身起步再接再厲', color: 'from-rose-500 to-pink-600 text-white' };
}

function scoreChipClass(score: number): string {
  if (score >= 85) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (score >= 70) return 'text-amber-700 bg-amber-50 border-amber-200';
  return 'text-rose-700 bg-rose-50 border-rose-200';
}

function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w)).length;
}

/* ===== Main Component ===== */

export function ExamCenterPage() {
  const { user, signInWithGoogle } = useAuth();
  const { isOnline } = usePwa();
  const [searchParams, setSearchParams] = useSearchParams();

  const bankStats = useMemo(() => getExamBankStats(), []);
  const aiConfigured = isAiApiConfigured();
  const canUseAi = Boolean(user && isOnline && aiConfigured);

  // Lobby config state
  const [view, setView] = useState<'lobby' | 'active' | 'report'>('lobby');
  const [selectedMode, setSelectedMode] = useState<ExamMode>('comprehensive');
  const [selectedTopic, setSelectedTopic] = useState<ExamTopicFilter>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<'all' | DifficultyLevel>('all');
  const [preferAiGrading, setPreferAiGrading] = useState(true);

  // History state
  const [history, setHistory] = useState<ExamHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  // Active exam state
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, QuestionAnswer>>({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const [srsAddedIds, setSrsAddedIds] = useState<Record<string, boolean>>({});
  const [savingReport, setSavingReport] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [remainingQuota, setRemainingQuota] = useState<number | null>(null);

  // Per-question interactive state
  const [playingAudio, setPlayingAudio] = useState(false);
  const [playCountMap, setPlayCountMap] = useState<Record<string, number>>({});
  const [showHint, setShowHint] = useState(false);
  const [showVocab, setShowVocab] = useState(false);

  // Speaking state
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordedAudio, setRecordedAudio] = useState<RecordedAudio | null>(null);
  const [localSpokenText, setLocalSpokenText] = useState('');
  const [isListeningSpeechApi, setIsListeningSpeechApi] = useState(false);
  const [gradingSpeaking, setGradingSpeaking] = useState(false);
  const [speakingError, setSpeakingError] = useState<string | null>(null);
  const [selectedWordTip, setSelectedWordTip] = useState<PronunciationWordFeedback | null>(null);

  // Writing state
  const [writingDrafts, setWritingDrafts] = useState<Record<string, string>>({});
  const [gradingWriting, setGradingWriting] = useState(false);
  const [writingError, setWritingError] = useState<string | null>(null);

  const useAiNow = canUseAi && preferAiGrading;

  // Load exam history
  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await api.getExamHistory();
      setHistory(res.records || []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  // Read deep-link query params (?mode=listening&topic=travel&category=travel&difficulty=beginner)
  useEffect(() => {
    const qMode = searchParams.get('mode') as ExamMode | null;
    const qTopic = (searchParams.get('topic') || searchParams.get('category')) as
      | ExamTopicFilter
      | null;
    const qDiff = searchParams.get('difficulty') as 'all' | DifficultyLevel | null;
    if (
      qMode &&
      ['comprehensive', 'listening', 'speaking', 'reading', 'writing'].includes(qMode)
    ) {
      setSelectedMode(qMode);
    }
    if (
      qTopic &&
      ['all', 'travel', 'daily', 'shopping', 'social', 'business-workplace'].includes(qTopic)
    ) {
      setSelectedTopic(qTopic);
    }
    if (qDiff && ['all', 'zero_basis', 'beginner', 'intermediate'].includes(qDiff)) {
      setSelectedDifficulty(qDiff);
    }
  }, [searchParams]);

  // Exam timer while active
  useEffect(() => {
    if (view !== 'active') return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [view]);

  // Cleanup audio / recorders on unmount or question switch
  const resetTransientMedia = () => {
    stopAllAudio();
    setPlayingAudio(false);
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recorderRef.current?.cancel();
    recorderRef.current = null;
    if (speechRecRef.current) {
      try {
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    setIsRecording(false);
    setIsListeningSpeechApi(false);
    setRecordSec(0);
    setRecordedAudio((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
    setLocalSpokenText('');
    setSpeakingError(null);
    setWritingError(null);
    setSelectedWordTip(null);
    setShowHint(false);
    setShowVocab(false);
  };

  useEffect(() => {
    return () => {
      resetTransientMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Compute historical 4-skill averages for Lobby Diagnostics
  const skillStats = useMemo(() => {
    const buckets: Record<ExamSkill, number[]> = {
      listening: [],
      speaking: [],
      reading: [],
      writing: [],
    };
    for (const rec of history) {
      (['listening', 'speaking', 'reading', 'writing'] as ExamSkill[]).forEach((sk) => {
        const v = rec.skill_scores?.[sk];
        if (typeof v === 'number' && Number.isFinite(v)) {
          buckets[sk].push(v);
        }
      });
    }
    const summary = (['listening', 'speaking', 'reading', 'writing'] as ExamSkill[]).map((sk) => {
      const arr = buckets[sk];
      const avg = arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
      const best = arr.length ? Math.max(...arr) : null;
      return { skill: sk, avg, best, count: arr.length };
    });
    const tested = summary.filter((s) => s.avg !== null);
    const weakest =
      tested.length > 0
        ? tested.reduce((min, cur) => ((cur.avg ?? 999) < (min.avg ?? 999) ? cur : min), tested[0])
        : null;
    return { summary, weakest };
  }, [history]);

  /* ===== Actions ===== */

  const startExam = (
    overrideMode?: ExamMode,
    overrideTopic?: ExamTopicFilter,
    overrideDiff?: 'all' | DifficultyLevel
  ) => {
    resetTransientMedia();
    const mode = overrideMode ?? selectedMode;
    const topic = overrideTopic ?? selectedTopic;
    const diff = overrideDiff ?? selectedDifficulty;
    setSelectedMode(mode);
    setSelectedTopic(topic);
    setSelectedDifficulty(diff);

    const paper = generateExamPaper(mode, topic, diff);
    setQuestions(paper);
    setCurrentIdx(0);
    setAnswers({});
    setWritingDrafts({});
    setPlayCountMap({});
    setSrsAddedIds({});
    setElapsedSec(0);
    setSavedNotice(null);
    setView('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentQuestion = questions[currentIdx] || null;
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;

  const goToQuestion = (idx: number) => {
    if (idx < 0 || idx >= questions.length) return;
    resetTransientMedia();
    setCurrentIdx(idx);
  };

  const handlePlayListening = async (q: ListeningQuestion, slow: boolean) => {
    setPlayingAudio(true);
    setPlayCountMap((prev) => ({ ...prev, [q.id]: (prev[q.id] || 0) + 1 }));
    try {
      await playAudio({
        url: slow ? q.audio_slow_url || q.audio_normal_url : q.audio_normal_url,
        fallbackText: q.audio_fallback_en,
        lang: 'en-US',
        rate: slow && !q.audio_slow_url ? 0.78 : 1.0,
      });
    } finally {
      setPlayingAudio(false);
    }
  };

  const handlePlaySpeakingDemo = async (q: SpeakingQuestion, slow = false) => {
    setPlayingAudio(true);
    try {
      await playAudio({
        url: slow ? q.audio_slow_url || q.audio_normal_url : q.audio_normal_url,
        fallbackText: q.target_en,
        lang: 'en-US',
        rate: slow && !q.audio_slow_url ? 0.78 : 1.0,
      });
    } finally {
      setPlayingAudio(false);
    }
  };

  const handleSelectMcq = (q: ListeningQuestion | ReadingQuestion, idx: number) => {
    if (answers[q.id]) return;
    const isCorrect = idx === q.correct_index;
    setAnswers((prev) => ({
      ...prev,
      [q.id]: {
        kind: 'mcq',
        selectedIndex: idx,
        isCorrect,
        score: isCorrect ? 100 : 0,
      },
    }));
  };

  /* ===== Speaking Recording (AI Mode: MediaRecorder) ===== */

  const startAiRecording = async () => {
    setSpeakingError(null);
    setSelectedWordTip(null);
    stopAllAudio();
    try {
      const rec = new VoiceRecorder();
      await rec.start();
      recorderRef.current = rec;
      setIsRecording(true);
      setRecordSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => {
          if (s >= 24) {
            void stopAiRecording();
            return 25;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      setSpeakingError((err as Error).message || '無法啟動麥克風錄音');
    }
  };

  const stopAiRecording = async () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setIsRecording(false);
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (!rec) return;
    try {
      const audio = await rec.stop();
      setRecordedAudio((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return audio;
      });
    } catch (err) {
      setSpeakingError((err as Error).message);
    }
  };

  const submitAiSpeaking = async (q: SpeakingQuestion) => {
    if (!recordedAudio) return;
    setSpeakingError(null);
    setGradingSpeaking(true);
    try {
      const base64 = await blobToBase64(recordedAudio.blob);
      const res = await aiApi.assessPronunciation({
        targetTextEn: q.target_en,
        audioBase64: base64,
        audioMimeType: recordedAudio.mimeType,
        scenarioTitle: q.scenario_title_zh,
      });
      setRemainingQuota(res.quota.remaining);
      setAnswers((prev) => ({
        ...prev,
        [q.id]: {
          kind: 'speaking',
          assessment: { ...res, graded_by: 'ai' },
          score: res.overall_score,
        },
      }));
    } catch (err) {
      setSpeakingError(
        `${(err as Error).message}（你可以重試，或切換下方的「本機語音辨識評分」繼續作答）`
      );
    } finally {
      setGradingSpeaking(false);
    }
  };

  /* ===== Speaking Recording (Local Mode: Web Speech API) ===== */

  const speechApiSupported = Boolean(getSpeechRecognitionCtor());

  const startLocalSpeechRecognition = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeakingError('此瀏覽器不支援即時語音辨識，請直接在下方輸入你唸出的內容進行比對，或登入 Google 使用 AI 錄音評測。');
      return;
    }
    setSpeakingError(null);
    stopAllAudio();
    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          parts.push(event.results[i][0].transcript);
        }
        setLocalSpokenText(parts.join(' ').trim());
      };
      rec.onerror = (event) => {
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setSpeakingError(`語音辨識提示：${event.error || '麥克風權限未允許'}`);
        }
        setIsListeningSpeechApi(false);
      };
      rec.onend = () => {
        setIsListeningSpeechApi(false);
      };
      speechRecRef.current = rec;
      setLocalSpokenText('');
      setIsListeningSpeechApi(true);
      rec.start();
    } catch (err) {
      setSpeakingError((err as Error).message || '無法啟動瀏覽器語音辨識');
      setIsListeningSpeechApi(false);
    }
  };

  const stopLocalSpeechRecognition = () => {
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListeningSpeechApi(false);
  };

  const submitLocalSpeaking = (q: SpeakingQuestion) => {
    stopLocalSpeechRecognition();
    const assessment = gradeSpeakingLocally(q.target_en, localSpokenText);
    setAnswers((prev) => ({
      ...prev,
      [q.id]: {
        kind: 'speaking',
        assessment,
        score: assessment.overall_score,
      },
    }));
  };

  /* ===== Writing Submission (Hybrid AI / Local) ===== */

  const submitWriting = async (q: WritingQuestion, forceLocal = false) => {
    const draft = (writingDrafts[q.id] || '').trim();
    if (!draft) {
      setWritingError('請先輸入你的英文作答再送出評分。');
      return;
    }
    setWritingError(null);

    const runLocal = () => {
      const localResult = gradeWritingLocally(q, draft);
      setAnswers((prev) => ({
        ...prev,
        [q.id]: {
          kind: 'writing',
          userText: draft,
          assessment: localResult,
          score: localResult.overall_score,
        },
      }));
    };

    if (forceLocal || !useAiNow) {
      runLocal();
      return;
    }

    setGradingWriting(true);
    try {
      const res = await aiApi.assessWriting({
        promptZh: q.prompt_zh,
        taskRequirements: q.task_requirements,
        scenarioTitle: q.scenario_title_zh,
        difficultyLevel: q.difficulty,
        referenceAnswers: q.reference_answers,
        keyExpressions: q.key_expressions,
        userText: draft,
      });
      setRemainingQuota(res.quota.remaining);
      setAnswers((prev) => ({
        ...prev,
        [q.id]: {
          kind: 'writing',
          userText: draft,
          assessment: { ...res, graded_by: 'ai' },
          score: res.overall_score,
        },
      }));
    } catch (err) {
      // Graceful fallback to local grading so user is never stuck
      setWritingError(
        `AI 評分暫時無法使用（${(err as Error).message}），已自動切換為本機規則即時批改。`
      );
      runLocal();
    } finally {
      setGradingWriting(false);
    }
  };

  /* ===== Add Item to SRS ===== */

  const handleAddSrs = async (q: ExamQuestion, customBackEn?: string) => {
    if (srsAddedIds[q.id]) return;
    try {
      await api.addSrsCard({
        item_type: q.skill === 'writing' ? 'ai_upgrade' : 'exercise',
        item_id: `exam-${q.id}`,
        front_zh: q.srs_front_zh,
        back_en: customBackEn || q.srs_back_en,
        audio_url:
          q.skill === 'listening' || q.skill === 'speaking' ? q.audio_normal_url : null,
        personal_note: `來自聽說讀寫測驗（${SKILL_META[q.skill].label_zh}・${q.scenario_title_zh}）`,
      });
      setSrsAddedIds((prev) => ({ ...prev, [q.id]: true }));
    } catch {
      // ignore
    }
  };

  /* ===== Finish Exam & Persist Score ===== */

  const computeResults = () => {
    const skillBuckets: Record<ExamSkill, number[]> = {
      listening: [],
      speaking: [],
      reading: [],
      writing: [],
    };
    let aiUsed = false;
    let localUsed = false;

    for (const q of questions) {
      const ans = answers[q.id];
      const sc = ans ? ans.score : 0;
      skillBuckets[q.skill].push(sc);
      if (ans?.kind === 'speaking') {
        if (ans.assessment.graded_by === 'ai') aiUsed = true;
        else localUsed = true;
      } else if (ans?.kind === 'writing') {
        if (ans.assessment.graded_by === 'ai') aiUsed = true;
        else localUsed = true;
      }
    }

    const skillScores: ExamSkillBreakdown = {};
    const presentScores: number[] = [];
    (['listening', 'speaking', 'reading', 'writing'] as ExamSkill[]).forEach((sk) => {
      const arr = skillBuckets[sk];
      if (arr.length > 0) {
        const avg = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
        skillScores[sk] = avg;
        presentScores.push(avg);
      }
    });

    const overall =
      presentScores.length > 0
        ? Math.round(presentScores.reduce((a, b) => a + b, 0) / presentScores.length)
        : 0;

    const gradingEngine: 'ai' | 'local' | 'hybrid' =
      aiUsed && localUsed ? 'hybrid' : aiUsed ? 'ai' : 'local';

    return { overall, skillScores, gradingEngine };
  };

  const finishExam = async () => {
    resetTransientMedia();
    const { overall, skillScores, gradingEngine } = computeResults();
    setView('report');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    setSavingReport(true);
    try {
      await api.logPractice({
        activity_type: 'four_skill_exam',
        target_type: null,
        target_id: selectedMode,
        duration_seconds: Math.max(15, elapsedSec),
        score: overall,
        detail_json: {
          mode: selectedMode,
          topic: selectedTopic,
          difficulty: selectedDifficulty,
          skill_scores: skillScores,
          total_questions: questions.length,
          grading_engine: gradingEngine,
        },
      });
      await api.getGamificationSnapshot().catch(() => {});
      setSavedNotice(user ? '已同步儲存至雲端學習紀錄與成就系統' : '已儲存至本機學習紀錄');
      await loadHistory();
    } catch {
      setSavedNotice('成績計算完成（暫存於本次畫面）');
    } finally {
      setSavingReport(false);
    }
  };

  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;

  /* =====================================================================
   * VIEW 1: LOBBY
   * ===================================================================== */
  if (view === 'lobby') {
    return (
      <div className="space-y-7">
        {/* Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 text-white p-6 sm:p-8 shadow-lg shadow-indigo-200/60">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 text-xs font-bold bg-white/15 backdrop-blur px-3 py-1 rounded-full">
                <ClipboardCheck className="w-3.5 h-3.5 text-amber-300" />
                <span>EchoSpeak 聽・說・讀・寫 四維實戰測驗中心</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                全方位英語能力檢定與弱點診斷
              </h1>
              <p className="text-indigo-100 text-sm sm:text-base max-w-2xl leading-relaxed">
                動態串聯全站 19 課真實美式語音 MP3（{bankStats.listening} 題聽力庫）、口說跟讀／即席口譯、
                {bankStats.passages} 篇真實情境短文閱讀與 {bankStats.curatedWriting} 組實戰寫作任務，測完立刻生成四維成績單並一鍵收進 SRS 複習庫。
              </p>
            </div>

            {/* Grading Mode Status Box */}
            <div className="rounded-2xl bg-white/15 backdrop-blur border border-white/20 p-4 min-w-[260px] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-100">口說與寫作評分引擎</span>
                {useAiNow ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold bg-emerald-400/25 text-emerald-100 border border-emerald-300/40 px-2 py-0.5 rounded-full">
                    <Sparkles className="w-3 h-3" /> AI 精批啟用中
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold bg-amber-400/25 text-amber-100 border border-amber-300/40 px-2 py-0.5 rounded-full">
                    ⚡ 本機即時評分
                  </span>
                )}
              </div>

              {canUseAi ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-indigo-100 leading-relaxed">
                    {preferAiGrading
                      ? '使用 Groq Whisper 語音辨識＋Llama 3.3 文法／美式自然度逐句精批。'
                      : '已切換為本機規則評分（零 AI 配額消耗，適合快速刷題）。'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setPreferAiGrading((v) => !v)}
                    className="w-full py-1.5 px-3 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-bold transition"
                  >
                    {preferAiGrading ? '改用本機模式（省 AI 額度）' : '切回 AI 精批模式'}
                  </button>
                </div>
              ) : !isOnline ? (
                <p className="text-[11px] text-amber-100 flex items-start gap-1.5">
                  <WifiOff className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  離線模式中：聽力、閱讀與本機口說／寫作評分皆可正常作答。
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] text-indigo-100 leading-relaxed">
                    免登入即可使用完整聽說讀寫測驗（本機即時評分）；登入 Google 可解鎖 AI 語音與寫作精批！
                  </p>
                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-extrabold transition shadow-sm"
                  >
                    <LogIn className="w-3.5 h-3.5" /> Google 登入啟用 AI 精批
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Exam Mode Selection */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900">1. 選擇測驗模式</h2>
            <span className="text-xs text-slate-500">每次開始皆隨機組卷，不重複刷題</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
            {MODE_CARDS.map((card) => {
              const Icon = card.icon;
              const active = selectedMode === card.mode;
              return (
                <button
                  key={card.mode}
                  type="button"
                  onClick={() => {
                    setSelectedMode(card.mode);
                    setSearchParams((prev) => {
                      const next = new URLSearchParams(prev);
                      next.set('mode', card.mode);
                      return next;
                    });
                  }}
                  className={`text-left rounded-2xl p-4 border-2 transition-all flex flex-col justify-between gap-3 ${
                    active
                      ? 'border-indigo-600 bg-indigo-50/60 shadow-md shadow-indigo-100 ring-2 ring-indigo-200/70'
                      : 'border-slate-200 bg-white hover:border-indigo-300 hover:shadow-sm'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-10 h-10 rounded-xl bg-gradient-to-br ${card.accent} flex items-center justify-center shadow-sm`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {card.badge}
                      </span>
                    </div>
                    <div>
                      <div className="font-extrabold text-slate-900 text-sm">{card.title_zh}</div>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {card.subtitle_zh}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-bold pt-2 border-t border-slate-100">
                    <span className="text-indigo-700">{card.countLabel}</span>
                    {active && <CheckCircle2 className="w-4 h-4 text-indigo-600" />}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Topic & Difficulty Filter + Start CTA */}
        <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-2.5">
              <div className="text-sm font-extrabold text-slate-900">2. 篩選測驗主題</div>
              <div className="flex flex-wrap gap-2">
                {TOPIC_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedTopic(opt.value)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      selectedTopic === opt.value
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-sm font-extrabold text-slate-900">3. 選擇難度分級</div>
              <div className="flex flex-wrap gap-2">
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedDifficulty(opt.value)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      selectedDifficulty === opt.value
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="text-xs text-slate-600 space-y-0.5">
              <div>
                即將組卷：
                <strong className="text-slate-900">
                  {MODE_CARDS.find((m) => m.mode === selectedMode)?.title_zh}
                </strong>
                {' ・ '}
                {TOPIC_OPTIONS.find((t) => t.value === selectedTopic)?.label}
                {' ・ '}
                {DIFFICULTY_OPTIONS.find((d) => d.value === selectedDifficulty)?.label}
              </div>
              <div className="text-[11px] text-slate-400">
                若單一篩選題數不足，系統將自動以同主題或相近難度補足完整試卷。
              </div>
            </div>

            <button
              type="button"
              onClick={() => startExam()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-extrabold text-sm shadow-md shadow-indigo-200 transition"
            >
              <Play className="w-4 h-4 fill-current" /> 開始測驗
            </button>
          </div>
        </section>

        {/* 4-Skill Diagnostics + History */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* 4-Skill Progress Card */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-indigo-600" /> 四維能力雷達總覽
              </h2>
              <span className="text-[11px] text-slate-500">累計 {history.length} 次測驗</span>
            </div>

            <div className="space-y-3">
              {skillStats.summary.map(({ skill, avg, best, count }) => {
                const meta = SKILL_META[skill];
                return (
                  <div key={skill} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">
                        {meta.emoji} {meta.short_zh} ({meta.en})
                      </span>
                      <span className="text-slate-600 font-semibold">
                        {avg !== null ? (
                          <>
                            平均 <strong className="text-slate-900">{avg}</strong> 分
                            <span className="text-[10px] text-slate-400 ml-1.5">
                              (最高 {best}・{count} 次)
                            </span>
                          </>
                        ) : (
                          <span className="text-slate-400">尚未測驗</span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          avg === null
                            ? 'bg-slate-200'
                            : avg >= 85
                            ? 'bg-emerald-500'
                            : avg >= 70
                            ? 'bg-indigo-500'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${avg ?? 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {skillStats.weakest ? (
              <div className="rounded-2xl bg-indigo-50 border border-indigo-100 p-3.5 flex items-center justify-between gap-3">
                <div className="text-xs text-indigo-950">
                  <div className="font-extrabold">
                    建議優先加強：{SKILL_META[skillStats.weakest.skill].emoji}{' '}
                    {SKILL_META[skillStats.weakest.skill].label_zh}
                  </div>
                  <div className="text-[11px] text-indigo-700 mt-0.5">
                    目前平均 {skillStats.weakest.avg} 分，再練一回合最容易大幅拉高總分！
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => startExam(skillStats.weakest!.skill)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 transition"
                >
                  立即加強
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3.5 text-xs text-slate-600">
                完成第 1 次「四合一綜合模擬考」後，這裡會自動繪製你的聽、說、讀、寫四維強弱項分析！
              </div>
            )}
          </div>

          {/* History Table */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600" /> 最近測驗紀錄
              </h2>
              <Link
                to="/challenges"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
              >
                查看測驗成就徽章 <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {historyLoading ? (
              <div className="py-10 text-center text-xs text-slate-400">載入歷史測驗紀錄中...</div>
            ) : history.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <div className="text-3xl">📝</div>
                <div className="text-sm font-bold text-slate-700">還沒有測驗紀錄</div>
                <p className="text-xs text-slate-500">
                  點選上方「開始測驗」完成你的第一場聽說讀寫實力體檢吧！
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                {history.slice(0, 10).map((rec) => {
                  const modeLabel =
                    MODE_CARDS.find((m) => m.mode === rec.mode)?.title_zh || rec.mode;
                  const dateStr = new Date(rec.created_at).toLocaleString('zh-TW', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div
                      key={rec.id}
                      className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-slate-900">{modeLabel}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                            {rec.grading_engine === 'ai'
                              ? '✨ AI 精批'
                              : rec.grading_engine === 'hybrid'
                              ? '✨ 混合評分'
                              : '⚡ 本機評分'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span>{dateStr}</span>
                          <span>• {formatDuration(rec.duration_seconds)}</span>
                          {(['listening', 'speaking', 'reading', 'writing'] as ExamSkill[]).map(
                            (sk) => {
                              const v = rec.skill_scores?.[sk];
                              if (typeof v !== 'number') return null;
                              return (
                                <span
                                  key={sk}
                                  className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold"
                                >
                                  {SKILL_META[sk].short_zh} {v}
                                </span>
                              );
                            }
                          )}
                        </div>
                      </div>

                      <span
                        className={`text-sm font-extrabold px-3 py-1 rounded-xl border ${scoreChipClass(
                          rec.overall_score
                        )}`}
                      >
                        {rec.overall_score} 分
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  /* =====================================================================
   * VIEW 3: REPORT SUMMARY
   * ===================================================================== */
  if (view === 'report') {
    const { overall, skillScores, gradingEngine } = computeResults();
    const badge = getGradeBadge(overall);
    const activeSkills = (['listening', 'speaking', 'reading', 'writing'] as ExamSkill[]).filter(
      (sk) => typeof skillScores[sk] === 'number'
    );
    const weakestThisRun =
      activeSkills.length > 1
        ? activeSkills.reduce(
            (min, cur) => ((skillScores[cur] ?? 999) < (skillScores[min] ?? 999) ? cur : min),
            activeSkills[0]
          )
        : null;

    return (
      <div className="space-y-6">
        {/* Grade Banner */}
        <section className={`rounded-3xl bg-gradient-to-br ${badge.color} p-6 sm:p-8 shadow-lg`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
            <div className="flex items-center gap-5">
              <div className="w-20 h-20 rounded-3xl bg-white/20 backdrop-blur border border-white/30 flex flex-col items-center justify-center shrink-0">
                <span className="text-3xl font-black leading-none">{badge.grade}</span>
                <span className="text-[11px] font-bold mt-1">{overall} 分</span>
              </div>
              <div>
                <div className="text-xs font-bold opacity-90">
                  {MODE_CARDS.find((m) => m.mode === selectedMode)?.title_zh} ・ 成績單出爐
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">{badge.label}</h1>
                <div className="flex flex-wrap items-center gap-3 text-xs opacity-90 mt-2">
                  <span>⏱️ 用時 {formatDuration(elapsedSec)}</span>
                  <span>📝 共 {questions.length} 題</span>
                  <span>
                    {gradingEngine === 'ai'
                      ? '✨ Groq AI 精批'
                      : gradingEngine === 'hybrid'
                      ? '✨ AI＋本機混合評分'
                      : '⚡ 本機即時評分'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => startExam()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-extrabold shadow-sm transition"
              >
                <RotateCcw className="w-4 h-4" /> 再考一份新試卷
              </button>
              <button
                type="button"
                onClick={() => setView('lobby')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold transition"
              >
                回測驗大廳
              </button>
            </div>
          </div>

          {(savingReport || savedNotice) && (
            <div className="mt-4 pt-3 border-t border-white/20 text-xs font-semibold flex items-center gap-2">
              {savingReport ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> 正在儲存測驗成績...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> {savedNotice}
                </>
              )}
            </div>
          )}
        </section>

        {/* Skill Breakdown */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {activeSkills.map((sk) => {
            const val = skillScores[sk] ?? 0;
            const meta = SKILL_META[sk];
            return (
              <div
                key={sk}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-700">
                    {meta.emoji} {meta.label_zh}
                  </span>
                  <span
                    className={`text-sm font-extrabold px-2.5 py-0.5 rounded-lg border ${scoreChipClass(
                      val
                    )}`}
                  >
                    {val} 分
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      val >= 85 ? 'bg-emerald-500' : val >= 70 ? 'bg-indigo-500' : 'bg-amber-500'
                    }`}
                    style={{ width: `${val}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => startExam(sk)}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
                >
                  單獨再考一次 {meta.short_zh} <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </section>

        {/* Weakest Skill Action Banner */}
        {weakestThisRun && (
          <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-indigo-950">
              <strong className="text-sm">
                🎯 弱點診斷建議：{SKILL_META[weakestThisRun].emoji}{' '}
                {SKILL_META[weakestThisRun].label_zh}（本次 {skillScores[weakestThisRun]} 分）
              </strong>
              <p className="text-indigo-700 mt-0.5">
                建議將下方失分或寫作升級句一鍵收藏至 SRS 複習庫，並單獨加練一組「
                {SKILL_META[weakestThisRun].label_zh}」！
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => startExam(weakestThisRun)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition"
              >
                加強 {SKILL_META[weakestThisRun].short_zh}
              </button>
              <Link
                to="/challenges"
                className="px-4 py-2 rounded-xl bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs font-bold inline-flex items-center gap-1"
              >
                <Trophy className="w-3.5 h-3.5" /> 看成就徽章
              </Link>
            </div>
          </div>
        )}

        {/* Question-by-Question Review */}
        <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-base font-extrabold text-slate-900">逐題解析與錯題收藏</h2>
          <div className="space-y-3">
            {questions.map((q, idx) => {
              const ans = answers[q.id];
              const sc = ans ? ans.score : 0;
              const meta = SKILL_META[q.skill];
              const isAdded = Boolean(srsAddedIds[q.id]);

              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-400">#{idx + 1}</span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${meta.colorClass}`}
                      >
                        {meta.emoji} {meta.short_zh}
                      </span>
                      <span className="text-xs font-bold text-slate-700">
                        {q.scenario_title_zh}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-extrabold px-2.5 py-0.5 rounded-lg border ${scoreChipClass(
                          sc
                        )}`}
                      >
                        {ans ? `${sc} 分` : '未作答'}
                      </span>
                      <button
                        type="button"
                        disabled={isAdded}
                        onClick={() =>
                          handleAddSrs(
                            q,
                            ans?.kind === 'writing'
                              ? ans.assessment.native_upgrade_en
                              : undefined
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          isAdded
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        {isAdded ? '已收進 SRS' : '收藏至 SRS'}
                      </button>
                    </div>
                  </div>

                  {q.skill === 'listening' && (
                    <div className="text-xs text-slate-700 space-y-1">
                      <div className="font-bold text-slate-900">原文：{q.transcript_en}</div>
                      <div className="text-slate-600">{q.explanation_zh}</div>
                    </div>
                  )}

                  {q.skill === 'speaking' && (
                    <div className="text-xs text-slate-700 space-y-1">
                      <div className="font-bold text-slate-900">標準句：{q.target_en}</div>
                      <div className="text-slate-600">中文：{q.prompt_zh}</div>
                      {ans?.kind === 'speaking' && (
                        <div className="text-indigo-700">
                          辨識結果：「{ans.assessment.heard_text}」— {ans.assessment.encouragement_zh}
                        </div>
                      )}
                    </div>
                  )}

                  {q.skill === 'reading' && (
                    <div className="text-xs text-slate-700 space-y-1">
                      <div className="font-bold text-slate-900">{q.prompt_zh}</div>
                      <div className="text-emerald-700 font-semibold">
                        正解：{q.options[q.correct_index]}
                      </div>
                      <div className="text-slate-600">{q.explanation_zh}</div>
                    </div>
                  )}

                  {q.skill === 'writing' && (
                    <div className="text-xs text-slate-700 space-y-1">
                      <div className="font-bold text-slate-900">{q.prompt_zh}</div>
                      {ans?.kind === 'writing' ? (
                        <>
                          <div className="text-slate-600">你的作答：{ans.userText}</div>
                          <div className="text-emerald-700 font-semibold">
                            ✨ 道地美式範文：{ans.assessment.native_upgrade_en}
                          </div>
                        </>
                      ) : (
                        <div className="text-emerald-700 font-semibold">
                          參考範文：{q.reference_answers[0]}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  /* =====================================================================
   * VIEW 2: ACTIVE EXAM
   * ===================================================================== */
  if (!currentQuestion) return null;
  const skillMeta = SKILL_META[currentQuestion.skill];
  const progressPct = Math.round(((currentIdx + 1) / questions.length) * 100);

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Top Progress Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                resetTransientMedia();
                setView('lobby');
              }}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"
              title="返回測驗大廳"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-extrabold ${skillMeta.colorClass}`}
            >
              {skillMeta.emoji} {skillMeta.label_zh}
            </span>
            <span className="text-xs font-bold text-slate-500">
              {currentQuestion.scenario_title_zh}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              {formatDuration(elapsedSec)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800">
              第 {currentIdx + 1} / {questions.length} 題
            </span>
          </div>
        </div>

        {/* Question Step Dots */}
        <div className="space-y-1.5">
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-600 to-violet-600 rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-1 overflow-x-auto no-scrollbar pt-1">
            {questions.map((q, idx) => {
              const done = Boolean(answers[q.id]);
              const isCur = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    isCur
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : done
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {idx + 1}. {SKILL_META[q.skill].short_zh}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ================================================================
       * SKILL PANEL A: LISTENING
       * ================================================================ */}
      {currentQuestion.skill === 'listening' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-sky-700">
              {currentQuestion.subtype === 'audio_cloze'
                ? '🎧 題型：聽力關鍵詞填空'
                : currentQuestion.subtype === 'audio_qa'
                ? '🎧 題型：聽問選答（3 秒直覺聽力）'
                : '🎧 題型：真實美式對話聽音辨義'}
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              {currentQuestion.instruction_zh}
            </h2>
          </div>

          {/* Audio Controls Card */}
          <div className="rounded-2xl bg-gradient-to-br from-sky-50 to-indigo-50/70 border border-sky-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => handlePlayListening(currentQuestion, false)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-extrabold shadow-sm transition"
              >
                <Volume2 className={`w-5 h-5 ${playingAudio ? 'animate-pulse' : ''}`} />
                {playingAudio ? '播放中...' : '播放常速原音'}
              </button>

              <button
                type="button"
                onClick={() => handlePlayListening(currentQuestion, true)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white hover:bg-sky-50 text-sky-800 border border-sky-200 text-xs font-extrabold transition"
              >
                🐢 慢速清晰版
              </button>

              <span className="text-xs font-semibold text-sky-800 ml-auto">
                已播放 {playCountMap[currentQuestion.id] || 0} 次
              </span>
            </div>

            {currentQuestion.cloze_sentence_en && (
              <div className="rounded-xl bg-white border border-sky-200/80 p-4 text-base sm:text-lg font-bold text-slate-900 leading-relaxed">
                “{currentQuestion.cloze_sentence_en}”
              </div>
            )}
          </div>

          {/* Options */}
          <div className="grid grid-cols-1 gap-2.5">
            {currentQuestion.options.map((opt, idx) => {
              const mcqAns = currentAnswer?.kind === 'mcq' ? currentAnswer : null;
              const isSelected = mcqAns?.selectedIndex === idx;
              const isCorrectOpt = idx === currentQuestion.correct_index;

              let btnClass =
                'border-slate-200 bg-white hover:border-sky-400 hover:bg-sky-50/40 text-slate-800';
              if (mcqAns) {
                if (isCorrectOpt) {
                  btnClass = 'border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-300';
                } else if (isSelected && !isCorrectOpt) {
                  btnClass = 'border-rose-400 bg-rose-50 text-rose-950';
                } else {
                  btnClass = 'border-slate-100 bg-slate-50/50 text-slate-400';
                }
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={Boolean(mcqAns)}
                  onClick={() => handleSelectMcq(currentQuestion, idx)}
                  className={`w-full text-left p-4 rounded-2xl border-2 transition flex items-start gap-3 ${btnClass}`}
                >
                  <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                    {OPTION_LETTERS[idx]}
                  </span>
                  <span className="text-sm font-semibold leading-relaxed flex-1">{opt}</span>
                  {mcqAns && isCorrectOpt && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  )}
                  {mcqAns && isSelected && !isCorrectOpt && (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Explanation after answer */}
          {currentAnswer?.kind === 'mcq' && (
            <div
              className={`rounded-2xl border p-4 space-y-2.5 ${
                currentAnswer.isCorrect
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-rose-50/70 border-rose-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold text-sm text-slate-900">
                  {currentAnswer.isCorrect ? '✅ 答對了！聽力很敏銳！' : '💡 這題差一點，一起看原文解析：'}
                </div>
                <button
                  type="button"
                  disabled={Boolean(srsAddedIds[currentQuestion.id])}
                  onClick={() => handleAddSrs(currentQuestion)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 text-xs font-bold hover:bg-indigo-50 disabled:opacity-60"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {srsAddedIds[currentQuestion.id] ? '已收進 SRS' : '收藏這句到 SRS'}
                </button>
              </div>
              <div className="text-sm font-bold text-slate-900 bg-white/80 rounded-xl p-3 border border-slate-200/70">
                <div>{currentQuestion.transcript_en}</div>
                <div className="text-xs font-normal text-slate-600 mt-1">
                  {currentQuestion.transcript_zh}
                </div>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{currentQuestion.explanation_zh}</p>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
       * SKILL PANEL B: SPEAKING
       * ================================================================ */}
      {currentQuestion.skill === 'speaking' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-violet-700">
                {currentQuestion.subtype === 'read_aloud'
                  ? '🎙️ 題型：朗讀與美式連音檢定'
                  : '🎙️ 題型：看中文即時口譯開口說'}
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
                {currentQuestion.instruction_zh}
              </h2>
            </div>

            {canUseAi && (
              <button
                type="button"
                onClick={() => setPreferAiGrading((v) => !v)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100"
              >
                {useAiNow ? '✨ 目前：AI 精批（點此切本機）' : '⚡ 目前：本機辨識（點此切 AI）'}
              </button>
            )}
          </div>

          {/* Target Prompt Box */}
          <div className="rounded-2xl bg-violet-50/70 border border-violet-200 p-5 space-y-3">
            {currentQuestion.subtype === 'read_aloud' || currentAnswer ? (
              <>
                <div className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
                  “{currentQuestion.target_en}”
                </div>
                <div className="text-sm text-slate-600">{currentQuestion.prompt_zh}</div>
              </>
            ) : (
              <>
                <div className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
                  中文情境：「{currentQuestion.prompt_zh}」
                </div>
                <div className="text-xs text-violet-800">
                  不看英文直接開口說出對應美式說法！評分後會揭曉標準原音與逐字診斷。
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {(currentQuestion.subtype === 'read_aloud' || currentAnswer) && (
                <>
                  <button
                    type="button"
                    onClick={() => handlePlaySpeakingDemo(currentQuestion, false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-violet-200 hover:bg-violet-100 text-xs font-bold text-violet-800 transition"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> 聽原音示範
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePlaySpeakingDemo(currentQuestion, true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 transition"
                  >
                    🐢 慢速
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/80 border border-violet-200 text-xs font-bold text-violet-700 hover:bg-white transition"
              >
                <Lightbulb className="w-3.5 h-3.5" /> {showHint ? '隱藏提示' : '查看提示'}
              </button>
            </div>

            {showHint && (
              <div className="rounded-xl bg-white/90 border border-violet-200 p-3 text-xs text-violet-900">
                💡 {currentQuestion.hint_zh}
              </div>
            )}
          </div>

          {/* Recording Controls: AI Mode vs Local Mode */}
          {useAiNow ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {isAudioRecordingSupported() ? (
                  <button
                    type="button"
                    disabled={gradingSpeaking}
                    onClick={isRecording ? stopAiRecording : startAiRecording}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold shadow-sm transition ${
                      isRecording
                        ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                        : 'bg-violet-600 hover:bg-violet-700 text-white'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="w-4 h-4 fill-current" /> 停止錄音（{recordSec}s）
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4" /> {recordedAudio ? '重新錄製口說' : '按下開始錄音'}
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-xs text-rose-600 font-semibold">
                    此瀏覽器不支援錄音，請切換為本機模式。
                  </span>
                )}

                {recordedAudio && !isRecording && (
                  <button
                    type="button"
                    disabled={gradingSpeaking}
                    onClick={() => submitAiSpeaking(currentQuestion)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-extrabold shadow-sm transition"
                  >
                    {gradingSpeaking ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> AI Whisper 評測中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" /> 送出 AI 發音評分
                      </>
                    )}
                  </button>
                )}
              </div>

              {recordedAudio && (
                <div className="bg-white rounded-xl border border-slate-200 p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">
                    🎙️ 你的錄音（{recordedAudio.durationSec} 秒）
                  </span>
                  <audio controls src={recordedAudio.objectUrl} className="h-8 max-w-full" />
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {speechApiSupported && (
                  <button
                    type="button"
                    onClick={
                      isListeningSpeechApi
                        ? stopLocalSpeechRecognition
                        : startLocalSpeechRecognition
                    }
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold shadow-sm transition ${
                      isListeningSpeechApi
                        ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                        : 'bg-violet-600 hover:bg-violet-700 text-white'
                    }`}
                  >
                    {isListeningSpeechApi ? (
                      <>
                        <Square className="w-4 h-4 fill-current" /> 停止語音辨識
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4" /> 開始語音口說（本機辨識）
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => submitLocalSpeaking(currentQuestion)}
                  disabled={!localSpokenText.trim()}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-extrabold shadow-sm transition"
                >
                  <CheckCircle2 className="w-4 h-4" /> 送出本機即時評分
                </button>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600">
                  {speechApiSupported
                    ? '即時語音辨識文字（若無麥克風也可手動微調測試）：'
                    : '此瀏覽器不支援 Web Speech 辨識，請先開口唸出並輸入你剛說的英文，或登入 Google 使用 AI 錄音：'}
                </label>
                <input
                  type="text"
                  value={localSpokenText}
                  onChange={(e) => setLocalSpokenText(e.target.value)}
                  placeholder="按下上方麥克風開口說英文，辨識結果會即時顯示在此..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-400"
                />
              </div>
            </div>
          )}

          {speakingError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{speakingError}</span>
            </div>
          )}

          {/* Speaking Assessment Result */}
          {currentAnswer?.kind === 'speaking' && (
            <div className="rounded-2xl bg-white border-2 border-violet-200 p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`text-lg font-extrabold px-3 py-1 rounded-xl border ${scoreChipClass(
                      currentAnswer.assessment.overall_score
                    )}`}
                  >
                    {currentAnswer.assessment.overall_score} 分
                  </span>
                  <div className="text-xs">
                    <div className="font-extrabold text-slate-900">
                      {currentAnswer.assessment.graded_by === 'ai'
                        ? '✨ AI 口說與連音評測結果'
                        : '⚡ 本機即時口說評測結果'}
                    </div>
                    {remainingQuota !== null && currentAnswer.assessment.graded_by === 'ai' && (
                      <div className="text-[11px] text-slate-500">
                        今日剩餘 AI 額度：{remainingQuota} 次
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(srsAddedIds[currentQuestion.id])}
                  onClick={() => handleAddSrs(currentQuestion)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold hover:bg-indigo-100 disabled:opacity-60"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {srsAddedIds[currentQuestion.id] ? '已收進 SRS' : '收藏至 SRS'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { label: '發音準確度', val: currentAnswer.assessment.accuracy_score },
                  { label: '流暢節奏', val: currentAnswer.assessment.fluency_score },
                  { label: '美式語調', val: currentAnswer.assessment.intonation_score },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>{m.label}</span>
                      <span className="text-slate-900">{m.val}</span>
                    </div>
                    <div className="h-1.5 bg-slate-200 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.val >= 85
                            ? 'bg-emerald-500'
                            : m.val >= 70
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${m.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {currentAnswer.assessment.word_feedback.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    逐字診斷（點擊黃／紅字查看微調建議）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {currentAnswer.assessment.word_feedback.map((wf, i) => {
                      const cls =
                        wf.status === 'good'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : wf.status === 'watch'
                          ? 'bg-amber-100 text-amber-900 border-amber-300 cursor-pointer'
                          : 'bg-rose-100 text-rose-900 border-rose-300 cursor-pointer';
                      return (
                        <button
                          key={`${wf.word}-${i}`}
                          type="button"
                          onClick={() => {
                            if (wf.status !== 'good' || wf.tip_zh) setSelectedWordTip(wf);
                          }}
                          className={`px-2 py-1 rounded-lg border text-xs font-bold ${cls}`}
                        >
                          {wf.word}
                        </button>
                      );
                    })}
                  </div>
                  {selectedWordTip && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                      <strong>{selectedWordTip.word}</strong>{' '}
                      {selectedWordTip.ipa && (
                        <span className="font-mono text-amber-700 ml-1">{selectedWordTip.ipa}</span>
                      )}
                      ：{selectedWordTip.tip_zh || '注意重音位置與字尾子音發音。'}
                    </div>
                  )}
                </div>
              )}

              <div className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                <strong>系統辨識到的內容：</strong>“{currentAnswer.assessment.heard_text}”
              </div>

              {currentAnswer.assessment.linking_tips_zh.length > 0 && (
                <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 text-xs text-indigo-950 space-y-1">
                  <div className="font-extrabold">🇺🇸 連音與語調提示</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {currentAnswer.assessment.linking_tips_zh.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
                ✅ {currentAnswer.assessment.encouragement_zh}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
       * SKILL PANEL C: READING
       * ================================================================ */}
      {currentQuestion.skill === 'reading' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
          {currentQuestion.passage ? (
            <div className="rounded-2xl border-2 border-emerald-200/80 bg-emerald-50/30 overflow-hidden">
              <div className="px-4 py-2.5 bg-emerald-600 text-white flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  <FileText className="w-4 h-4" />
                  <span>{currentQuestion.passage.format_label_zh}</span>
                  <span className="opacity-80">・{currentQuestion.passage.title_en}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowVocab((v) => !v)}
                  className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/20 hover:bg-white/30 transition"
                >
                  {showVocab ? '隱藏單字提示' : '詞彙提示'}
                </button>
              </div>
              <div className="p-5 text-sm sm:text-[15px] leading-7 text-slate-800 whitespace-pre-line font-medium bg-white">
                {currentQuestion.passage.passage_en}
              </div>
              {(showVocab || currentAnswer) && currentQuestion.passage.vocab_notes.length > 0 && (
                <div className="px-5 py-3 bg-emerald-50/70 border-t border-emerald-100 flex flex-wrap gap-2">
                  {currentQuestion.passage.vocab_notes.map((v) => (
                    <span
                      key={v.term}
                      className="text-xs px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-900"
                    >
                      <strong>{v.term}</strong>：{v.meaning_zh}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : currentQuestion.context_card_en ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm font-semibold text-amber-950">
              💬 {currentQuestion.context_card_en}
            </div>
          ) : null}

          <div className="space-y-1">
            <div className="text-xs font-bold text-emerald-700">
              {currentQuestion.subtype === 'passage_mcq'
                ? '📖 題型：實境短文閱讀理解'
                : '📖 題型：美式道地語氣判讀'}
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              {currentQuestion.prompt_zh}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {currentQuestion.options.map((opt, idx) => {
              const mcqAns = currentAnswer?.kind === 'mcq' ? currentAnswer : null;
              const isSelected = mcqAns?.selectedIndex === idx;
              const isCorrectOpt = idx === currentQuestion.correct_index;

              let btnClass =
                'border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/40 text-slate-800';
              if (mcqAns) {
                if (isCorrectOpt) {
                  btnClass =
                    'border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-300';
                } else if (isSelected && !isCorrectOpt) {
                  btnClass = 'border-rose-400 bg-rose-50 text-rose-950';
                } else {
                  btnClass = 'border-slate-100 bg-slate-50/50 text-slate-400';
                }
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={Boolean(mcqAns)}
                  onClick={() => handleSelectMcq(currentQuestion, idx)}
                  className={`w-full text-left p-4 rounded-2xl border-2 transition flex items-start gap-3 ${btnClass}`}
                >
                  <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                    {OPTION_LETTERS[idx]}
                  </span>
                  <span className="text-sm font-semibold leading-relaxed flex-1">{opt}</span>
                  {mcqAns && isCorrectOpt && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  )}
                  {mcqAns && isSelected && !isCorrectOpt && (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {currentAnswer?.kind === 'mcq' && (
            <div
              className={`rounded-2xl border p-4 space-y-2 ${
                currentAnswer.isCorrect
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-rose-50/70 border-rose-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold text-sm text-slate-900">
                  {currentAnswer.isCorrect ? '✅ 閱讀理解精準命中！' : '💡 答案解析：'}
                </div>
                <button
                  type="button"
                  disabled={Boolean(srsAddedIds[currentQuestion.id])}
                  onClick={() => handleAddSrs(currentQuestion)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 text-xs font-bold hover:bg-indigo-50 disabled:opacity-60"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {srsAddedIds[currentQuestion.id] ? '已收進 SRS' : '收藏重點至 SRS'}
                </button>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{currentQuestion.explanation_zh}</p>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
       * SKILL PANEL D: WRITING
       * ================================================================ */}
      {currentQuestion.skill === 'writing' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-amber-700">
                ✍️ {currentQuestion.format_label_zh}
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1 whitespace-pre-line leading-relaxed">
                {currentQuestion.prompt_zh}
              </h2>
            </div>
          </div>

          {/* Checklist & Hints */}
          <div className="rounded-2xl bg-amber-50/60 border border-amber-200 p-4 space-y-3">
            <div className="text-xs font-extrabold text-amber-950">📋 作答檢核要點：</div>
            <ul className="space-y-1 text-xs text-amber-950 list-disc pl-5">
              {currentQuestion.task_requirements.map((req, i) => (
                <li key={i}>{req}</li>
              ))}
            </ul>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:text-amber-950"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                {showHint ? '隱藏關鍵表達提示' : '顯示推薦美式表達（點擊可直接帶入輸入框）'}
              </button>
              {showHint && currentQuestion.key_expressions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {currentQuestion.key_expressions.map((expr) => (
                    <button
                      key={expr}
                      type="button"
                      onClick={() => {
                        setWritingDrafts((prev) => {
                          const cur = prev[currentQuestion.id] || '';
                          const sep = cur && !cur.endsWith(' ') ? ' ' : '';
                          return { ...prev, [currentQuestion.id]: `${cur}${sep}${expr}` };
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-bold transition"
                    >
                      + {expr}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Textarea */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">你的英文作答：</span>
              <span className="text-slate-500 font-semibold">
                目前 {countWords(writingDrafts[currentQuestion.id] || '')} 字（建議至少{' '}
                {currentQuestion.min_words} 字）
              </span>
            </div>
            <textarea
              rows={4}
              value={writingDrafts[currentQuestion.id] || ''}
              onChange={(e) =>
                setWritingDrafts((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }))
              }
              placeholder="請在此輸入你的自然美式英文句子..."
              className="w-full rounded-2xl border-2 border-slate-200 focus:border-amber-400 focus:outline-none p-4 text-sm text-slate-900 leading-relaxed"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={gradingWriting || !(writingDrafts[currentQuestion.id] || '').trim()}
                onClick={() => submitWriting(currentQuestion, false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-extrabold shadow-sm transition"
              >
                {gradingWriting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> AI 文法與自然度批改中...
                  </>
                ) : useAiNow ? (
                  <>
                    <Sparkles className="w-4 h-4" /> 送出 AI 寫作精批
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> 送出本機即時評分
                  </>
                )}
              </button>

              {useAiNow && (
                <button
                  type="button"
                  disabled={gradingWriting || !(writingDrafts[currentQuestion.id] || '').trim()}
                  onClick={() => submitWriting(currentQuestion, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-bold transition"
                >
                  ⚡ 改用本機免費批改
                </button>
              )}
            </div>
          </div>

          {writingError && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{writingError}</span>
            </div>
          )}

          {/* Writing Assessment Result */}
          {currentAnswer?.kind === 'writing' && (
            <div className="rounded-2xl bg-white border-2 border-amber-200 p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`text-lg font-extrabold px-3 py-1 rounded-xl border ${scoreChipClass(
                      currentAnswer.assessment.overall_score
                    )}`}
                  >
                    {currentAnswer.assessment.overall_score} 分
                  </span>
                  <div className="text-xs">
                    <div className="font-extrabold text-slate-900">
                      {currentAnswer.assessment.graded_by === 'ai'
                        ? '✨ AI 寫作文法與美式自然度批改'
                        : '⚡ 本機即時寫作評分'}
                    </div>
                    {remainingQuota !== null && currentAnswer.assessment.graded_by === 'ai' && (
                      <div className="text-[11px] text-slate-500">
                        今日剩餘 AI 額度：{remainingQuota} 次
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(srsAddedIds[currentQuestion.id])}
                  onClick={() =>
                    handleAddSrs(currentQuestion, currentAnswer.assessment.native_upgrade_en)
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold hover:bg-indigo-100 disabled:opacity-60"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {srsAddedIds[currentQuestion.id] ? '已收進 SRS' : '收藏道地範文至 SRS'}
                </button>
              </div>

              {/* 3 Sub-scores */}
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { label: '任務達成', val: currentAnswer.assessment.task_score },
                  { label: '文法準確', val: currentAnswer.assessment.grammar_score },
                  { label: '美式自然度', val: currentAnswer.assessment.naturalness_score },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>{m.label}</span>
                      <span className="text-slate-900">{m.val}</span>
                    </div>
                    <div className="h-1.5 bg-slate-200 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.val >= 85
                            ? 'bg-emerald-500'
                            : m.val >= 70
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${m.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Corrected + Native Upgrade */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                  <div className="text-[11px] font-extrabold text-slate-500">📝 文法修正版</div>
                  <div className="text-sm font-semibold text-slate-900 leading-relaxed">
                    {currentAnswer.assessment.corrected_en}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-emerald-700">
                      ✨ 道地美式高分範文
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        playAudio({
                          fallbackText: currentAnswer.assessment.native_upgrade_en,
                          lang: 'en-US',
                        })
                      }
                      className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-1"
                    >
                      <Volume2 className="w-3.5 h-3.5" /> 朗讀範文
                    </button>
                  </div>
                  <div className="text-sm font-bold text-emerald-950 leading-relaxed">
                    {currentAnswer.assessment.native_upgrade_en}
                  </div>
                </div>
              </div>

              {currentAnswer.assessment.grammar_notes_zh.length > 0 && (
                <div className="rounded-xl bg-amber-50/70 border border-amber-100 p-3 text-xs text-amber-950 space-y-1">
                  <div className="font-extrabold">🔍 批改重點</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {currentAnswer.assessment.grammar_notes_zh.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              {currentAnswer.assessment.strengths_zh.length > 0 && (
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3 text-xs text-emerald-900 space-y-1">
                  <div className="font-extrabold">👍 做得很好的地方</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {currentAnswer.assessment.strengths_zh.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="text-xs text-slate-700 bg-indigo-50/60 border border-indigo-100 rounded-xl p-3">
                💡 <strong>教練建議：</strong>
                {currentAnswer.assessment.suggestion_zh}
                <div className="text-slate-500 mt-1">教材解析：{currentQuestion.explanation_zh}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Navigation Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          disabled={currentIdx === 0}
          onClick={() => goToQuestion(currentIdx - 1)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-slate-700 transition"
        >
          <ArrowLeft className="w-4 h-4" /> 上一題
        </button>

        <div className="text-xs text-slate-500 font-semibold">
          已完成 {answeredCount} / {questions.length} 題
        </div>

        {currentIdx < questions.length - 1 ? (
          <button
            type="button"
            onClick={() => goToQuestion(currentIdx + 1)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm transition"
          >
            {currentAnswer ? '下一題' : '跳過，看下一題'} <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={finishExam}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-extrabold shadow-md transition"
          >
            <Trophy className="w-4 h-4" /> 完成交卷，看四維成績單
          </button>
        )}
      </div>
    </div>
  );
}
