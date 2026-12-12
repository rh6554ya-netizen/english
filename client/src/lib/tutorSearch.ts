import seedData from '../../../data/seed-notebooklm.json';
import type { AiTutorPageContext, DatabaseState } from '../../../shared/types';

const db = seedData as unknown as DatabaseState;

const PAGE_NAME_MAP: Record<string, string> = {
  '/': '學習總覽（Dashboard）',
  '/ai-roleplay': 'AI 口說實戰',
  '/scenarios': '情境課程館',
  '/loop-player': '磨耳朵播放',
  '/quick-drill': '3 秒反應訓練',
  '/patterns': '句型與美式升級',
  '/survival': '隨身急救卡',
  '/challenges': '7 天衝刺＆成就',
  '/exams': '聽說讀寫測驗中心',
  '/srs': 'SRS 複習庫',
  '/admin': '內容後台 CMS',
};

const STOP_WORDS = new Set([
  '怎麼', '什麼', '請問', '可以', '這個', '那個', '網站', '功能', '英文', '一下',
  '如何', '為何', '為什麼', '有沒有', '想要', '幫我', '推薦', '介紹', '使用', '告訴',
  'the', 'and', 'for', 'how', 'what', 'can', 'use', 'with', 'this', 'that', 'are', 'you',
]);

function extractSearchTerms(query: string): string[] {
  const clean = query.toLowerCase().trim();
  if (!clean) return [];

  const terms = new Set<string>();

  // English words (>= 2 chars)
  const enMatches = clean.match(/[a-z0-9'-]{2,}/g) || [];
  for (const word of enMatches) {
    if (!STOP_WORDS.has(word)) terms.add(word);
  }

  // Chinese segments -> extract 2-char and 3-char n-grams + whole short chunks
  const zhChunks = clean.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const chunk of zhChunks) {
    if (chunk.length <= 4 && !STOP_WORDS.has(chunk)) {
      terms.add(chunk);
    }
    for (let i = 0; i <= chunk.length - 2; i++) {
      const bi = chunk.slice(i, i + 2);
      if (!STOP_WORDS.has(bi)) terms.add(bi);
    }
  }

  return Array.from(terms).slice(0, 18);
}

function scoreText(haystack: string, terms: string[]): number {
  const lower = haystack.toLowerCase();
  let score = 0;
  for (const t of terms) {
    if (lower.includes(t)) {
      score += t.length >= 4 ? 3 : t.length === 3 ? 2 : 1;
    }
  }
  return score;
}

function normalizeRoutePath(pathname: string): string {
  let clean = (pathname || '/').trim();
  // Strip hash prefix or GitHub Pages /english base prefix defensively
  clean = clean.replace(/^#/, '');
  if (clean === '/english' || clean === '/english/') return '/';
  if (clean.startsWith('/english/')) {
    clean = clean.slice('/english'.length);
  }
  clean = clean.replace(/\/+$/, '') || '/';
  return clean.startsWith('/') ? clean : `/${clean}`;
}

export function resolveTutorPageContext(pathname: string): AiTutorPageContext {
  const normalized = normalizeRoutePath(pathname);

  if (normalized.startsWith('/studio/')) {
    const slug = decodeURIComponent(normalized.slice('/studio/'.length)).trim();
    const scenario = db.scenarios.find(
      (s) => s.slug.toLowerCase() === slug.toLowerCase()
    );
    if (scenario) {
      const patterns = db.sentence_patterns
        .filter((p) => p.scenario_id === scenario.id)
        .slice(0, 3)
        .map((p) => `- 句型：${p.formula_en}（${p.formula_zh}）例：${p.example_en}`);

      const notes = db.cultural_notes
        .filter((n) => n.scenario_id === scenario.id)
        .slice(0, 3)
        .map((n) => `- 文化筆記【${n.title_zh}】：${n.content_zh.slice(0, 90)}`);

      const dialogues = db.dialogues.filter((d) => d.scenario_id === scenario.id);
      const dialogueIds = new Set(dialogues.map((d) => d.id));
      const turns = db.dialogue_turns
        .filter((t) => dialogueIds.has(t.dialogue_id))
        .slice(0, 4)
        .map((t) => `- ${t.speaker_role}: "${t.text_en}"（${t.text_zh}）`);

      const summary = [
        `課程：${scenario.title_zh} (${scenario.title_en})｜難度：${scenario.difficulty_level}`,
        scenario.story_background ? `背景：${scenario.story_background.slice(0, 140)}` : '',
        turns.length ? `代表對話：\n${turns.join('\n')}` : '',
        patterns.length ? `核心句型：\n${patterns.join('\n')}` : '',
        notes.length ? `文化要點：\n${notes.join('\n')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 1150);

      return {
        path: normalized,
        page_name_zh: `情境演練室：${scenario.title_zh}`,
        scenario_slug: scenario.slug,
        scenario_title_zh: scenario.title_zh,
        scenario_summary: summary,
      };
    }

    const domHeading =
      typeof document !== 'undefined'
        ? document.querySelector('main h1')?.textContent?.trim()
        : '';
    return {
      path: normalized,
      page_name_zh: domHeading ? `情境演練室：${domHeading}` : `情境演練室（${slug}）`,
      scenario_slug: slug,
      scenario_title_zh: domHeading || slug,
      scenario_summary: null,
    };
  }

  const domHeading =
    typeof document !== 'undefined'
      ? document.querySelector('main h1')?.textContent?.trim()
      : '';

  return {
    path: normalized,
    page_name_zh: PAGE_NAME_MAP[normalized] || domHeading || 'EchoSpeak 頁面',
    scenario_slug: null,
    scenario_title_zh: null,
    scenario_summary: null,
  };
}

export function getQuickQuestionsForPage(pathname: string): string[] {
  const normalized = normalizeRoutePath(pathname);

  if (normalized.startsWith('/studio/')) {
    return [
      '這一課最必學的 3 個美式口語重點是什麼？',
      '這一課有哪些美國文化或禮儀注意事項？',
      '四步驟演練室建議怎麼搭配練習？',
    ];
  }

  switch (normalized) {
    case '/':
      return [
        '我是新手，每天建議怎麼安排站內學習順序？',
        '出國旅遊前最推薦先練哪些課程與功能？',
        '怎麼把網站安裝到手機離線使用？',
      ];
    case '/ai-roleplay':
      return [
        'AI 口說實戰跟 Step 3 發音評測差在哪？',
        '每天的 AI 免費額度怎麼計算？',
        '開口卡住時怎麼運用救場提示與升級卡？',
      ];
    case '/scenarios':
      return [
        '有哪些職場商務英語課程可以練習？',
        '零基礎（zero_basis）建議先上哪幾課？',
        '單課離線語音要怎麼下載？',
      ];
    case '/loop-player':
      return [
        '磨耳朵的「常速➜慢速➜中文」怎麼練最有效？',
        '怎麼建立自己的專屬循環播放清單？',
        '搭飛機沒網路也能聽磨耳朵歌單嗎？',
      ];
    case '/quick-drill':
      return [
        '3 秒反應訓練要怎麼搭配 SRS 複習？',
        '標記「卡關」的題目會自動存去哪裡？',
        '有哪些職場或旅遊高頻快問快答？',
      ];
    case '/patterns':
      return [
        '美式緩衝語氣為什麼比教科書更禮貌自然？',
        '職場開會想禮貌反對可以怎麼說？',
        '怎麼把喜歡的句型收藏進 SRS 複習庫？',
      ];
    case '/survival':
      return [
        '飛航模式真的可以直接播急救卡語音嗎？',
        '過海關或食物過敏最必備是哪幾句？',
        '怎麼一次下載完整離線語音包？',
      ];
    case '/challenges':
      return [
        '7 天旅遊衝刺營每天大概需要花多久？',
        '站內 14 枚成就徽章要怎麼解鎖？',
        '登入 Google 後進度會同步到手機嗎？',
      ];
    case '/exams':
      return [
        '四合一模擬考跟單項聽說讀寫測驗差在哪？',
        '沒登入 Google 可以考口說跟寫作測驗嗎？',
        '測驗考完的錯題或範文怎麼存到 SRS 複習？',
      ];
    case '/srs':
      return [
        'SRS 間隔重複複習要怎麼評分最有效？',
        '站內有哪些地方可以一鍵加入 SRS 卡片？',
        '忘記、困難、良好、輕鬆分別差在哪？',
      ];
    default:
      return [
        '這個網站有哪些核心學習功能？',
        '推薦適合旅遊或職場的必學課程',
        '離線模式與 Google 登入同步怎麼用？',
      ];
  }
}

export function searchCurriculumSnippets(query: string, limit = 6): string[] {
  const terms = extractSearchTerms(query);
  if (terms.length === 0) return [];

  const scenarioById = new Map(db.scenarios.map((s) => [s.id, s]));
  const dialogueToScenarioId = new Map(db.dialogues.map((d) => [d.id, d.scenario_id]));
  const scored: { score: number; text: string }[] = [];

  for (const s of db.scenarios) {
    const raw = `${s.title_zh} ${s.title_en} ${s.story_background || ''}`;
    const score = scoreText(raw, terms);
    if (score > 0) {
      scored.push({
        score: score + 1.5,
        text: `[情境課 /studio/${s.slug}] ${s.title_zh}（${s.title_en}，難度 ${s.difficulty_level}）`,
      });
    }
  }

  for (const p of db.sentence_patterns) {
    const raw = `${p.formula_en} ${p.formula_zh} ${p.example_en} ${p.example_zh} ${p.pragmatic_note || ''}`;
    const score = scoreText(raw, terms);
    if (score > 0) {
      const scn = scenarioById.get(p.scenario_id);
      scored.push({
        score: score + 1,
        text: `[萬用句型${scn ? `・${scn.title_zh}` : ''}] ${p.formula_en}（${p.formula_zh}）｜例：${p.example_en}`,
      });
    }
  }

  for (const e of db.expressions) {
    const raw = `${e.standard_en} ${e.native_en} ${e.meaning_zh} ${e.idiom_note || ''}`;
    const score = scoreText(raw, terms);
    if (score > 0) {
      scored.push({
        score: score + 1,
        text: `[美式升級 /patterns] 教科書「${e.standard_en}」➜ 道地「${e.native_en}」（${e.meaning_zh}）`,
      });
    }
  }

  for (const v of db.vocabulary) {
    const raw = `${v.word_en} ${v.meaning_zh} ${v.example_en || ''} ${v.example_zh || ''}`;
    const score = scoreText(raw, terms);
    if (score > 0) {
      scored.push({
        score,
        text: `[核心單字] ${v.word_en}${v.ipa_us ? ` ${v.ipa_us}` : ''}：${v.meaning_zh}${v.example_en ? `｜例：${v.example_en}` : ''}`,
      });
    }
  }

  for (const n of db.cultural_notes) {
    const raw = `${n.title_zh} ${n.content_zh}`;
    const score = scoreText(raw, terms);
    if (score > 0) {
      const scn = scenarioById.get(n.scenario_id);
      scored.push({
        score,
        text: `[文化筆記${scn ? ` /studio/${scn.slug}` : ''}] ${n.title_zh}：${n.content_zh.slice(0, 120)}`,
      });
    }
  }

  for (const t of db.dialogue_turns) {
    const raw = `${t.text_en} ${t.text_zh}`;
    const score = scoreText(raw, terms);
    if (score >= 2) {
      const scnId = dialogueToScenarioId.get(t.dialogue_id);
      const scn = scnId ? scenarioById.get(scnId) : null;
      scored.push({
        score,
        text: `[課程對話${scn ? ` /studio/${scn.slug}` : ''}] "${t.text_en}"（${t.text_zh}）`,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((item) => item.text.slice(0, 250));
}
