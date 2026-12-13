import type { TutorActionLink, TutorCommand, TutorCommandParams, TutorCommandType } from './types';

export const VALID_TUTOR_ROUTES = new Set<string>([
  '/',
  '/ai-roleplay',
  '/scenarios',
  '/loop-player',
  '/quick-drill',
  '/patterns',
  '/survival',
  '/challenges',
  '/exams',
  '/srs',
  '/admin',
  '/studio/airport-check-in-customs',
  '/studio/restaurant-ordering-allergy',
  '/studio/hotel-check-in-amenities',
  '/studio/taxi-meter-and-directions',
  '/studio/morning-routine-washing',
  '/studio/kitchen-meals-chores',
  '/studio/doctor-headache-pharmacy',
  '/studio/shopping-trying-checkout',
  '/studio/supermarket-self-checkout',
  '/studio/electronics-warranty-repair',
  '/studio/cosmetics-skincare-testers',
  '/studio/bargaining-returns-refunds',
  '/studio/park-small-talk-friends',
  '/studio/coffee-movies-weekend-plans',
  '/studio/business-phone-transfer',
  '/studio/business-meeting-opinions',
  '/studio/project-progress-deadlines',
  '/studio/scheduling-rescheduling-followup',
  '/studio/job-interview-self-intro',
  '/studio/car-rental-pickup-insurance',
  '/studio/sightseeing-tickets-audio-guide',
  '/studio/currency-exchange-tax-refund',
  '/studio/urgent-care-clinic-insurance',
]);

export const VALID_CATEGORY_SLUGS = new Set<string>([
  'all',
  'travel',
  'daily',
  'shopping',
  'social',
  'business-workplace',
]);

export const VALID_DIFFICULTIES = new Set<'zero_basis' | 'beginner' | 'intermediate'>([
  'zero_basis',
  'beginner',
  'intermediate',
]);

export const VALID_PLAYLIST_IDS = new Set<string>([
  'pl-3s-qa',
  'pl-travel-survival',
  'pl-american-smalltalk',
  'pl-travel-hotel-taxi',
  'pl-daily-health-weekend',
  'pl-workplace-pro',
  'pl-travel-advanced',
  'pl-shopping-master',
]);

const VALID_COMMAND_TYPES = new Set<TutorCommandType>([
  'navigate',
  'studio_step',
  'studio_play',
  'loop_control',
  'quick_drill_start',
  'scroll',
  'go_back',
  'stop_audio',
  'minimize_tutor',
]);

export const ECHOSPEAK_KNOWLEDGE_BASE = `
# EchoSpeak 美式英文對話實戰教室 — 網站知識庫

## 平台定位與核心數據
- 品牌名稱：EchoSpeak（英文對話練習教學網站）
- 學習理念：專為台灣學習者打造，強調「聽力磨耳朵 + 3 秒直覺反應 + 四步驟實戰情境 + 美式緩衝禮貌語氣 + AI 實境開口」。
- 全站收錄：5 大主題領域、23 課實戰情境、939 筆結構化教材（源自 NotebookLM「英文對話練習」20 份教材）、1,316 支 Edge TTS 真人感 MP3（常速／慢速／中文）、108 組 3 秒反應快問快答、45 組萬用詞槽句型、57 句教科書 vs. 美式道地升級表達、19 句隨身急救卡（38 支常慢速離線音檔）、8 份系統磨耳朵播放清單、23 組 AI 角色扮演情境（另支援完全自訂情境）、聽說讀寫測驗中心（14 篇實境閱讀與 14 組寫作任務）、7 天旅遊衝刺營與 14 枚成就徽章。

## 全站功能頁與正確路徑（僅可推薦以下有效路徑）
1. \`/\` 學習總覽（Dashboard）：查看連續學習天數、今日學習分鐘、SRS 待複習卡數、個人化學習目標切換（出國旅遊 / 跟團血拼 / 日常生活 / 社交閒聊 / 職場商務）與個人推薦課程；下方也有「離線語音包管理中心」。
2. \`/ai-roleplay\` AI 口說實戰：23 組實戰預設情境（涵蓋旅遊自保與進階自救、逛街購物與海外消費、日常、社交、職場商務）＋自訂情境產生器。支援「錄音語音直傳（Groq Whisper）」與「文字輸入」雙軌對話，每輪提供美式自然度評分、文法修正、道地升級說法、發音連音提示與 3 種救場提示（簡單／自然／禮貌），結束後產出總評報告並可一鍵收藏升級句到 SRS 複習庫。
3. \`/scenarios\` 情境課程館：依 5 大領域（旅遊出行與自保、居家起居與生活作息、逛街購物實戰、社交閒聊與電話溝通、職場商務實戰）與難度篩選 23 課情境，亦可針對單課下載離線 MP3。
4. \`/studio/:slug\` 四步驟情境演練室（點選任一課程進入）：
   - Step 1 純聽盲聽：不看字幕先抓關鍵字，支援常速／慢速切換。
   - Step 2 雙語精讀：逐句中英對照、點亮高頻單字（含音標與一鍵加入 SRS）、閱讀美國文化與禮儀筆記、學習萬用詞槽句型。
   - Step 3 角色扮演跟讀＋AI 發音評測：選擇扮演 A 或 B 角色跟讀，可錄音呼叫 AI 發音連音教練取得準確度、流暢度、語調評分與逐字檢討。
   - Step 4 反向翻譯測驗：看中文反推道地英文，檢驗是否真正內化。
5. \`/loop-player\` 磨耳朵播放器：專為通勤／做家事設計的「常速英文 ➜ 慢速英文 ➜ 中文解釋」循環播放神器，內建 8 份系統歌單（旅遊出行、旅遊進階自救、海外購物與消費自保、居家生活、美式閒聊、職場商務與 3 秒快問快答），亦支援自建個人循環清單。
6. \`/quick-drill\` 3 秒反應訓練：收錄 108 組高頻情境快問快答（含超市自助結帳、3C 保固維修、美妝藥妝、議價退貨、租車自駕、觀光購票、換匯退稅、海外就醫與職場會議），播放英文提問後倒數 3 秒逼出直覺回答，可依標籤篩選並自評「秒答／猶豫／卡關」，卡關題會自動收進 SRS 複習庫。
7. \`/patterns\` 句型與美式升級：收錄 45 組可替換詞槽的萬用句型（例：Could I possibly... / I was wondering if... / Is there any wiggle room...）與 57 組「教科書硬梆梆英文 vs. 道地美式緩衝說法」對照，全部附常速／慢速語音並可加入 SRS。
8. \`/survival\` 隨身急救卡：19 句出國旅遊／過海關／飲食過敏／租車自保／刷卡退稅／診所理賠／超市自助結帳／3C 保固換新／敏弱肌試用／原卡退刷／緊急求助保命句（共 38 支常速與慢速語音），PWA 會自動預快取全部語音，飛航模式也能秒開播放。
9. \`/challenges\` 7 天衝刺＆成就：7 天出國旅遊開口衝刺營（每日排好必練任務）與 14 枚成就徽章追蹤。
10. \`/exams\` 聽說讀寫測驗中心：支援「四合一綜合模擬考」與「聽力／口說／閱讀／寫作」四大分項獨立測驗，可依五大主題與三種難度動態組卷。聽力直連全站 23 課真實語音 MP3，口說與寫作支援混合評分（登入 Google 啟用 Whisper 語音＋Llama 3.3 AI 精批；訪客或離線自動降級本機即時評分），並提供四維弱點診斷、歷史成績追蹤與一鍵錯題收藏進 SRS。
11. \`/srs\` SRS 複習庫：採用 SM-2 間隔重複演算法管理收藏的單字、句型、美式升級卡與 3 秒卡關題，可播放語音、寫個人筆記並依記憶程度（忘記／困難／良好／輕鬆）排程下次複習。
12. \`/admin\` 內容後台 CMS：管理員專用教材檢視與 JSON 批次匯入工具（一般學員為唯讀狀態）。

## 23 課情境課程完整清單（路徑皆為 /studio/<slug>）
【旅遊出行與自保】
- \`/studio/airport-check-in-customs\` 機場劃位、託運與入境查驗（beginner）
- \`/studio/restaurant-ordering-allergy\` 餐廳點餐、堅果過敏說明與結帳小費（beginner）
- \`/studio/hotel-check-in-amenities\` 飯店入住 Check-in、押金說明與房務需求（beginner）
- \`/studio/taxi-meter-and-directions\` 計程車跳錶溝通、小費禮儀與街頭問路（beginner）
- \`/studio/car-rental-pickup-insurance\` 機場租車取車、保險加購與車況檢查（beginner）
- \`/studio/sightseeing-tickets-audio-guide\` 景點購票、快速通關與語音導覽租借（beginner）
- \`/studio/currency-exchange-tax-refund\` 外幣兌換、匯率手續費與機場退稅（beginner）
- \`/studio/urgent-care-clinic-insurance\` 海外診所掛號、症狀詳述與保險理賠單據（intermediate）
【居家起居與生活作息】
- \`/studio/morning-routine-washing\` 早晨起床、鋪床與衛浴盥洗（zero_basis）
- \`/studio/kitchen-meals-chores\` 廚房早餐、洗碗與倒垃圾家務（zero_basis）
- \`/studio/doctor-headache-pharmacy\` 身體不適、頭痛找藥與藥局症狀溝通（zero_basis）
【逛街購物實戰】
- \`/studio/shopping-trying-checkout\` 服飾選購、試穿尺寸與退換貨結帳（beginner）
- \`/studio/supermarket-self-checkout\` 超市採買、折價券與自助結帳求助（beginner）
- \`/studio/electronics-warranty-repair\` 3C 家電瑕疵、原廠保固與換貨維修（intermediate）
- \`/studio/cosmetics-skincare-testers\` 美妝藥妝專櫃試色、敏弱肌與促銷（beginner）
- \`/studio/bargaining-returns-refunds\` 禮貌議價空間、退貨期限與全額退刷（intermediate）
【社交閒聊與電話溝通】
- \`/studio/park-small-talk-friends\` 公園慢跑偶遇老友與相約喝咖啡（intermediate）
- \`/studio/coffee-movies-weekend-plans\` 咖啡廳點餐、聊電影與下班週末邀約（intermediate）
- \`/studio/business-phone-transfer\` 職場商務電話轉接、保留與留言（intermediate）
【職場商務實戰】
- \`/studio/business-meeting-opinions\` 開會發表意見、禮貌打斷與委婉反對（intermediate）
- \`/studio/project-progress-deadlines\` 專案進度追蹤、截止日提前與分工協調（intermediate）
- \`/studio/scheduling-rescheduling-followup\` 約會議時間、行程撞期改期與 Email 確認（beginner）
- \`/studio/job-interview-self-intro\` 英文面試自我介紹、職涯轉折與個人優勢（intermediate）

## 情境課程館篩選代碼（供 /scenarios 篩選）
- 領域 \`category\`：\`travel\`（旅遊出行）、\`daily\`（居家生活）、\`shopping\`（逛街購物）、\`social\`（社交閒聊）、\`business-workplace\`（職場商務）
- 難度 \`difficulty\`：\`zero_basis\`（零基礎）、\`beginner\`（初級實戰）、\`intermediate\`（道地進階）

## 磨耳朵系統歌單代碼（供 /loop-player 切歌單）
- \`pl-travel-survival\`：出國旅遊：機場過海關與餐廳點餐實戰
- \`pl-travel-hotel-taxi\`：飯店 Check-in、計程車與問路精選
- \`pl-travel-advanced\`：旅遊進階自救：租車、購票、換匯與海外就醫磨耳朵
- \`pl-shopping-master\`：海外購物與消費自保：超市、3C保固、美妝與退貨磨耳朵
- \`pl-workplace-pro\`：職場商務實戰：開會、專案、改期與面試磨耳朵
- \`pl-american-smalltalk\`：美國人公園閒聊與職場電話沉浸聽
- \`pl-daily-health-weekend\`：咖啡點餐、看電影與下班放鬆磨耳朵
- \`pl-3s-qa\`：睡前 12 組美式高頻 3 秒 Q&A 磨耳朵

## 常見使用與帳號／離線問題 FAQ
- 訪客模式 vs. Google 登入：未登入即可免費使用所有靜態教材、語音播放與本機學習紀錄；登入 Google 帳號後可開啟 Firestore 跨裝置雲端同步，並解鎖「AI 口說實戰」、「Step 3 AI 發音評測」與「AI 網站助教」。
- AI 每日額度：AI 助教、AI 口說實戰與 Step 3 發音評測共用每日免費額度（一般學員 30 次/日、管理員 300 次/日），於每日 UTC 00:00（台灣時間早上 08:00）自動重置。
- 離線使用與 PWA 安裝：EchoSpeak 支援 PWA「加入主畫面」（iPhone Safari 點下方分享➜加入主畫面；Android / 桌面 Chrome 點側邊欄或網址列安裝）。到「學習總覽」的離線語音包面板可一鍵下載 6 大主題語音包（含隨身急救卡、出國旅遊進階自救包、職場商務實戰包等），離線時文字教材、急救卡與已下載 MP3 皆可正常使用；AI 相關功能因需呼叫雲端模型，離線時會暫停。
`.trim();

export function sanitizeTutorActions(raw: unknown): TutorActionLink[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const valid: TutorActionLink[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label.trim() : '';
    const rawPath = typeof obj.path === 'string' ? obj.path.trim() : '';
    const path = rawPath.startsWith('/') ? rawPath.replace(/\/+$/, '') || '/' : '';
    if (!label || !path || !VALID_TUTOR_ROUTES.has(path) || seen.has(path)) continue;
    seen.add(path);
    valid.push({
      label: label.slice(0, 32),
      path,
      reason_zh:
        typeof obj.reason_zh === 'string' && obj.reason_zh.trim()
          ? obj.reason_zh.trim().slice(0, 60)
          : null,
    });
    if (valid.length >= 3) break;
  }

  return valid;
}

export function sanitizeTutorCommands(raw: unknown): TutorCommand[] {
  if (!Array.isArray(raw)) return [];
  const valid: TutorCommand[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const type = typeof obj.type === 'string' ? (obj.type.trim() as TutorCommandType) : null;
    if (!type || !VALID_COMMAND_TYPES.has(type)) continue;

    const rawLabel = typeof obj.label === 'string' ? obj.label.trim() : '';
    const rawPath = typeof obj.path === 'string' ? obj.path.trim() : '';
    const cleanPath = rawPath.startsWith('/') ? rawPath.replace(/\/+$/, '') || '/' : '';
    const rawParams =
      obj.params && typeof obj.params === 'object'
        ? (obj.params as Record<string, unknown>)
        : null;

    const params: TutorCommandParams = {};
    if (rawParams) {
      const stepNum = Number(rawParams.step);
      if (stepNum === 1 || stepNum === 2 || stepNum === 3 || stepNum === 4) {
        params.step = stepNum;
      }
      if (typeof rawParams.category === 'string' && VALID_CATEGORY_SLUGS.has(rawParams.category.trim())) {
        params.category = rawParams.category.trim();
      }
      if (
        typeof rawParams.difficulty === 'string' &&
        VALID_DIFFICULTIES.has(rawParams.difficulty.trim() as 'zero_basis' | 'beginner' | 'intermediate')
      ) {
        params.difficulty = rawParams.difficulty.trim() as 'zero_basis' | 'beginner' | 'intermediate';
      }
      if (typeof rawParams.playlist_id === 'string' && VALID_PLAYLIST_IDS.has(rawParams.playlist_id.trim())) {
        params.playlist_id = rawParams.playlist_id.trim();
      }
      if (typeof rawParams.auto_play === 'boolean') {
        params.auto_play = rawParams.auto_play;
      }
      if (rawParams.action === 'play' || rawParams.action === 'stop') {
        params.action = rawParams.action;
      }
      if (rawParams.direction === 'up' || rawParams.direction === 'down' || rawParams.direction === 'top') {
        params.direction = rawParams.direction;
      }
    }

    const hasParams = Object.keys(params).length > 0;

    if (type === 'navigate') {
      if (!cleanPath || !VALID_TUTOR_ROUTES.has(cleanPath)) continue;
      valid.push({
        type,
        path: cleanPath,
        label: (rawLabel || `前往 ${cleanPath}`).slice(0, 32),
        params: hasParams ? params : null,
      });
    } else if (type === 'studio_step') {
      if (!params.step) continue;
      valid.push({
        type,
        path: cleanPath && VALID_TUTOR_ROUTES.has(cleanPath) ? cleanPath : null,
        label: (rawLabel || `切換至步驟 ${params.step}`).slice(0, 32),
        params,
      });
    } else if (type === 'studio_play') {
      const action = params.action || 'play';
      valid.push({
        type,
        path: cleanPath && VALID_TUTOR_ROUTES.has(cleanPath) ? cleanPath : null,
        label: (rawLabel || (action === 'stop' ? '停止本課播放' : '播放本課對話')).slice(0, 32),
        params: { ...params, action },
      });
    } else if (type === 'loop_control') {
      valid.push({
        type,
        path: '/loop-player',
        label: (rawLabel || '操作磨耳朵播放器').slice(0, 32),
        params: hasParams ? params : { action: 'play' },
      });
    } else if (type === 'quick_drill_start') {
      valid.push({
        type,
        path: '/quick-drill',
        label: (rawLabel || '開始 3 秒反應訓練').slice(0, 32),
        params: { auto_play: true },
      });
    } else if (type === 'scroll') {
      const direction = params.direction || 'down';
      valid.push({
        type,
        path: null,
        label: (
          rawLabel ||
          (direction === 'top' ? '回到頁面頂部' : direction === 'up' ? '向上捲動頁面' : '向下捲動頁面')
        ).slice(0, 32),
        params: { direction },
      });
    } else if (type === 'go_back') {
      valid.push({
        type,
        path: null,
        label: (rawLabel || '返回上一頁').slice(0, 32),
        params: null,
      });
    } else if (type === 'stop_audio') {
      valid.push({
        type,
        path: null,
        label: (rawLabel || '停止語音播放').slice(0, 32),
        params: null,
      });
    } else if (type === 'minimize_tutor') {
      valid.push({
        type,
        path: null,
        label: (rawLabel || '縮小助教視窗').slice(0, 32),
        params: null,
      });
    }

    if (valid.length >= 2) break;
  }

  return valid;
}

export function stripMarkdownForSpeech(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\/(?:studio|scenarios|loop-player|quick-drill|patterns|survival|challenges|exams|srs|ai-roleplay|admin)[a-z0-9/-]*/gi, '')
    .replace(/^[\s\-*•]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}
