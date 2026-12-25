import { mount, signal, computed, host, View, Text, Scroll, Canvas } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { cond, each } from "nsh:rt";

// Official Vibex Focus Pomodoro & Floating Scratchpad v0.1.0
// Surface mode stamped at build time: "rail" | "float-timer" | "float-notes".
const SURFACE_MODE = "float-notes";
const INSTANCE_ID = "inst-" + Math.random().toString(36).slice(2, 10);

const KV_TIMER_KEY = "focus:timer:v1";
const KV_NOTES_KEY = "focus:notes:v1";
const KV_HISTORY_KEY = "focus:history:v1";

const MODES = ["focus", "deep", "short_break", "long_break"];
const NOTE_COLORS = ["amber", "mint", "sky", "violet", "rose"];

const NOTE_PALETTE = {
  amber: {
    bar: "#f59e0b",
    darkBg: "#221b0f",
    lightBg: "#fffbeb",
    darkBorder: "#78350f",
    lightBorder: "#fde68a",
    dot: "#f59e0b",
  },
  mint: {
    bar: "#10b981",
    darkBg: "#0d211b",
    lightBg: "#ecfdf5",
    darkBorder: "#065f46",
    lightBorder: "#a7f3d0",
    dot: "#10b981",
  },
  sky: {
    bar: "#38bdf8",
    darkBg: "#0d1d2b",
    lightBg: "#f0f9ff",
    darkBorder: "#075985",
    lightBorder: "#bae6fd",
    dot: "#0ea5e9",
  },
  violet: {
    bar: "#a78bfa",
    darkBg: "#1a142b",
    lightBg: "#f5f3ff",
    darkBorder: "#5b21b6",
    lightBorder: "#ddd6fe",
    dot: "#8b5cf6",
  },
  rose: {
    bar: "#fb7185",
    darkBg: "#26121a",
    lightBg: "#fff1f2",
    darkBorder: "#9f1239",
    lightBorder: "#fecdd3",
    dot: "#f43f5e",
  },
};

const PHASE_THEME = {
  focus: { start: "#fb7185", end: "#f97316", glow: "rgba(249,115,22,0.22)", badge: "🍅" },
  deep: { start: "#a78bfa", end: "#38bdf8", glow: "rgba(139,92,246,0.24)", badge: "⚡" },
  short_break: { start: "#34d399", end: "#2dd4bf", glow: "rgba(16,185,129,0.22)", badge: "☕" },
  long_break: { start: "#38bdf8", end: "#818cf8", glow: "rgba(56,189,248,0.22)", badge: "🌿" },
};

// ---------------------------------------------------------------------------
// 10-Language Localization Table (en, zh-CN, zh-TW, ja, ko, de, fr, es, pt-BR, ru)
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "Focus Studio",
    floatTimerTitle: "Focus Timer",
    floatNotesTitle: "Floating Scratchpad",
    popTimer: "Timer Window",
    popNotes: "Notes Window",
    tabTimer: "Timer",
    tabNotes: "Notes",
    tabInsights: "Insights",
    modeFocus: "Focus",
    modeDeep: "Deep Flow",
    modeShortBreak: "Short Break",
    modeLongBreak: "Long Break",
    statusRunning: "Focusing",
    statusBreakRunning: "Resting",
    statusPaused: "Paused",
    statusReady: "Ready",
    startBtn: "Start Focus",
    startBreakBtn: "Start Break",
    resumeBtn: "Resume",
    pauseBtn: "Pause",
    resetBtn: "Reset",
    skipBtn: "Finish",
    minus5: "-5m",
    plus5: "+5m",
    endsAt: "Ends {time}",
    cycleLabel: "Cycle {cur}/{total}",
    intentionPlaceholder: "What are you shipping in this sprint?",
    quickCapturePlaceholder: "Capture a fleeting thought to scratchpad… (Enter)",
    quickCaptureBtn: "Jot",
    quickCapturedToast: "Captured to scratchpad",
    toastFocusDoneTitle: "Focus sprint complete!",
    toastFocusDoneBody: "Logged {mins}m{goal}. Time for a {next}.",
    toastBreakDoneTitle: "Break complete",
    toastBreakDoneBody: "Refreshed and ready for your next focus sprint.",
    toastPoppedWindow: "Opened floating window",
    toastWindowLimit: "Window limit reached (close an open floating window first)",
    notesSearchPlaceholder: "Search notes or #tags…",
    newNoteBtn: "+ New Note",
    scopeWorkspace: "Workspace",
    scopeAll: "All Notes",
    colorAll: "All",
    editMode: "Edit",
    previewMode: "Preview",
    noteTitlePlaceholder: "Note title…",
    noteBodyPlaceholder: "Write ideas, debug findings, commands, or Markdown checklists…",
    pinBtn: "Pin",
    unpinBtn: "Pinned",
    deleteBtn: "Delete",
    undoBtn: "Undo",
    deletedNoteBanner: "Deleted \"{title}\"",
    noteStats: "{lines} lines · {chars} chars",
    noteTasksStats: " · {done}/{total} done",
    emptyNotesTitle: "Your scratchpad is clear",
    emptyNotesSub: "Create a sticky note or capture ideas right from the focus timer.",
    untitledNote: "Untitled note",
    todaySprints: "Today's Sprints",
    todayMinutes: "Focused Time",
    activeStreak: "Day Streak",
    goalProgress: "Daily goal: {done} / {goal} sprints ({pct}%)",
    chartTitle: "7-Day Focus Rhythm (minutes)",
    recentSessionsTitle: "Recent Sessions",
    noSessionsYet: "Complete your first sprint to build your focus streak.",
    clearHistoryBtn: "Clear log",
    minsShort: "{m}m",
    daysShort: "{d}d",
    weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    seedNote1Title: "Sprint Scratchpad",
    seedNote1Body: "## Current Focus\n- [ ] Break down the next implementation milestone\n- [ ] Jot edge cases & benchmark numbers here\n\n> Tip: Click **Preview** to render Markdown, or pop out the **Notes Window** to float beside your editor.",
    seedNote2Title: "Quick Commands & Snippets",
    seedNote2Body: "### Useful Reminders\n- Press **Esc** to close any floating window cleanly\n- Customize sprint durations in **Config Center → Plugins → Settings**",
  },
  "zh-CN": {
    appTitle: "番茄专注工作台",
    floatTimerTitle: "专注浮窗",
    floatNotesTitle: "浮窗便签",
    popTimer: "专注浮窗",
    popNotes: "便签浮窗",
    tabTimer: "专注",
    tabNotes: "便签",
    tabInsights: "统计",
    modeFocus: "标准专注",
    modeDeep: "深度心流",
    modeShortBreak: "短休息",
    modeLongBreak: "长休息",
    statusRunning: "专注中",
    statusBreakRunning: "休息中",
    statusPaused: "已暂停",
    statusReady: "准备就绪",
    startBtn: "开始专注",
    startBreakBtn: "开始休息",
    resumeBtn: "继续计时",
    pauseBtn: "暂停",
    resetBtn: "重置",
    skipBtn: "完成本轮",
    minus5: "-5分",
    plus5: "+5分",
    endsAt: "预计 {time} 结束",
    cycleLabel: "第 {cur}/{total} 轮",
    intentionPlaceholder: "这轮专注要推进什么目标？（例如：重构路由与单测）",
    quickCapturePlaceholder: "闪念速记：不打断专注，回车直接写入便签…",
    quickCaptureBtn: "速记",
    quickCapturedToast: "已写入置顶便签",
    toastFocusDoneTitle: "本轮专注已完成！",
    toastFocusDoneBody: "已记录 {mins} 分钟{goal}，建议进入{next}。",
    toastBreakDoneTitle: "休息结束",
    toastBreakDoneBody: "精力已恢复，准备开启下一轮专注吧。",
    toastPoppedWindow: "已弹出独立浮窗",
    toastWindowLimit: "浮窗数量已达上限，请先关闭一个浮窗",
    notesSearchPlaceholder: "搜索便签标题、正文或关键词…",
    newNoteBtn: "+ 新建便签",
    scopeWorkspace: "当前工作区",
    scopeAll: "全部便签",
    colorAll: "全部",
    editMode: "编辑",
    previewMode: "预览",
    noteTitlePlaceholder: "输入便签标题…",
    noteBodyPlaceholder: "记录灵感、排查线索、命令片段或 Markdown 清单…",
    pinBtn: "置顶",
    unpinBtn: "已置顶",
    deleteBtn: "删除",
    undoBtn: "撤销",
    deletedNoteBanner: "已删除「{title}」",
    noteStats: "{lines} 行 · {chars} 字",
    noteTasksStats: " · 清单 {done}/{total}",
    emptyNotesTitle: "便签本空空如也",
    emptyNotesSub: "点击右上角新建彩色便签，或在计时页底部随时速记灵感。",
    untitledNote: "未命名便签",
    todaySprints: "今日番茄",
    todayMinutes: "专注时长",
    activeStreak: "连续打卡",
    goalProgress: "今日目标：{done} / {goal} 轮（{pct}%）",
    chartTitle: "近 7 日专注节奏（分钟）",
    recentSessionsTitle: "最近专注记录",
    noSessionsYet: "完成你的第一个专注周期，点亮今日专注曲线。",
    clearHistoryBtn: "清空记录",
    minsShort: "{m}分",
    daysShort: "{d}天",
    weekdays: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
    seedNote1Title: "本轮专注草稿本",
    seedNote1Body: "## 当前推进重点\n- [ ] 拆解本轮要交付的核心改动\n- [ ] 随手记下边界条件、报错栈与验证结论\n\n> 小技巧：点上方 **预览** 可直接渲染 Markdown，点 **便签浮窗** 可弹出独立窗口浮在编辑器旁。",
    seedNote2Title: "快捷备忘与命令片段",
    seedNote2Body: "### 使用提示\n- 独立浮窗支持按 **Esc** 键快速关闭\n- 在 **配置中心 → 插件 → 设置** 可自定义专注/休息时长与每日目标",
  },
  "zh-TW": {
    appTitle: "番茄專注工作台",
    floatTimerTitle: "專注浮窗",
    floatNotesTitle: "浮窗便籤",
    popTimer: "專注浮窗",
    popNotes: "便籤浮窗",
    tabTimer: "專注",
    tabNotes: "便籤",
    tabInsights: "統計",
    modeFocus: "標準專注",
    modeDeep: "深度心流",
    modeShortBreak: "短休息",
    modeLongBreak: "長休息",
    statusRunning: "專注中",
    statusBreakRunning: "休息中",
    statusPaused: "已暫停",
    statusReady: "準備就緒",
    startBtn: "開始專注",
    startBreakBtn: "開始休息",
    resumeBtn: "繼續計時",
    pauseBtn: "暫停",
    resetBtn: "重設",
    skipBtn: "完成本輪",
    minus5: "-5分",
    plus5: "+5分",
    endsAt: "預計 {time} 結束",
    cycleLabel: "第 {cur}/{total} 輪",
    intentionPlaceholder: "這輪專注要完成什麼目標？",
    quickCapturePlaceholder: "靈感速記：不打斷專注，按 Enter 直接寫入便籤…",
    quickCaptureBtn: "速記",
    quickCapturedToast: "已寫入釘選便籤",
    toastFocusDoneTitle: "本輪專注已完成！",
    toastFocusDoneBody: "已記錄 {mins} 分鐘{goal}，建議進入{next}。",
    toastBreakDoneTitle: "休息結束",
    toastBreakDoneBody: "精神恢復了，準備開啟下一輪專注吧。",
    toastPoppedWindow: "已彈出獨立浮窗",
    toastWindowLimit: "浮窗數量已達上限，請先關閉一個浮窗",
    notesSearchPlaceholder: "搜尋便籤標題、內容或關鍵字…",
    newNoteBtn: "+ 新增便籤",
    scopeWorkspace: "目前工作區",
    scopeAll: "全部便籤",
    colorAll: "全部",
    editMode: "編輯",
    previewMode: "預覽",
    noteTitlePlaceholder: "輸入便籤標題…",
    noteBodyPlaceholder: "記錄靈感、除錯線索、指令片段或 Markdown 清單…",
    pinBtn: "釘選",
    unpinBtn: "已釘選",
    deleteBtn: "刪除",
    undoBtn: "復原",
    deletedNoteBanner: "已刪除「{title}」",
    noteStats: "{lines} 行 · {chars} 字",
    noteTasksStats: " · 清單 {done}/{total}",
    emptyNotesTitle: "便籤本目前為空",
    emptyNotesSub: "點擊上方新增彩色便籤，或在專注頁底部隨時速記靈感。",
    untitledNote: "未命名便籤",
    todaySprints: "今日番茄",
    todayMinutes: "專注時長",
    activeStreak: "連續天數",
    goalProgress: "今日目標：{done} / {goal} 輪（{pct}%）",
    chartTitle: "近 7 日專注節奏（分鐘）",
    recentSessionsTitle: "最近專注紀錄",
    noSessionsYet: "完成你的第一個專注週期，建立今日專注節奏。",
    clearHistoryBtn: "清除紀錄",
    minsShort: "{m}分",
    daysShort: "{d}天",
    weekdays: ["週日", "週一", "週二", "週三", "週四", "週五", "週六"],
    seedNote1Title: "本輪專注草稿本",
    seedNote1Body: "## 目前推進重點\n- [ ] 拆解本輪要交付的核心修改\n- [ ] 記錄邊界條件與測試結論\n\n> 小技巧：點擊 **預覽** 可渲染 Markdown，點擊 **便籤浮窗** 可彈出獨立視窗。",
    seedNote2Title: "快捷備忘與指令片段",
    seedNote2Body: "### 使用提示\n- 獨立浮窗可按 **Esc** 快速關閉\n- 於 **設定中心 → 外掛 → 設定** 自訂時長與每日目標",
  },
  ja: {
    appTitle: "フォーカススタジオ",
    floatTimerTitle: "タイマー浮動窓",
    floatNotesTitle: "フローティングメモ",
    popTimer: "タイマー窓",
    popNotes: "メモ窓",
    tabTimer: "タイマー",
    tabNotes: "メモ",
    tabInsights: "統計",
    modeFocus: "集中",
    modeDeep: "ディープ",
    modeShortBreak: "小休憩",
    modeLongBreak: "長休憩",
    statusRunning: "集中中",
    statusBreakRunning: "休憩中",
    statusPaused: "一時停止",
    statusReady: "準備完了",
    startBtn: "集中を開始",
    startBreakBtn: "休憩を開始",
    resumeBtn: "再開",
    pauseBtn: "一時停止",
    resetBtn: "リセット",
    skipBtn: "完了",
    minus5: "-5分",
    plus5: "+5分",
    endsAt: "{time} 終了予定",
    cycleLabel: "サイクル {cur}/{total}",
    intentionPlaceholder: "このスプリントで達成したいことは？",
    quickCapturePlaceholder: "思いつきをメモに即記録… (Enter)",
    quickCaptureBtn: "メモ",
    quickCapturedToast: "メモに記録しました",
    toastFocusDoneTitle: "集中セッション完了！",
    toastFocusDoneBody: "{mins}分を記録{goal}。次は{next}にしましょう。",
    toastBreakDoneTitle: "休憩終了",
    toastBreakDoneBody: "リフレッシュ完了。次の集中を始めましょう。",
    toastPoppedWindow: "フローティング窓を開きました",
    toastWindowLimit: "浮動窓の上限に達しました",
    notesSearchPlaceholder: "メモを検索…",
    newNoteBtn: "+ 新規メモ",
    scopeWorkspace: "現在プロジェクト",
    scopeAll: "すべて",
    colorAll: "全色",
    editMode: "編集",
    previewMode: "プレビュー",
    noteTitlePlaceholder: "メモのタイトル…",
    noteBodyPlaceholder: "アイデア、調査メモ、コマンド、Markdown チェックリスト…",
    pinBtn: "固定",
    unpinBtn: "固定中",
    deleteBtn: "削除",
    undoBtn: "元に戻す",
    deletedNoteBanner: "「{title}」を削除しました",
    noteStats: "{lines}行 · {chars}文字",
    noteTasksStats: " · 完了 {done}/{total}",
    emptyNotesTitle: "メモはまだありません",
    emptyNotesSub: "新規メモを作成するか、タイマー下から素早く記録できます。",
    untitledNote: "無題のメモ",
    todaySprints: "今日の完了",
    todayMinutes: "集中時間",
    activeStreak: "連続日数",
    goalProgress: "今日の目標: {done} / {goal} 回 ({pct}%)",
    chartTitle: "7 日間の集中リズム（分）",
    recentSessionsTitle: "最近のセッション",
    noSessionsYet: "最初のセッションを完了すると履歴が表示されます。",
    clearHistoryBtn: "履歴を消去",
    minsShort: "{m}分",
    daysShort: "{d}日",
    weekdays: ["日", "月", "火", "水", "木", "金", "土"],
    seedNote1Title: "スプリントメモ",
    seedNote1Body: "## 今回の集中ポイント\n- [ ] 実装ステップを整理する\n- [ ] エッジケースと検証結果を記録\n\n> **プレビュー** で Markdown 表示、**メモ窓** で独立フローティング表示ができます。",
    seedNote2Title: "ショートカット＆ヒント",
    seedNote2Body: "### 使いこなし\n- フローティング窓は **Esc** で素早く閉じられます\n- 時間や目標はプラグイン設定から変更できます",
  },
  ko: {
    appTitle: "포커스 스튜디오",
    floatTimerTitle: "타이머 창",
    floatNotesTitle: "플로팅 메모",
    popTimer: "타이머 창",
    popNotes: "메모 창",
    tabTimer: "타이머",
    tabNotes: "메모",
    tabInsights: "통계",
    modeFocus: "집중",
    modeDeep: "딥 플로우",
    modeShortBreak: "짧은 휴식",
    modeLongBreak: "긴 휴식",
    statusRunning: "집중 중",
    statusBreakRunning: "휴식 중",
    statusPaused: "일시정지",
    statusReady: "준비됨",
    startBtn: "집중 시작",
    startBreakBtn: "휴식 시작",
    resumeBtn: "계속하기",
    pauseBtn: "일시정지",
    resetBtn: "초기화",
    skipBtn: "완료",
    minus5: "-5분",
    plus5: "+5분",
    endsAt: "{time} 종료 예정",
    cycleLabel: "사이클 {cur}/{total}",
    intentionPlaceholder: "이번 스프린트에서 끝낼 목표는?",
    quickCapturePlaceholder: "흐름을 끊지 않고 메모에 바로 기록… (Enter)",
    quickCaptureBtn: "기록",
    quickCapturedToast: "메모장에 저장됨",
    toastFocusDoneTitle: "집중 세션 완료!",
    toastFocusDoneBody: "{mins}분 기록됨{goal}. {next} 시간입니다.",
    toastBreakDoneTitle: "휴식 완료",
    toastBreakDoneBody: "다음 집중 세션을 시작할 준비가 되었습니다.",
    toastPoppedWindow: "플로팅 창을 열었습니다",
    toastWindowLimit: "플로팅 창 최대 개수에 도달했습니다",
    notesSearchPlaceholder: "메모 검색…",
    newNoteBtn: "+ 새 메모",
    scopeWorkspace: "현재 워크스페이스",
    scopeAll: "전체 메모",
    colorAll: "전체",
    editMode: "편집",
    previewMode: "미리보기",
    noteTitlePlaceholder: "메모 제목…",
    noteBodyPlaceholder: "아이디어, 디버깅 단서, 명령어, Markdown 체크리스트…",
    pinBtn: "고정",
    unpinBtn: "고정됨",
    deleteBtn: "삭제",
    undoBtn: "되돌리기",
    deletedNoteBanner: "\"{title}\" 삭제됨",
    noteStats: "{lines}줄 · {chars}자",
    noteTasksStats: " · 체크 {done}/{total}",
    emptyNotesTitle: "메모장이 비어 있습니다",
    emptyNotesSub: "새 컬러 메모를 만들거나 타이머 하단에서 빠르게 기록하세요.",
    untitledNote: "제목 없음",
    todaySprints: "오늘 완료",
    todayMinutes: "집중 시간",
    activeStreak: "연속 기록",
    goalProgress: "일일 목표: {done} / {goal}회 ({pct}%)",
    chartTitle: "최근 7일 집중 리듬(분)",
    recentSessionsTitle: "최근 세션",
    noSessionsYet: "첫 집중 세션을 완료하면 통계가 기록됩니다.",
    clearHistoryBtn: "기록 지우기",
    minsShort: "{m}분",
    daysShort: "{d}일",
    weekdays: ["일", "월", "화", "수", "목", "금", "토"],
    seedNote1Title: "스프린트 메모장",
    seedNote1Body: "## 이번 집중 목표\n- [ ] 핵심 구현 단계 정리\n- [ ] 테스트 및 엣지 케이스 기록\n\n> **미리보기**로 Markdown을 렌더링하고, **메모 창**으로 독립 창을 띄워보세요.",
    seedNote2Title: "빠른 팁",
    seedNote2Body: "### 활용 가이드\n- 플로팅 창은 **Esc** 키로 바로 닫을 수 있습니다\n- 플러그인 설정에서 집중/휴식 시간을 맞춤화하세요",
  },
  de: {
    appTitle: "Fokus-Studio",
    floatTimerTitle: "Fokus-Timer",
    floatNotesTitle: "Schwebenotizen",
    popTimer: "Timer-Fenster",
    popNotes: "Notiz-Fenster",
    tabTimer: "Timer",
    tabNotes: "Notizen",
    tabInsights: "Statistik",
    modeFocus: "Fokus",
    modeDeep: "Deep Flow",
    modeShortBreak: "Kurzpause",
    modeLongBreak: "Langpause",
    statusRunning: "Aktiv",
    statusBreakRunning: "Pause",
    statusPaused: "Pausiert",
    statusReady: "Bereit",
    startBtn: "Fokus starten",
    startBreakBtn: "Pause starten",
    resumeBtn: "Fortsetzen",
    pauseBtn: "Pause",
    resetBtn: "Reset",
    skipBtn: "Abschließen",
    minus5: "-5m",
    plus5: "+5m",
    endsAt: "Ende {time}",
    cycleLabel: "Zyklus {cur}/{total}",
    intentionPlaceholder: "Woran arbeitest du in diesem Sprint?",
    quickCapturePlaceholder: "Gedanken schnell ins Notizpad werfen… (Enter)",
    quickCaptureBtn: "Notieren",
    quickCapturedToast: "Im Notizpad gespeichert",
    toastFocusDoneTitle: "Fokus-Sprint abgeschlossen!",
    toastFocusDoneBody: "{mins} Min. erfasst{goal}. Zeit für: {next}.",
    toastBreakDoneTitle: "Pause beendet",
    toastBreakDoneBody: "Bereit für den nächsten Fokus-Sprint.",
    toastPoppedWindow: "Schwebefenster geöffnet",
    toastWindowLimit: "Fensterlimit erreicht",
    notesSearchPlaceholder: "Notizen durchsuchen…",
    newNoteBtn: "+ Neue Notiz",
    scopeWorkspace: "Projekt",
    scopeAll: "Alle",
    colorAll: "Alle",
    editMode: "Bearbeiten",
    previewMode: "Vorschau",
    noteTitlePlaceholder: "Notiztitel…",
    noteBodyPlaceholder: "Ideen, Debugging-Notizen, Befehle oder Markdown-Checklisten…",
    pinBtn: "Anheften",
    unpinBtn: "Angeheftet",
    deleteBtn: "Löschen",
    undoBtn: "Rückgängig",
    deletedNoteBanner: "„{title}“ gelöscht",
    noteStats: "{lines} Zeilen · {chars} Zeichen",
    noteTasksStats: " · {done}/{total} erledigt",
    emptyNotesTitle: "Keine Notizen vorhanden",
    emptyNotesSub: "Erstelle eine farbige Notiz oder nutze die Schnellerfassung im Timer.",
    untitledNote: "Ohne Titel",
    todaySprints: "Heute",
    todayMinutes: "Fokuszeit",
    activeStreak: "Serie",
    goalProgress: "Tagesziel: {done} / {goal} Sprints ({pct}%)",
    chartTitle: "7-Tage-Fokusrhythmus (Minuten)",
    recentSessionsTitle: "Letzte Sprints",
    noSessionsYet: "Schließe deinen ersten Sprint ab, um deinen Verlauf zu starten.",
    clearHistoryBtn: "Verlauf leeren",
    minsShort: "{m}m",
    daysShort: "{d}T",
    weekdays: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"],
    seedNote1Title: "Sprint-Notizblock",
    seedNote1Body: "## Aktueller Fokus\n- [ ] Nächsten Meilenstein skizzieren\n- [ ] Randfälle & Messwerte festhalten\n\n> Tipp: Nutze **Vorschau** für Markdown oder öffne das **Notiz-Fenster** schwebend.",
    seedNote2Title: "Kurztipps",
    seedNote2Body: "### Schnellstart\n- Schwebefenster lassen sich mit **Esc** schließen\n- Zeiten & Tagesziel lassen sich in den Plugin-Einstellungen anpassen",
  },
  fr: {
    appTitle: "Studio Focus",
    floatTimerTitle: "Minuteur flottant",
    floatNotesTitle: "Bloc-notes flottant",
    popTimer: "Fenêtre Timer",
    popNotes: "Fenêtre Notes",
    tabTimer: "Minuteur",
    tabNotes: "Notes",
    tabInsights: "Stats",
    modeFocus: "Focus",
    modeDeep: "Deep Flow",
    modeShortBreak: "Pause courte",
    modeLongBreak: "Pause longue",
    statusRunning: "En cours",
    statusBreakRunning: "En pause",
    statusPaused: "Suspendu",
    statusReady: "Prêt",
    startBtn: "Démarrer",
    startBreakBtn: "Lancer pause",
    resumeBtn: "Reprendre",
    pauseBtn: "Pause",
    resetBtn: "Réinit.",
    skipBtn: "Terminer",
    minus5: "-5m",
    plus5: "+5m",
    endsAt: "Fin à {time}",
    cycleLabel: "Cycle {cur}/{total}",
    intentionPlaceholder: "Objectif de cette session de concentration ?",
    quickCapturePlaceholder: "Capturer une idée rapide dans le bloc-notes… (Entrée)",
    quickCaptureBtn: "Noter",
    quickCapturedToast: "Ajouté au bloc-notes",
    toastFocusDoneTitle: "Session terminée !",
    toastFocusDoneBody: "{mins} min enregistrées{goal}. Place à : {next}.",
    toastBreakDoneTitle: "Pause terminée",
    toastBreakDoneBody: "Prêt pour la prochaine session de concentration.",
    toastPoppedWindow: "Fenêtre flottante ouverte",
    toastWindowLimit: "Limite de fenêtres flottantes atteinte",
    notesSearchPlaceholder: "Rechercher des notes…",
    newNoteBtn: "+ Nouvelle note",
    scopeWorkspace: "Espace",
    scopeAll: "Toutes",
    colorAll: "Toutes",
    editMode: "Éditer",
    previewMode: "Aperçu",
    noteTitlePlaceholder: "Titre de la note…",
    noteBodyPlaceholder: "Idées, pistes de debug, commandes ou listes Markdown…",
    pinBtn: "Épingler",
    unpinBtn: "Épinglée",
    deleteBtn: "Supprimer",
    undoBtn: "Annuler",
    deletedNoteBanner: "« {title} » supprimée",
    noteStats: "{lines} lignes · {chars} car.",
    noteTasksStats: " · {done}/{total} faits",
    emptyNotesTitle: "Bloc-notes vide",
    emptyNotesSub: "Créez une note colorée ou capturez une idée depuis le minuteur.",
    untitledNote: "Sans titre",
    todaySprints: "Sessions",
    todayMinutes: "Temps focus",
    activeStreak: "Série",
    goalProgress: "Objectif du jour : {done} / {goal} ({pct}%)",
    chartTitle: "Rythme sur 7 jours (minutes)",
    recentSessionsTitle: "Sessions récentes",
    noSessionsYet: "Terminez votre première session pour voir vos statistiques.",
    clearHistoryBtn: "Vider",
    minsShort: "{m}m",
    daysShort: "{d}j",
    weekdays: ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"],
    seedNote1Title: "Brouillon de session",
    seedNote1Body: "## Objectif actuel\n- [ ] Découper la prochaine étape\n- [ ] Noter les cas limites et mesures\n\n> Astuce : utilisez **Aperçu** pour le Markdown ou ouvrez **Fenêtre Notes**.",
    seedNote2Title: "Astuces rapides",
    seedNote2Body: "### Raccourcis\n- Appuyez sur **Échap** pour fermer une fenêtre flottante\n- Personnalisez les durées dans les paramètres du plugin",
  },
  es: {
    appTitle: "Estudio Focus",
    floatTimerTitle: "Temporizador",
    floatNotesTitle: "Notas flotantes",
    popTimer: "Ventana Timer",
    popNotes: "Ventana Notas",
    tabTimer: "Timer",
    tabNotes: "Notas",
    tabInsights: "Resumen",
    modeFocus: "Enfoque",
    modeDeep: "Deep Flow",
    modeShortBreak: "Descanso",
    modeLongBreak: "Descanso largo",
    statusRunning: "Enfocando",
    statusBreakRunning: "Descansando",
    statusPaused: "En pausa",
    statusReady: "Listo",
    startBtn: "Iniciar enfoque",
    startBreakBtn: "Iniciar descanso",
    resumeBtn: "Reanudar",
    pauseBtn: "Pausar",
    resetBtn: "Reiniciar",
    skipBtn: "Completar",
    minus5: "-5m",
    plus5: "+5m",
    endsAt: "Fin {time}",
    cycleLabel: "Ciclo {cur}/{total}",
    intentionPlaceholder: "¿Qué vas a avanzar en esta sesión?",
    quickCapturePlaceholder: "Anota una idea rápida sin perder el foco… (Enter)",
    quickCaptureBtn: "Anotar",
    quickCapturedToast: "Guardado en notas",
    toastFocusDoneTitle: "¡Sesión completada!",
    toastFocusDoneBody: "Registrados {mins}m{goal}. Hora de: {next}.",
    toastBreakDoneTitle: "Descanso terminado",
    toastBreakDoneBody: "Listo para tu próxima sesión de enfoque.",
    toastPoppedWindow: "Ventana flotante abierta",
    toastWindowLimit: "Límite de ventanas flotantes alcanzado",
    notesSearchPlaceholder: "Buscar notas…",
    newNoteBtn: "+ Nueva nota",
    scopeWorkspace: "Espacio",
    scopeAll: "Todas",
    colorAll: "Todas",
    editMode: "Editar",
    previewMode: "Vista previa",
    noteTitlePlaceholder: "Título de la nota…",
    noteBodyPlaceholder: "Ideas, hallazgos de debug, comandos o listas Markdown…",
    pinBtn: "Fijar",
    unpinBtn: "Fijada",
    deleteBtn: "Eliminar",
    undoBtn: "Deshacer",
    deletedNoteBanner: "Eliminada \"{title}\"",
    noteStats: "{lines} líneas · {chars} car.",
    noteTasksStats: " · {done}/{total} hechas",
    emptyNotesTitle: "Sin notas aún",
    emptyNotesSub: "Crea una nota de color o captura ideas desde el temporizador.",
    untitledNote: "Sin título",
    todaySprints: "Sesiones hoy",
    todayMinutes: "Tiempo foco",
    activeStreak: "Racha",
    goalProgress: "Meta diaria: {done} / {goal} ({pct}%)",
    chartTitle: "Ritmo de 7 días (minutos)",
    recentSessionsTitle: "Sesiones recientes",
    noSessionsYet: "Completa tu primera sesión para ver tu progreso.",
    clearHistoryBtn: "Limpiar",
    minsShort: "{m}m",
    daysShort: "{d}d",
    weekdays: ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
    seedNote1Title: "Borrador del sprint",
    seedNote1Body: "## Enfoque actual\n- [ ] Definir el siguiente paso técnico\n- [ ] Anotar casos borde y resultados\n\n> Consejo: pulsa **Vista previa** para Markdown o abre **Ventana Notas**.",
    seedNote2Title: "Atajos rápidos",
    seedNote2Body: "### Tips\n- Pulsa **Esc** para cerrar ventanas flotantes\n- Ajusta duraciones y meta diaria en los ajustes del plugin",
  },
  "pt-BR": {
    appTitle: "Estúdio Focus",
    floatTimerTitle: "Timer Flutuante",
    floatNotesTitle: "Notas Flutuantes",
    popTimer: "Janela Timer",
    popNotes: "Janela Notas",
    tabTimer: "Timer",
    tabNotes: "Notas",
    tabInsights: "Insights",
    modeFocus: "Foco",
    modeDeep: "Deep Flow",
    modeShortBreak: "Pausa curta",
    modeLongBreak: "Pausa longa",
    statusRunning: "Focando",
    statusBreakRunning: "Pausando",
    statusPaused: "Pausado",
    statusReady: "Pronto",
    startBtn: "Iniciar foco",
    startBreakBtn: "Iniciar pausa",
    resumeBtn: "Retomar",
    pauseBtn: "Pausar",
    resetBtn: "Resetar",
    skipBtn: "Concluir",
    minus5: "-5m",
    plus5: "+5m",
    endsAt: "Termina {time}",
    cycleLabel: "Ciclo {cur}/{total}",
    intentionPlaceholder: "O que você vai entregar neste ciclo?",
    quickCapturePlaceholder: "Anote uma ideia rápida sem quebrar o foco… (Enter)",
    quickCaptureBtn: "Anotar",
    quickCapturedToast: "Salvo no bloco de notas",
    toastFocusDoneTitle: "Ciclo de foco concluído!",
    toastFocusDoneBody: "{mins}m registrados{goal}. Hora de: {next}.",
    toastBreakDoneTitle: "Pausa concluída",
    toastBreakDoneBody: "Pronto para o próximo ciclo de foco.",
    toastPoppedWindow: "Janela flutuante aberta",
    toastWindowLimit: "Limite de janelas flutuantes atingido",
    notesSearchPlaceholder: "Buscar notas…",
    newNoteBtn: "+ Nova nota",
    scopeWorkspace: "Workspace",
    scopeAll: "Todas",
    colorAll: "Todas",
    editMode: "Editar",
    previewMode: "Visualizar",
    noteTitlePlaceholder: "Título da nota…",
    noteBodyPlaceholder: "Escreva ideias, achados de debug, comandos ou listas Markdown…",
    pinBtn: "Fixar",
    unpinBtn: "Fixada",
    deleteBtn: "Excluir",
    undoBtn: "Desfazer",
    deletedNoteBanner: "\"{title}\" excluída",
    noteStats: "{lines} linhas · {chars} car.",
    noteTasksStats: " · {done}/{total} feitas",
    emptyNotesTitle: "Bloco de notas vazio",
    emptyNotesSub: "Crie uma nota colorida ou capture ideias direto do timer.",
    untitledNote: "Sem título",
    todaySprints: "Ciclos hoje",
    todayMinutes: "Tempo focado",
    activeStreak: "Sequência",
    goalProgress: "Meta diária: {done} / {goal} ({pct}%)",
    chartTitle: "Ritmo de 7 dias (minutos)",
    recentSessionsTitle: "Sessões recentes",
    noSessionsYet: "Conclua seu primeiro ciclo para construir sua sequência.",
    clearHistoryBtn: "Limpar",
    minsShort: "{m}m",
    daysShort: "{d}d",
    weekdays: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
    seedNote1Title: "Rascunho do Sprint",
    seedNote1Body: "## Foco Atual\n- [ ] Quebrar o próximo marco técnico\n- [ ] Anotar casos extremos e métricas\n\n> Dica: clique em **Visualizar** para Markdown ou abra a **Janela Notas**.",
    seedNote2Title: "Dicas Rápidas",
    seedNote2Body: "### Atalhos\n- Pressione **Esc** para fechar janelas flutuantes\n- Ajuste durações e meta diária nas configurações do plugin",
  },
  ru: {
    appTitle: "Фокус-студия",
    floatTimerTitle: "Окно таймера",
    floatNotesTitle: "Плавающие заметки",
    popTimer: "Окно таймера",
    popNotes: "Окно заметок",
    tabTimer: "Таймер",
    tabNotes: "Заметки",
    tabInsights: "Итоги",
    modeFocus: "Фокус",
    modeDeep: "Глубокий",
    modeShortBreak: "Перерыв",
    modeLongBreak: "Длинный",
    statusRunning: "В фокусе",
    statusBreakRunning: "Отдых",
    statusPaused: "Пауза",
    statusReady: "Готов",
    startBtn: "Начать фокус",
    startBreakBtn: "Начать отдых",
    resumeBtn: "Продолжить",
    pauseBtn: "Пауза",
    resetBtn: "Сброс",
    skipBtn: "Завершить",
    minus5: "-5м",
    plus5: "+5м",
    endsAt: "До {time}",
    cycleLabel: "Цикл {cur}/{total}",
    intentionPlaceholder: "Главная задача на этот спринт?",
    quickCapturePlaceholder: "Быстрая заметка без потери фокуса… (Enter)",
    quickCaptureBtn: "Записать",
    quickCapturedToast: "Сохранено в заметки",
    toastFocusDoneTitle: "Фокус-сессия завершена!",
    toastFocusDoneBody: "Записано {mins} мин{goal}. Время для: {next}.",
    toastBreakDoneTitle: "Перерыв окончен",
    toastBreakDoneBody: "Можно начинать следующую фокус-сессию.",
    toastPoppedWindow: "Открыто плавающее окно",
    toastWindowLimit: "Достигнут лимит плавающих окон",
    notesSearchPlaceholder: "Поиск заметок…",
    newNoteBtn: "+ Заметка",
    scopeWorkspace: "Проект",
    scopeAll: "Все",
    colorAll: "Все",
    editMode: "Редактор",
    previewMode: "Просмотр",
    noteTitlePlaceholder: "Заголовок заметки…",
    noteBodyPlaceholder: "Идеи, отладка, команды или чек-листы Markdown…",
    pinBtn: "Закрепить",
    unpinBtn: "Закреплено",
    deleteBtn: "Удалить",
    undoBtn: "Отменить",
    deletedNoteBanner: "Удалено: «{title}»",
    noteStats: "{lines} стр. · {chars} симв.",
    noteTasksStats: " · {done}/{total} готово",
    emptyNotesTitle: "Заметок пока нет",
    emptyNotesSub: "Создайте цветную заметку или запишите мысль прямо из таймера.",
    untitledNote: "Без названия",
    todaySprints: "Сессии сегодня",
    todayMinutes: "Время фокуса",
    activeStreak: "Серия дней",
    goalProgress: "Цель дня: {done} / {goal} ({pct}%)",
    chartTitle: "Ритм фокуса за 7 дней (мин)",
    recentSessionsTitle: "Последние сессии",
    noSessionsYet: "Завершите первую сессию, чтобы начать статистику.",
    clearHistoryBtn: "Очистить",
    minsShort: "{m}м",
    daysShort: "{d}д",
    weekdays: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"],
    seedNote1Title: "Черновик спринта",
    seedNote1Body: "## Текущий фокус\n- [ ] Разбить ближайшую задачу на шаги\n- [ ] Записать крайние случаи и заметки\n\n> Совет: нажмите **Просмотр** для Markdown или откройте отдельное **Окно заметок**.",
    seedNote2Title: "Быстрые советы",
    seedNote2Body: "### Горячие клавиши\n- Плавающее окно закрывается клавишей **Esc**\n- Длительность сессий настраивается в параметрах плагина",
  },
};

function resolveLocaleKey(raw) {
  const s = String(raw || "").trim().toLowerCase().replace(/_/g, "-");
  if (!s) return "en";
  if (s === "zh-tw" || s === "zh-hk" || s === "zh-mo" || s.includes("hant")) return "zh-TW";
  if (s.startsWith("zh")) return "zh-CN";
  if (s.startsWith("ja")) return "ja";
  if (s.startsWith("ko")) return "ko";
  if (s.startsWith("de")) return "de";
  if (s.startsWith("fr")) return "fr";
  if (s.startsWith("es")) return "es";
  if (s.startsWith("pt")) return "pt-BR";
  if (s.startsWith("ru")) return "ru";
  return "en";
}

const activeLocale = signal("en");

function t(key, vars) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  let value = table[key] !== undefined ? table[key] : STRINGS.en[key];
  if (Array.isArray(value)) return value;
  let text = String(value ?? key);
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll("{" + k + "}", String(v));
    }
  }
  return text;
}

// ---------------------------------------------------------------------------
// Reactive Application State
// ---------------------------------------------------------------------------

const initialTab = SURFACE_MODE === "float-notes" ? "notes" : "timer";
const activeTab = signal(initialTab);
const isDarkTheme = signal(true);
const workspaceId = signal("global");
const workspaceName = signal("");

// Plugin Settings (live synced from Config Center)
const focusMinutes = signal(25);
const deepFocusMinutes = signal(50);
const shortBreakMinutes = signal(5);
const longBreakMinutes = signal(15);
const longBreakInterval = signal(4);
const dailyGoalSessions = signal(8);
const autoStartBreaks = signal(false);
const showStatusBadge = signal(true);

// Timer State
const timerMode = signal("focus");
const timerRunning = signal(false);
const timerEndAtMs = signal(0);
const timerDurationMs = signal(25 * 60 * 1000);
const timerRemainingMs = signal(25 * 60 * 1000);
const cycleIndex = signal(1);
const focusIntention = signal("");
const quickCaptureDraft = signal("");
const pulsePhase = signal(0);

// Scratchpad Notes State
const notes = signal([]);
const selectedNoteId = signal(null);
const noteViewMode = signal("edit"); // "edit" | "preview"
const noteSearch = signal("");
const noteColorFilter = signal("all");
const noteScope = signal("all"); // "workspace" | "all"
const deletedNoteUndo = signal(null);

// Focus History State
const sessions = signal([]);

// Cross-surface sync bookkeeping
let lastTimerUpdatedAt = 0;
let lastNotesUpdatedAt = 0;
let lastHistoryUpdatedAt = 0;
let lastCompletedEndAt = 0;
let isVisible = true;
let noteSaveTimer = null;
let lastBadgeSent = "__init__";

// ---------------------------------------------------------------------------
// Date & Formatting Helpers
// ---------------------------------------------------------------------------

function pad2(n) {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

function localDayKey(tsMs) {
  const d = new Date(tsMs);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

function formatClock(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return pad2(m) + ":" + pad2(s);
}

function formatClockHHMM(tsMs) {
  const d = new Date(tsMs);
  return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
}

function durationMsForMode(mode) {
  if (mode === "deep") return Math.max(5, deepFocusMinutes()) * 60 * 1000;
  if (mode === "short_break") return Math.max(1, shortBreakMinutes()) * 60 * 1000;
  if (mode === "long_break") return Math.max(5, longBreakMinutes()) * 60 * 1000;
  return Math.max(5, focusMinutes()) * 60 * 1000;
}

function modeLabel(mode) {
  if (mode === "deep") return t("modeDeep");
  if (mode === "short_break") return t("modeShortBreak");
  if (mode === "long_break") return t("modeLongBreak");
  return t("modeFocus");
}

function isBreakMode(mode) {
  return mode === "short_break" || mode === "long_break";
}

function countMarkdownTasks(body) {
  const text = String(body || "");
  const all = text.match(/^\s*[-*]\s+\[[ xX]\]/gm) || [];
  const done = text.match(/^\s*[-*]\s+\[[xX]\]/gm) || [];
  return { total: all.length, done: done.length };
}

function noteSnippet(body) {
  const lines = String(body || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, "").replace(/^[-*]\s+\[[ xX]\]\s*/, "").replace(/^>\s*/, "").trim())
    .filter(Boolean);
  const first = lines[0] || "";
  return first.length > 64 ? first.slice(0, 62) + "…" : first;
}

function formatRelativeStamp(tsMs) {
  if (!tsMs) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - tsMs) / 60000));
  if (diffMin < 1) return formatClockHHMM(tsMs);
  if (diffMin < 60) return diffMin + "m";
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return hrs + "h";
  return localDayKey(tsMs).slice(5);
}

// ---------------------------------------------------------------------------
// Computed Derived Signals
// ---------------------------------------------------------------------------

const timerProgress = computed(() => {
  const total = Math.max(1000, timerDurationMs());
  const rem = Math.max(0, Math.min(total, timerRemainingMs()));
  return Math.max(0, Math.min(1, 1 - rem / total));
});

const todayStats = computed(() => {
  const today = localDayKey(Date.now());
  const list = sessions();
  let sprints = 0;
  let minutes = 0;
  const daysWithFocus = new Set();

  for (const s of list) {
    if (s.kind === "focus" || s.kind === "deep") {
      daysWithFocus.add(s.dayKey);
      if (s.dayKey === today) {
        sprints += 1;
        minutes += Number(s.minutes || 0);
      }
    }
  }

  // Compute consecutive active-day streak ending today (or yesterday if today hasn't started yet)
  let streak = 0;
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let offset = daysWithFocus.has(today) ? 0 : 1;
  while (offset < 365) {
    const probe = new Date(base.getTime() - offset * 86400000);
    if (daysWithFocus.has(localDayKey(probe.getTime()))) {
      streak += 1;
      offset += 1;
    } else {
      break;
    }
  }

  const goal = Math.max(1, dailyGoalSessions());
  const pct = Math.min(100, Math.round((sprints / goal) * 100));
  return { sprints, minutes, streak, goal, pct };
});

const sevenDaySeries = computed(() => {
  const list = sessions();
  const byDay = new Map();
  for (const s of list) {
    if (s.kind === "focus" || s.kind === "deep") {
      byDay.set(s.dayKey, (byDay.get(s.dayKey) || 0) + Number(s.minutes || 0));
    }
  }
  const weekdays = t("weekdays");
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const out = [];
  for (let i = 6; i >= 0; i -= 1) {
    const ts = midnight - i * 86400000;
    const d = new Date(ts);
    const key = localDayKey(ts);
    out.push({
      dayKey: key,
      label: weekdays[d.getDay()] || "",
      minutes: byDay.get(key) || 0,
      isToday: i === 0,
    });
  }
  return out;
});

const filteredNotes = computed(() => {
  const q = noteSearch().trim().toLowerCase();
  const col = noteColorFilter();
  const scope = noteScope();
  const ws = workspaceId();

  return notes()
    .filter((n) => {
      if (col !== "all" && n.color !== col) return false;
      if (scope === "workspace" && ws !== "global" && n.workspaceId && n.workspaceId !== ws) {
        return false;
      }
      if (q) {
        const hay = ((n.title || "") + " " + (n.body || "") + " " + (n.workspaceName || "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
});

const selectedNote = computed(() => {
  const id = selectedNoteId();
  const all = notes();
  if (id) {
    const found = all.find((n) => n.id === id);
    if (found) return found;
  }
  const vis = filteredNotes();
  return vis[0] || all[0] || null;
});

// ---------------------------------------------------------------------------
// Host RPC Persistence & Cross-Window Synchronization
// ---------------------------------------------------------------------------

async function pushStatusBadge() {
  let nextText = "";
  if (showStatusBadge() && timerRunning()) {
    const prefix = isBreakMode(timerMode()) ? "☕ " : "🍅 ";
    nextText = prefix + formatClock(timerRemainingMs());
  }
  if (nextText === lastBadgeSent) return;
  lastBadgeSent = nextText;
  try {
    await host.call("vibex.ui.setStatusBadge", { text: nextText });
  } catch {
    // Non-fatal
  }
}

function decodeKvPayload(raw) {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof raw === "object") {
    if (typeof raw.value === "string") {
      try {
        return JSON.parse(raw.value);
      } catch {
        return null;
      }
    }
    return raw;
  }
  return null;
}

async function persistTimerState() {
  const now = Date.now();
  lastTimerUpdatedAt = now;
  const payload = {
    version: 1,
    mode: timerMode(),
    running: timerRunning(),
    endAtMs: timerEndAtMs(),
    durationMs: timerDurationMs(),
    remainingMs: timerRemainingMs(),
    cycleIndex: cycleIndex(),
    intention: focusIntention(),
    lastCompletedEndAt,
    updatedAt: now,
    writerId: INSTANCE_ID,
  };
  try {
    await host.call("vibex.storage.kv.set", {
      key: KV_TIMER_KEY,
      value: payload,
    });
  } catch {
    // Non-fatal
  }
  pushStatusBadge().catch(() => {});
}

async function persistNotesState() {
  const now = Date.now();
  lastNotesUpdatedAt = now;
  try {
    await host.call("vibex.storage.kv.set", {
      key: KV_NOTES_KEY,
      value: {
        version: 1,
        notes: notes(),
        updatedAt: now,
        writerId: INSTANCE_ID,
      },
    });
  } catch {
    // Non-fatal
  }
}

function scheduleNotesSave() {
  if (noteSaveTimer) clearTimeout(noteSaveTimer);
  noteSaveTimer = setTimeout(() => {
    noteSaveTimer = null;
    persistNotesState().catch(() => {});
  }, 260);
}

async function persistHistoryState() {
  const now = Date.now();
  lastHistoryUpdatedAt = now;
  try {
    await host.call("vibex.storage.kv.set", {
      key: KV_HISTORY_KEY,
      value: {
        version: 1,
        sessions: sessions().slice(0, 120),
        updatedAt: now,
        writerId: INSTANCE_ID,
      },
    });
  } catch {
    // Non-fatal
  }
}

async function hydrateFromHost(initialBoot) {
  try {
    if (initialBoot) {
      const [locRes, themeRes, wsRes] = await Promise.allSettled([
        host.call("vibex.app.locale", {}),
        host.call("vibex.theme.current", {}),
        host.call("vibex.workspace.activeWorkspace", {}),
      ]);
      if (locRes.status === "fulfilled" && locRes.value) {
        const raw = locRes.value.locale || locRes.value.bcp47 || locRes.value.language;
        if (raw) activeLocale.set(resolveLocaleKey(raw));
      }
      if (themeRes.status === "fulfilled" && themeRes.value) {
        if (typeof themeRes.value.isDark === "boolean") {
          isDarkTheme.set(themeRes.value.isDark);
        }
      }
      if (wsRes.status === "fulfilled" && wsRes.value) {
        const ws = wsRes.value.workspace || wsRes.value;
        if (ws && ws.workspaceId) {
          workspaceId.set(String(ws.workspaceId));
          workspaceName.set(String(ws.projectName || ""));
        }
      }
      await loadSettingsFromHost();
    }

    const [tRes, nRes, hRes] = await Promise.allSettled([
      host.call("vibex.storage.kv.get", { key: KV_TIMER_KEY }),
      host.call("vibex.storage.kv.get", { key: KV_NOTES_KEY }),
      host.call("vibex.storage.kv.get", { key: KV_HISTORY_KEY }),
    ]);

    const parsedTimer = tRes.status === "fulfilled" ? decodeKvPayload(tRes.value) : null;
    if (parsedTimer && typeof parsedTimer === "object") {
      const shouldApply =
        initialBoot ||
        (parsedTimer.updatedAt > lastTimerUpdatedAt && parsedTimer.writerId !== INSTANCE_ID);
      if (shouldApply) {
        lastTimerUpdatedAt = Number(parsedTimer.updatedAt || 0);
        lastCompletedEndAt = Math.max(lastCompletedEndAt, Number(parsedTimer.lastCompletedEndAt || 0));
        const mode = MODES.includes(parsedTimer.mode) ? parsedTimer.mode : "focus";
        timerMode.set(mode);
        const dur = Number(parsedTimer.durationMs) || durationMsForMode(mode);
        timerDurationMs.set(dur);
        cycleIndex.set(Math.max(1, Number(parsedTimer.cycleIndex) || 1));
        if (typeof parsedTimer.intention === "string") focusIntention.set(parsedTimer.intention);
        if (parsedTimer.running && parsedTimer.endAtMs) {
          const left = Math.max(0, Number(parsedTimer.endAtMs) - Date.now());
          timerEndAtMs.set(Number(parsedTimer.endAtMs));
          timerRemainingMs.set(left);
          timerRunning.set(left > 0);
        } else {
          timerRunning.set(false);
          timerEndAtMs.set(0);
          timerRemainingMs.set(
            Number.isFinite(parsedTimer.remainingMs) ? Math.max(0, Number(parsedTimer.remainingMs)) : dur,
          );
        }
      }
    } else if (initialBoot) {
      const dur = durationMsForMode("focus");
      timerDurationMs.set(dur);
      timerRemainingMs.set(dur);
    }

    const parsedNotes = nRes.status === "fulfilled" ? decodeKvPayload(nRes.value) : null;
    if (parsedNotes && Array.isArray(parsedNotes.notes)) {
      const shouldApply =
        initialBoot ||
        (parsedNotes.updatedAt > lastNotesUpdatedAt && parsedNotes.writerId !== INSTANCE_ID);
      if (shouldApply) {
        lastNotesUpdatedAt = Number(parsedNotes.updatedAt || 0);
        notes.set(parsedNotes.notes);
        if (!selectedNoteId() && parsedNotes.notes.length > 0) {
          selectedNoteId.set(parsedNotes.notes[0].id);
        }
      }
    } else if (initialBoot) {
      const now = Date.now();
      const seed = [
        {
          id: "note-welcome-1",
          title: t("seedNote1Title"),
          body: t("seedNote1Body"),
          color: "amber",
          pinned: true,
          workspaceId: workspaceId(),
          workspaceName: workspaceName(),
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "note-welcome-2",
          title: t("seedNote2Title"),
          body: t("seedNote2Body"),
          color: "sky",
          pinned: false,
          workspaceId: workspaceId(),
          workspaceName: workspaceName(),
          createdAt: now - 60000,
          updatedAt: now - 60000,
        },
      ];
      notes.set(seed);
      selectedNoteId.set(seed[0].id);
      persistNotesState().catch(() => {});
    }

    const parsedHistory = hRes.status === "fulfilled" ? decodeKvPayload(hRes.value) : null;
    if (parsedHistory && Array.isArray(parsedHistory.sessions)) {
      const shouldApply =
        initialBoot ||
        (parsedHistory.updatedAt > lastHistoryUpdatedAt && parsedHistory.writerId !== INSTANCE_ID);
      if (shouldApply) {
        lastHistoryUpdatedAt = Number(parsedHistory.updatedAt || 0);
        sessions.set(parsedHistory.sessions);
      }
    }

    pushStatusBadge().catch(() => {});
  } catch {
    // Non-fatal
  }
}

async function loadSettingsFromHost() {
  try {
    const res = await host.call("vibex.app.settings", {});
    const v = res?.values || res || {};
    if (Number(v.focusMinutes) >= 5) focusMinutes.set(Math.min(120, Math.round(Number(v.focusMinutes))));
    if (Number(v.deepFocusMinutes) >= 15) deepFocusMinutes.set(Math.min(120, Math.round(Number(v.deepFocusMinutes))));
    if (Number(v.shortBreakMinutes) >= 1) shortBreakMinutes.set(Math.min(30, Math.round(Number(v.shortBreakMinutes))));
    if (Number(v.longBreakMinutes) >= 5) longBreakMinutes.set(Math.min(60, Math.round(Number(v.longBreakMinutes))));
    if (Number(v.longBreakInterval) >= 2) longBreakInterval.set(Math.min(8, Math.round(Number(v.longBreakInterval))));
    if (Number(v.dailyGoalSessions) >= 1) dailyGoalSessions.set(Math.min(20, Math.round(Number(v.dailyGoalSessions))));
    if (typeof v.autoStartBreaks === "boolean") autoStartBreaks.set(v.autoStartBreaks);
    if (typeof v.showStatusBadge === "boolean") showStatusBadge.set(v.showStatusBadge);

    // If idle at full duration, refresh current mode duration to match updated settings.
    if (!timerRunning() && timerRemainingMs() === timerDurationMs()) {
      const nextDur = durationMsForMode(timerMode());
      timerDurationMs.set(nextDur);
      timerRemainingMs.set(nextDur);
    }
    pushStatusBadge().catch(() => {});
  } catch {
    // Use defaults
  }
}

// ---------------------------------------------------------------------------
// Timer Actions & Drift-Free Ticker
// ---------------------------------------------------------------------------

function selectMode(mode) {
  const dur = durationMsForMode(mode);
  timerMode.set(mode);
  timerRunning.set(false);
  timerEndAtMs.set(0);
  timerDurationMs.set(dur);
  timerRemainingMs.set(dur);
  persistTimerState().catch(() => {});
}

function toggleRunTimer() {
  if (timerRunning()) {
    const left = Math.max(0, timerEndAtMs() - Date.now());
    timerRunning.set(false);
    timerEndAtMs.set(0);
    timerRemainingMs.set(left > 1000 ? left : durationMsForMode(timerMode()));
  } else {
    const rem = timerRemainingMs() > 1000 ? timerRemainingMs() : durationMsForMode(timerMode());
    if (timerRemainingMs() <= 1000) {
      timerDurationMs.set(rem);
    }
    timerRemainingMs.set(rem);
    timerEndAtMs.set(Date.now() + rem);
    timerRunning.set(true);
  }
  persistTimerState().catch(() => {});
}

function resetTimer() {
  const dur = durationMsForMode(timerMode());
  timerRunning.set(false);
  timerEndAtMs.set(0);
  timerDurationMs.set(dur);
  timerRemainingMs.set(dur);
  persistTimerState().catch(() => {});
}

function nudgeTimer(deltaMinutes) {
  const deltaMs = deltaMinutes * 60 * 1000;
  const minMs = 60 * 1000;
  const maxMs = 120 * 60 * 1000;
  if (timerRunning()) {
    const curLeft = Math.max(0, timerEndAtMs() - Date.now());
    const nextLeft = Math.max(minMs, Math.min(maxMs, curLeft + deltaMs));
    timerEndAtMs.set(Date.now() + nextLeft);
    timerRemainingMs.set(nextLeft);
    if (nextLeft > timerDurationMs()) timerDurationMs.set(nextLeft);
  } else {
    const nextRem = Math.max(minMs, Math.min(maxMs, timerRemainingMs() + deltaMs));
    timerRemainingMs.set(nextRem);
    if (nextRem > timerDurationMs() || timerRemainingMs() === timerDurationMs()) {
      timerDurationMs.set(nextRem);
    }
  }
  persistTimerState().catch(() => {});
}

async function completeCurrentPhase(fromManualSkip) {
  const finishedMode = timerMode();
  const completedStamp = timerEndAtMs() || Date.now();
  if (!fromManualSkip && completedStamp > 0 && completedStamp === lastCompletedEndAt) {
    return;
  }
  lastCompletedEndAt = completedStamp;

  const elapsedMs = fromManualSkip
    ? Math.max(60 * 1000, timerDurationMs() - timerRemainingMs())
    : timerDurationMs();
  const loggedMins = Math.max(1, Math.round(elapsedMs / 60000));

  if (!isBreakMode(finishedMode)) {
    const entry = {
      id: "sess-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      kind: finishedMode,
      minutes: loggedMins,
      intention: focusIntention().trim(),
      workspaceName: workspaceName(),
      completedAt: Date.now(),
      dayKey: localDayKey(Date.now()),
    };
    sessions.set([entry, ...sessions()].slice(0, 120));
    await persistHistoryState();

    const interval = Math.max(2, longBreakInterval());
    const curCycle = cycleIndex();
    const isLong = curCycle >= interval;
    const nextMode = isLong ? "long_break" : "short_break";
    const nextCycle = isLong ? 1 : curCycle + 1;
    cycleIndex.set(nextCycle);

    const nextDur = durationMsForMode(nextMode);
    timerMode.set(nextMode);
    timerDurationMs.set(nextDur);
    timerRemainingMs.set(nextDur);

    if (autoStartBreaks() && !fromManualSkip) {
      timerEndAtMs.set(Date.now() + nextDur);
      timerRunning.set(true);
    } else {
      timerEndAtMs.set(0);
      timerRunning.set(false);
    }

    await persistTimerState();

    const goalSuffix = focusIntention().trim() ? " (" + focusIntention().trim() + ")" : "";
    try {
      await host.call("vibex.ui.toast", {
        title: t("toastFocusDoneTitle"),
        message: t("toastFocusDoneBody", {
          mins: loggedMins,
          goal: goalSuffix,
          next: modeLabel(nextMode),
        }),
        level: "success",
      });
    } catch {
      // Non-fatal
    }
  } else {
    const nextDur = durationMsForMode("focus");
    timerMode.set("focus");
    timerDurationMs.set(nextDur);
    timerRemainingMs.set(nextDur);
    timerEndAtMs.set(0);
    timerRunning.set(false);
    await persistTimerState();

    try {
      await host.call("vibex.ui.toast", {
        title: t("toastBreakDoneTitle"),
        message: t("toastBreakDoneBody"),
        level: "info",
      });
    } catch {
      // Non-fatal
    }
  }
}

async function openFloatingSurface(viewId, title, width, height) {
  try {
    await host.call("vibex.ui.openWindow", { viewId, title, width, height });
    await host.call("vibex.ui.toast", {
      title,
      message: t("toastPoppedWindow"),
      level: "info",
    });
  } catch (err) {
    try {
      await host.call("vibex.ui.toast", {
        title,
        message: String(err?.message || err || t("toastWindowLimit")),
        level: "warning",
      });
    } catch {
      // Ignore
    }
  }
}

// ---------------------------------------------------------------------------
// Scratchpad Notes Actions
// ---------------------------------------------------------------------------

function createNewNote(initialTitle, initialBody, colorOverride) {
  const now = Date.now();
  const color =
    colorOverride && NOTE_COLORS.includes(colorOverride)
      ? colorOverride
      : NOTE_COLORS[notes().length % NOTE_COLORS.length];
  const note = {
    id: "note-" + now + "-" + Math.random().toString(36).slice(2, 6),
    title: initialTitle || "",
    body: initialBody || "",
    color,
    pinned: false,
    workspaceId: workspaceId(),
    workspaceName: workspaceName(),
    createdAt: now,
    updatedAt: now,
  };
  notes.set([note, ...notes()]);
  selectedNoteId.set(note.id);
  noteViewMode.set("edit");
  deletedNoteUndo.set(null);
  persistNotesState().catch(() => {});
  return note;
}

function updateSelectedNote(mutator) {
  const cur = selectedNote();
  if (!cur) return;
  const now = Date.now();
  notes.set(
    notes().map((n) => (n.id === cur.id ? { ...mutator(n), updatedAt: now } : n)),
  );
  scheduleNotesSave();
}

function appendSnippetToNote(snippet) {
  const cur = selectedNote();
  if (!cur) {
    createNewNote("", snippet, "amber");
    return;
  }
  const existing = cur.body || "";
  const sep = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
  updateSelectedNote((n) => ({ ...n, body: existing + sep + snippet }));
  noteViewMode.set("edit");
}

function deleteSelectedNote() {
  const cur = selectedNote();
  if (!cur) return;
  const remaining = notes().filter((n) => n.id !== cur.id);
  deletedNoteUndo.set(cur);
  notes.set(remaining);
  selectedNoteId.set(remaining[0]?.id || null);
  persistNotesState().catch(() => {});
}

function undoDeleteNote() {
  const restored = deletedNoteUndo();
  if (!restored) return;
  notes.set([restored, ...notes()]);
  selectedNoteId.set(restored.id);
  deletedNoteUndo.set(null);
  persistNotesState().catch(() => {});
}

async function submitQuickCapture(raw) {
  const text = String(raw || "").trim();
  if (!text) return;
  quickCaptureDraft.set("");
  const stamp = formatClockHHMM(Date.now());
  const line = "- [ ] **" + stamp + "** " + text;

  const list = notes();
  const target = list.find((n) => n.pinned) || list[0];
  if (target) {
    const body = target.body || "";
    const sep = body.length === 0 || body.endsWith("\n") ? "" : "\n";
    const now = Date.now();
    notes.set(
      list.map((n) =>
        n.id === target.id ? { ...n, body: body + sep + line, updatedAt: now } : n,
      ),
    );
    selectedNoteId.set(target.id);
    await persistNotesState();
  } else {
    createNewNote(t("seedNote1Title"), line, "amber");
  }

  try {
    await host.call("vibex.ui.toast", {
      title: t("appTitle"),
      message: t("quickCapturedToast"),
      level: "success",
    });
  } catch {
    // Non-fatal
  }
}

// ---------------------------------------------------------------------------
// Native GPUI Canvas Renderers (Radial Pomodoro Dial + 7-Day Rhythm Chart)
// ---------------------------------------------------------------------------

function drawPomodoroDial(cx, size) {
  const w = size.width || 210;
  const h = size.height || 210;
  const dark = isDarkTheme();
  const mode = timerMode();
  const running = timerRunning();
  const progress = timerProgress();
  const rem = timerRemainingMs();
  const phase = PHASE_THEME[mode] || PHASE_THEME.focus;
  const pulse = pulsePhase();
  const cycleText = t("cycleLabel", {
    cur: cycleIndex(),
    total: Math.max(2, longBreakInterval()),
  });
  const statusText = running
    ? isBreakMode(mode)
      ? t("statusBreakRunning")
      : t("statusRunning")
    : rem < timerDurationMs()
      ? t("statusPaused")
      : t("statusReady");
  const endClock =
    running && timerEndAtMs() > Date.now()
      ? t("endsAt", { time: formatClockHHMM(timerEndAtMs()) })
      : cycleText;

  const centerX = w / 2;
  const centerY = h / 2;
  const outerR = Math.min(w, h) * 0.455;
  const ringR = outerR - 11;

  // 1. 60 mechanical watchmaker dial tick marks around perimeter
  for (let i = 0; i < 60; i += 1) {
    const ang = -Math.PI / 2 + (i / 60) * Math.PI * 2;
    const major = i % 5 === 0;
    const r0 = outerR - (major ? 4.5 : 2.2);
    const r1 = outerR;
    cx.beginPath();
    cx.moveTo(centerX + Math.cos(ang) * r0, centerY + Math.sin(ang) * r0);
    cx.lineTo(centerX + Math.cos(ang) * r1, centerY + Math.sin(ang) * r1);
    cx.lineWidth = major ? 1.5 : 0.9;
    cx.strokeStyle = dark
      ? major
        ? "rgba(226,238,249,0.28)"
        : "rgba(226,238,249,0.11)"
      : major
        ? "rgba(15,32,48,0.24)"
        : "rgba(15,32,48,0.10)";
    cx.stroke();
  }

  // 2. Subtle inner dial plate
  cx.beginPath();
  cx.arc(centerX, centerY, ringR - 12, 0, Math.PI * 2);
  cx.fillStyle = dark ? "rgba(255,255,255,0.025)" : "rgba(15,32,48,0.025)";
  cx.fill();

  // 3. Recessed track ring
  cx.beginPath();
  cx.arc(centerX, centerY, ringR, 0, Math.PI * 2);
  cx.lineWidth = 10;
  cx.strokeStyle = dark ? "rgba(255,255,255,0.085)" : "rgba(15,32,48,0.085)";
  cx.stroke();

  // 4. Phase-colored progress arc (sweeps clockwise from 12 o'clock)
  const startAngle = -Math.PI / 2;
  const sweepAngle = Math.max(0.012, progress * Math.PI * 2);
  const endAngle = startAngle + sweepAngle;

  // Soft outer halo stroke
  cx.beginPath();
  cx.arc(centerX, centerY, ringR, startAngle, endAngle);
  cx.lineWidth = 17;
  cx.lineCap = "round";
  cx.strokeStyle = phase.glow;
  cx.stroke();

  // Main luminous gradient ring
  const grad = cx.createLinearGradient(
    centerX - ringR,
    centerY - ringR,
    centerX + ringR,
    centerY + ringR,
  );
  grad.addColorStop(0, phase.start);
  grad.addColorStop(1, phase.end);
  cx.beginPath();
  cx.arc(centerX, centerY, ringR, startAngle, endAngle);
  cx.lineWidth = 10;
  cx.lineCap = "round";
  cx.strokeStyle = grad;
  cx.stroke();

  // 5. Glowing tip beacon dot (breathes gently while running)
  const tipX = centerX + Math.cos(endAngle) * ringR;
  const tipY = centerY + Math.sin(endAngle) * ringR;
  const breath = running ? 0.5 + 0.5 * Math.sin(pulse * 0.7) : 0.35;
  cx.beginPath();
  cx.arc(tipX, tipY, 7 + breath * 2.5, 0, Math.PI * 2);
  cx.fillStyle = phase.glow;
  cx.fill();
  cx.beginPath();
  cx.arc(tipX, tipY, 4.2, 0, Math.PI * 2);
  cx.fillStyle = "#ffffff";
  cx.fill();

  // 6. Center typography: status label + large tabular countdown + end clock
  cx.textAlign = "center";
  cx.textBaseline = "middle";

  cx.font = "600 11px sans-serif";
  cx.fillStyle = phase.start;
  cx.fillText(statusText.toUpperCase(), centerX, centerY - 31);

  cx.font = "tabular-nums 700 38px sans-serif";
  cx.fillStyle = dark ? "#f4f8fc" : "#0f1f30";
  cx.fillText(formatClock(rem), centerX, centerY + 2);

  cx.font = "500 11px sans-serif";
  cx.fillStyle = dark ? "rgba(182,202,222,0.82)" : "rgba(71,94,117,0.85)";
  cx.fillText(endClock, centerX, centerY + 34);
}

function drawSevenDayChart(cx, size) {
  const w = size.width || 320;
  const h = size.height || 148;
  const dark = isDarkTheme();
  const data = sevenDaySeries();
  const goalMins = Math.max(25, dailyGoalSessions() * focusMinutes());

  const padL = 12;
  const padR = 12;
  const padT = 22;
  const padB = 26;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);

  let maxVal = goalMins;
  for (const d of data) {
    if (d.minutes > maxVal) maxVal = d.minutes;
  }
  maxVal = Math.max(30, Math.ceil(maxVal / 25) * 25);

  // Subtle horizontal gridlines
  cx.lineWidth = 1;
  cx.strokeStyle = dark ? "rgba(255,255,255,0.06)" : "rgba(15,32,48,0.07)";
  for (let step = 0; step <= 2; step += 1) {
    const gy = padT + (plotH * step) / 2;
    cx.beginPath();
    cx.moveTo(padL, gy);
    cx.lineTo(w - padR, gy);
    cx.stroke();
  }

  // Daily goal threshold line (dashed)
  const goalY = padT + plotH * (1 - goalMins / maxVal);
  cx.save();
  cx.setLineDash([4, 4]);
  cx.beginPath();
  cx.moveTo(padL, goalY);
  cx.lineTo(w - padR, goalY);
  cx.lineWidth = 1;
  cx.strokeStyle = dark ? "rgba(45,212,191,0.42)" : "rgba(13,148,136,0.42)";
  cx.stroke();
  cx.restore();

  const colW = plotW / Math.max(1, data.length);
  const barW = Math.min(28, Math.max(14, colW * 0.52));

  cx.textAlign = "center";
  cx.textBaseline = "middle";

  for (let i = 0; i < data.length; i += 1) {
    const item = data[i];
    const cxBar = padL + colW * (i + 0.5);
    const barH = item.minutes > 0 ? Math.max(6, (item.minutes / maxVal) * plotH) : 4;
    const x = cxBar - barW / 2;
    const y = padT + plotH - barH;

    if (item.minutes > 0) {
      const grad = cx.createLinearGradient(x, y, x, padT + plotH);
      if (item.isToday) {
        grad.addColorStop(0, "#fb7185");
        grad.addColorStop(1, "#f97316");
      } else {
        grad.addColorStop(0, "#38bdf8");
        grad.addColorStop(1, "#2dd4bf");
      }
      cx.beginPath();
      cx.roundRect(x, y, barW, barH, [6, 6, 3, 3]);
      cx.fillStyle = grad;
      cx.fill();

      cx.font = "600 10px sans-serif";
      cx.fillStyle = dark ? "rgba(232,243,251,0.88)" : "rgba(15,32,48,0.85)";
      cx.fillText(String(item.minutes), cxBar, y - 9);
    } else {
      cx.beginPath();
      cx.roundRect(x, y, barW, barH, [3, 3, 2, 2]);
      cx.fillStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(15,32,48,0.08)";
      cx.fill();
    }

    cx.font = item.isToday ? "700 10px sans-serif" : "500 10px sans-serif";
    cx.fillStyle = item.isToday
      ? "#f97316"
      : dark
        ? "rgba(148,175,200,0.82)"
        : "rgba(77,103,128,0.85)";
    cx.fillText(item.label, cxBar, h - 10);
  }
}

// ---------------------------------------------------------------------------
// Reusable UI Components
// ---------------------------------------------------------------------------

function pillButton(labelFn, onPress, activeFn) {
  return Button({
    get class() {
      const active = activeFn ? activeFn() : false;
      return active
        ? "px-2.5 py-1 rounded-md bg-primary items-center justify-center"
        : "px-2.5 py-1 rounded-md bg-secondary items-center justify-center";
    },
    onPress,
    children: Text({
      get class() {
        const active = activeFn ? activeFn() : false;
        return active
          ? "text-[11px] font-semibold text-primary-foreground"
          : "text-[11px] font-medium text-secondary-foreground";
      },
      children: labelFn,
    }),
  });
}

function topHeaderBar() {
  return View({
    class: "flex-row items-center justify-between gap-2 pb-1",
    children: [
      View({
        class: "flex-row items-center gap-2 min-w-0 flex-1",
        children: [
          View({
            class: "w-2 h-2 rounded-full",
            get style() {
              return {
                backgroundColor: timerRunning()
                  ? (PHASE_THEME[timerMode()] || PHASE_THEME.focus).start
                  : "#64748b",
              };
            },
          }),
          Text({
            class: "text-xs font-semibold text-foreground",
            children: () =>
              SURFACE_MODE === "float-notes"
                ? t("floatNotesTitle")
                : SURFACE_MODE === "float-timer"
                  ? t("floatTimerTitle")
                  : t("appTitle"),
          }),
        ],
      }),
      // Pop-out independent native floating window controls
      View({
        class: "flex-row items-center gap-1",
        children: [
          cond(
            () => SURFACE_MODE !== "float-timer",
            () =>
              Button({
                class: "px-2 py-1 rounded-md bg-secondary items-center justify-center",
                onPress: () => {
                  openFloatingSurface("focus-float", t("floatTimerTitle"), 410, 620).catch(() => {});
                },
                children: Text({
                  class: "text-[10px] font-medium text-secondary-foreground",
                  children: () => "↗ " + t("popTimer"),
                }),
              }),
            () => null,
          ),
          cond(
            () => SURFACE_MODE !== "float-notes",
            () =>
              Button({
                class: "px-2 py-1 rounded-md bg-secondary items-center justify-center",
                onPress: () => {
                  openFloatingSurface("notes-float", t("floatNotesTitle"), 440, 600).catch(() => {});
                },
                children: Text({
                  class: "text-[10px] font-medium text-secondary-foreground",
                  children: () => "↗ " + t("popNotes"),
                }),
              }),
            () => null,
          ),
        ],
      }),
    ],
  });
}

function miniTimerStripForNotes() {
  return View({
    class: "px-2.5 py-1.5 rounded-xl bg-card border border-border flex-row items-center justify-between gap-2",
    children: [
      View({
        class: "flex-row items-center gap-2",
        children: [
          Text({
            class: "text-xs",
            children: () => (PHASE_THEME[timerMode()] || PHASE_THEME.focus).badge,
          }),
          Text({
            class: "text-xs font-semibold text-foreground",
            children: () => formatClock(timerRemainingMs()),
          }),
          Text({
            class: "text-[11px] text-muted-foreground",
            children: () => modeLabel(timerMode()),
          }),
        ],
      }),
      View({
        class: "flex-row items-center gap-1",
        children: [
          Button({
            class: "px-2.5 py-0.5 rounded-md bg-primary items-center justify-center",
            onPress: () => toggleRunTimer(),
            children: Text({
              class: "text-[10px] font-semibold text-primary-foreground",
              children: () => (timerRunning() ? t("pauseBtn") : t("startBtn")),
            }),
          }),
          Button({
            class: "px-2 py-0.5 rounded-md bg-secondary items-center justify-center",
            onPress: () => activeTab.set("timer"),
            children: Text({
              class: "text-[10px] text-secondary-foreground",
              children: () => t("tabTimer"),
            }),
          }),
        ],
      }),
    ],
  });
}

function mainTabBar() {
  const tabs = [
    { id: "timer", label: () => t("tabTimer") },
    { id: "notes", label: () => t("tabNotes") + " (" + notes().length + ")" },
    { id: "insights", label: () => t("tabInsights") },
  ];
  return View({
    class: "flex-row items-center gap-1 p-1 rounded-xl bg-muted",
    children: tabs.map((tab) =>
      Button({
        get class() {
          return activeTab() === tab.id
            ? "flex-1 py-1.5 rounded-lg bg-card items-center justify-center"
            : "flex-1 py-1.5 rounded-lg items-center justify-center";
        },
        onPress: () => activeTab.set(tab.id),
        children: Text({
          get class() {
            return activeTab() === tab.id
              ? "text-xs font-semibold text-foreground"
              : "text-xs font-medium text-muted-foreground";
          },
          children: tab.label,
        }),
      }),
    ),
  });
}

// ---------------------------------------------------------------------------
// Tab 1: Focus Pomodoro Timer View
// ---------------------------------------------------------------------------

function timerTabView() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2.5 pb-3",
    children: [
      // Mode preset selector pills
      View({
        class: "flex-row flex-wrap items-center justify-center gap-1.5",
        children: MODES.map((m) =>
          pillButton(
            () => (PHASE_THEME[m]?.badge || "") + " " + modeLabel(m),
            () => selectMode(m),
            () => timerMode() === m,
          ),
        ),
      }),

      // Hero Dial Card
      View({
        class: "p-3.5 rounded-2xl bg-card border border-border flex-col items-center gap-3",
        children: [
          Canvas({
            style: { width: 212, height: 212 },
            draw: drawPomodoroDial,
          }),

          // Cycle indicator dots
          View({
            class: "flex-row items-center gap-2",
            children: each(
              () => {
                const count = Math.max(2, longBreakInterval());
                const cur = cycleIndex();
                return Array.from({ length: count }, (_, idx) => ({
                  id: "dot-" + idx,
                  filled: idx < cur - 1 || (idx === cur - 1 && timerRunning() && !isBreakMode(timerMode())),
                  current: idx === cur - 1,
                }));
              },
              (dot) =>
                View({
                  class: "w-2.5 h-2.5 rounded-full",
                  get style() {
                    return {
                      backgroundColor: dot().filled
                        ? (PHASE_THEME[timerMode()] || PHASE_THEME.focus).start
                        : dot().current
                          ? "rgba(249,115,22,0.45)"
                          : isDarkTheme()
                            ? "rgba(255,255,255,0.14)"
                            : "rgba(15,32,48,0.14)",
                    };
                  },
                }),
              (dot) => dot.id,
            ),
          }),

          // Primary Transport Controls
          View({
            class: "w-full flex-row items-center justify-center gap-2",
            children: [
              Button({
                class: "h-9 px-3 rounded-xl bg-secondary items-center justify-center",
                onPress: () => nudgeTimer(-5),
                children: Text({
                  class: "text-xs font-medium text-secondary-foreground",
                  children: () => t("minus5"),
                }),
              }),
              Button({
                class: "flex-1 h-10 px-4 rounded-xl bg-primary items-center justify-center",
                onPress: () => toggleRunTimer(),
                children: Text({
                  class: "text-sm font-semibold text-primary-foreground",
                  children: () => {
                    if (timerRunning()) return t("pauseBtn");
                    if (timerRemainingMs() < timerDurationMs() && timerRemainingMs() > 0) {
                      return t("resumeBtn");
                    }
                    return isBreakMode(timerMode()) ? t("startBreakBtn") : t("startBtn");
                  },
                }),
              }),
              Button({
                class: "h-9 px-3 rounded-xl bg-secondary items-center justify-center",
                onPress: () => nudgeTimer(5),
                children: Text({
                  class: "text-xs font-medium text-secondary-foreground",
                  children: () => t("plus5"),
                }),
              }),
            ],
          }),

          // Secondary Reset / Finish Row
          View({
            class: "w-full flex-row items-center justify-center gap-2",
            children: [
              Button({
                class: "flex-1 h-8 rounded-lg bg-muted items-center justify-center",
                onPress: () => resetTimer(),
                children: Text({
                  class: "text-xs font-medium text-muted-foreground",
                  children: () => t("resetBtn"),
                }),
              }),
              Button({
                class: "flex-1 h-8 rounded-lg bg-muted items-center justify-center",
                onPress: () => {
                  completeCurrentPhase(true).catch(() => {});
                },
                children: Text({
                  class: "text-xs font-medium text-foreground",
                  children: () => t("skipBtn"),
                }),
              }),
            ],
          }),
        ],
      }),

      // Focus Intention Input Card
      View({
        class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-1.5",
        children: [
          Input({
            class: "h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
            get placeholder() {
              return t("intentionPlaceholder");
            },
            get value() {
              return focusIntention();
            },
            onChange: (ev) => {
              const val = typeof ev === "string" ? ev : String(ev?.value ?? "");
              focusIntention.set(val);
            },
            onSubmit: () => {
              persistTimerState().catch(() => {});
            },
          }),
          // Today compact goal bar
          View({
            class: "flex-row items-center justify-between pt-0.5",
            children: [
              Text({
                class: "text-[11px] text-muted-foreground",
                children: () => {
                  const st = todayStats();
                  return t("goalProgress", { done: st.sprints, goal: st.goal, pct: st.pct });
                },
              }),
              Text({
                class: "text-[11px] font-semibold text-primary",
                children: () => t("minsShort", { m: todayStats().minutes }),
              }),
            ],
          }),
          View({
            class: "w-full h-1.5 rounded-full bg-muted overflow-hidden flex-row",
            children: [
              View({
                class: "h-full bg-primary rounded-full",
                get style() {
                  return { flexGrow: todayStats().pct };
                },
              }),
              View({
                class: "h-full",
                get style() {
                  return { flexGrow: Math.max(0, 100 - todayStats().pct) };
                },
              }),
            ],
          }),
        ],
      }),

      // Quick Capture to Scratchpad without breaking flow
      View({
        class: "p-2.5 rounded-xl bg-card border border-border flex-row items-center gap-1.5",
        children: [
          Input({
            class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
            get placeholder() {
              return t("quickCapturePlaceholder");
            },
            get value() {
              return quickCaptureDraft();
            },
            onChange: (ev) => {
              quickCaptureDraft.set(typeof ev === "string" ? ev : String(ev?.value ?? ""));
            },
            onSubmit: (ev) => {
              submitQuickCapture(ev?.text ?? quickCaptureDraft()).catch(() => {});
            },
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
            onPress: () => {
              submitQuickCapture(quickCaptureDraft()).catch(() => {});
            },
            children: Text({
              class: "text-xs font-semibold text-secondary-foreground",
              children: () => t("quickCaptureBtn"),
            }),
          }),
        ],
      }),
    ],
  });
}

// ---------------------------------------------------------------------------
// Tab 2: Floating Scratchpad & Color-Coded Markdown Sticky Notes
// ---------------------------------------------------------------------------

function noteCardItem(item) {
  const isSelected = () => selectedNote()?.id === item().id;
  return Button({
    class: "w-full rounded-xl overflow-hidden flex-row items-stretch border",
    get style() {
      const n = item();
      const pal = NOTE_PALETTE[n.color] || NOTE_PALETTE.amber;
      const dark = isDarkTheme();
      const sel = isSelected();
      return {
        backgroundColor: dark ? pal.darkBg : pal.lightBg,
        borderColor: sel ? pal.bar : dark ? pal.darkBorder : pal.lightBorder,
        borderWidth: sel ? 1.5 : 1,
      };
    },
    onPress: () => {
      selectedNoteId.set(item().id);
    },
    children: [
      // Left semantic color stripe
      View({
        class: "w-1.5",
        get style() {
          return {
            backgroundColor: (NOTE_PALETTE[item().color] || NOTE_PALETTE.amber).bar,
          };
        },
      }),
      // Note card content
      View({
        class: "flex-1 px-2.5 py-2 flex-col gap-0.5 min-w-0",
        children: [
          View({
            class: "w-full flex-row items-center justify-between gap-1",
            children: [
              Text({
                class: "flex-1 text-xs font-semibold text-foreground",
                children: () =>
                  (item().pinned ? "★ " : "") + (item().title?.trim() || t("untitledNote")),
              }),
              Text({
                class: "text-[10px] text-muted-foreground",
                children: () => formatRelativeStamp(item().updatedAt),
              }),
            ],
          }),
          Text({
            class: "text-[11px] text-muted-foreground",
            children: () => noteSnippet(item().body) || "…",
          }),
        ],
      }),
    ],
  });
}

function notesTabView() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2.5 pb-3",
    children: [
      // In dedicated Notes floating window, show live mini Pomodoro bar
      cond(() => SURFACE_MODE === "float-notes", () => miniTimerStripForNotes(), () => null),

      // Search + New Note Toolbar
      View({
        class: "flex-row items-center gap-1.5",
        children: [
          Input({
            class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-card text-xs text-foreground",
            get placeholder() {
              return t("notesSearchPlaceholder");
            },
            get value() {
              return noteSearch();
            },
            onChange: (ev) => {
              noteSearch.set(typeof ev === "string" ? ev : String(ev?.value ?? ""));
            },
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => createNewNote("", "", noteColorFilter() === "all" ? null : noteColorFilter()),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("newNoteBtn"),
            }),
          }),
        ],
      }),

      // Scope + Color Filter Row
      View({
        class: "flex-row flex-wrap items-center justify-between gap-1.5",
        children: [
          View({
            class: "flex-row items-center gap-1",
            children: [
              pillButton(
                () => t("scopeAll"),
                () => noteScope.set("all"),
                () => noteScope() === "all",
              ),
              pillButton(
                () => workspaceName() || t("scopeWorkspace"),
                () => noteScope.set("workspace"),
                () => noteScope() === "workspace",
              ),
            ],
          }),
          View({
            class: "flex-row items-center gap-1",
            children: [
              Button({
                get class() {
                  return noteColorFilter() === "all"
                    ? "px-2 py-0.5 rounded-full bg-primary"
                    : "px-2 py-0.5 rounded-full bg-secondary";
                },
                onPress: () => noteColorFilter.set("all"),
                children: Text({
                  get class() {
                    return noteColorFilter() === "all"
                      ? "text-[10px] font-semibold text-primary-foreground"
                      : "text-[10px] text-secondary-foreground";
                  },
                  children: () => t("colorAll"),
                }),
              }),
              ...NOTE_COLORS.map((col) =>
                Button({
                  class: "w-5 h-5 rounded-full items-center justify-center",
                  get style() {
                    return {
                      backgroundColor: NOTE_PALETTE[col].dot,
                      borderWidth: noteColorFilter() === col ? 2 : 0,
                      borderColor: isDarkTheme() ? "#ffffff" : "#0f1f30",
                    };
                  },
                  onPress: () =>
                    noteColorFilter.set(noteColorFilter() === col ? "all" : col),
                  children: View({ class: "w-1 h-1" }),
                }),
              ),
            ],
          }),
        ],
      }),

      // Undo Delete Banner
      cond(
        () => deletedNoteUndo() !== null,
        () =>
          View({
            class: "px-2.5 py-1.5 rounded-lg bg-muted flex-row items-center justify-between gap-2",
            children: [
              Text({
                class: "flex-1 text-xs text-foreground",
                children: () =>
                  t("deletedNoteBanner", {
                    title: deletedNoteUndo()?.title?.trim() || t("untitledNote"),
                  }),
              }),
              Button({
                class: "px-2.5 py-0.5 rounded bg-primary",
                onPress: () => undoDeleteNote(),
                children: Text({
                  class: "text-[11px] font-semibold text-primary-foreground",
                  children: () => t("undoBtn"),
                }),
              }),
            ],
          }),
        () => null,
      ),

      // Active Sticky Note Editor / Markdown Preview Card
      cond(
        () => selectedNote() !== null,
        () =>
          View({
            class: "p-3 rounded-2xl border flex-col gap-2",
            get style() {
              const cur = selectedNote();
              const pal = NOTE_PALETTE[cur?.color] || NOTE_PALETTE.amber;
              const dark = isDarkTheme();
              return {
                backgroundColor: dark ? pal.darkBg : pal.lightBg,
                borderColor: dark ? pal.darkBorder : pal.lightBorder,
              };
            },
            children: [
              // Title + Edit/Preview Toggle
              View({
                class: "flex-row items-center gap-1.5",
                children: [
                  Input({
                    class:
                      "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs font-semibold text-foreground",
                    get placeholder() {
                      return t("noteTitlePlaceholder");
                    },
                    get value() {
                      return selectedNote()?.title || "";
                    },
                    onChange: (ev) => {
                      const val = typeof ev === "string" ? ev : String(ev?.value ?? "");
                      updateSelectedNote((n) => ({ ...n, title: val }));
                    },
                  }),
                  View({
                    class: "flex-row items-center gap-0.5 p-0.5 rounded-lg bg-muted",
                    children: [
                      pillButton(
                        () => t("editMode"),
                        () => noteViewMode.set("edit"),
                        () => noteViewMode() === "edit",
                      ),
                      pillButton(
                        () => t("previewMode"),
                        () => noteViewMode.set("preview"),
                        () => noteViewMode() === "preview",
                      ),
                    ],
                  }),
                ],
              }),

              // Markdown Quick Insert Chips + Color Swatches
              View({
                class: "flex-row flex-wrap items-center justify-between gap-1",
                children: [
                  View({
                    class: "flex-row items-center gap-1",
                    children: [
                      pillButton(() => "+ [ ]", () => appendSnippetToNote("- [ ] ")),
                      pillButton(() => "+ •", () => appendSnippetToNote("- ")),
                      pillButton(() => "+ #", () => appendSnippetToNote("## ")),
                      pillButton(
                        () => "+ ⏱",
                        () => appendSnippetToNote("[" + formatClockHHMM(Date.now()) + "] "),
                      ),
                    ],
                  }),
                  View({
                    class: "flex-row items-center gap-1",
                    children: NOTE_COLORS.map((col) =>
                      Button({
                        class: "w-4 h-4 rounded-full",
                        get style() {
                          return {
                            backgroundColor: NOTE_PALETTE[col].dot,
                            borderWidth: selectedNote()?.color === col ? 2 : 0,
                            borderColor: isDarkTheme() ? "#ffffff" : "#0f1f30",
                          };
                        },
                        onPress: () => updateSelectedNote((n) => ({ ...n, color: col })),
                        children: View({ class: "w-1 h-1" }),
                      }),
                    ),
                  }),
                ],
              }),

              // Body: Multiline Native Input OR Live GPUI Markdown TextView
              cond(
                () => noteViewMode() === "edit",
                () =>
                  Input({
                    multiline: true,
                    class:
                      "w-full min-h-[168px] p-2.5 rounded-xl border border-input bg-background text-xs text-foreground",
                    get placeholder() {
                      return t("noteBodyPlaceholder");
                    },
                    get value() {
                      return selectedNote()?.body || "";
                    },
                    onChange: (ev) => {
                      const val = typeof ev === "string" ? ev : String(ev?.value ?? "");
                      updateSelectedNote((n) => ({ ...n, body: val }));
                    },
                  }),
                () =>
                  View({
                    class: "w-full min-h-[168px] p-3 rounded-xl border border-border bg-background",
                    children: TextView({
                      get markdown() {
                        return selectedNote()?.body || "_Empty note_";
                      },
                    }),
                  }),
              ),

              // Editor Footer: Stats + Pin / Delete
              View({
                class: "flex-row items-center justify-between gap-2 pt-0.5",
                children: [
                  Text({
                    class: "text-[10px] text-muted-foreground",
                    children: () => {
                      const body = selectedNote()?.body || "";
                      const lines = body ? body.split(/\r?\n/).length : 0;
                      const tasks = countMarkdownTasks(body);
                      const base = t("noteStats", { lines, chars: body.length });
                      return tasks.total > 0
                        ? base + t("noteTasksStats", { done: tasks.done, total: tasks.total })
                        : base;
                    },
                  }),
                  View({
                    class: "flex-row items-center gap-1.5",
                    children: [
                      pillButton(
                        () => (selectedNote()?.pinned ? "★ " + t("unpinBtn") : "☆ " + t("pinBtn")),
                        () => updateSelectedNote((n) => ({ ...n, pinned: !n.pinned })),
                        () => Boolean(selectedNote()?.pinned),
                      ),
                      Button({
                        class: "px-2 py-1 rounded-md bg-muted",
                        onPress: () => deleteSelectedNote(),
                        children: Text({
                          class: "text-[10px] font-medium text-destructive",
                          children: () => t("deleteBtn"),
                        }),
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        () =>
          View({
            class: "py-8 px-4 rounded-2xl bg-card border border-border items-center gap-1.5",
            children: [
              Text({
                class: "text-xs font-semibold text-foreground",
                children: () => t("emptyNotesTitle"),
              }),
              Text({
                class: "text-[11px] text-muted-foreground",
                children: () => t("emptyNotesSub"),
              }),
            ],
          }),
      ),

      // Note Deck List
      View({
        class: "flex-col gap-1.5",
        children: each(
          () => filteredNotes(),
          (item) => noteCardItem(item),
          (item) => item.id,
        ),
      }),
    ],
  });
}

// ---------------------------------------------------------------------------
// Tab 3: Focus Insights & 7-Day Canvas Rhythm Analytics
// ---------------------------------------------------------------------------

function kpiTile(labelFn, valueFn, accentColor) {
  return View({
    class: "flex-1 p-2.5 rounded-xl bg-card border border-border flex-col gap-0.5 items-center",
    children: [
      Text({
        class: "text-base font-bold",
        style: { color: accentColor },
        children: valueFn,
      }),
      Text({
        class: "text-[10px] text-muted-foreground",
        children: labelFn,
      }),
    ],
  });
}

function insightsTabView() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2.5 pb-3",
    children: [
      // 3 KPI Summary Cards
      View({
        class: "flex-row items-stretch gap-2",
        children: [
          kpiTile(
            () => t("todaySprints"),
            () => todayStats().sprints + "/" + todayStats().goal,
            "#f97316",
          ),
          kpiTile(
            () => t("todayMinutes"),
            () => t("minsShort", { m: todayStats().minutes }),
            "#2dd4bf",
          ),
          kpiTile(
            () => t("activeStreak"),
            () => t("daysShort", { d: todayStats().streak }),
            "#a78bfa",
          ),
        ],
      }),

      // 7-Day Focus Bar Chart Card (native GPUI Canvas)
      View({
        class: "p-3 rounded-2xl bg-card border border-border flex-col gap-2",
        children: [
          Text({
            class: "text-xs font-semibold text-foreground",
            children: () => t("chartTitle"),
          }),
          Canvas({
            class: "w-full",
            style: { height: 148 },
            draw: drawSevenDayChart,
          }),
        ],
      }),

      // Recent Completed Sprints List
      View({
        class: "p-3 rounded-2xl bg-card border border-border flex-col gap-2",
        children: [
          View({
            class: "flex-row items-center justify-between",
            children: [
              Text({
                class: "text-xs font-semibold text-foreground",
                children: () => t("recentSessionsTitle"),
              }),
              cond(
                () => sessions().length > 0,
                () =>
                  Button({
                    class: "px-2 py-0.5 rounded bg-muted",
                    onPress: () => {
                      sessions.set([]);
                      persistHistoryState().catch(() => {});
                    },
                    children: Text({
                      class: "text-[10px] text-muted-foreground",
                      children: () => t("clearHistoryBtn"),
                    }),
                  }),
                () => null,
              ),
            ],
          }),
          cond(
            () => sessions().length === 0,
            () =>
              Text({
                class: "text-[11px] text-muted-foreground py-3",
                children: () => t("noSessionsYet"),
              }),
            () =>
              View({
                class: "flex-col gap-1.5",
                children: each(
                  () => sessions().slice(0, 15),
                  (sess) =>
                    View({
                      class: "px-2.5 py-2 rounded-lg bg-background border border-border flex-row items-center justify-between gap-2",
                      children: [
                        View({
                          class: "flex-1 min-w-0 flex-col gap-0.5",
                          children: [
                            Text({
                              class: "text-xs font-medium text-foreground",
                              children: () =>
                                (PHASE_THEME[sess().kind]?.badge || "🍅") +
                                " " +
                                (sess().intention || modeLabel(sess().kind)),
                            }),
                            Text({
                              class: "text-[10px] text-muted-foreground",
                              children: () =>
                                formatClockHHMM(sess().completedAt) +
                                (sess().workspaceName ? " · " + sess().workspaceName : ""),
                            }),
                          ],
                        }),
                        View({
                          class: "px-2 py-0.5 rounded-full bg-secondary",
                          children: Text({
                            class: "text-[10px] font-semibold text-secondary-foreground",
                            children: () => t("minsShort", { m: sess().minutes }),
                          }),
                        }),
                      ],
                    }),
                  (sess) => sess.id,
                ),
              }),
          ),
        ],
      }),
    ],
  });
}

// ---------------------------------------------------------------------------
// Root Application Shell
// ---------------------------------------------------------------------------

function App() {
  return View({
    class: "flex-1 flex-col bg-background p-3 gap-2.5",
    children: [
      topHeaderBar(),
      mainTabBar(),
      cond(
        () => activeTab() === "timer",
        () => timerTabView(),
        () =>
          cond(
            () => activeTab() === "notes",
            () => notesTabView(),
            () => insightsTabView(),
          ),
      ),
    ],
  });
}

// ---------------------------------------------------------------------------
// Drift-Free Ticker & Host Event Subscriptions
// ---------------------------------------------------------------------------

let tickCounter = 0;
setInterval(() => {
  if (!isVisible) return;
  tickCounter += 1;

  if (timerRunning()) {
    pulsePhase.set(tickCounter);
    const left = Math.max(0, timerEndAtMs() - Date.now());
    timerRemainingMs.set(left);
    if (tickCounter % 2 === 0) {
      pushStatusBadge().catch(() => {});
    }
    if (left <= 0) {
      completeCurrentPhase(false).catch(() => {});
    }
  }

  // Gentle cross-surface KV sync every ~2s so Right Rail & Floating Windows stay aligned
  if (tickCounter % 4 === 0) {
    hydrateFromHost(false).catch(() => {});
  }
}, 500);

host.on("workspace.changed", (payload) => {
  if (payload && payload.workspaceId) {
    workspaceId.set(String(payload.workspaceId));
    workspaceName.set(String(payload.projectName || ""));
  }
});

host.on("theme.changed", (payload) => {
  if (payload && typeof payload.isDark === "boolean") {
    isDarkTheme.set(payload.isDark);
  }
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : payload?.locale || payload?.bcp47;
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

host.on("settings.changed", () => {
  loadSettingsFromHost().catch(() => {});
});

host.on("visibility", (state) => {
  isVisible = state !== "hidden";
  if (isVisible) {
    hydrateFromHost(false).catch(() => {});
  }
});

mount(() => App());
hydrateFromHost(true).catch(() => {});
