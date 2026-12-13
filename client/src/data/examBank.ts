import type { DifficultyLevel, ExamTopicFilter } from '../../../shared/types';

export type ReadingFormat = 'email' | 'notice' | 'chat' | 'receipt' | 'sign' | 'card';

export interface CuratedReadingPassage {
  id: string;
  topic: Exclude<ExamTopicFilter, 'all'>;
  difficulty: DifficultyLevel;
  format: ReadingFormat;
  format_label_zh: string;
  title_zh: string;
  title_en: string;
  passage_en: string;
  vocab_notes: { term: string; meaning_zh: string }[];
  questions: {
    id: string;
    question_zh: string;
    options: string[];
    correct_index: number;
    explanation_zh: string;
  }[];
}

export interface CuratedWritingTask {
  id: string;
  topic: Exclude<ExamTopicFilter, 'all'>;
  difficulty: DifficultyLevel;
  scenario_title_zh: string;
  format_label_zh: string;
  prompt_zh: string;
  context_en?: string;
  task_requirements: string[];
  key_expressions: string[];
  reference_answers: string[];
  min_words: number;
  explanation_zh: string;
}

export const CURATED_READING_PASSAGES: CuratedReadingPassage[] = [
  {
    id: 'rd-travel-boarding',
    topic: 'travel',
    difficulty: 'beginner',
    format: 'notice',
    format_label_zh: '機場登機公告',
    title_zh: '登機門異動與隨身行李通知',
    title_en: 'Gate Change & Carry-on Reminder',
    passage_en: `ATTENTION PASSENGERS ON FLIGHT BA156 TO LONDON:
Your departure gate has been changed from Gate B12 to Gate C08. Boarding will now begin at 10:45 AM, and the gate closes strictly 15 minutes before departure at 11:15 AM.
Because today's flight is completely full, passengers in Groups 4 and 5 may check their roller carry-on bags at the gate free of charge. Please have your boarding pass and passport ready.`,
    vocab_notes: [
      { term: 'departure gate', meaning_zh: '登機門' },
      { term: 'free of charge', meaning_zh: '免費' },
      { term: 'roller carry-on bag', meaning_zh: '登機滾輪行李箱' },
    ],
    questions: [
      {
        id: 'rd-travel-boarding-q1',
        question_zh: '搭乘 BA156 班機的旅客，現在應該前往哪個登機門？最晚幾點前必須登機？',
        options: [
          '前往 Gate C08，最晚 11:15 AM 關閉登機門',
          '前往 Gate B12，最晚 10:45 AM 關閉登機門',
          '前往 Gate C08，最晚 10:45 AM 關閉登機門',
          '前往 Gate B12，最晚 11:30 AM 關閉登機門',
        ],
        correct_index: 0,
        explanation_zh:
          '公告明確指出 changed from Gate B12 to Gate C08，且 gate closes strictly 15 minutes before departure at 11:15 AM。',
      },
      {
        id: 'rd-travel-boarding-q2',
        question_zh: '關於第 4、5 組登機旅客的登機箱，公告提供了什麼資訊？',
        options: [
          '必須補繳超重行李費才能登機',
          '可以在登機門免費託運隨身滾輪行李箱',
          '禁止攜帶任何隨身背包上機',
          '需要回到報到櫃檯重新辦理託運',
        ],
        correct_index: 1,
        explanation_zh:
          '文中提到 passengers in Groups 4 and 5 may check their roller carry-on bags at the gate free of charge（可在登機門免費託運）。',
      },
    ],
  },
  {
    id: 'rd-travel-car-rental',
    topic: 'travel',
    difficulty: 'beginner',
    format: 'notice',
    format_label_zh: '租車合約須知',
    title_zh: '機場租車取車與油量規定',
    title_en: 'Car Rental Pickup & Fuel Policy',
    passage_en: `PACIFIC RENT-A-CAR — QUICK CHECKOUT SUMMARY
• Vehicle Class: Compact Sedan (Reserved Rate: $54/day)
• Fuel Policy: Full-to-Full. Please return the vehicle with a full tank of gas to avoid a $9.50/gallon refueling fee.
• Vehicle Inspection: Before leaving the garage, please walk around the car and have our attendant sign off on any existing scratches or dents on the yellow slip.
• Late Return: A 29-minute grace period is included. Returns after 30 minutes incur an hourly charge.`,
    vocab_notes: [
      { term: 'Full-to-Full', meaning_zh: '滿油取車、滿油還車' },
      { term: 'sign off on', meaning_zh: '簽名確認' },
      { term: 'grace period', meaning_zh: '寬限時間' },
    ],
    questions: [
      {
        id: 'rd-travel-car-rental-q1',
        question_zh: '如果還車時沒有加滿油，會發生什麼事？',
        options: [
          '租車公司會免費補滿一次油箱',
          '會被收取每加侖 9.50 美元的代加油費',
          '租車押金會全部沒收',
          '只需多付 54 美元的半天租金',
        ],
        correct_index: 1,
        explanation_zh:
          'Fuel Policy 寫明 return the vehicle with a full tank of gas to avoid a $9.50/gallon refueling fee。',
      },
      {
        id: 'rd-travel-car-rental-q2',
        question_zh: '把車開出停車場之前，合約提醒租客務必做哪件事？',
        options: [
          '先去附近加油站把油箱加滿',
          '購買最貴的升級車型保險',
          '繞車檢查，請工作人員在黃單上簽認原有刮痕或凹痕',
          '提前 30 分鐘通知還車時間',
        ],
        correct_index: 2,
        explanation_zh:
          'Vehicle Inspection 提醒 walk around the car and have our attendant sign off on any existing scratches or dents on the yellow slip。',
      },
    ],
  },
  {
    id: 'rd-travel-clinic',
    topic: 'travel',
    difficulty: 'intermediate',
    format: 'card',
    format_label_zh: '海外診所掛號說明',
    title_zh: '北美 Urgent Care 急診診所自費與理賠須知',
    title_en: 'Walk-in Urgent Care — International Visitors',
    passage_en: `Welcome to Bayview Urgent Care. No appointment is necessary.
For international travelers without U.S. health insurance, the standard self-pay office visit fee is $165, payable at check-in. Additional lab tests or prescriptions are billed separately.
Please inform the nurse immediately if you have any drug allergies. Before leaving, ask the front desk for an itemized receipt and an attending physician's summary so you can file a travel insurance claim back home.`,
    vocab_notes: [
      { term: 'self-pay', meaning_zh: '自費看診' },
      { term: 'itemized receipt', meaning_zh: '逐項明細收據' },
      { term: 'file a claim', meaning_zh: '申請保險理賠' },
    ],
    questions: [
      {
        id: 'rd-travel-clinic-q1',
        question_zh: '沒有美國當地健保的外國旅客在此診所看診時，165 美元包含哪些費用？',
        options: [
          '僅為基本掛號看診費，檢驗與處方藥另計',
          '包含所有抽血檢驗、X 光與處方藥物',
          '由台灣旅遊險公司直接線上代付',
          '必須先預約才享有 165 美元優惠價',
        ],
        correct_index: 0,
        explanation_zh:
          '文中寫著 standard self-pay office visit fee is $165... Additional lab tests or prescriptions are billed separately。',
      },
      {
        id: 'rd-travel-clinic-q2',
        question_zh: '為了回國順利申請旅平險理賠，離開診所前應向櫃檯索取什麼？',
        options: [
          '美國當地健保申請表',
          '逐項明細收據與主治醫師診斷摘要',
          '藥局處方箋折價券',
          '下次回診的免費預約卡',
        ],
        correct_index: 1,
        explanation_zh:
          '最後一句說明 ask the front desk for an itemized receipt and an attending physician\'s summary。',
      },
    ],
  },
  {
    id: 'rd-travel-hotel',
    topic: 'travel',
    difficulty: 'zero_basis',
    format: 'card',
    format_label_zh: '飯店房卡歡迎卡',
    title_zh: '飯店早餐、Wi-Fi 與退房時間指南',
    title_en: 'Welcome to Harbor View Hotel',
    passage_en: `Room: 804   |   Wi-Fi Network: HarborGuest (Password: view2026)
• Complimentary Breakfast: Served daily from 6:30 AM to 10:00 AM on the 2nd floor.
• Check-out Time: 11:00 AM. Need a little extra time? Just dial "0" by 9:00 AM to request a complimentary late check-out until 12:30 PM (subject to availability).
• Security Deposit: The $100 hold on your credit card will be released 3–5 business days after check-out.`,
    vocab_notes: [
      { term: 'complimentary', meaning_zh: '免費附贈的' },
      { term: 'subject to availability', meaning_zh: '視當日房況而定' },
      { term: 'security deposit hold', meaning_zh: '信用卡押金預授權' },
    ],
    questions: [
      {
        id: 'rd-travel-hotel-q1',
        question_zh: '如果想免費延後到中午 12:30 退房，房客應該怎麼做？',
        options: [
          '直接待到 12:30 再去櫃檯退房即可',
          '在早上 9:00 前撥打「0」向櫃檯提出申請',
          '加付 100 美元押金即可保證延後退房',
          '在二樓餐廳吃早餐時告訴服務生',
        ],
        correct_index: 1,
        explanation_zh:
          '文中提到 dial "0" by 9:00 AM to request a complimentary late check-out until 12:30 PM。',
      },
      {
        id: 'rd-travel-hotel-q2',
        question_zh: '關於入住時刷的 100 美元信用卡押金（hold），何時會解除？',
        options: [
          '退房當下立刻入帳現金退還',
          '退房後 3 到 5 個工作天自動解除預授權',
          '會用來折抵二樓每日早餐費用',
          '必須寫信向銀行申訴才會退還',
        ],
        correct_index: 1,
        explanation_zh:
          '最後一點說明 The $100 hold on your credit card will be released 3–5 business days after check-out。',
      },
    ],
  },
  {
    id: 'rd-daily-pharmacy',
    topic: 'daily',
    difficulty: 'zero_basis',
    format: 'sign',
    format_label_zh: '藥局成藥標籤',
    title_zh: '止痛退燒藥服用劑量與警語',
    title_en: 'ClearRelief Pain & Fever Tablets — Directions',
    passage_en: `DIRECTIONS (Adults & children 12 years and over):
• Take 2 tablets with a full glass of water every 6 hours while symptoms last.
• Take with food or milk if stomach upset occurs.
• Do NOT take more than 6 tablets in 24 hours.
• Warning: May cause drowsiness. Avoid driving or operating heavy machinery after taking this medication.`,
    vocab_notes: [
      { term: 'stomach upset', meaning_zh: '胃部不適' },
      { term: 'drowsiness', meaning_zh: '嗜睡、想睡覺' },
      { term: 'operate heavy machinery', meaning_zh: '操作重型機械' },
    ],
    questions: [
      {
        id: 'rd-daily-pharmacy-q1',
        question_zh: '成人服用這款藥物時，24 小時內最多可以吃幾顆？',
        options: ['最多 2 顆', '最多 4 顆', '最多 6 顆', '最多 8 顆'],
        correct_index: 2,
        explanation_zh: '標籤明文規定 Do NOT take more than 6 tablets in 24 hours。',
      },
      {
        id: 'rd-daily-pharmacy-q2',
        question_zh: '服藥後為什麼標籤建議避免開車？',
        options: [
          '因為需要每 6 小時配一大杯水',
          '因為此藥可能會引起嗜睡（drowsiness）',
          '因為空腹吃會造成頭痛加劇',
          '因為只適合 12 歲以下兒童服用',
        ],
        correct_index: 1,
        explanation_zh: 'Warning 指出 May cause drowsiness. Avoid driving...（可能造成嗜睡，避免駕車）。',
      },
    ],
  },
  {
    id: 'rd-daily-chores',
    topic: 'daily',
    difficulty: 'zero_basis',
    format: 'chat',
    format_label_zh: '室友便利貼訊息',
    title_zh: '室友早晨廚房與垃圾日提醒',
    title_en: 'Morning Note on the Fridge',
    passage_en: `Hey Alex!
I made a fresh pot of coffee before heading to work—help yourself!
I ran the dishwasher last night, so all the plates inside are clean and ready to put away. Also, quick reminder: today is Tuesday, which means recycling and trash pickup is tonight. Could you take the bins out to the curb before 8 PM? Thanks a ton!
— Maya`,
    vocab_notes: [
      { term: 'help yourself', meaning_zh: '別客氣、自己拿' },
      { term: 'put away', meaning_zh: '收好歸位' },
      { term: 'take the bins out to the curb', meaning_zh: '把垃圾桶推到路邊' },
    ],
    questions: [
      {
        id: 'rd-daily-chores-q1',
        question_zh: '洗碗機裡目前的餐盤是什麼狀態？',
        options: [
          '都還是髒的，需要開洗碗機清洗',
          '昨晚已經洗乾淨了，可以直接收進櫃子',
          'Maya 早上已經全部收進櫥櫃裡了',
          '洗碗機壞了，需要手洗盤子',
        ],
        correct_index: 1,
        explanation_zh:
          'Maya 寫道 I ran the dishwasher last night, so all the plates inside are clean and ready to put away。',
      },
      {
        id: 'rd-daily-chores-q2',
        question_zh: 'Maya 請 Alex 晚上 8 點前幫忙做什麼家務？',
        options: [
          '再煮一壺新鮮咖啡',
          '把回收桶與垃圾桶推到路邊等收運',
          '去超市買牛奶與早餐',
          '清洗昨晚用過的咖啡壺',
        ],
        correct_index: 1,
        explanation_zh:
          '訊息最後問 Could you take the bins out to the curb before 8 PM?（晚上 8 點前把垃圾桶推到路邊）。',
      },
    ],
  },
  {
    id: 'rd-shopping-receipt',
    topic: 'shopping',
    difficulty: 'beginner',
    format: 'receipt',
    format_label_zh: '服飾店退換貨收據',
    title_zh: '百貨服飾退換貨與特價商品政策',
    title_en: 'METRO STYLE — Return & Exchange Policy',
    passage_en: `THANK YOU FOR SHOPPING WITH US!
• Regular-priced items may be returned for a full refund or exchanged within 30 days of purchase, provided the original receipt and price tags are attached and items are unworn.
• Sale items marked "Final Sale" are eligible for store credit or size exchange within 14 days only—no cash or credit card refunds.
• Tax-Free Shopping: International visitors spending over $150 may present this receipt and passport at the Customer Service Desk (Floor 3) on the same day.`,
    vocab_notes: [
      { term: 'unworn', meaning_zh: '未穿過的' },
      { term: 'store credit', meaning_zh: '店內購物金（折抵下次消費）' },
      { term: 'eligible for', meaning_zh: '符合……資格' },
    ],
    questions: [
      {
        id: 'rd-shopping-receipt-q1',
        question_zh: '如果買了一件標示「Final Sale」的特價衣服但尺寸不合，可以怎麼處理？',
        options: [
          '30 天內可全額退刷信用卡',
          '14 天內可換尺寸或換成店內購物金，但無法退現或退刷',
          '完全不能退貨也不能換尺寸',
          '只要剪掉吊牌就能退回一半現金',
        ],
        correct_index: 1,
        explanation_zh:
          '收據寫明 Final Sale are eligible for store credit or size exchange within 14 days only—no cash or credit card refunds。',
      },
      {
        id: 'rd-shopping-receipt-q2',
        question_zh: '外國旅客要辦理退稅（Tax-Free），需要符合什麼條件？',
        options: [
          '消費滿 150 美元，並在當天攜帶收據與護照到 3 樓客服櫃檯辦理',
          '隔天再帶護照去 1 樓結帳櫃檯即可',
          '必須購買原價商品滿 300 美元',
          '直接到機場再出示刷卡簡訊即可',
        ],
        correct_index: 0,
        explanation_zh:
          '最後一點說明 spending over $150 may present this receipt and passport at the Customer Service Desk (Floor 3) on the same day。',
      },
    ],
  },
  {
    id: 'rd-social-weekend',
    topic: 'social',
    difficulty: 'intermediate',
    format: 'chat',
    format_label_zh: '美式朋友簡訊對話',
    title_zh: '週末看電影與改約咖啡的道地說法',
    title_en: 'Text Thread with Sam',
    passage_en: `Sam (Fri 4:15 PM): Hey! Are we still on for the 7 PM movie tonight? I heard the new sci-fi thriller is supposed to be awesome.
You (Fri 4:22 PM): Ugh, I'm so sorry—something came up at work and I'm totally swamped. Any chance we could take a rain check on tonight?
Sam (Fri 4:24 PM): No worries at all! Totally get it. How about grabbing brunch tomorrow around 11 instead? My treat if you pick the spot!`,
    vocab_notes: [
      { term: 'Are we still on for...?', meaning_zh: '我們原本約好的……還照常嗎？' },
      { term: 'totally swamped', meaning_zh: '忙到不可開交' },
      { term: 'take a rain check', meaning_zh: '改天再約（婉拒這次但保留下次）' },
    ],
    questions: [
      {
        id: 'rd-social-weekend-q1',
        question_zh: '對話中 "take a rain check on tonight" 是什麼意思？',
        options: [
          '今晚好像會下雨，先看天氣預報再決定',
          '今晚臨時沒辦法赴約，希望能改天再約',
          '已經買好電影票了，請對方直接去戲院拿票',
          '想要在看電影前先去買把傘',
        ],
        correct_index: 1,
        explanation_zh:
          'take a rain check 是超道地的美式社交片語，意思是「這次先改期／下次再約」，語氣友善且保留誠意。',
      },
      {
        id: 'rd-social-weekend-q2',
        question_zh: 'Sam 最後提出了什麼替代方案？',
        options: [
          '改成今晚 9 點再看晚場電影',
          '明天早上 11 點改約吃早午餐，只要你選地點就由 Sam 請客',
          '下週末再一起去公園慢跑',
          '改由你請客看明天的科幻片',
        ],
        correct_index: 1,
        explanation_zh:
          'Sam 說 How about grabbing brunch tomorrow around 11 instead? My treat if you pick the spot!（My treat = 我請客）。',
      },
    ],
  },
  {
    id: 'rd-business-reschedule',
    topic: 'business-workplace',
    difficulty: 'beginner',
    format: 'email',
    format_label_zh: '職場商務 Email',
    title_zh: '專案會議改期與議程確認信',
    title_en: 'Subject: Quick heads-up — Rescheduling Thursday Q3 Sync',
    passage_en: `Hi Rachel,
Hope your week is going smoothly!
Something urgent just popped up with our client launch, so I was wondering if we could push our Thursday 2:00 PM Q3 sync back to Friday morning? I'm wide open between 9:30 and 11:30 AM, or Monday afternoon works too if that's better on your end.
In the meantime, I've attached the updated timeline slide so you can take a quick look beforehand. Let me know what works best for you!
Best,
David`,
    vocab_notes: [
      { term: 'push ... back', meaning_zh: '將（會議／時間）延後' },
      { term: 'wide open', meaning_zh: '這段時間完全有空' },
      { term: 'on your end', meaning_zh: '以你那邊的情況來說' },
    ],
    questions: [
      {
        id: 'rd-business-reschedule-q1',
        question_zh: 'David 寫這封 Email 的主要目的是什麼？',
        options: [
          '取消整個 Q3 專案並重新指派負責人',
          '因客戶上線臨時有急事，禮貌詢問能否把週四下午的會議改到週五早上或週一下午',
          '抱怨 Rachel 還沒回傳簡報檔案',
          '通知客戶上線日期提前到週四早上',
        ],
        correct_index: 1,
        explanation_zh:
          'David 用道地緩衝語氣 I was wondering if we could push our Thursday 2:00 PM Q3 sync back to Friday morning? 並提供兩個備選時段。',
      },
      {
        id: 'rd-business-reschedule-q2',
        question_zh: '這封信中附帶了什麼資料供 Rachel 事先參考？',
        options: [
          '客戶合約報價單',
          '更新後的專案時程簡報（updated timeline slide）',
          '團隊請假輪班表',
          '會議室預約確認信',
        ],
        correct_index: 1,
        explanation_zh:
          '信件提到 I\'ve attached the updated timeline slide so you can take a quick look beforehand。',
      },
    ],
  },
  {
    id: 'rd-business-meeting',
    topic: 'business-workplace',
    difficulty: 'intermediate',
    format: 'chat',
    format_label_zh: '職場 Slack 專案討論',
    title_zh: '專案進度落後與範圍取捨協調',
    title_en: '#product-launch Channel Update',
    passage_en: `Elena (10:05 AM): Hey team, quick status check—are we still on track to ship the new checkout flow by next Wednesday?
Marcus (10:09 AM): Honestly, we hit a small snag with the payment gateway API. We can definitely ship the core credit card checkout on time, but Apple Pay integration might slip by two days unless we pull someone from mobile to help.
Elena (10:12 AM): Good call flagging this early! Let's prioritize the core checkout for Wednesday's release and roll out Apple Pay as a fast follow on Friday. I'll loop in Marketing so they update the launch notes.`,
    vocab_notes: [
      { term: 'hit a small snag', meaning_zh: '遇到一點小狀況／卡關' },
      { term: 'flagging this early', meaning_zh: '提早回報風險' },
      { term: 'fast follow', meaning_zh: '緊接在後的快速迭代更新' },
    ],
    questions: [
      {
        id: 'rd-business-meeting-q1',
        question_zh: 'Marcus 回報目前遇到了什麼瓶頸？',
        options: [
          '整個結帳流程都要延後兩週才能上線',
          '金流 API 遇到小狀況，核心刷卡功能可如期上線，但 Apple Pay 串接可能延遲兩天',
          '行銷團隊尚未完成上線公告文案',
          '手機端工程師拒絕協助支援',
        ],
        correct_index: 1,
        explanation_zh:
          'Marcus 說明 hit a small snag with the payment gateway API... core credit card checkout on time, but Apple Pay integration might slip by two days。',
      },
      {
        id: 'rd-business-meeting-q2',
        question_zh: 'Elena 最後拍板的解決方案是什麼？',
        options: [
          '把整個產品發布延後到下週五',
          '週三先準時發布核心刷卡功能，週五再快速補上 Apple Pay，並同步通知行銷團隊',
          '立刻從手機團隊調派兩名工程師加班',
          '暫時移除所有信用卡結帳選項',
        ],
        correct_index: 1,
        explanation_zh:
          'Elena 決定 prioritize the core checkout for Wednesday\'s release and roll out Apple Pay as a fast follow on Friday. I\'ll loop in Marketing...。',
      },
    ],
  },
  {
    id: 'rd-business-interview',
    topic: 'business-workplace',
    difficulty: 'intermediate',
    format: 'email',
    format_label_zh: '面試後感謝信範本',
    title_zh: '英文面試 Follow-up 感謝信重點',
    title_en: 'Subject: Thank you — Senior Operations Specialist Interview',
    passage_en: `Dear Hiring Team,
Thank you so much for taking the time to speak with me earlier today about the Senior Operations Specialist role. I really enjoyed learning how your team is streamlining cross-border logistics this quarter.
Our discussion about reducing vendor onboarding time especially resonated with me—it closely mirrors the workflow automation project I led last year, which cut processing delays by 30%. Please let me know if I can share any additional details or references. Looking forward to hearing about next steps!
Warm regards,
Claire Lin`,
    vocab_notes: [
      { term: 'streamlining', meaning_zh: '精簡優化（流程）' },
      { term: 'resonated with me', meaning_zh: '讓我深有共鳴' },
      { term: 'references', meaning_zh: '推薦人資訊' },
    ],
    questions: [
      {
        id: 'rd-business-interview-q1',
        question_zh: 'Claire 在感謝信中提到自己去年主導的專案達成了什麼成果？',
        options: [
          '讓跨境物流預算降低了 50%',
          '透過流程自動化將處理延遲降低了 30%',
          '招募了 30 位新的海外供應商',
          '在一個季度內完成了兩次部門重組',
        ],
        correct_index: 1,
        explanation_zh:
          '信中提到 the workflow automation project I led last year, which cut processing delays by 30%。',
      },
      {
        id: 'rd-business-interview-q2',
        question_zh: '這封美式職場感謝信為什麼很有說服力？',
        options: [
          '因為她要求面試官明天前就給出錄取通知',
          '因為她具體呼應面試聊到的痛點，並用量化成果連結自身經驗',
          '因為她附上了長達十頁的個人自傳',
          '因為她主動提出願意降薪換取錄取機會',
        ],
        correct_index: 1,
        explanation_zh:
          '優質英文面試感謝信的關鍵是「呼應面試具體話題＋補充量化實績」，讓面試官加深印象。',
      },
    ],
  },
  {
    id: 'rd-travel-restaurant',
    topic: 'travel',
    difficulty: 'beginner',
    format: 'sign',
    format_label_zh: '餐廳菜單與小費說明',
    title_zh: '美式餐廳過敏原標示與團體服務費規則',
    title_en: 'OAK & TABLE BISTRO — Dining Notes',
    passage_en: `ALLERGY NOTICE: Many of our sauces contain peanuts, sesame, or dairy. Please alert your server before ordering if anyone at your table has a food allergy—our kitchen is happy to modify dishes or prepare them on a clean grill.
SERVICE CHARGE: For parties of 6 or more, an automatic 18% gratuity will be added to the check. For smaller tables, tips are not included (standard gratuity is 15%–20%). Split checks are available for up to 4 cards per table.`,
    vocab_notes: [
      { term: 'modify dishes', meaning_zh: '調整餐點做法／食材' },
      { term: 'gratuity', meaning_zh: '小費、服務費' },
      { term: 'split checks', meaning_zh: '分開結帳' },
    ],
    questions: [
      {
        id: 'rd-travel-restaurant-q1',
        question_zh: '如果有 4 位朋友一起來這家餐廳用餐，結帳時關於小費哪一項正確？',
        options: [
          '帳單已自動加收 18% 服務費，不需要再給小費',
          '帳單未含小費，一般建議另給 15%～20% 小費，且最多可用 4 張卡分開結帳',
          '4 人以上不能刷卡，只能付現金',
          '只要沒有食物過敏就免收小費',
        ],
        correct_index: 1,
        explanation_zh:
          '自動加收 18% 僅限 6 人以上（parties of 6 or more）；4 人屬於 smaller tables，未含小費且支援最多 4 張卡分帳。',
      },
      {
        id: 'rd-travel-restaurant-q2',
        question_zh: '餐廳針對食物過敏客人提供什麼協助？',
        options: [
          '無法調整菜色，建議過敏客人只點飲料',
          '若提前告知服務生，廚房樂意調整食材或使用乾淨烤盤分開料理',
          '必須提前 3 天預約過敏專屬菜單',
          '需額外加收 18% 廚房清潔費',
        ],
        correct_index: 1,
        explanation_zh:
          '文中說明 our kitchen is happy to modify dishes or prepare them on a clean grill。',
      },
    ],
  },
  {
    id: 'rd-shopping-selfcheckout',
    topic: 'shopping',
    difficulty: 'beginner',
    format: 'sign',
    format_label_zh: '美國超市自助結帳告示',
    title_zh: '超市自助結帳操作、折價券與秤重須知',
    title_en: 'FRESH MART — Self-Checkout Quick Guide',
    passage_en: `WELCOME TO SELF-CHECKOUT (15 ITEMS OR FEWER)
• Scan each barcode under the red scanner light and place the item immediately in the bagging area so the weight sensor can register it.
• Fresh produce priced per pound? Tap "Look Up Item" on the screen to weigh fruit or vegetables.
• Paper or Digital Coupons: Scan all coupons BEFORE tapping "Pay Now." Limit one manufacturer coupon per item.
• Machine beeping or wrinkled barcode won't scan? Press the "Call Attendant" button and a store associate will come right over to type in the code.`,
    vocab_notes: [
      { term: 'bagging area', meaning_zh: '裝袋秤重感應區' },
      { term: 'priced per pound', meaning_zh: '按每磅計價' },
      { term: 'Call Attendant', meaning_zh: '呼叫現場服務員' },
    ],
    questions: [
      {
        id: 'rd-shopping-selfcheckout-q1',
        question_zh: '使用紙本或電子折價券（coupons）時，告示提醒什麼時候必須完成掃描？',
        options: [
          '在點選「Pay Now（立即付款）」之前掃描，且每件商品限用一張原廠折價券',
          '刷完信用卡結帳後再拿去服務台折現',
          '只有買超過 15 件商品才能使用折價券',
          '必須把折價券直接放在裝袋區秤重',
        ],
        correct_index: 0,
        explanation_zh:
          '告示寫明 Scan all coupons BEFORE tapping "Pay Now." Limit one manufacturer coupon per item。',
      },
      {
        id: 'rd-shopping-selfcheckout-q2',
        question_zh: '如果商品條碼皺掉刷不過或機器一直嗶嗶叫，顧客應該怎麼做？',
        options: [
          '把商品直接裝袋帶走不需理會',
          '按下螢幕上的「Call Attendant」按鈕，店員會過來協助手動輸入條碼',
          '把整台自助結帳機電源關閉重開',
          '改去秤重區重新稱量麵包重量',
        ],
        correct_index: 1,
        explanation_zh:
          '最後一點說明 Press the "Call Attendant" button and a store associate will come right over to type in the code。',
      },
    ],
  },
  {
    id: 'rd-shopping-warranty',
    topic: 'shopping',
    difficulty: 'intermediate',
    format: 'notice',
    format_label_zh: '3C 產品保固與退換卡',
    title_zh: '原廠一年保固條款、人損排除與預付退貨標籤',
    title_en: 'APEX TECH — Limited 1-Year Product Warranty',
    passage_en: `COVERAGE: Apex Tech warrants this device against manufacturing defects in materials and workmanship for one (1) year from the original date of purchase. Approved claims cover both parts and labor at no charge.
EXCLUSIONS: This warranty does NOT cover accidental damage (such as cracked screens or liquid spills), normal wear and tear, or unauthorized repairs.
HOW TO FILE A CLAIM: Please provide proof of purchase (receipt or online order confirmation) and the product serial number. For defective units within 30 days of purchase, we will email a prepaid return label and ship a brand-new replacement within 3–5 business days (a refurbished unit may be provided after 30 days).`,
    vocab_notes: [
      { term: 'parts and labor', meaning_zh: '零件與人工維修費' },
      { term: 'accidental damage', meaning_zh: '人為意外損壞' },
      { term: 'prepaid return label', meaning_zh: '預付郵資退貨標籤' },
    ],
    questions: [
      {
        id: 'rd-shopping-warranty-q1',
        question_zh: '下列哪一種情況「不在」Apex Tech 一年原廠保固的涵蓋範圍內？',
        options: [
          '購買兩個月後因原廠製造瑕疵導致馬達停轉',
          '正常使用下需要更換原廠瑕疵零件與維修工資',
          '不小心手滑摔裂螢幕或打翻液體造成的人為意外損壞',
          '在購買後 20 天內開箱發現無法開機',
        ],
        correct_index: 2,
        explanation_zh:
          'EXCLUSIONS 明確列出 This warranty does NOT cover accidental damage (such as cracked screens or liquid spills)。',
      },
      {
        id: 'rd-shopping-warranty-q2',
        question_zh: '如果商品在購買 30 天內發現原廠瑕疵，公司會怎麼處理？',
        options: [
          '要求顧客自付國際運費寄回維修',
          '寄發預付郵資退貨標籤，並在 3 到 5 個工作天內寄出全新替換機',
          '只退還店內購物金，不提供任何換貨',
          '直接改寄一台整新品（refurbished unit）',
        ],
        correct_index: 1,
        explanation_zh:
          '文中說明 within 30 days of purchase, we will email a prepaid return label and ship a brand-new replacement within 3–5 business days。',
      },
    ],
  },
];

export const CURATED_WRITING_TASKS: CuratedWritingTask[] = [
  {
    id: 'wr-travel-hotel-room',
    topic: 'travel',
    difficulty: 'beginner',
    scenario_title_zh: '飯店入住與房型協調',
    format_label_zh: '情境實戰寫作',
    prompt_zh:
      '你剛入住飯店，發現房間靠近電梯有點吵。請用禮貌道地的美式英文寫 1–2 句話給櫃檯（文字訊息或口頭稿），詢問是否方便換一間安靜一點的高樓層房間。',
    task_requirements: [
      '先用禮貌緩衝語氣開口（如 Excuse me / I was wondering if...）',
      '說明目前房間有點吵（near the elevator / a bit noisy）',
      '詢問是否能換到較安靜或高樓層的房間',
    ],
    key_expressions: ['I was wondering if', 'a bit noisy', 'switch to a quieter room', 'higher floor'],
    reference_answers: [
      'Hi there, my room is right next to the elevator and it is a bit noisy. I was wondering if it would be possible to switch to a quieter room on a higher floor?',
      'Excuse me, the room near the elevator is a little noisy. Could I possibly change to a quieter room on a higher floor?',
    ],
    min_words: 12,
    explanation_zh:
      '美式溝通提出需求時，用 "I was wondering if..." 或 "Could I possibly..." 搭配 "a bit / a little" 緩衝，會比直接說 "Change my room, it is too noisy" 更容易獲得櫃檯熱情協助。',
  },
  {
    id: 'wr-travel-allergy',
    topic: 'travel',
    difficulty: 'beginner',
    scenario_title_zh: '餐廳點餐與食物過敏溝通',
    format_label_zh: '情境實戰寫作',
    prompt_zh:
      '你在美國餐廳點餐，對堅果與海鮮嚴重過敏。請寫 1–2 句英文告知服務生你的過敏狀況，並確認想點的沙拉或義大利麵是否不含這些成分，且醬料分開放。',
    task_requirements: [
      '明確說明對堅果（nuts）或海鮮（seafood）過敏',
      '詢問餐點是否安全或含過敏原',
      '提出醬料分開放（dressing / sauce on the side）',
    ],
    key_expressions: ['severe allergy to', 'make sure', 'on the side', 'Could you check'],
    reference_answers: [
      'Excuse me, I have a severe allergy to nuts and seafood. Could you please check if this pasta is safe for me, and could I get the sauce on the side?',
      "I'm allergic to nuts and seafood. Can you confirm the salad doesn't have any nuts, and could I have the dressing on the side?",
    ],
    min_words: 12,
    explanation_zh:
      '餐廳點餐的萬用神詞是 "on the side"（醬料／配料另外放），搭配 "I have a severe allergy to..." 既禮貌又安全。',
  },
  {
    id: 'wr-travel-car-scratch',
    topic: 'travel',
    difficulty: 'beginner',
    scenario_title_zh: '機場租車車況自保',
    format_label_zh: '情境實戰寫作',
    prompt_zh:
      '你在機場租車取車時，發現車門原本就有兩道刮痕，同時想禮貌婉拒櫃檯推銷的加價升級車型。請寫 1–2 句英文向工作人員表達這兩件事。',
    task_requirements: [
      '婉拒升級，維持原本預訂的車型（stick with the car I booked）',
      '請對方把原有刮痕註記在檢查單上（existing scratches / inspection sheet）',
    ],
    key_expressions: ["I'll stick with", 'existing scratches', 'inspection sheet', 'make a note'],
    reference_answers: [
      "Thanks, but I'll stick with the car I originally booked. Also, I noticed two scratches on the door—could you please note these existing scratches on the inspection sheet?",
      "I'd prefer to keep my original reservation. Before we leave, could you mark these existing scratches on the inspection form?",
    ],
    min_words: 12,
    explanation_zh:
      '用 "I\'ll stick with..." 婉拒推銷最自然不尷尬，並用 "existing scratches"（原本就有的刮痕）保護自己的還車權益。',
  },
  {
    id: 'wr-travel-clinic-claim',
    topic: 'travel',
    difficulty: 'intermediate',
    scenario_title_zh: '海外就醫與旅平險理賠申請',
    format_label_zh: '情境實戰寫作',
    prompt_zh:
      '你在海外診所看完醫生準備結帳。請寫 2 句英文向櫃檯說明你會先自費付款，並請他們開立「逐項明細收據」與「英文診斷證明」，以利回國申請旅遊保險理賠。',
    task_requirements: [
      '說明先自費付款（pay out of pocket / self-pay）',
      '索取明細收據（itemized receipt）與診斷證明（doctor\'s note / medical certificate）',
      '說明用途是申請旅遊險理賠（travel insurance claim）',
    ],
    key_expressions: ['pay out of pocket', 'itemized receipt', "doctor's note", 'travel insurance claim'],
    reference_answers: [
      "I'll be paying out of pocket today since I don't have local insurance. Could I please get an itemized receipt and a doctor's note so I can file a travel insurance claim back home?",
      "I don't have U.S. health insurance, so I'll self-pay. Would you mind providing an itemized receipt and a brief doctor's summary for my travel insurance claim?",
    ],
    min_words: 15,
    explanation_zh:
      '海外醫療理賠四大關鍵詞：pay out of pocket（自費）、itemized receipt（明細收據）、doctor\'s note（診斷證明）、file a claim（申請理賠）。',
  },
  {
    id: 'wr-daily-morning',
    topic: 'daily',
    difficulty: 'zero_basis',
    scenario_title_zh: '居家早晨作息表達',
    format_label_zh: '生活短句寫作',
    prompt_zh:
      '請用簡單的英文寫 2 句話介紹你平常早上的習慣：幾點起床、刷牙洗臉，以及早餐喜歡吃或喝什麼。',
    task_requirements: [
      '說明起床時間（wake up / get up at ...）',
      '提到盥洗動作（brush my teeth / wash my face）',
      '提到早餐內容（have coffee / toast / breakfast）',
    ],
    key_expressions: ['wake up at', 'brush my teeth', 'wash my face', 'for breakfast'],
    reference_answers: [
      'I usually wake up at 7 AM, brush my teeth, and wash my face. Then I make a cup of coffee and have toast for breakfast.',
      'Every morning I get up at seven, wash my face, and brush my teeth. I usually have eggs and coffee for breakfast.',
    ],
    min_words: 10,
    explanation_zh:
      '描述日常習慣使用現在簡單式（I usually... / Every morning...），搭配動詞片語 wake up, brush my teeth 就非常道地。',
  },
  {
    id: 'wr-daily-pharmacy',
    topic: 'daily',
    difficulty: 'zero_basis',
    scenario_title_zh: '藥局描述身體不適',
    format_label_zh: '生活短句寫作',
    prompt_zh:
      '你從昨天晚上開始頭痛又有點發燒，走到藥局想買成藥。請寫 1–2 句簡單英文向藥師描述症狀，並請對方推薦不會想睡覺（non-drowsy）的藥。',
    task_requirements: [
      '說明症狀：頭痛（headache）與輕微發燒（slight fever）',
      '請藥師推薦合適的成藥（recommend something）',
      '希望是不會嗜睡的配方（non-drowsy）',
    ],
    key_expressions: ['have a headache', 'slight fever', 'Could you recommend', 'non-drowsy'],
    reference_answers: [
      "Hi, I've had a headache and a slight fever since last night. Could you recommend something non-drowsy for it?",
      "Excuse me, I have a bad headache and a mild fever. Do you have any non-drowsy medicine you'd recommend?",
    ],
    min_words: 10,
    explanation_zh:
      '北美藥局最實用的字就是 non-drowsy（不會嗜睡的），搭配 "since last night"（從昨晚起）能讓藥師快速抓準症狀。',
  },
  {
    id: 'wr-shopping-exchange',
    topic: 'shopping',
    difficulty: 'beginner',
    scenario_title_zh: '服飾試穿與退稅刷卡',
    format_label_zh: '情境實戰寫作',
    prompt_zh:
      '你在服飾店試穿了一件外套覺得有點緊，想請問店員有沒有大一號（medium / large），並順便確認結帳能不能刷卡且用當地貨幣計價。',
    task_requirements: [
      '說明這件有點緊，詢問是否有大一號尺寸',
      '詢問是否收信用卡（take credit cards）並請以當地貨幣刷卡（in the local currency）',
    ],
    key_expressions: ['a bit tight', 'in a larger size', 'take credit cards', 'local currency'],
    reference_answers: [
      'Excuse me, this jacket feels a bit tight—do you have it in a larger size? Also, do you take credit cards, and could you charge me in the local currency?',
      'Hi, this is a little tight on me. Could I try the next size up? And if I buy it, can I pay by credit card in the local currency?',
    ],
    min_words: 12,
    explanation_zh:
      '"a bit tight"（有點緊）與 "the next size up"（大一號）是逛街超自然講法；海外刷卡加上 "in the local currency" 能避免被收昂貴 DCC 匯差。',
  },
  {
    id: 'wr-social-raincheck',
    topic: 'social',
    difficulty: 'intermediate',
    scenario_title_zh: '美式婉拒邀約並改約',
    format_label_zh: '社交訊息寫作',
    prompt_zh:
      '美國朋友約你今晚下班去看電影，但你臨時要加班忙翻了。請寫一則 2 句的友善英文訊息，用美式口語婉拒今晚、表達歉意，並主動提出週末再約喝咖啡。',
    task_requirements: [
      '表達歉意並簡短說明臨時工作忙（something came up / swamped at work）',
      '友善改約（take a rain check）',
      '主動提議週末喝咖啡（grab coffee this weekend）',
    ],
    key_expressions: ['something came up', 'take a rain check', 'grab coffee', 'this weekend'],
    reference_answers: [
      "Hey! I'm so sorry, something urgent came up at work and I'm swamped tonight. Could we take a rain check and grab coffee this weekend instead?",
      "So sorry to bail last minute—work got crazy today! Can I take a rain check on tonight? I'd love to catch up over coffee this Saturday.",
    ],
    min_words: 14,
    explanation_zh:
      '美式社交婉拒的黃金公式：「真誠道歉 ＋ 簡短原因 ＋ 立刻丟出下次備案（grab coffee this weekend）」，完全不會傷感情！',
  },
  {
    id: 'wr-business-reschedule',
    topic: 'business-workplace',
    difficulty: 'beginner',
    scenario_title_zh: '職場會議改期與 Email 確認',
    format_label_zh: '商務 Email 寫作',
    prompt_zh:
      '你原本和主管約明天下午 3 點討論專案，但臨時與客戶會議撞期。請寫一封簡短禮貌的英文訊息／Email（2–3 句），說明撞期並詢問能否改到週四早上 10 點。',
    task_requirements: [
      '說明明天下午 3 點與客戶會議衝突（conflict with a client call）',
      '禮貌詢問改期至週四早上 10 點（move / push ... to Thursday at 10 AM）',
      '附上彈性結尾（Let me know if that works for you）',
    ],
    key_expressions: ['scheduling conflict', 'push our meeting to', 'Thursday at 10 AM', 'works for you'],
    reference_answers: [
      'Hi, I have a scheduling conflict with a client call tomorrow at 3 PM. Would it be possible to move our project sync to Thursday at 10 AM instead? Let me know if that works for you!',
      'Sorry for the short notice—a client meeting just came up at 3 PM tomorrow. Any chance we could reschedule to Thursday at 10 AM? Happy to adjust if another time is better.',
    ],
    min_words: 15,
    explanation_zh:
      '職場改期用 "scheduling conflict" 與 "Would it be possible to move... to..." 專業又客氣，結尾加上 "Let me know if that works for you" 最道地。',
  },
  {
    id: 'wr-business-disagree',
    topic: 'business-workplace',
    difficulty: 'intermediate',
    scenario_title_zh: '開會委婉反對與提出替代方案',
    format_label_zh: '商務溝通用語寫作',
    prompt_zh:
      '同事在會議中提議把原本兩週的開發期壓縮成五天。請寫 2 句專業且有緩衝語氣的英文回應：先肯定對方的目標，再委婉表達對品質風險的擔憂，並建議分兩階段上線。',
    task_requirements: [
      '先肯定對方出發點（I see where you\'re coming from / That makes sense）',
      '委婉提出風險擔憂（my only concern is / might impact quality）',
      '提出建設性替代方案（roll it out in two phases）',
    ],
    key_expressions: ["I see where you're coming from", 'my only concern is', 'in two phases', 'quality'],
    reference_answers: [
      "I totally see where you're coming from on launching faster, though my only concern is that cutting the timeline to five days might impact quality. What if we roll it out in two phases instead?",
      "That's a fair point about speed, but I'm a bit concerned a five-day sprint could introduce bugs. Could we consider shipping the core features first and doing a second phase next week?",
    ],
    min_words: 16,
    explanation_zh:
      '美式職場反對三明治：「肯定理解（I see where you\'re coming from）➜ 溫和點出風險（my only concern is...）➜ 給出選項（What if we...）」，專業度滿分。',
  },
  {
    id: 'wr-business-interview',
    topic: 'business-workplace',
    difficulty: 'intermediate',
    scenario_title_zh: '英文面試 30 秒自我介紹',
    format_label_zh: '面試口說稿／寫作',
    prompt_zh:
      '面試官問 "Tell me a bit about yourself." 請寫一段 2–3 句的英文自我介紹：包含你的背景／專長、一項具體強項（如跨團隊溝通或解決問題），以及為什麼對這個職位感興趣。',
    task_requirements: [
      '簡述自己的工作背景或專長領域',
      '點出至少一項核心優勢（cross-functional collaboration / problem-solving 等）',
      '連結到對這份工作／團隊的期待',
    ],
    key_expressions: ['background in', 'passionate about', 'cross-functional', 'excited about this role'],
    reference_answers: [
      "I have over five years of experience in project operations, specializing in cross-functional communication and process improvement. I'm really excited about this role because I love turning complex workflows into smooth team results.",
      "My background is in customer success and product operations, where I focus on solving tough client problems and streamlining workflows. I'm excited to bring that experience to your growing team.",
    ],
    min_words: 18,
    explanation_zh:
      '英文面試自介的黃金架構是 Present（現況專長）➜ Past（代表實績）➜ Future（為何想加入貴公司），精簡有力最加分。',
  },
  {
    id: 'wr-business-deadline',
    topic: 'business-workplace',
    difficulty: 'intermediate',
    scenario_title_zh: '專案進度回報與提早預警',
    format_label_zh: '職場 Slack 回報寫作',
    prompt_zh:
      '你負責的報表因資料端尚未更新，可能比原定截止時間晚一天完成。請寫 2 句職場英文訊息主動向主管回報進度、說明原因，並承諾新的交付時間。',
    task_requirements: [
      '主動預警（quick heads-up / flag this early）',
      '簡明說明延遲原因（waiting on the updated data）',
      '明確承諾新的完成時間（wrap it up by tomorrow afternoon）',
    ],
    key_expressions: ['quick heads-up', 'waiting on', 'slip by a day', 'wrap it up by'],
    reference_answers: [
      "Hi, just a quick heads-up—I'm still waiting on the updated sales data, so the report might slip by a day. I'll have everything wrapped up and in your inbox by tomorrow at 3 PM.",
      'Wanted to flag this early: due to a delay in the data sync, the report will take one extra day. I can definitely send the final version over by tomorrow afternoon.',
    ],
    min_words: 14,
    explanation_zh:
      '美商文化最看重「提早預警（flag early）」＋「給出明確新交期（by tomorrow at 3 PM）」，用 "quick heads-up" 開頭自然又不讓人恐慌。',
  },
  {
    id: 'wr-shopping-warranty',
    topic: 'shopping',
    difficulty: 'intermediate',
    scenario_title_zh: '3C 瑕疵保固與換新申請',
    format_label_zh: '客服 Email / 訊息寫作',
    prompt_zh:
      '你兩個月前買的調理機／耳機突然故障不能用了，你手邊留有收據且商品仍在一年保固內。請寫 2 句專業禮貌的英文給客服，說明瑕疵狀況、附上購買證明，並詢問能否直接換新與提供預付郵資退貨標籤。',
    task_requirements: [
      '說明產品突然停止運作／有瑕疵（stopped working / defective）',
      '指出仍在保固期內並有收據（under warranty / proof of purchase）',
      '詢問能否換新（get a replacement）並索取預付郵資標籤（prepaid label）',
    ],
    key_expressions: ['stopped working', 'under warranty', 'get a replacement', 'prepaid label'],
    reference_answers: [
      "Hi, I bought this blender two months ago and it suddenly stopped working. It's still under warranty and I have the receipt—could I get a replacement and a prepaid label to return the defective unit?",
      "Hello, the headphones I ordered two months ago are defective and stopped working. Since they're still under warranty and I have proof of purchase, could you arrange a replacement and send a prepaid return label?",
    ],
    min_words: 15,
    explanation_zh:
      '處理美國 3C 售後四大必備詞：under warranty（保固期內）、defective（有瑕疵）、replacement（換新機）、prepaid label（免運退貨標籤）。',
  },
  {
    id: 'wr-shopping-refund',
    topic: 'shopping',
    difficulty: 'beginner',
    scenario_title_zh: '網購瑕疵退貨與原卡全額退刷',
    format_label_zh: '購物實戰寫作',
    prompt_zh:
      '你在美國電商買的耳機用了兩天左耳就壞了，你帶著電子收據與完好原廠盒到門市退貨。請寫 2 句英文向店員說明故障原因、要求全額退刷回原信用卡（不要購物金），並詢問多久會入帳。',
    task_requirements: [
      '說明耳機故障想退貨（return / faulty or defective）並提到有電子收據',
      '明確要求退回原信用卡，不要店內購物金（refund to my card / instead of store credit）',
      '詢問大概多久會收到退款（How long until I\'m reimbursed?）',
    ],
    key_expressions: ["I'd like to return", 'faulty', 'to my card', 'instead of store credit'],
    reference_answers: [
      "Hi, I'd like to return these headphones because they're faulty—the left side stopped working, and I have the email receipt. Could I get a refund to my card instead of store credit, and how long until I'm reimbursed?",
      "Excuse me, I'd like to return these defective headphones with my email receipt and original box. Could you please refund it back to my credit card rather than store credit, and let me know when it will show up on my card?",
    ],
    min_words: 14,
    explanation_zh:
      '關鍵是明確說出 "refund to my card instead of store credit"，避免回國前被迫收下用不到的店內購物金。',
  },
];
