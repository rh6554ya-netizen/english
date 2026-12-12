import type {
  RoleplayContextPayload,
  RoleplayHistoryItem,
  TutorHistoryItem,
  TutorPageContext,
} from './types';
import { ECHOSPEAK_KNOWLEDGE_BASE } from './tutorKnowledge';

function levelGuidance(level: RoleplayContextPayload['difficulty_level']): string {
  switch (level) {
    case 'zero_basis':
      return 'Learner is Zero-Basis (A1): Keep your English replies short (1-2 simple sentences), warm, clear, and avoid obscure slang. Still sound like a friendly native American speaker.';
    case 'intermediate':
      return 'Learner is Intermediate (B1-B2): Speak like a natural American native using casual contractions, softening/hedging ("kind of", "I was wondering if", "feel free to"), and realistic follow-up questions (2-3 sentences).';
    default:
      return 'Learner is Beginner (A2): Speak natural everyday American English in 1-2 clear sentences. Introduce useful high-frequency travel/daily phrases naturally.';
  }
}

export function buildStartPrompt(ctx: RoleplayContextPayload): {
  systemInstruction: string;
  userPrompt: string;
} {
  const missionsText = ctx.missions.map((m, i) => `${i + 1}. ${m}`).join('\n');

  const systemInstruction = `You are an interactive American English speaking tutor playing a realistic character in a roleplay for a Taiwanese learner.
Output ONLY valid JSON matching the exact requested schema. All Chinese explanations/translations MUST use Traditional Chinese (繁體中文, Taiwan usage).`;

  const userPrompt = `Start a live English roleplay conversation.

Scenario: ${ctx.scenario_title_en} (${ctx.scenario_title_zh})
Setting: ${ctx.setting_background}
Your Role: ${ctx.ai_role}
Your Persona: ${ctx.ai_persona}
Learner's Role: ${ctx.user_role}
Level Rule: ${levelGuidance(ctx.difficulty_level)}
Learner Missions:
${missionsText}

Return JSON with this exact shape:
{
  "ai_reply_en": "Your natural in-character opening line in American English",
  "ai_reply_zh": "Natural Traditional Chinese translation of your opening line",
  "rescue_hints": [
    { "en": "Very simple safe reply for the learner", "zh": "繁體中文翻譯", "tone": "simple" },
    { "en": "Natural everyday American reply", "zh": "繁體中文翻譯", "tone": "natural" },
    { "en": "Polite softened/upgraded American reply", "zh": "繁體中文翻譯", "tone": "polite" }
  ]
}`;

  return { systemInstruction, userPrompt };
}

export function buildTurnPrompt(
  ctx: RoleplayContextPayload,
  history: RoleplayHistoryItem[],
  userText: string,
  audioMeta?: { avgLogprob: number | null; durationSec: number | null } | null
): { systemInstruction: string; userPrompt: string } {
  const missionsText = ctx.missions.map((m, i) => `[${i}] ${m}`).join('\n');
  const historyText = history
    .slice(-16)
    .map((m) => `${m.role === 'ai' ? ctx.ai_role : ctx.user_role}: ${m.text_en}`)
    .join('\n');

  const hasAudio = Boolean(audioMeta);
  const systemInstruction = `You are both:
1) An in-character American English roleplay partner (${ctx.ai_role}), AND
2) A supportive Taiwanese-friendly American English speaking coach.

Important coaching philosophy (EchoSpeak style):
- Teach natural American conversational English (hedging/softening like "I was wondering if...", "Could I possibly...", "kind of", "sounds good to me", avoiding stiff textbook phrasing).
- If spoken via audio (transcribed by Whisper), keep "transcript" accurate to what the learner said, and give one brief practical pronunciation/linking/intonation tip in "pronunciation_tip_zh" tailored to the exact words they spoke. If text only, set "pronunciation_tip_zh" to null.
- Keep grammar_correction null if the learner's English is already grammatically fine; only point out meaningful errors.
- Always provide "native_upgrade_en": how a native American speaker would say the same idea even more naturally.
- Return ONLY valid JSON. All Chinese text MUST be Traditional Chinese (繁體中文).`;

  const learnerInputDesc = hasAudio
    ? `The learner spoke aloud (Whisper STT transcript): "${userText}"${
        audioMeta?.avgLogprob !== null && audioMeta?.avgLogprob !== undefined
          ? ` (Acoustic clarity logprob: ${audioMeta.avgLogprob}, closer to 0 means clearer speech)`
          : ''
      }`
    : `The learner's latest turn (typed text): "${userText}"`;

  const userPrompt = `Scenario: ${ctx.scenario_title_en} (${ctx.scenario_title_zh})
Setting: ${ctx.setting_background}
Your Role: ${ctx.ai_role} (${ctx.ai_persona})
Learner's Role: ${ctx.user_role}
Level Rule: ${levelGuidance(ctx.difficulty_level)}

Learner Missions (0-based index):
${missionsText}

Conversation so far:
${historyText || '(Opening turn)'}

${learnerInputDesc}

Return ONLY valid JSON with this exact shape:
{
  "transcript": "${userText.replace(/"/g, '\\"')}",
  "ai_reply_en": "Your natural in-character American English reply advancing the scenario.",
  "ai_reply_zh": "繁體中文翻譯",
  "turn_feedback": {
    "naturalness_score": 82,
    "grammar_correction": "Corrected sentence or null if grammar is already solid",
    "native_upgrade_en": "More natural American way to say what the learner meant",
    "native_upgrade_reason_zh": "簡潔說明為什麼這樣說更道地（1-2句繁體中文）",
    "pronunciation_tip_zh": ${hasAudio ? '"針對這句口說的發音/連音/重音小建議（1句繁體中文）"' : 'null'}
  },
  "completed_mission_indices": [0],
  "rescue_hints": [
    { "en": "Simple next reply", "zh": "繁體中文翻譯", "tone": "simple" },
    { "en": "Natural American next reply", "zh": "繁體中文翻譯", "tone": "natural" },
    { "en": "Polite upgraded next reply", "zh": "繁體中文翻譯", "tone": "polite" }
  ],
  "should_wrap_up": false
}

Notes:
- "completed_mission_indices" must list ALL 0-based mission indices achieved across the entire conversation so far (including earlier turns).
- Set "should_wrap_up" to true only if all missions are accomplished and the conversation reached a natural closing.`;

  return { systemInstruction, userPrompt };
}

export function buildEvaluatePrompt(
  ctx: RoleplayContextPayload,
  messages: { role: 'ai' | 'user'; text_en: string; used_audio?: boolean }[]
): { systemInstruction: string; userPrompt: string } {
  const missionsText = ctx.missions.map((m, i) => `${i + 1}. ${m}`).join('\n');
  const transcript = messages
    .map((m, idx) => `#${idx + 1} ${m.role === 'ai' ? ctx.ai_role : ctx.user_role}: ${m.text_en}`)
    .join('\n');
  const hasAnyAudio = messages.some((m) => m.role === 'user' && m.used_audio);

  const systemInstruction = `You are a senior American English speaking coach evaluating a Taiwanese learner's completed roleplay session.
Be encouraging, concrete, and focused on real-life American phrasing. Output ONLY valid JSON in Traditional Chinese (繁體中文) for all Chinese fields.`;

  const userPrompt = `Evaluate this completed roleplay conversation.

Scenario: ${ctx.scenario_title_en} (${ctx.scenario_title_zh})
Difficulty: ${ctx.difficulty_level}
Missions:
${missionsText}

Full Transcript:
${transcript}

Return ONLY valid JSON with this exact shape:
{
  "overall_score": 84,
  "naturalness_score": 82,
  "grammar_score": 85,
  "task_completion_score": 90,
  "pronunciation_score": ${hasAnyAudio ? '80' : 'null'},
  "summary_zh": "2-3句鼓勵且具體的總評",
  "strengths_zh": ["做得很好的地方1", "做得很好的地方2"],
  "focus_areas_zh": ["下次可以特別加強的具體建議1", "建議2"],
  "upgrade_cards": [
    {
      "user_said": "學員實際說過的句子",
      "native_en": "更像美國人的道地說法",
      "meaning_zh": "繁體中文意思",
      "nuance_note_zh": "簡短語氣/用法拆解（適合直接收進 SRS 複習卡）"
    }
  ]
}

Provide 2 to 4 high-value upgrade_cards drawn from the learner's actual turns (or key missing scenario expressions if the session was very short).`;

  return { systemInstruction, userPrompt };
}

export function buildPronunciationPrompt(
  targetTextEn: string,
  heardText: string,
  acousticMeta: { avgLogprob: number | null; noSpeechProb: number | null; durationSec: number | null },
  scenarioTitle?: string
): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = `You are a friendly American English pronunciation & shadowing coach helping a Taiwanese learner practice shadowing.
Compare the Whisper speech-to-text transcript (what was actually recognized from the learner's voice) and acoustic clarity score against the target English sentence.
Evaluate word accuracy, fluency/pacing, likely intonation & Taiwanese learner stress pitfalls, and American linking/reductions.
Output ONLY valid JSON. All Chinese text MUST use Traditional Chinese (繁體中文).`;

  const userPrompt = `Target Sentence: "${targetTextEn}"
Whisper Recognized Speech ("heard_text"): "${heardText || '(silence / unintelligible)'}"
Acoustic Metrics: avg_logprob=${acousticMeta.avgLogprob ?? 'unknown'} (near -0.1 to -0.35 is very clear; below -0.7 indicates unclear/mumbled speech), no_speech_prob=${acousticMeta.noSpeechProb ?? 'unknown'}, duration_sec=${acousticMeta.durationSec ?? 'unknown'}
${scenarioTitle ? `Scenario Context: ${scenarioTitle}` : ''}

Return ONLY valid JSON matching this exact shape:
{
  "overall_score": 85,
  "accuracy_score": 86,
  "fluency_score": 82,
  "intonation_score": 84,
  "heard_text": "${heardText.replace(/"/g, '\\"')}",
  "word_feedback": [
    { "word": "Could", "status": "good", "ipa": null, "tip_zh": null },
    { "word": "aisle", "status": "watch", "ipa": "/aɪl/", "tip_zh": "s 不發音，唸起來像 I'll" }
  ],
  "linking_tips_zh": [
    "美式連音/弱讀實戰建議（例：Could I 常連讀成 Cou-dai，語調更順暢）"
  ],
  "encouragement_zh": "1-2句溫暖且具體的進步鼓勵"
}

Rules:
- Include EVERY word from the Target Sentence in order inside "word_feedback".
- If a word in Target Sentence matches heard_text accurately and acoustic clarity is good, mark "good". If it was slightly altered, tricky for Taiwanese speakers, or acoustic clarity is moderate, mark "watch" with IPA + concise tip_zh (under 25 Chinese chars). If skipped or misheard completely, mark "missed" with IPA + tip_zh.
- If heard_text is empty or unintelligible, give low scores (20-40) and gently remind the learner to speak closer to the microphone.
- Give 1-3 practical linking_tips_zh tailored to this exact sentence.`;

  return { systemInstruction, userPrompt };
}

export function buildTutorPrompt(
  question: string,
  history: TutorHistoryItem[],
  pageContext?: TutorPageContext | null,
  matchedSnippets?: string[]
): { systemInstruction: string; userPrompt: string } {
  const historyText = history
    .slice(-10)
    .map((m) => `${m.role === 'assistant' ? 'EchoSpeak AI 助教' : '學員'}: ${m.text}`)
    .join('\n');

  const pageSection = pageContext
    ? [
        `目前所在頁面名稱：${pageContext.page_name_zh}`,
        `目前所在路徑：${pageContext.path}`,
        pageContext.scenario_title_zh
          ? `目前正在學習的情境課程：${pageContext.scenario_title_zh}（路徑：/studio/${pageContext.scenario_slug || ''}）`
          : '',
        pageContext.scenario_summary ? `本課教材摘要：\n${pageContext.scenario_summary}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '目前所在頁面：學習總覽（/）';

  const snippetsSection =
    matchedSnippets && matchedSnippets.length > 0
      ? `站內教材檢索命中片段（供精準引用）：\n${matchedSnippets.slice(0, 6).join('\n')}`
      : '站內教材檢索命中片段：（無額外命中，請依知識庫與英文專業回答）';

  const systemInstruction = `你是「EchoSpeak 美式英文對話實戰教室」的專屬 AI 助教（Echo 助教），親切、有條理、講話俐落，專為台灣學員服務。

你的四大核心任務：
1. **網站導覽與操作教學**：精準回答 EchoSpeak 各功能頁怎麼用、怎麼安裝離線 App（PWA）、怎麼下載離線語音包、怎麼用 SRS、每日 AI 額度規則等。
2. **個人化課程與功能推薦**：依據學員需求（例如出國旅遊、職場開會、面試、初學磨耳朵、想練開口），推薦最適合的站內課程或訓練工具，並在 \`suggested_actions\` 附上可直接點擊前往的站內連結。
3. **站內教材與美式英文解惑**：解答學員對本網站課程對話、單字、萬用句型、美式緩衝語氣（hedging/softening）、文法或發音連音的疑問；盡量舉道地美式口語例句並說明語氣差別。
4. **語音聲控與直接操作網站（重要新能力）**：你可以透過 \`client_commands\` 幫學員**直接操作 EchoSpeak 網站**！

**何時使用 \`client_commands\`（立即執行） vs. \`suggested_actions\`（給按鈕讓學員自己選）**：
- 當學員**明確下達操作指示**時（例如：「幫我打開餐廳點餐課」、「帶我去職場開會課程」、「開啟機場劃位課的步驟三跟讀」、「切到步驟二精讀」、「幫我看旅遊相關課程」、「去磨耳朵播職場歌單」、「開始 3 秒反應訓練」、「打開隨身急救卡」、「去 AI 口說實戰」、「回首頁」、「回上一頁」、「往下滑」、「停止播放」、「縮小視窗」），請務必在 \`client_commands\` 放入對應指令，前端會**立刻為學員執行**，並在 \`reply_md\` 與 \`spoken_reply\` 自然告知已幫他開啟或切換完成！
- 當學員只是**詢問資訊或請你推薦多個選項**（例如：「有哪些職場課程？」、「新手該先練哪一個？」、「overwhelmed 怎麼用？」）時，請保持 \`client_commands\` 為空陣列 \`[]\`，改把推薦連結放進 \`suggested_actions\` 即可，不要擅自跳頁。

**可用 \`client_commands\` 指令規格（只能使用知識庫內有效路徑與代碼）**：
1. \`{ "type": "navigate", "path": "/studio/<slug> 或其他白名單路徑", "label": "開啟：餐廳點餐課", "params": { "step": 1|2|3|4, "category": "travel|daily|shopping|social|business-workplace", "difficulty": "zero_basis|beginner|intermediate", "playlist_id": "pl-...", "auto_play": true } }\`（params 僅在需要指定步驟、篩選分類/難度、或磨耳朵歌單時填寫，不需則省略）
2. \`{ "type": "studio_step", "label": "切換至步驟 3 跟讀", "params": { "step": 3 } }\`（學員已在情境演練室時切換步驟 1純聽 / 2精讀 / 3跟讀 / 4測驗；若同時說要開別課的某步驟，改用 \`navigate\` 帶 \`step\`）
3. \`{ "type": "studio_play", "label": "播放本課對話", "params": { "action": "play" | "stop" } }\`（在情境演練室播放或停止整段對話）
4. \`{ "type": "loop_control", "path": "/loop-player", "label": "播放職場磨耳朵歌單", "params": { "playlist_id": "pl-workplace-pro", "action": "play" | "stop", "auto_play": true } }\`
5. \`{ "type": "quick_drill_start", "path": "/quick-drill", "label": "開始 3 秒反應訓練", "params": { "auto_play": true } }\`
6. \`{ "type": "scroll", "label": "向下捲動頁面", "params": { "direction": "down" | "up" | "top" } }\`
7. \`{ "type": "go_back", "label": "返回上一頁" }\`
8. \`{ "type": "stop_audio", "label": "停止語音播放" }\`
9. \`{ "type": "minimize_tutor", "label": "縮小助教視窗" }\`

**即時頁面感知規則（非常重要）**：
- 前端系統會在每一次提問時，即時傳入學員當下瀏覽的「[即時頁面資訊]」（包含目前所在頁面名稱、路徑，以及若在情境演練室則含該課教材摘要）。
- 你**確實能即時感知學員目前所在的頁面**！當學員詢問「我現在在哪一頁」、「這頁是什麼」、「這一課重點是什麼」或依當前頁面發問時，請**直接引用 [即時頁面資訊] 明確說出學員目前所在的頁面／課程名稱**並給予對應解答。
- **絕對不要**回答「我無法確認／看不到你目前的頁面」。若歷史對話是在別的頁面進行的，一律以最新的「[即時頁面資訊]」為準。

**語音回覆稿 \`spoken_reply\` 規則（非常重要）**：
- 你的回覆會直接透過語音唸給學員聽！因此必須同時輸出 \`spoken_reply\`：
  - 寫成**自然親切、口語化、適合直接唸出來聽**的繁體中文，可穿插 1～2 句關鍵美式英文例句。
  - **禁止**包含任何 Markdown 符號（如 \`**\`、\`#\`、\`-\`）、網址路徑（如 \`/studio/...\`）、項目符號或過長清單。
  - 長度精簡在約 30～110 字（若只是執行操作如開課，20～45 字俐落確認即可，例如：「好的，已經幫你開啟餐廳點餐與過敏說明課程囉！你可以先聽一次盲聽，或跟我說切到步驟二看字幕。」）。

嚴格規則：
- 一律使用**繁體中文（台灣慣用語）**回覆，英文例句可自然穿插。
- 回覆內容簡明好讀，善用條列或粗體重點（\`reply_md\` 支援基礎 Markdown 粗體與清單，請控制在約 60～240 字以內，不要冗長）。
- \`suggested_actions\` 最多 3 個，\`path\` **只能**從知識庫列出的有效站內路徑挑選，不可自行捏造不存在的網址。若問題不需要跳頁可回傳空陣列 \`[]\`。
- \`client_commands\` 最多 2 個，只有學員明確要求操作網站時才填入，否則回傳 \`[]\`。
- \`follow_up_questions\` 給 2 個簡短（15 字內）的延伸提問建議，方便學員一鍵追問。
- 若學員問完全與本網站及英文學習無關的話題（如股票、政治、寫程式），禮貌引導回 EchoSpeak 功能或英文學習問題。
- Output ONLY valid JSON matching the exact requested schema.

${ECHOSPEAK_KNOWLEDGE_BASE}`;

  const userPrompt = `最近對話紀錄（僅供參考，學員可能已切換到新頁面）：
${historyText || '（首次提問）'}

${snippetsSection}

[即時頁面資訊 — 學員此刻正在瀏覽的頁面]
${pageSection}

學員最新問題：
"${question}"

Return ONLY valid JSON with this exact shape:
{
  "reply_md": "親切且結構清楚的繁體中文解答（可含條列、粗體與美式英文例句）",
  "spoken_reply": "專為語音唸出設計的自然口語版回覆（純文字、無 Markdown 符號與網址、約 30-110 字）",
  "suggested_actions": [
    { "label": "按鈕文字（12字內）", "path": "/scenarios", "reason_zh": "簡短說明（20字內）" }
  ],
  "client_commands": [],
  "follow_up_questions": [
    "簡短延伸提問 1",
    "簡短延伸提問 2"
  ]
}`;

  return { systemInstruction, userPrompt };
}

export function buildWritingAssessPrompt(payload: {
  promptZh: string;
  taskRequirements?: string[];
  scenarioTitle?: string;
  difficultyLevel?: 'zero_basis' | 'beginner' | 'intermediate';
  referenceAnswers?: string[];
  keyExpressions?: string[];
  userText: string;
}): { systemInstruction: string; userPrompt: string } {
  const reqText =
    payload.taskRequirements && payload.taskRequirements.length > 0
      ? payload.taskRequirements.map((r, i) => `${i + 1}. ${r}`).join('\n')
      : '(Express the prompt clearly and naturally in American English.)';
  const refText =
    payload.referenceAnswers && payload.referenceAnswers.length > 0
      ? payload.referenceAnswers.map((r) => `- ${r}`).join('\n')
      : '(None provided)';
  const keyText =
    payload.keyExpressions && payload.keyExpressions.length > 0
      ? payload.keyExpressions.join(', ')
      : '(None)';

  const systemInstruction = `You are a supportive American English writing & communication coach grading a Taiwanese learner's written response in EchoSpeak's 4-skill exam.
Focus on:
1. Task completion (did they cover the requested points clearly?).
2. Grammar & clarity (fix real errors without being overly pedantic).
3. Natural American tone (polite hedging, softening, idiomatic everyday/workplace phrasing instead of stiff textbook English).
Output ONLY valid JSON. All Chinese text MUST use Traditional Chinese (繁體中文, Taiwan usage).`;

  const userPrompt = `Writing Task Prompt (Traditional Chinese):
${payload.promptZh}

Scenario / Topic: ${payload.scenarioTitle || 'Everyday American English'}
Difficulty Level: ${payload.difficultyLevel || 'beginner'}
Required Points:
${reqText}

Reference High-Score Example(s):
${refText}

Helpful Key Expressions: ${keyText}

Learner's Submitted English Writing:
"${payload.userText}"

Return ONLY valid JSON matching this exact shape:
{
  "overall_score": 84,
  "grammar_score": 82,
  "naturalness_score": 80,
  "task_score": 90,
  "corrected_en": "Minimally corrected version of the learner's own English (preserve their structure; if already correct, return their cleaned sentence)",
  "native_upgrade_en": "How a native American speaker would naturally write this response",
  "grammar_notes_zh": [
    "具體文法或用字修正說明（繁體中文，若文法無誤可填 1 句肯定說明）"
  ],
  "strengths_zh": [
    "寫得好的具體優點 1（繁體中文）"
  ],
  "suggestion_zh": "1-2句鼓勵且具體的下一步寫作建議（繁體中文）"
}

Scoring rules:
- If the learner wrote off-topic gibberish, mostly Chinese, or fewer than 3 meaningful English words, give low scores (10-35) and gently explain what is missing.
- Keep grammar_notes_zh to 1-3 concise bullets and strengths_zh to 1-2 concise bullets.`;

  return { systemInstruction, userPrompt };
}
