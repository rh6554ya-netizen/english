import seedData from '../../../data/seed-notebooklm.json';
import type {
  DatabaseState,
  DifficultyLevel,
  ExamMode,
  ExamSkill,
  ExamTopicFilter,
  PronunciationAssessment,
  PronunciationWordFeedback,
  WritingAssessment,
} from '../../../shared/types';
import {
  CURATED_READING_PASSAGES,
  CURATED_WRITING_TASKS,
  type CuratedReadingPassage,
} from '../data/examBank';

const db = seedData as unknown as DatabaseState;

/* ===== Question Types ===== */

export interface ListeningQuestion {
  id: string;
  skill: 'listening';
  subtype: 'audio_meaning' | 'audio_cloze' | 'audio_qa';
  topic: Exclude<ExamTopicFilter, 'all'>;
  difficulty: DifficultyLevel;
  scenario_title_zh: string;
  instruction_zh: string;
  audio_normal_url: string | null;
  audio_slow_url: string | null;
  audio_fallback_en: string;
  cloze_sentence_en?: string | null;
  options: string[];
  correct_index: number;
  transcript_en: string;
  transcript_zh: string;
  explanation_zh: string;
  srs_front_zh: string;
  srs_back_en: string;
}

export interface SpeakingQuestion {
  id: string;
  skill: 'speaking';
  subtype: 'read_aloud' | 'sight_interpret';
  topic: Exclude<ExamTopicFilter, 'all'>;
  difficulty: DifficultyLevel;
  scenario_title_zh: string;
  instruction_zh: string;
  prompt_zh: string;
  target_en: string;
  acceptable_answers: string[];
  audio_normal_url: string | null;
  audio_slow_url: string | null;
  hint_zh: string;
  srs_front_zh: string;
  srs_back_en: string;
}

export interface ReadingQuestion {
  id: string;
  skill: 'reading';
  subtype: 'passage_mcq' | 'native_register';
  topic: Exclude<ExamTopicFilter, 'all'>;
  difficulty: DifficultyLevel;
  scenario_title_zh: string;
  passage?: CuratedReadingPassage;
  prompt_zh: string;
  context_card_en?: string | null;
  options: string[];
  correct_index: number;
  explanation_zh: string;
  srs_front_zh: string;
  srs_back_en: string;
}

export interface WritingQuestion {
  id: string;
  skill: 'writing';
  subtype: 'situational_writing' | 'translation_writing';
  topic: Exclude<ExamTopicFilter, 'all'>;
  difficulty: DifficultyLevel;
  scenario_title_zh: string;
  format_label_zh: string;
  prompt_zh: string;
  task_requirements: string[];
  key_expressions: string[];
  reference_answers: string[];
  min_words: number;
  explanation_zh: string;
  srs_front_zh: string;
  srs_back_en: string;
}

export type ExamQuestion =
  | ListeningQuestion
  | SpeakingQuestion
  | ReadingQuestion
  | WritingQuestion;

/* ===== Helpers ===== */

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildScenarioTopicMap(): Map<string, Exclude<ExamTopicFilter, 'all'>> {
  const catById = new Map(db.categories.map((c) => [c.id, c]));
  const map = new Map<string, Exclude<ExamTopicFilter, 'all'>>();

  for (const s of db.scenarios) {
    const cat = catById.get(s.category_id);
    const parent = cat?.parent_id ? catById.get(cat.parent_id) : cat;
    const slug = (parent?.slug || cat?.slug || 'travel') as Exclude<ExamTopicFilter, 'all'>;
    if (
      slug === 'travel' ||
      slug === 'daily' ||
      slug === 'shopping' ||
      slug === 'social' ||
      slug === 'business-workplace'
    ) {
      map.set(s.id, slug);
    } else {
      map.set(s.id, 'travel');
    }
  }
  return map;
}

const SCENARIO_TOPIC_MAP = buildScenarioTopicMap();
const SCENARIO_BY_ID = new Map(db.scenarios.map((s) => [s.id, s]));
const DIALOGUE_BY_ID = new Map(db.dialogues.map((d) => [d.id, d]));

function matchesFilter(
  itemTopic: Exclude<ExamTopicFilter, 'all'>,
  itemDiff: DifficultyLevel,
  topic: ExamTopicFilter,
  difficulty: 'all' | DifficultyLevel
): boolean {
  if (topic !== 'all' && itemTopic !== topic) return false;
  if (difficulty !== 'all' && itemDiff !== difficulty) return false;
  return true;
}

function pickWithRelaxation<T extends { topic: Exclude<ExamTopicFilter, 'all'>; difficulty: DifficultyLevel }>(
  pool: T[],
  count: number,
  topic: ExamTopicFilter,
  difficulty: 'all' | DifficultyLevel
): T[] {
  const exact = shuffle(pool.filter((x) => matchesFilter(x.topic, x.difficulty, topic, difficulty)));
  if (exact.length >= count) return exact.slice(0, count);

  // Relax difficulty first, keep topic
  const topicOnly = shuffle(
    pool.filter((x) => (topic === 'all' || x.topic === topic) && !exact.includes(x))
  );
  const combined = [...exact, ...topicOnly];
  if (combined.length >= count) return combined.slice(0, count);

  // Fill remainder from all pool
  const rest = shuffle(pool.filter((x) => !combined.includes(x)));
  return [...combined, ...rest].slice(0, count);
}

/* ===== Dynamic Pools ===== */

function buildListeningPool(): ListeningQuestion[] {
  const questions: ListeningQuestion[] = [];

  // 1) Dialogue turn Audio -> Chinese Meaning & Audio Cloze
  const allTurns = db.dialogue_turns.filter(
    (t) => t.audio_normal_url && t.text_en.length >= 16 && t.text_zh.length >= 6
  );
  const allZhDistractors = allTurns.map((t) => t.text_zh);
  const vocabByTurn = new Map<string, { highlight: string; meaning: string }[]>();
  const vocabById = new Map(db.vocabulary.map((v) => [v.id, v]));
  for (const link of db.dialogue_turn_vocabulary) {
    const v = vocabById.get(link.vocabulary_id);
    if (!v) continue;
    const arr = vocabByTurn.get(link.dialogue_turn_id) || [];
    arr.push({ highlight: link.highlight_text, meaning: v.meaning_zh });
    vocabByTurn.set(link.dialogue_turn_id, arr);
  }
  const allVocabTerms = db.vocabulary.map((v) => v.word_en);

  for (const turn of allTurns) {
    const dlg = DIALOGUE_BY_ID.get(turn.dialogue_id);
    const scn = dlg ? SCENARIO_BY_ID.get(dlg.scenario_id) : null;
    if (!scn) continue;
    const topic = SCENARIO_TOPIC_MAP.get(scn.id) || 'travel';

    // Meaning question
    const wrongZh = shuffle(
      allZhDistractors.filter((z) => z !== turn.text_zh && Math.abs(z.length - turn.text_zh.length) <= 28)
    ).slice(0, 3);
    if (wrongZh.length === 3) {
      const opts = shuffle([turn.text_zh, ...wrongZh]);
      questions.push({
        id: `lst-turn-zh-${turn.id}`,
        skill: 'listening',
        subtype: 'audio_meaning',
        topic,
        difficulty: scn.difficulty_level,
        scenario_title_zh: scn.title_zh,
        instruction_zh: '請聆聽這句真實美式對話語音，選出最符合語意的中文翻譯：',
        audio_normal_url: turn.audio_normal_url,
        audio_slow_url: turn.audio_slow_url,
        audio_fallback_en: turn.text_en,
        options: opts,
        correct_index: opts.indexOf(turn.text_zh),
        transcript_en: turn.text_en,
        transcript_zh: turn.text_zh,
        explanation_zh: `這句出自「${scn.title_zh}」（${turn.speaker_role}）：「${turn.text_en}」意思是「${turn.text_zh}」。`,
        srs_front_zh: turn.text_zh,
        srs_back_en: turn.text_en,
      });
    }

    // Audio Cloze question (when turn has a highlighted vocabulary term)
    const highlights = vocabByTurn.get(turn.id);
    if (highlights && highlights.length > 0) {
      const target = highlights[0];
      const escaped = target.highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      if (regex.test(turn.text_en)) {
        const blanked = turn.text_en.replace(regex, '______');
        const wrongWords = shuffle(
          allVocabTerms.filter(
            (w) => w.toLowerCase() !== target.highlight.toLowerCase() && w.length >= 3
          )
        ).slice(0, 3);
        if (wrongWords.length === 3) {
          const opts = shuffle([target.highlight, ...wrongWords]);
          questions.push({
            id: `lst-cloze-${turn.id}`,
            skill: 'listening',
            subtype: 'audio_cloze',
            topic,
            difficulty: scn.difficulty_level,
            scenario_title_zh: scn.title_zh,
            instruction_zh: '請聽語音並辨識句子空格處實際唸出的英文關鍵詞彙：',
            audio_normal_url: turn.audio_normal_url,
            audio_slow_url: turn.audio_slow_url,
            audio_fallback_en: turn.text_en,
            cloze_sentence_en: blanked,
            options: opts,
            correct_index: opts.indexOf(target.highlight),
            transcript_en: turn.text_en,
            transcript_zh: turn.text_zh,
            explanation_zh: `關鍵詞為「${target.highlight}」（${target.meaning}）。完整句意：${turn.text_zh}`,
            srs_front_zh: `${target.meaning}（${turn.text_zh}）`,
            srs_back_en: turn.text_en,
          });
        }
      }
    }
  }

  // 2) 3-Second Q&A Audio -> Pick Best Natural Response
  const qaList = db.exercises.filter(
    (e) => e.exercise_type === 'quick_response_3s' && e.prompt_audio_url && e.prompt_en
  );
  const allQaAnswers = qaList.map((e) => e.correct_answer);
  for (const qa of qaList) {
    const scn = SCENARIO_BY_ID.get(qa.scenario_id);
    const topic = SCENARIO_TOPIC_MAP.get(qa.scenario_id) || 'travel';
    const diff: DifficultyLevel = scn?.difficulty_level || 'beginner';
    const wrongAns = shuffle(allQaAnswers.filter((a) => a !== qa.correct_answer)).slice(0, 3);
    if (wrongAns.length === 3) {
      const opts = shuffle([qa.correct_answer, ...wrongAns]);
      questions.push({
        id: `lst-qa-${qa.id}`,
        skill: 'listening',
        subtype: 'audio_qa',
        topic,
        difficulty: diff,
        scenario_title_zh: qa.situation_tag || scn?.title_zh || '高頻快問快答',
        instruction_zh: '請先聽對方的英文提問，選出最自然、切題的美式英文回應：',
        audio_normal_url: qa.prompt_audio_url,
        audio_slow_url: null,
        audio_fallback_en: qa.prompt_en || '',
        options: opts,
        correct_index: opts.indexOf(qa.correct_answer),
        transcript_en: `Q: ${qa.prompt_en}  ➜  A: ${qa.correct_answer}`,
        transcript_zh: qa.correct_answer_zh || qa.prompt_text,
        explanation_zh:
          qa.explanation_zh ||
          `對方問「${qa.prompt_en}」，最自然的回應是「${qa.correct_answer}」（${qa.correct_answer_zh || qa.prompt_text}）。`,
        srs_front_zh: qa.correct_answer_zh || qa.prompt_text,
        srs_back_en: qa.correct_answer,
      });
    }
  }

  return questions;
}

function buildSpeakingPool(): SpeakingQuestion[] {
  const questions: SpeakingQuestion[] = [];

  // 1) Read-aloud shadowing from learner dialogue turns
  for (const turn of db.dialogue_turns) {
    if (!turn.is_learner_role || turn.text_en.split(/\s+/).length < 5) continue;
    const dlg = DIALOGUE_BY_ID.get(turn.dialogue_id);
    const scn = dlg ? SCENARIO_BY_ID.get(dlg.scenario_id) : null;
    if (!scn) continue;
    const topic = SCENARIO_TOPIC_MAP.get(scn.id) || 'travel';

    questions.push({
      id: `spk-read-${turn.id}`,
      skill: 'speaking',
      subtype: 'read_aloud',
      topic,
      difficulty: scn.difficulty_level,
      scenario_title_zh: scn.title_zh,
      instruction_zh: '【朗讀與連音檢定】請先可聽一次示範，再用自然語速朗讀下方英文句子：',
      prompt_zh: turn.text_zh,
      target_en: turn.text_en,
      acceptable_answers: [turn.text_en],
      audio_normal_url: turn.audio_normal_url,
      audio_slow_url: turn.audio_slow_url,
      hint_zh: '注意字尾子音收尾與自然美式連音，不需要每個字硬切開唸。',
      srs_front_zh: turn.text_zh,
      srs_back_en: turn.text_en,
    });
  }

  // 2) Sight interpretation from 3s Q&A and sentence patterns
  for (const pat of db.sentence_patterns) {
    const scn = SCENARIO_BY_ID.get(pat.scenario_id);
    if (!scn) continue;
    const topic = SCENARIO_TOPIC_MAP.get(scn.id) || 'travel';
    questions.push({
      id: `spk-pat-${pat.id}`,
      skill: 'speaking',
      subtype: 'sight_interpret',
      topic,
      difficulty: scn.difficulty_level,
      scenario_title_zh: scn.title_zh,
      instruction_zh: '【看中文即時口說】請依中文情境與提示句型，直接開口說出這句英文：',
      prompt_zh: pat.example_zh,
      target_en: pat.example_en,
      acceptable_answers: [pat.example_en],
      audio_normal_url: pat.audio_normal_url,
      audio_slow_url: pat.audio_slow_url,
      hint_zh: `萬用句型提示：${pat.formula_en}（${pat.formula_zh}）`,
      srs_front_zh: pat.example_zh,
      srs_back_en: pat.example_en,
    });
  }

  return questions;
}

function buildReadingPool(): ReadingQuestion[] {
  const questions: ReadingQuestion[] = [];

  // 1) Curated authentic reading comprehension passages
  for (const passage of CURATED_READING_PASSAGES) {
    for (const q of passage.questions) {
      questions.push({
        id: q.id,
        skill: 'reading',
        subtype: 'passage_mcq',
        topic: passage.topic,
        difficulty: passage.difficulty,
        scenario_title_zh: passage.title_zh,
        passage,
        prompt_zh: q.question_zh,
        options: q.options,
        correct_index: q.correct_index,
        explanation_zh: q.explanation_zh,
        srs_front_zh: `${passage.title_zh}：${passage.vocab_notes[0]?.meaning_zh || ''}`,
        srs_back_en: passage.vocab_notes[0]?.term || passage.title_en,
      });
    }
  }

  // 2) Native American register / expression reading comprehension
  const groupById = new Map(db.expression_groups.map((g) => [g.id, g]));
  const allNative = db.expressions.map((e) => e.native_en);
  for (const expr of db.expressions) {
    const grp = groupById.get(expr.group_id);
    const scn = grp?.scenario_id ? SCENARIO_BY_ID.get(grp.scenario_id) : null;
    const topic: Exclude<ExamTopicFilter, 'all'> = scn
      ? SCENARIO_TOPIC_MAP.get(scn.id) || 'social'
      : grp?.title_zh.includes('職場') || grp?.title_zh.includes('會議')
      ? 'business-workplace'
      : grp?.title_zh.includes('旅') || grp?.title_zh.includes('餐')
      ? 'travel'
      : 'social';
    const diff: DifficultyLevel = scn?.difficulty_level || 'intermediate';
    const wrongs = shuffle(allNative.filter((n) => n !== expr.native_en)).slice(0, 3);
    if (wrongs.length === 3) {
      const opts = shuffle([expr.native_en, ...wrongs]);
      questions.push({
        id: `rd-expr-${expr.id}`,
        skill: 'reading',
        subtype: 'native_register',
        topic,
        difficulty: diff,
        scenario_title_zh: grp?.title_zh || '美式道地語氣判讀',
        prompt_zh: `如果你想用最道地、禮貌的美式口語表達「${expr.meaning_zh}」，下列哪一句最自然？`,
        context_card_en: expr.standard_en
          ? `教科書直譯說法（偏生硬）："${expr.standard_en}"`
          : null,
        options: opts,
        correct_index: opts.indexOf(expr.native_en),
        explanation_zh:
          expr.idiom_note ||
          `道地美式說法為「${expr.native_en}」（${expr.meaning_zh}），語氣比生硬直譯自然許多。`,
        srs_front_zh: expr.meaning_zh,
        srs_back_en: expr.native_en,
      });
    }
  }

  return questions;
}

function buildWritingPool(): WritingQuestion[] {
  const questions: WritingQuestion[] = [];

  // 1) Curated situational writing tasks
  for (const task of CURATED_WRITING_TASKS) {
    questions.push({
      id: task.id,
      skill: 'writing',
      subtype: 'situational_writing',
      topic: task.topic,
      difficulty: task.difficulty,
      scenario_title_zh: task.scenario_title_zh,
      format_label_zh: task.format_label_zh,
      prompt_zh: task.prompt_zh,
      task_requirements: task.task_requirements,
      key_expressions: task.key_expressions,
      reference_answers: task.reference_answers,
      min_words: task.min_words,
      explanation_zh: task.explanation_zh,
      srs_front_zh: `${task.scenario_title_zh}（情境寫作高分句）`,
      srs_back_en: task.reference_answers[0],
    });
  }

  // 2) Reverse translation writing from curriculum exercises
  const reverseExercises = db.exercises.filter((e) => e.exercise_type === 'reverse_translation');
  for (const ex of reverseExercises) {
    const scn = SCENARIO_BY_ID.get(ex.scenario_id);
    if (!scn) continue;
    const topic = SCENARIO_TOPIC_MAP.get(scn.id) || 'travel';
    const refs = [ex.correct_answer, ...(ex.acceptable_answers_json || [])].filter(Boolean);
    const words = ex.correct_answer
      .replace(/[^a-zA-Z'\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4)
      .slice(0, 4);

    questions.push({
      id: `wr-trans-${ex.id}`,
      skill: 'writing',
      subtype: 'translation_writing',
      topic,
      difficulty: scn.difficulty_level,
      scenario_title_zh: scn.title_zh,
      format_label_zh: '實戰中翻英寫作',
      prompt_zh: `請將以下中文翻譯成自然道地的美式英文：\n「${ex.prompt_text}」`,
      task_requirements: ['完整傳達中文句意', '文法與時態正確、語氣自然'],
      key_expressions: words,
      reference_answers: refs,
      min_words: Math.max(4, Math.floor(ex.correct_answer.split(/\s+/).length * 0.55)),
      explanation_zh: ex.explanation_zh || `參考道地說法：${ex.correct_answer}`,
      srs_front_zh: ex.prompt_text,
      srs_back_en: ex.correct_answer,
    });
  }

  return questions;
}

const LISTENING_POOL = buildListeningPool();
const SPEAKING_POOL = buildSpeakingPool();
const READING_POOL = buildReadingPool();
const WRITING_POOL = buildWritingPool();

export function getExamBankStats() {
  return {
    listening: LISTENING_POOL.length,
    speaking: SPEAKING_POOL.length,
    reading: READING_POOL.length,
    writing: WRITING_POOL.length,
    passages: CURATED_READING_PASSAGES.length,
    curatedWriting: CURATED_WRITING_TASKS.length,
  };
}

export function generateExamPaper(
  mode: ExamMode,
  topic: ExamTopicFilter,
  difficulty: 'all' | DifficultyLevel
): ExamQuestion[] {
  if (mode === 'listening') {
    const cloze = pickWithRelaxation(
      LISTENING_POOL.filter((q) => q.subtype === 'audio_cloze'),
      2,
      topic,
      difficulty
    );
    const qa = pickWithRelaxation(
      LISTENING_POOL.filter((q) => q.subtype === 'audio_qa'),
      2,
      topic,
      difficulty
    );
    const meaning = pickWithRelaxation(
      LISTENING_POOL.filter((q) => q.subtype === 'audio_meaning'),
      2,
      topic,
      difficulty
    );
    return shuffle([...cloze, ...qa, ...meaning]).slice(0, 6);
  }

  if (mode === 'speaking') {
    const readAloud = pickWithRelaxation(
      SPEAKING_POOL.filter((q) => q.subtype === 'read_aloud'),
      2,
      topic,
      difficulty
    );
    const interpret = pickWithRelaxation(
      SPEAKING_POOL.filter((q) => q.subtype === 'sight_interpret'),
      2,
      topic,
      difficulty
    );
    return [...readAloud, ...interpret].slice(0, 4);
  }

  if (mode === 'reading') {
    const passageQs = pickWithRelaxation(
      READING_POOL.filter((q) => q.subtype === 'passage_mcq'),
      4,
      topic,
      difficulty
    );
    const registerQs = pickWithRelaxation(
      READING_POOL.filter((q) => q.subtype === 'native_register'),
      2,
      topic,
      difficulty
    );
    return [...passageQs, ...registerQs].slice(0, 6);
  }

  if (mode === 'writing') {
    const situational = pickWithRelaxation(
      WRITING_POOL.filter((q) => q.subtype === 'situational_writing'),
      2,
      topic,
      difficulty
    );
    const translation = pickWithRelaxation(
      WRITING_POOL.filter((q) => q.subtype === 'translation_writing'),
      2,
      topic,
      difficulty
    );
    return [...situational, ...translation].slice(0, 4);
  }

  // Comprehensive 4-skill exam: 3 Listening + 2 Speaking + 3 Reading + 2 Writing = 10 questions
  const l = [
    ...pickWithRelaxation(
      LISTENING_POOL.filter((q) => q.subtype === 'audio_meaning'),
      1,
      topic,
      difficulty
    ),
    ...pickWithRelaxation(
      LISTENING_POOL.filter((q) => q.subtype === 'audio_cloze'),
      1,
      topic,
      difficulty
    ),
    ...pickWithRelaxation(
      LISTENING_POOL.filter((q) => q.subtype === 'audio_qa'),
      1,
      topic,
      difficulty
    ),
  ];
  const s = [
    ...pickWithRelaxation(
      SPEAKING_POOL.filter((q) => q.subtype === 'read_aloud'),
      1,
      topic,
      difficulty
    ),
    ...pickWithRelaxation(
      SPEAKING_POOL.filter((q) => q.subtype === 'sight_interpret'),
      1,
      topic,
      difficulty
    ),
  ];
  const r = [
    ...pickWithRelaxation(
      READING_POOL.filter((q) => q.subtype === 'passage_mcq'),
      2,
      topic,
      difficulty
    ),
    ...pickWithRelaxation(
      READING_POOL.filter((q) => q.subtype === 'native_register'),
      1,
      topic,
      difficulty
    ),
  ];
  const w = [
    ...pickWithRelaxation(
      WRITING_POOL.filter((q) => q.subtype === 'situational_writing'),
      1,
      topic,
      difficulty
    ),
    ...pickWithRelaxation(
      WRITING_POOL.filter((q) => q.subtype === 'translation_writing'),
      1,
      topic,
      difficulty
    ),
  ];

  return [...l, ...s, ...r, ...w];
}

/* ===== Smart Local Grading Engines (Guest / Offline / Quota-Saver) ===== */

function tokenizeEnglish(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function gradeSpeakingLocally(
  targetTextEn: string,
  heardText: string
): PronunciationAssessment & { graded_by: 'local' } {
  const cleanHeard = heardText.trim();
  const targetDisplayWords = targetTextEn.trim().split(/\s+/).filter(Boolean);
  const heardTokens = tokenizeEnglish(cleanHeard);

  if (!cleanHeard || heardTokens.length === 0) {
    return {
      overall_score: 20,
      accuracy_score: 20,
      fluency_score: 20,
      intonation_score: 20,
      heard_text: '(未偵測到清晰英文語音)',
      word_feedback: targetDisplayWords.map((w) => ({
        word: w,
        status: 'missed',
        tip_zh: '未辨識到此字，請靠近麥克風再清楚說一次。',
      })),
      linking_tips_zh: ['建議先點擊「聽示範語音」熟悉節奏，再按下錄音清楚唸出整句。'],
      encouragement_zh: '別擔心！調整麥克風距離或放慢語速再試一次會清楚很多。',
      graded_by: 'local',
    };
  }

  const remainingHeard = [...heardTokens];
  let exactHits = 0;
  let nearHits = 0;

  const wordFeedback: PronunciationWordFeedback[] = targetDisplayWords.map((rawWord) => {
    const norm = tokenizeEnglish(rawWord)[0] || '';
    if (!norm) return { word: rawWord, status: 'good' };

    const exactIdx = remainingHeard.indexOf(norm);
    if (exactIdx >= 0) {
      remainingHeard.splice(exactIdx, 1);
      exactHits += 1;
      return { word: rawWord, status: 'good' };
    }

    // Check close phonetic / spelling match
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < remainingHeard.length; i++) {
      const cand = remainingHeard[i];
      const dist = levenshtein(norm, cand);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    const maxAllowed = norm.length <= 4 ? 1 : 2;
    if (bestIdx >= 0 && bestDist <= maxAllowed) {
      remainingHeard.splice(bestIdx, 1);
      nearHits += 1;
      return {
        word: rawWord,
        status: 'watch',
        tip_zh: '發音接近，留意母音飽滿度與字尾子音收尾。',
      };
    }

    return {
      word: rawWord,
      status: 'missed',
      tip_zh: '系統未辨識到此單字，建議單獨跟讀強化重音。',
    };
  });

  const total = Math.max(1, targetDisplayWords.length);
  const accuracy = Math.round(((exactHits + nearHits * 0.6) / total) * 100);
  const lengthRatio = Math.min(1, heardTokens.length / total);
  const fluency = Math.max(45, Math.min(98, Math.round(accuracy * 0.7 + lengthRatio * 30)));
  const intonation = Math.max(50, Math.min(96, Math.round(accuracy * 0.65 + 28)));
  const overall = Math.round(accuracy * 0.55 + fluency * 0.25 + intonation * 0.2);

  const tips: string[] = [];
  if (overall >= 85) {
    tips.push('整句關鍵字辨識度極高！可進一步加快到自然美式語速並把功能詞（to, a, of）輕讀。');
  } else {
    tips.push('本機模式以瀏覽器即時語音辨識比對字詞準確度；登入 Google 後可切換 Groq Whisper AI 取得更精準的 IPA 音標與連音診斷。');
  }

  return {
    overall_score: Math.max(25, Math.min(100, overall)),
    accuracy_score: Math.max(20, Math.min(100, accuracy)),
    fluency_score: fluency,
    intonation_score: intonation,
    heard_text: cleanHeard,
    word_feedback: wordFeedback,
    linking_tips_zh: tips,
    encouragement_zh:
      overall >= 85
        ? '超棒！這句開口清晰度很高，已經能自然用在真實對話裡了！'
        : overall >= 65
        ? '方向很對！把標示黃／紅色的關鍵字多唸兩遍就能衝上 85 分以上。'
        : '勇敢開口就是第一步！先聽一次慢速原音，再分段跟讀會進步超快。',
    graded_by: 'local',
  };
}

const STOP_WORDS_EN = new Set([
  'a', 'an', 'the', 'is', 'am', 'are', 'to', 'of', 'in', 'on', 'at', 'for', 'and', 'or', 'i', 'you', 'we', 'my', 'your', 'it', 'this', 'that',
]);

export function gradeWritingLocally(
  question: WritingQuestion,
  userText: string
): WritingAssessment {
  const clean = userText.trim();
  const tokens = tokenizeEnglish(clean);
  const wordCount = tokens.length;

  const hasMostlyChinese =
    (clean.match(/[\u4e00-\u9fff]/g) || []).length > Math.max(3, wordCount * 2);

  if (wordCount < 3 || hasMostlyChinese) {
    return {
      overall_score: 25,
      grammar_score: 25,
      naturalness_score: 25,
      task_score: 25,
      corrected_en: clean || '(未作答)',
      native_upgrade_en: question.reference_answers[0] || '',
      grammar_notes_zh: ['作答字數過少或以中文為主，請嘗試用完整英文句子表達需求。'],
      strengths_zh: ['已開始練習動手組織英文句子'],
      suggestion_zh: '可先參考上方提示關鍵表達，試著寫出至少 1～2 句完整英文句子！',
      graded_by: 'local',
    };
  }

  // 1) Coverage against key expressions
  const lower = clean.toLowerCase();
  const keyExprs = question.key_expressions || [];
  let keyHit = 0;
  for (const expr of keyExprs) {
    const exprTokens = tokenizeEnglish(expr).filter((t) => !STOP_WORDS_EN.has(t));
    if (exprTokens.length === 0) continue;
    const matched = exprTokens.some((t) => lower.includes(t));
    if (matched) keyHit += 1;
  }
  const keyScore = keyExprs.length > 0 ? Math.round((keyHit / keyExprs.length) * 100) : 75;

  // 2) Best content-word overlap against reference answers
  let bestRefOverlap = 0;
  for (const ref of question.reference_answers) {
    const refContent = tokenizeEnglish(ref).filter((t) => !STOP_WORDS_EN.has(t) && t.length >= 3);
    if (refContent.length === 0) continue;
    const hitCount = refContent.filter((rt) =>
      tokens.some((ut) => ut === rt || (rt.length >= 5 && levenshtein(ut, rt) <= 1))
    ).length;
    bestRefOverlap = Math.max(bestRefOverlap, hitCount / refContent.length);
  }

  // 3) Basic grammar / mechanics checks
  const notes: string[] = [];
  const strengths: string[] = [];
  let mechanicsScore = 88;

  if (!/^[A-Z]/.test(clean)) {
    mechanicsScore -= 6;
    notes.push('英文句首第一個字母建議大寫。');
  }
  if (!/[.!?]$/.test(clean)) {
    mechanicsScore -= 5;
    notes.push('句尾記得加上標點符號（句點 . 或問號 ?）。');
  }
  if (/\bi\b/.test(clean)) {
    mechanicsScore -= 8;
    notes.push('第一人稱主詞 "I" 在任何位置都必須大寫。');
  }
  if (wordCount < question.min_words) {
    mechanicsScore -= 12;
    notes.push(`目前共 ${wordCount} 字，建議補充細節至 ${question.min_words} 字以上，能更完整覆蓋題目要求。`);
  } else {
    strengths.push(`篇幅完整（${wordCount} 字），能清楚傳達核心意圖。`);
  }

  const politePattern = /\b(could|would|please|wondering|excuse me|sorry|thanks|thank you|appreciate|possibly)\b/i;
  const usesPoliteTone = politePattern.test(clean);
  if (usesPoliteTone) {
    strengths.push('善用美式禮貌／緩衝用字，溝通語氣友善加分！');
  } else {
    notes.push('建議加入 "Could I...", "I was wondering if...", "please" 等禮貌緩衝語氣，會更像道地美式表達。');
  }

  if (keyHit > 0) {
    strengths.push(`成功運用 ${keyHit}/${keyExprs.length} 組關鍵情境表達。`);
  }
  if (notes.length === 0) {
    notes.push('基本拼字、大小寫與標點都很工整！可對照下方「道地美式範文」吸收更自然的語感。');
  }

  const taskScore = Math.max(
    40,
    Math.min(98, Math.round(keyScore * 0.45 + bestRefOverlap * 45 + (wordCount >= question.min_words ? 25 : 10)))
  );
  const grammarScore = Math.max(45, Math.min(96, mechanicsScore));
  const naturalnessScore = Math.max(
    45,
    Math.min(95, Math.round(bestRefOverlap * 55 + (usesPoliteTone ? 38 : 24) + keyScore * 0.15))
  );
  const overall = Math.round(taskScore * 0.4 + grammarScore * 0.3 + naturalnessScore * 0.3);

  // Simple auto-cleanup for corrected_en
  let corrected = clean.replace(/\bi\b/g, 'I');
  if (corrected.length > 0) {
    corrected = corrected[0].toUpperCase() + corrected.slice(1);
    if (!/[.!?]$/.test(corrected)) corrected += '.';
  }

  return {
    overall_score: overall,
    grammar_score: grammarScore,
    naturalness_score: naturalnessScore,
    task_score: taskScore,
    corrected_en: corrected,
    native_upgrade_en: question.reference_answers[0] || corrected,
    grammar_notes_zh: notes.slice(0, 3),
    strengths_zh: strengths.slice(0, 2),
    suggestion_zh:
      '本機規則評分已完成！對照上方道地範文並收藏進 SRS；登入 Google 後還可解鎖 Llama 3.3 AI 逐句文法精批。',
    graded_by: 'local',
  };
}

export const SKILL_META: Record<
  ExamSkill,
  { label_zh: string; short_zh: string; en: string; emoji: string; colorClass: string }
> = {
  listening: {
    label_zh: '聽力測驗',
    short_zh: '聽力',
    en: 'Listening',
    emoji: '🎧',
    colorClass: 'text-sky-700 bg-sky-50 border-sky-200',
  },
  speaking: {
    label_zh: '口說測驗',
    short_zh: '口說',
    en: 'Speaking',
    emoji: '🎙️',
    colorClass: 'text-violet-700 bg-violet-50 border-violet-200',
  },
  reading: {
    label_zh: '閱讀測驗',
    short_zh: '閱讀',
    en: 'Reading',
    emoji: '📖',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  writing: {
    label_zh: '寫作測驗',
    short_zh: '寫作',
    en: 'Writing',
    emoji: '✍️',
    colorClass: 'text-amber-700 bg-amber-50 border-amber-200',
  },
};
