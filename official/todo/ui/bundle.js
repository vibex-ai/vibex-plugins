import { mount, signal, computed, host, View, Text, Scroll } from "nsh";
import { Button, Checkbox, Input } from "nsh/base";
import { cond, each } from "nsh:rt";

// Official Vibex Workspace TODO v0.2.0 (nsh/js 0.11 + @vibex/api HostChannel).
// Deep developer task workbench with 10-language localization, 3-state workflow,
// subtasks, tags, due dates, workspace file:line jump links, TODO.md import,
// codebase TODO/FIXME scanner, Markdown sync drawer, and live settings sync.

const STATUSES = ["todo", "doing", "done"];
const PRIORITIES = ["high", "medium", "low"];
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const STATUS_RANK = { doing: 0, todo: 1, done: 2 };
const SORT_MODES = ["smart", "priority", "due", "newest"];

// ---------------------------------------------------------------------------
// 10-Language Localization Table (en, zh-CN, zh-TW, ja, ko, de, fr, es, pt-BR, ru)
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "Workspace TODO",
    workspaceFallback: "Workspace",
    progressSummary: "{doing} in progress · {todo} to do · {done} done",
    addPlaceholder: "Add task… (!high #tag @today src/app.rs:42)",
    addBtn: "Add",
    syntaxHint: "Tip: !high !med !low · #tag · @today @tomorrow @week · file.rs:12",
    searchPlaceholder: "Search tasks, #tags, notes, or files…",
    filterAll: "All",
    filterTodo: "To do",
    filterDoing: "Doing",
    filterDone: "Done",
    priHigh: "High",
    priMedium: "Med",
    priLow: "Low",
    dueNone: "No due",
    dueToday: "Today",
    dueTomorrow: "Tomorrow",
    dueWeek: "This week",
    dueOverdue: "Overdue",
    sortSmart: "Smart",
    sortPriority: "Priority",
    sortDue: "Due",
    sortNewest: "Newest",
    scanCode: "Scan TODO",
    scanning: "Scanning…",
    importTodoMd: "TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "Clear done",
    undo: "Undo",
    deletedNotice: "Removed \"{title}\"",
    loading: "Loading workspace tasks…",
    emptyTitle: "All caught up",
    emptySubtitle: "Add a task above, import TODO.md, or scan TODO/FIXME comments.",
    emptyFilteredTitle: "No matching tasks",
    emptyFilteredSubtitle: "Try clearing search, status, or tag filters.",
    clearFilters: "Reset filters",
    titleLabel: "Title",
    notesLabel: "Notes",
    notesPlaceholder: "Context, acceptance criteria, or implementation hints…",
    statusLabel: "Status",
    priorityLabel: "Priority",
    dueLabel: "Due",
    subtasksLabel: "Subtasks",
    addSubtaskPlaceholder: "Add subtask and press Enter…",
    fileLinkLabel: "Workspace file link",
    fileLinkPlaceholder: "Relative path, e.g. src/main.rs:42",
    openFile: "Open",
    tagsLabel: "Tags",
    addTagPlaceholder: "Add tag (e.g. bug, ui)…",
    pin: "Pin",
    unpin: "Pinned",
    duplicate: "Duplicate",
    deleteBtn: "Delete",
    mdExportTitle: "Markdown Checklist",
    mdImportPlaceholder: "Paste lines like: - [ ] Fix bug !high #api",
    mdImportBtn: "Import lines",
    close: "Close",
    saveFailed: "Save failed: {msg}",
    toastCleared: "Cleared {count} completed tasks",
    toastImportedMd: "Imported {count} tasks from {file}",
    toastNoTodoMd: "No TODO.md found in this workspace",
    toastNoNewItems: "All items are already in your list",
    toastScanned: "Found {count} new TODO/FIXME items in code",
    toastNoCodeTodos: "No new TODO/FIXME comments found",
    toastImportedPaste: "Imported {count} tasks from Markdown",
    toastOpenedFile: "Opened {file}",
    toastOpenFileFailed: "Could not open file: {msg}",
    seed1Title: "Review current workspace changes",
    seed1Note: "Inspect modified files and verify tests pass before committing.",
    seed1Sub1: "Check git diff and edge cases",
    seed1Sub2: "Run unit tests and linter",
    seed2Title: "Try scanning codebase TODO comments or importing TODO.md",
    seed2Note: "Click the Scan TODO button above to pull TODO/FIXME markers with jump-to-line links.",
  },
  "zh-CN": {
    appTitle: "工作区待办",
    workspaceFallback: "当前工作区",
    progressSummary: "{doing} 进行中 · {todo} 待开始 · {done} 已完成",
    addPlaceholder: "添加任务…（支持 !high #标签 @today src/app.rs:42）",
    addBtn: "添加",
    syntaxHint: "快捷语法：!high !med !low · #标签 · @today @tomorrow @week · 文件路径:行号",
    searchPlaceholder: "搜索任务、#标签、备注或文件路径…",
    filterAll: "全部",
    filterTodo: "待开始",
    filterDoing: "进行中",
    filterDone: "已完成",
    priHigh: "高",
    priMedium: "中",
    priLow: "低",
    dueNone: "无截止",
    dueToday: "今天",
    dueTomorrow: "明天",
    dueWeek: "本周",
    dueOverdue: "已逾期",
    sortSmart: "智能排序",
    sortPriority: "按优先级",
    sortDue: "按截止日",
    sortNewest: "按最新",
    scanCode: "扫描代码 TODO",
    scanning: "扫描中…",
    importTodoMd: "导入 TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "清空已完成",
    undo: "撤销",
    deletedNotice: "已删除「{title}」",
    loading: "正在加载工作区任务…",
    emptyTitle: "当前暂无待办",
    emptySubtitle: "在上方输入任务，或一键导入 TODO.md / 扫描代码中的 TODO 与 FIXME。",
    emptyFilteredTitle: "没有匹配的任务",
    emptyFilteredSubtitle: "尝试清空搜索词、切换状态或取消标签筛选。",
    clearFilters: "重置筛选",
    titleLabel: "任务标题",
    notesLabel: "备注与上下文",
    notesPlaceholder: "记录验收标准、排查思路或实现备忘…",
    statusLabel: "状态",
    priorityLabel: "优先级",
    dueLabel: "截止日期",
    subtasksLabel: "子任务清单",
    addSubtaskPlaceholder: "输入子任务并回车添加…",
    fileLinkLabel: "关联工作区文件",
    fileLinkPlaceholder: "相对路径，如 src/main.rs:42",
    openFile: "打开",
    tagsLabel: "标签",
    addTagPlaceholder: "添加标签（如 bug、ui）…",
    pin: "置顶",
    unpin: "已置顶",
    duplicate: "复制",
    deleteBtn: "删除",
    mdExportTitle: "Markdown 清单导入 / 导出",
    mdImportPlaceholder: "粘贴 Markdown 清单行，例如：- [ ] 修复登录 !high #auth",
    mdImportBtn: "导入清单",
    close: "关闭",
    saveFailed: "保存失败：{msg}",
    toastCleared: "已清空 {count} 条已完成任务",
    toastImportedMd: "已从 {file} 导入 {count} 条任务",
    toastNoTodoMd: "当前工作区未找到 TODO.md",
    toastNoNewItems: "清单中的任务均已存在",
    toastScanned: "在代码中新发现 {count} 条 TODO / FIXME",
    toastNoCodeTodos: "未在代码中发现新的 TODO / FIXME 注释",
    toastImportedPaste: "已从 Markdown 导入 {count} 条任务",
    toastOpenedFile: "已打开 {file}",
    toastOpenFileFailed: "打开文件失败：{msg}",
    seed1Title: "检查当前工作区改动与测试状态",
    seed1Note: "提交前核对关键修改、边界条件与单元测试结果。",
    seed1Sub1: "检查 Git 变更差异",
    seed1Sub2: "运行关键单测与 Lint 检查",
    seed2Title: "试试扫描代码中的 TODO 注释或导入 TODO.md",
    seed2Note: "点击上方「扫描代码 TODO」可直接拉取源码中的 TODO/FIXME 并一键跳转到对应行。",
  },
  "zh-TW": {
    appTitle: "工作區待辦",
    workspaceFallback: "目前工作區",
    progressSummary: "{doing} 進行中 · {todo} 待開始 · {done} 已完成",
    addPlaceholder: "新增任務…（支援 !high #標籤 @today src/app.rs:42）",
    addBtn: "新增",
    syntaxHint: "快捷語法：!high !med !low · #標籤 · @today @tomorrow @week · 檔案路徑:行號",
    searchPlaceholder: "搜尋任務、#標籤、備註或檔案路徑…",
    filterAll: "全部",
    filterTodo: "待開始",
    filterDoing: "進行中",
    filterDone: "已完成",
    priHigh: "高",
    priMedium: "中",
    priLow: "低",
    dueNone: "無截止",
    dueToday: "今天",
    dueTomorrow: "明天",
    dueWeek: "本週",
    dueOverdue: "已逾期",
    sortSmart: "智慧排序",
    sortPriority: "依優先級",
    sortDue: "依截止日",
    sortNewest: "依最新",
    scanCode: "掃描程式碼 TODO",
    scanning: "掃描中…",
    importTodoMd: "匯入 TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "清除已完成",
    undo: "復原",
    deletedNotice: "已刪除「{title}」",
    loading: "正在載入工作區任務…",
    emptyTitle: "目前沒有待辦事項",
    emptySubtitle: "在上方輸入任務，或一鍵匯入 TODO.md／掃描程式碼中的 TODO 與 FIXME。",
    emptyFilteredTitle: "沒有符合條件的任務",
    emptyFilteredSubtitle: "嘗試清除搜尋關鍵字、切換狀態或取消標籤篩選。",
    clearFilters: "重設篩選",
    titleLabel: "任務標題",
    notesLabel: "備註與上下文",
    notesPlaceholder: "記錄驗收標準、排查思路或實作備忘…",
    statusLabel: "狀態",
    priorityLabel: "優先級",
    dueLabel: "截止日期",
    subtasksLabel: "子任務清單",
    addSubtaskPlaceholder: "輸入子任務並按 Enter 新增…",
    fileLinkLabel: "關聯工作區檔案",
    fileLinkPlaceholder: "相對路徑，例如 src/main.rs:42",
    openFile: "開啟",
    tagsLabel: "標籤",
    addTagPlaceholder: "新增標籤（例如 bug、ui）…",
    pin: "釘選",
    unpin: "已釘選",
    duplicate: "複製",
    deleteBtn: "刪除",
    mdExportTitle: "Markdown 清單匯入／匯出",
    mdImportPlaceholder: "貼上 Markdown 清單，例如：- [ ] 修正登入 !high #auth",
    mdImportBtn: "匯入清單",
    close: "關閉",
    saveFailed: "儲存失敗：{msg}",
    toastCleared: "已清除 {count} 筆已完成任務",
    toastImportedMd: "已從 {file} 匯入 {count} 筆任務",
    toastNoTodoMd: "此工作區找不到 TODO.md",
    toastNoNewItems: "清單中的任務皆已存在",
    toastScanned: "於程式碼中新發現 {count} 筆 TODO／FIXME",
    toastNoCodeTodos: "未於程式碼中發現新的 TODO／FIXME 註解",
    toastImportedPaste: "已從 Markdown 匯入 {count} 筆任務",
    toastOpenedFile: "已開啟 {file}",
    toastOpenFileFailed: "開啟檔案失敗：{msg}",
    seed1Title: "檢視目前工作區變更與測試狀態",
    seed1Note: "提交前核對關鍵修改、邊界條件與單元測試結果。",
    seed1Sub1: "檢查 Git 變更差異",
    seed1Sub2: "執行單元測試與 Lint 檢查",
    seed2Title: "試試掃描程式碼 TODO 註解或匯入 TODO.md",
    seed2Note: "點擊上方「掃描程式碼 TODO」可直接擷取 TODO/FIXME 並跳轉到對應行號。",
  },
  ja: {
    appTitle: "ワークスペース TODO",
    workspaceFallback: "ワークスペース",
    progressSummary: "進行中 {doing} · 未着手 {todo} · 完了 {done}",
    addPlaceholder: "タスクを追加… (!high #tag @today src/app.rs:42)",
    addBtn: "追加",
    syntaxHint: "記法: !high !med !low · #タグ · @today @tomorrow @week · file.rs:12",
    searchPlaceholder: "タスク・#タグ・メモ・ファイルを検索…",
    filterAll: "すべて",
    filterTodo: "未着手",
    filterDoing: "進行中",
    filterDone: "完了",
    priHigh: "高",
    priMedium: "中",
    priLow: "低",
    dueNone: "期限なし",
    dueToday: "今日",
    dueTomorrow: "明日",
    dueWeek: "今週",
    dueOverdue: "期限切れ",
    sortSmart: "スマート",
    sortPriority: "優先度順",
    sortDue: "期限順",
    sortNewest: "新着順",
    scanCode: "コード TODO 検出",
    scanning: "検出中…",
    importTodoMd: "TODO.md 取込",
    markdownDrawer: "Markdown",
    clearDone: "完了を削除",
    undo: "元に戻す",
    deletedNotice: "「{title}」を削除しました",
    loading: "タスクを読み込み中…",
    emptyTitle: "タスクはすべて完了しています",
    emptySubtitle: "上から追加するか、TODO.md 取込・コード内の TODO/FIXME 検出を使えます。",
    emptyFilteredTitle: "一致するタスクがありません",
    emptyFilteredSubtitle: "検索語やステータス・タグの絞り込みを解除してください。",
    clearFilters: "フィルターを解除",
    titleLabel: "タイトル",
    notesLabel: "メモ",
    notesPlaceholder: "背景や受け入れ条件、実装メモ…",
    statusLabel: "ステータス",
    priorityLabel: "優先度",
    dueLabel: "期限",
    subtasksLabel: "サブタスク",
    addSubtaskPlaceholder: "サブタスクを入力して Enter…",
    fileLinkLabel: "関連ファイル",
    fileLinkPlaceholder: "相対パス (例: src/main.rs:42)",
    openFile: "開く",
    tagsLabel: "タグ",
    addTagPlaceholder: "タグを追加 (例: bug, ui)…",
    pin: "固定",
    unpin: "固定中",
    duplicate: "複製",
    deleteBtn: "削除",
    mdExportTitle: "Markdown チェックリスト",
    mdImportPlaceholder: "- [ ] バグ修正 !high #api のように貼り付け",
    mdImportBtn: "取り込む",
    close: "閉じる",
    saveFailed: "保存に失敗しました: {msg}",
    toastCleared: "完了済みタスク {count} 件を削除しました",
    toastImportedMd: "{file} から {count} 件取り込みました",
    toastNoTodoMd: "ワークスペースに TODO.md が見つかりません",
    toastNoNewItems: "すべての項目が既に登録されています",
    toastScanned: "コードから {count} 件の TODO/FIXME を検出しました",
    toastNoCodeTodos: "新しい TODO/FIXME コメントは見つかりませんでした",
    toastImportedPaste: "Markdown から {count} 件取り込みました",
    toastOpenedFile: "{file} を開きました",
    toastOpenFileFailed: "ファイルを開けません: {msg}",
    seed1Title: "ワークスペースの変更とテストを確認",
    seed1Note: "コミット前に差分とエッジケースを確認します。",
    seed1Sub1: "Git 差分を確認",
    seed1Sub2: "ユニットテストと Lint を実行",
    seed2Title: "コード内の TODO 検出や TODO.md 取込を試す",
    seed2Note: "上の「コード TODO 検出」で行番号リンク付きタスクを自動抽出できます。",
  },
  ko: {
    appTitle: "워크스페이스 TODO",
    workspaceFallback: "워크스페이스",
    progressSummary: "진행 중 {doing} · 할 일 {todo} · 완료 {done}",
    addPlaceholder: "작업 추가… (!high #태그 @today src/app.rs:42)",
    addBtn: "추가",
    syntaxHint: "단축 문법: !high !med !low · #태그 · @today @tomorrow @week · file.rs:12",
    searchPlaceholder: "작업, #태그, 메모, 파일 검색…",
    filterAll: "전체",
    filterTodo: "할 일",
    filterDoing: "진행 중",
    filterDone: "완료",
    priHigh: "높음",
    priMedium: "보통",
    priLow: "낮음",
    dueNone: "기한 없음",
    dueToday: "오늘",
    dueTomorrow: "내일",
    dueWeek: "이번 주",
    dueOverdue: "기한 초과",
    sortSmart: "스마트",
    sortPriority: "우선순위순",
    sortDue: "마감순",
    sortNewest: "최신순",
    scanCode: "코드 TODO 스캔",
    scanning: "스캔 중…",
    importTodoMd: "TODO.md 가져오기",
    markdownDrawer: "Markdown",
    clearDone: "완료 비우기",
    undo: "실행 취소",
    deletedNotice: "\"{title}\" 삭제됨",
    loading: "워크스페이스 작업 불러오는 중…",
    emptyTitle: "모든 작업을 마쳤습니다",
    emptySubtitle: "위에서 작업을 추가하거나 TODO.md 가져오기 및 코드 TODO 스캔을 사용해 보세요.",
    emptyFilteredTitle: "일치하는 작업 없음",
    emptyFilteredSubtitle: "검색어나 상태/태그 필터를 초기화해 보세요.",
    clearFilters: "필터 초기화",
    titleLabel: "제목",
    notesLabel: "메모",
    notesPlaceholder: "배경, 완료 기준 또는 구현 메모…",
    statusLabel: "상태",
    priorityLabel: "우선순위",
    dueLabel: "마감일",
    subtasksLabel: "하위 작업",
    addSubtaskPlaceholder: "하위 작업 입력 후 Enter…",
    fileLinkLabel: "연결된 워크스페이스 파일",
    fileLinkPlaceholder: "상대 경로 (예: src/main.rs:42)",
    openFile: "열기",
    tagsLabel: "태그",
    addTagPlaceholder: "태그 추가 (예: bug, ui)…",
    pin: "고정",
    unpin: "고정됨",
    duplicate: "복제",
    deleteBtn: "삭제",
    mdExportTitle: "Markdown 체크리스트",
    mdImportPlaceholder: "- [ ] 버그 수정 !high #api 형식으로 붙여넣기",
    mdImportBtn: "가져오기",
    close: "닫기",
    saveFailed: "저장 실패: {msg}",
    toastCleared: "완료된 작업 {count}개를 비웠습니다",
    toastImportedMd: "{file}에서 {count}개 작업을 가져왔습니다",
    toastNoTodoMd: "워크스페이스에서 TODO.md를 찾을 수 없습니다",
    toastNoNewItems: "모든 항목이 이미 목록에 있습니다",
    toastScanned: "코드에서 새 TODO/FIXME {count}건을 찾았습니다",
    toastNoCodeTodos: "새 TODO/FIXME 주석이 없습니다",
    toastImportedPaste: "Markdown에서 {count}개 작업을 가져왔습니다",
    toastOpenedFile: "{file} 열림",
    toastOpenFileFailed: "파일을 열 수 없음: {msg}",
    seed1Title: "현재 워크스페이스 변경 사항 및 테스트 검토",
    seed1Note: "커밋 전 수정된 파일과 테스트 통과 여부를 확인하세요.",
    seed1Sub1: "Git diff 및 예외 케이스 확인",
    seed1Sub2: "단위 테스트 및 린터 실행",
    seed2Title: "코드 TODO 스캔 또는 TODO.md 가져오기 사용해 보기",
    seed2Note: "상단의 코드 TODO 스캔을 클릭해 소스 코드의 TODO/FIXME를 줄 번호 링크와 함께 불러올 수 있습니다.",
  },
  de: {
    appTitle: "Workspace TODO",
    workspaceFallback: "Arbeitsbereich",
    progressSummary: "{doing} in Arbeit · {todo} offen · {done} erledigt",
    addPlaceholder: "Aufgabe… (!high #tag @today src/app.rs:42)",
    addBtn: "Hinzu",
    syntaxHint: "Syntax: !high !med !low · #tag · @today @tomorrow @week · datei.rs:12",
    searchPlaceholder: "Aufgaben, #Tags, Notizen oder Dateien suchen…",
    filterAll: "Alle",
    filterTodo: "Offen",
    filterDoing: "Aktiv",
    filterDone: "Fertig",
    priHigh: "Hoch",
    priMedium: "Mittel",
    priLow: "Niedrig",
    dueNone: "Ohne Frist",
    dueToday: "Heute",
    dueTomorrow: "Morgen",
    dueWeek: "Diese Woche",
    dueOverdue: "Überfällig",
    sortSmart: "Smart",
    sortPriority: "Priorität",
    sortDue: "Fälligkeit",
    sortNewest: "Neueste",
    scanCode: "Code-TODOs",
    scanning: "Scanne…",
    importTodoMd: "TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "Erledigte leeren",
    undo: "Rückgängig",
    deletedNotice: "„{title}“ entfernt",
    loading: "Lade Aufgaben…",
    emptyTitle: "Alles erledigt",
    emptySubtitle: "Oben Aufgabe erstellen, TODO.md importieren oder Code nach TODO/FIXME scannen.",
    emptyFilteredTitle: "Keine passenden Aufgaben",
    emptyFilteredSubtitle: "Suche oder Status-/Tag-Filter zurücksetzen.",
    clearFilters: "Filter zurücksetzen",
    titleLabel: "Titel",
    notesLabel: "Notizen",
    notesPlaceholder: "Kontext, Kriterien oder Hinweise…",
    statusLabel: "Status",
    priorityLabel: "Priorität",
    dueLabel: "Fällig",
    subtasksLabel: "Unteraufgaben",
    addSubtaskPlaceholder: "Unteraufgabe eingeben + Enter…",
    fileLinkLabel: "Verknüpfte Datei",
    fileLinkPlaceholder: "Relativer Pfad, z. B. src/main.rs:42",
    openFile: "Öffnen",
    tagsLabel: "Tags",
    addTagPlaceholder: "Tag hinzufügen (z. B. bug, ui)…",
    pin: "Anpinnen",
    unpin: "Angepinnt",
    duplicate: "Duplizieren",
    deleteBtn: "Löschen",
    mdExportTitle: "Markdown-Checkliste",
    mdImportPlaceholder: "Zeilen einfügen: - [ ] Bug beheben !high #api",
    mdImportBtn: "Importieren",
    close: "Schließen",
    saveFailed: "Speichern fehlgeschlagen: {msg}",
    toastCleared: "{count} erledigte Aufgaben entfernt",
    toastImportedMd: "{count} Aufgaben aus {file} importiert",
    toastNoTodoMd: "Keine TODO.md im Arbeitsbereich gefunden",
    toastNoNewItems: "Alle Einträge sind bereits vorhanden",
    toastScanned: "{count} neue TODO/FIXME-Kommentare gefunden",
    toastNoCodeTodos: "Keine neuen TODO/FIXME-Kommentare gefunden",
    toastImportedPaste: "{count} Aufgaben aus Markdown importiert",
    toastOpenedFile: "{file} geöffnet",
    toastOpenFileFailed: "Datei konnte nicht geöffnet werden: {msg}",
    seed1Title: "Aktuelle Änderungen und Tests im Arbeitsbereich prüfen",
    seed1Note: "Geänderte Dateien und Tests vor dem Commit kontrollieren.",
    seed1Sub1: "Git-Diff und Randfälle prüfen",
    seed1Sub2: "Tests und Linter ausführen",
    seed2Title: "Code-TODO-Scan oder TODO.md-Import ausprobieren",
    seed2Note: "Über „Code-TODOs“ werden TODO/FIXME-Markierungen inkl. Zeilenlink importiert.",
  },
  fr: {
    appTitle: "Tâches d'espace",
    workspaceFallback: "Espace de travail",
    progressSummary: "{doing} en cours · {todo} à faire · {done} terminé",
    addPlaceholder: "Ajouter… (!high #tag @today src/app.rs:42)",
    addBtn: "Ajouter",
    syntaxHint: "Astuce : !high !med !low · #tag · @today @tomorrow @week · fichier.rs:12",
    searchPlaceholder: "Rechercher tâches, #tags, notes ou fichiers…",
    filterAll: "Tout",
    filterTodo: "À faire",
    filterDoing: "En cours",
    filterDone: "Terminé",
    priHigh: "Haute",
    priMedium: "Moy.",
    priLow: "Basse",
    dueNone: "Sans date",
    dueToday: "Aujourd'hui",
    dueTomorrow: "Demain",
    dueWeek: "Cette semaine",
    dueOverdue: "En retard",
    sortSmart: "Intelligent",
    sortPriority: "Priorité",
    sortDue: "Échéance",
    sortNewest: "Récents",
    scanCode: "Scanner TODO",
    scanning: "Analyse…",
    importTodoMd: "TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "Vider terminés",
    undo: "Annuler",
    deletedNotice: "« {title} » supprimée",
    loading: "Chargement des tâches…",
    emptyTitle: "Tout est à jour",
    emptySubtitle: "Ajoutez une tâche, importez TODO.md ou scannez les commentaires TODO/FIXME.",
    emptyFilteredTitle: "Aucune tâche correspondante",
    emptyFilteredSubtitle: "Réinitialisez la recherche ou les filtres.",
    clearFilters: "Réinitialiser",
    titleLabel: "Titre",
    notesLabel: "Notes",
    notesPlaceholder: "Contexte, critères ou pistes…",
    statusLabel: "Statut",
    priorityLabel: "Priorité",
    dueLabel: "Échéance",
    subtasksLabel: "Sous-tâches",
    addSubtaskPlaceholder: "Ajouter une sous-tâche + Entrée…",
    fileLinkLabel: "Fichier lié",
    fileLinkPlaceholder: "Chemin relatif, ex. src/main.rs:42",
    openFile: "Ouvrir",
    tagsLabel: "Tags",
    addTagPlaceholder: "Ajouter un tag (ex. bug, ui)…",
    pin: "Épingler",
    unpin: "Épinglé",
    duplicate: "Dupliquer",
    deleteBtn: "Supprimer",
    mdExportTitle: "Liste Markdown",
    mdImportPlaceholder: "Collez : - [ ] Corriger bug !high #api",
    mdImportBtn: "Importer",
    close: "Fermer",
    saveFailed: "Échec d'enregistrement : {msg}",
    toastCleared: "{count} tâches terminées supprimées",
    toastImportedMd: "{count} tâches importées depuis {file}",
    toastNoTodoMd: "Aucun fichier TODO.md trouvé",
    toastNoNewItems: "Tous les éléments sont déjà présents",
    toastScanned: "{count} nouveaux TODO/FIXME trouvés dans le code",
    toastNoCodeTodos: "Aucun nouveau TODO/FIXME trouvé",
    toastImportedPaste: "{count} tâches importées depuis Markdown",
    toastOpenedFile: "{file} ouvert",
    toastOpenFileFailed: "Impossible d'ouvrir le fichier : {msg}",
    seed1Title: "Vérifier les modifications et tests de l'espace",
    seed1Note: "Relisez les fichiers modifiés et vérifiez les tests avant de committer.",
    seed1Sub1: "Vérifier le diff Git",
    seed1Sub2: "Lancer les tests et le linter",
    seed2Title: "Essayez le scan TODO du code ou l'import TODO.md",
    seed2Note: "Cliquez sur Scanner TODO pour importer les TODO/FIXME avec lien vers la ligne.",
  },
  es: {
    appTitle: "Tareas del espacio",
    workspaceFallback: "Espacio",
    progressSummary: "{doing} en curso · {todo} pendientes · {done} hechas",
    addPlaceholder: "Añadir… (!high #tag @today src/app.rs:42)",
    addBtn: "Añadir",
    syntaxHint: "Sintaxis: !high !med !low · #tag · @today @tomorrow @week · archivo.rs:12",
    searchPlaceholder: "Buscar tareas, #etiquetas, notas o archivos…",
    filterAll: "Todas",
    filterTodo: "Pendiente",
    filterDoing: "En curso",
    filterDone: "Hechas",
    priHigh: "Alta",
    priMedium: "Media",
    priLow: "Baja",
    dueNone: "Sin fecha",
    dueToday: "Hoy",
    dueTomorrow: "Mañana",
    dueWeek: "Esta semana",
    dueOverdue: "Vencida",
    sortSmart: "Inteligente",
    sortPriority: "Prioridad",
    sortDue: "Vencimiento",
    sortNewest: "Recientes",
    scanCode: "Escanear TODO",
    scanning: "Escaneando…",
    importTodoMd: "TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "Limpiar hechas",
    undo: "Deshacer",
    deletedNotice: "Eliminada \"{title}\"",
    loading: "Cargando tareas…",
    emptyTitle: "Todo al día",
    emptySubtitle: "Añade una tarea, importa TODO.md o escanea comentarios TODO/FIXME.",
    emptyFilteredTitle: "Sin coincidencias",
    emptyFilteredSubtitle: "Prueba limpiando la búsqueda o los filtros.",
    clearFilters: "Restablecer",
    titleLabel: "Título",
    notesLabel: "Notas",
    notesPlaceholder: "Contexto, criterios o apuntes…",
    statusLabel: "Estado",
    priorityLabel: "Prioridad",
    dueLabel: "Fecha límite",
    subtasksLabel: "Subtareas",
    addSubtaskPlaceholder: "Añadir subtarea y pulsar Enter…",
    fileLinkLabel: "Archivo vinculado",
    fileLinkPlaceholder: "Ruta relativa, ej. src/main.rs:42",
    openFile: "Abrir",
    tagsLabel: "Etiquetas",
    addTagPlaceholder: "Añadir etiqueta (ej. bug, ui)…",
    pin: "Fijar",
    unpin: "Fijada",
    duplicate: "Duplicar",
    deleteBtn: "Eliminar",
    mdExportTitle: "Lista Markdown",
    mdImportPlaceholder: "Pega líneas: - [ ] Corregir error !high #api",
    mdImportBtn: "Importar",
    close: "Cerrar",
    saveFailed: "Error al guardar: {msg}",
    toastCleared: "Se limpiaron {count} tareas completadas",
    toastImportedMd: "Importadas {count} tareas desde {file}",
    toastNoTodoMd: "No se encontró TODO.md en este espacio",
    toastNoNewItems: "Todos los elementos ya están en la lista",
    toastScanned: "Encontrados {count} nuevos TODO/FIXME en el código",
    toastNoCodeTodos: "No se encontraron nuevos comentarios TODO/FIXME",
    toastImportedPaste: "Importadas {count} tareas desde Markdown",
    toastOpenedFile: "Abierto {file}",
    toastOpenFileFailed: "No se pudo abrir el archivo: {msg}",
    seed1Title: "Revisar cambios actuales y pruebas del espacio",
    seed1Note: "Verifica archivos modificados y tests antes de hacer commit.",
    seed1Sub1: "Revisar git diff y casos borde",
    seed1Sub2: "Ejecutar pruebas unitarias y linter",
    seed2Title: "Prueba escanear TODOs del código o importar TODO.md",
    seed2Note: "Pulsa Escanear TODO para traer TODO/FIXME con salto directo a línea.",
  },
  "pt-BR": {
    appTitle: "Tarefas do Workspace",
    workspaceFallback: "Workspace",
    progressSummary: "{doing} em andamento · {todo} pendentes · {done} concluídas",
    addPlaceholder: "Adicionar… (!high #tag @today src/app.rs:42)",
    addBtn: "Adicionar",
    syntaxHint: "Dica: !high !med !low · #tag · @today @tomorrow @week · arquivo.rs:12",
    searchPlaceholder: "Buscar tarefas, #tags, notas ou arquivos…",
    filterAll: "Todas",
    filterTodo: "A fazer",
    filterDoing: "Fazendo",
    filterDone: "Feitas",
    priHigh: "Alta",
    priMedium: "Média",
    priLow: "Baixa",
    dueNone: "Sem prazo",
    dueToday: "Hoje",
    dueTomorrow: "Amanhã",
    dueWeek: "Esta semana",
    dueOverdue: "Atrasada",
    sortSmart: "Inteligente",
    sortPriority: "Prioridade",
    sortDue: "Prazo",
    sortNewest: "Recentes",
    scanCode: "Escanear TODO",
    scanning: "Escaneando…",
    importTodoMd: "TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "Limpar feitas",
    undo: "Desfazer",
    deletedNotice: "\"{title}\" removida",
    loading: "Carregando tarefas…",
    emptyTitle: "Tudo em dia",
    emptySubtitle: "Adicione uma tarefa, importe TODO.md ou escaneie comentários TODO/FIXME.",
    emptyFilteredTitle: "Nenhuma tarefa encontrada",
    emptyFilteredSubtitle: "Limpe a busca ou os filtros de status e tag.",
    clearFilters: "Limpar filtros",
    titleLabel: "Título",
    notesLabel: "Notas",
    notesPlaceholder: "Contexto, critérios ou anotações…",
    statusLabel: "Status",
    priorityLabel: "Prioridade",
    dueLabel: "Prazo",
    subtasksLabel: "Subtarefas",
    addSubtaskPlaceholder: "Adicionar subtarefa e pressionar Enter…",
    fileLinkLabel: "Arquivo vinculado",
    fileLinkPlaceholder: "Caminho relativo, ex: src/main.rs:42",
    openFile: "Abrir",
    tagsLabel: "Tags",
    addTagPlaceholder: "Adicionar tag (ex: bug, ui)…",
    pin: "Fixar",
    unpin: "Fixada",
    duplicate: "Duplicar",
    deleteBtn: "Excluir",
    mdExportTitle: "Checklist Markdown",
    mdImportPlaceholder: "Cole linhas: - [ ] Corrigir bug !high #api",
    mdImportBtn: "Importar",
    close: "Fechar",
    saveFailed: "Falha ao salvar: {msg}",
    toastCleared: "{count} tarefas concluídas removidas",
    toastImportedMd: "{count} tarefas importadas de {file}",
    toastNoTodoMd: "Nenhum TODO.md encontrado neste workspace",
    toastNoNewItems: "Todos os itens já estão na lista",
    toastScanned: "{count} novos TODO/FIXME encontrados no código",
    toastNoCodeTodos: "Nenhum novo comentário TODO/FIXME encontrado",
    toastImportedPaste: "{count} tarefas importadas do Markdown",
    toastOpenedFile: "{file} aberto",
    toastOpenFileFailed: "Não foi possível abrir o arquivo: {msg}",
    seed1Title: "Revisar alterações e testes do workspace",
    seed1Note: "Verifique os arquivos modificados e testes antes do commit.",
    seed1Sub1: "Revisar git diff e casos extremos",
    seed1Sub2: "Executar testes unitários e linter",
    seed2Title: "Experimente escanear TODOs no código ou importar TODO.md",
    seed2Note: "Clique em Escanear TODO para trazer TODO/FIXME com salto direto para a linha.",
  },
  ru: {
    appTitle: "Задачи проекта",
    workspaceFallback: "Проект",
    progressSummary: "{doing} в работе · {todo} к выполнению · {done} готово",
    addPlaceholder: "Задача… (!high #тег @today src/app.rs:42)",
    addBtn: "Добавить",
    syntaxHint: "Синтаксис: !high !med !low · #тег · @today @tomorrow @week · file.rs:12",
    searchPlaceholder: "Поиск задач, #тегов, заметок и файлов…",
    filterAll: "Все",
    filterTodo: "План",
    filterDoing: "В работе",
    filterDone: "Готово",
    priHigh: "Выс.",
    priMedium: "Сред.",
    priLow: "Низк.",
    dueNone: "Без срока",
    dueToday: "Сегодня",
    dueTomorrow: "Завтра",
    dueWeek: "На неделе",
    dueOverdue: "Просрочено",
    sortSmart: "Умная",
    sortPriority: "Приоритет",
    sortDue: "Срок",
    sortNewest: "Новые",
    scanCode: "Найти TODO",
    scanning: "Поиск…",
    importTodoMd: "TODO.md",
    markdownDrawer: "Markdown",
    clearDone: "Очистить готовые",
    undo: "Отменить",
    deletedNotice: "Удалено: «{title}»",
    loading: "Загрузка задач проекта…",
    emptyTitle: "Все задачи выполнены",
    emptySubtitle: "Добавьте задачу выше, импортируйте TODO.md или просканируйте код на TODO/FIXME.",
    emptyFilteredTitle: "Ничего не найдено",
    emptyFilteredSubtitle: "Попробуйте сбросить поиск, статус или фильтр по тегу.",
    clearFilters: "Сбросить фильтры",
    titleLabel: "Название",
    notesLabel: "Заметки",
    notesPlaceholder: "Контекст, критерии приёмки или детали…",
    statusLabel: "Статус",
    priorityLabel: "Приоритет",
    dueLabel: "Срок",
    subtasksLabel: "Подзадачи",
    addSubtaskPlaceholder: "Добавить подзадачу и нажать Enter…",
    fileLinkLabel: "Файл в проекте",
    fileLinkPlaceholder: "Относительный путь, напр. src/main.rs:42",
    openFile: "Открыть",
    tagsLabel: "Теги",
    addTagPlaceholder: "Добавить тег (напр. bug, ui)…",
    pin: "Закрепить",
    unpin: "Закреплено",
    duplicate: "Дублировать",
    deleteBtn: "Удалить",
    mdExportTitle: "Чек-лист Markdown",
    mdImportPlaceholder: "Вставьте строки: - [ ] Исправить баг !high #api",
    mdImportBtn: "Импортировать",
    close: "Закрыть",
    saveFailed: "Ошибка сохранения: {msg}",
    toastCleared: "Удалено выполненных задач: {count}",
    toastImportedMd: "Импортировано задач из {file}: {count}",
    toastNoTodoMd: "Файл TODO.md не найден в проекте",
    toastNoNewItems: "Все пункты уже есть в списке",
    toastScanned: "Найдено новых TODO/FIXME в коде: {count}",
    toastNoCodeTodos: "Новых комментариев TODO/FIXME не найдено",
    toastImportedPaste: "Импортировано задач из Markdown: {count}",
    toastOpenedFile: "Открыт файл {file}",
    toastOpenFileFailed: "Не удалось открыть файл: {msg}",
    seed1Title: "Проверить текущие изменения и тесты проекта",
    seed1Note: "Убедитесь, что все изменения и тесты в порядке перед коммитом.",
    seed1Sub1: "Проверить git diff и граничные случаи",
    seed1Sub2: "Запустить тесты и линтер",
    seed2Title: "Попробуйте поиск TODO в коде или импорт TODO.md",
    seed2Note: "Нажмите «Найти TODO», чтобы извлечь TODO/FIXME из кода со ссылками на строки.",
  },
};

function resolveLocaleKey(raw) {
  const s = String(raw || "en").trim();
  if (STRINGS[s]) return s;
  const lower = s.toLowerCase();
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hk") || lower.includes("hant")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("ko")) return "ko";
  if (lower.startsWith("de")) return "de";
  if (lower.startsWith("fr")) return "fr";
  if (lower.startsWith("es")) return "es";
  if (lower.startsWith("pt")) return "pt-BR";
  if (lower.startsWith("ru")) return "ru";
  return "en";
}

// ---------------------------------------------------------------------------
// Reactive State Signals
// ---------------------------------------------------------------------------

const activeLocale = signal("en");
const workspaceId = signal("global");
const workspaceName = signal("");
const tasks = signal([]);
const loading = signal(true);
const scanning = signal(false);
const statusMessage = signal("");

// Settings synchronized from Vibex Plugin Settings
const pluginSettings = signal({
  defaultPriority: "medium",
  showStatusBadge: true,
  autoSortCompleted: true,
  defaultFilter: "all",
});

// Composer state
const draft = signal("");
const draftPriority = signal("medium");
const draftDuePreset = signal("none"); // "none" | "today" | "tomorrow" | "week"

// Filters, search, sort & drawers
const searchQuery = signal("");
const statusFilter = signal("all"); // "all" | "todo" | "doing" | "done"
const tagFilter = signal(null);
const sortMode = signal("smart");
const expandedTaskId = signal(null);
const subtaskDraft = signal("");
const tagDraft = signal("");
const markdownOpen = signal(false);
const markdownImportText = signal("");
const lastDeleted = signal(null); // { task, index }

let persistSeq = 0;

function t(key, vars = null) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  let out = table[key] ?? STRINGS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}

function storageKeyFor(wsId) {
  return `todos:v1:${wsId || "global"}`;
}

// ---------------------------------------------------------------------------
// Date, Parsing & Task Normalization Helpers
// ---------------------------------------------------------------------------

function isoDayOffset(days) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function duePresetToIso(preset) {
  if (preset === "today") return isoDayOffset(0);
  if (preset === "tomorrow") return isoDayOffset(1);
  if (preset === "week") return isoDayOffset(7);
  return null;
}

function formatDueBadge(isoDate) {
  if (!isoDate) return null;
  const today = isoDayOffset(0);
  const tomorrow = isoDayOffset(1);
  if (isoDate < today) return { label: `${t("dueOverdue")} · ${isoDate.slice(5)}`, overdue: true };
  if (isoDate === today) return { label: t("dueToday"), overdue: false };
  if (isoDate === tomorrow) return { label: t("dueTomorrow"), overdue: false };
  return { label: isoDate.slice(5), overdue: false };
}

function normalizeTask(raw) {
  const done = Boolean(raw?.done) || raw?.status === "done";
  const status = done
    ? "done"
    : raw?.status === "doing"
      ? "doing"
      : "todo";
  const priority = PRIORITIES.includes(raw?.priority) ? raw.priority : "medium";
  const tags = Array.isArray(raw?.tags)
    ? [...new Set(raw.tags.map((x) => String(x).trim().toLowerCase().replace(/^#/, "")).filter(Boolean))]
    : [];
  const subtasks = Array.isArray(raw?.subtasks)
    ? raw.subtasks
        .filter((s) => s && typeof s.title === "string" && s.title.trim())
        .map((s) => ({
          id: String(s.id || `sub-${Math.random().toString(36).slice(2, 8)}`),
          title: s.title.trim(),
          done: Boolean(s.done),
        }))
    : [];
  return {
    id: String(raw?.id || `todo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    title: String(raw?.title || "").trim(),
    status,
    done,
    priority,
    tags,
    subtasks,
    notes: typeof raw?.notes === "string" ? raw.notes : "",
    fileRef: typeof raw?.fileRef === "string" ? raw.fileRef.trim() : "",
    dueDate: typeof raw?.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate) ? raw.dueDate : null,
    pinned: Boolean(raw?.pinned),
    createdAt: Number(raw?.createdAt || Date.now()),
  };
}

function parseQuickTaskInput(rawInput, fallbackPriority, fallbackDuePreset) {
  let text = String(rawInput || "").trim();
  let priority = fallbackPriority || "medium";
  let dueDate = duePresetToIso(fallbackDuePreset);
  const tags = [];
  let fileRef = "";

  // Extract priority shorthand: !high !h !p1 / !med !m !p2 / !low !l !p3
  text = text.replace(/(?:^|\s)!(high|h|p1|med|medium|m|p2|low|l|p3)(?=\s|$)/gi, (_, p) => {
    const k = p.toLowerCase();
    if (k === "high" || k === "h" || k === "p1") priority = "high";
    else if (k === "low" || k === "l" || k === "p3") priority = "low";
    else priority = "medium";
    return " ";
  });

  // Extract due shorthand: @today @tomorrow @week @YYYY-MM-DD
  text = text.replace(/(?:^|\s)@(today|tomorrow|week|\d{4}-\d{2}-\d{2})(?=\s|$)/gi, (_, d) => {
    const k = d.toLowerCase();
    if (k === "today") dueDate = isoDayOffset(0);
    else if (k === "tomorrow") dueDate = isoDayOffset(1);
    else if (k === "week") dueDate = isoDayOffset(7);
    else dueDate = k;
    return " ";
  });

  // Extract #tags
  text = text.replace(/(?:^|\s)#([a-zA-Z0-9_\u4e00-\u9fff-]{1,24})(?=\s|$)/g, (_, tag) => {
    const clean = tag.toLowerCase();
    if (!tags.includes(clean)) tags.push(clean);
    return " ";
  });

  // Extract optional relative file:line reference like src/main.rs:42 or `crates/a/b.ts:10`
  text = text.replace(
    /(?:^|\s)`?([a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+\.[a-zA-Z0-9]{1,8}(?::\d+)?)`?(?=\s|$)/,
    (_, ref) => {
      if (!fileRef && !ref.includes("..")) fileRef = ref;
      return " ";
    },
  );

  return {
    title: text.replace(/\s+/g, " ").trim(),
    priority,
    dueDate,
    tags,
    fileRef,
  };
}

function parseFileRef(ref) {
  const clean = String(ref || "").trim();
  if (!clean || clean.includes("..") || clean.startsWith("/")) return null;
  const m = /^(.+?)(?::(\d+))?$/.exec(clean);
  if (!m) return null;
  return {
    path: m[1],
    line: m[2] ? Math.max(1, Number(m[2])) : undefined,
  };
}

function parseMarkdownChecklist(mdText) {
  const items = [];
  for (const rawLine of String(mdText || "").split(/\r?\n/)) {
    const m = /^\s*[-*+]\s+\[([ xX~-])\]\s+(.+?)\s*$/.exec(rawLine);
    if (!m) continue;
    const mark = m[1];
    const parsed = parseQuickTaskInput(m[2], pluginSettings().defaultPriority, "none");
    if (!parsed.title) continue;
    const done = mark === "x" || mark === "X";
    const status = done ? "done" : mark === "~" || mark === "-" ? "doing" : "todo";
    items.push(
      normalizeTask({
        title: parsed.title,
        status,
        done,
        priority: parsed.priority,
        dueDate: parsed.dueDate,
        tags: parsed.tags,
        fileRef: parsed.fileRef,
        createdAt: Date.now() - items.length,
      }),
    );
  }
  return items;
}

function formatTasksAsMarkdown(list) {
  const lines = [];
  for (const task of list) {
    const box = task.status === "done" ? "x" : task.status === "doing" ? "~" : " ";
    const meta = [];
    if (task.priority !== "medium") meta.push(`!${task.priority}`);
    for (const tg of task.tags) meta.push(`#${tg}`);
    if (task.dueDate) meta.push(`@${task.dueDate}`);
    if (task.fileRef) meta.push(`\`${task.fileRef}\``);
    const suffix = meta.length > 0 ? ` ${meta.join(" ")}` : "";
    lines.push(`- [${box}] ${task.title}${suffix}`);
    for (const sub of task.subtasks || []) {
      lines.push(`  - [${sub.done ? "x" : " "}] ${sub.title}`);
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Derived Computed Signals
// ---------------------------------------------------------------------------

const todoCount = computed(() => tasks().filter((x) => x.status === "todo").length);
const doingCount = computed(() => tasks().filter((x) => x.status === "doing").length);
const doneCount = computed(() => tasks().filter((x) => x.status === "done").length);
const openCount = computed(() => todoCount() + doingCount());
const totalCount = computed(() => tasks().length);

const progressPercent = computed(() => {
  const total = totalCount();
  if (total === 0) return 0;
  return Math.round((doneCount() / total) * 100);
});

const allTags = computed(() => {
  const counts = new Map();
  for (const item of tasks()) {
    for (const tg of item.tags || []) {
      counts.set(tg, (counts.get(tg) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));
});

function sortTasks(list) {
  const mode = sortMode();
  const sinkDone = pluginSettings().autoSortCompleted;
  return [...list].sort((a, b) => {
    if (sinkDone && a.done !== b.done) return a.done ? 1 : -1;
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (mode === "smart") {
      const sa = STATUS_RANK[a.status] ?? 1;
      const sb = STATUS_RANK[b.status] ?? 1;
      if (sa !== sb) return sa - sb;
      const pa = PRIORITY_RANK[a.priority] ?? 1;
      const pb = PRIORITY_RANK[b.priority] ?? 1;
      if (pa !== pb) return pa - pb;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
    } else if (mode === "priority") {
      const pa = PRIORITY_RANK[a.priority] ?? 1;
      const pb = PRIORITY_RANK[b.priority] ?? 1;
      if (pa !== pb) return pa - pb;
    } else if (mode === "due") {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
    }
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

const filteredTasks = computed(() => {
  const sf = statusFilter();
  const tf = tagFilter();
  const q = searchQuery().trim().toLowerCase();
  const sorted = sortTasks(tasks());
  return sorted.filter((item) => {
    if (sf !== "all" && item.status !== sf) return false;
    if (tf && !(item.tags || []).includes(tf)) return false;
    if (q) {
      const hay = [
        item.title,
        item.notes,
        item.fileRef,
        ...(item.tags || []),
        ...(item.subtasks || []).map((s) => s.title),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

// ---------------------------------------------------------------------------
// Host RPC Synchronization (Locale, Settings, KV Storage, Badge, Workspace)
// ---------------------------------------------------------------------------

function showToast(message, level = "info") {
  host
    .call("vibex.ui.toast", {
      title: t("appTitle"),
      message,
      level,
    })
    .catch(() => {});
}

async function syncHostLocale() {
  try {
    const res = await host.call("vibex.app.locale", {});
    const raw = res?.locale || res?.bcp47;
    if (raw) activeLocale.set(resolveLocaleKey(raw));
  } catch {
    // Older host without vibex.app.locale falls back cleanly to English.
  }
}

async function syncPluginSettings() {
  try {
    const res = await host.call("vibex.app.settings", {});
    const vals = res?.values || {};
    const next = {
      defaultPriority: PRIORITIES.includes(vals.defaultPriority) ? vals.defaultPriority : "medium",
      showStatusBadge: typeof vals.showStatusBadge === "boolean" ? vals.showStatusBadge : true,
      autoSortCompleted: typeof vals.autoSortCompleted === "boolean" ? vals.autoSortCompleted : true,
      defaultFilter: ["all", "todo", "doing", "done"].includes(vals.defaultFilter)
        ? vals.defaultFilter
        : "all",
    };
    const prev = pluginSettings();
    pluginSettings.set(next);
    if (prev.defaultPriority !== next.defaultPriority && draft().trim() === "") {
      draftPriority.set(next.defaultPriority);
    }
  } catch {
    // Optional on older hosts.
  }
}

async function syncStatusBadge(list) {
  try {
    if (!pluginSettings().showStatusBadge) {
      await host.call("vibex.ui.setStatusBadge", { text: null });
      return;
    }
    const remaining = list.filter((x) => x.status !== "done").length;
    await host.call("vibex.ui.setStatusBadge", {
      text: remaining > 0 ? `TODO ${remaining}` : null,
    });
  } catch {
    // Badge sync is optional when notifications capability is revoked.
  }
}

async function persistTasks(nextList) {
  const normalized = nextList.map(normalizeTask);
  const seq = ++persistSeq;
  const key = storageKeyFor(workspaceId());
  tasks.set(normalized);
  await syncStatusBadge(normalized);
  try {
    await host.call("vibex.storage.kv.set", {
      key,
      value: { schema: 2, items: normalized, updatedAt: Date.now() },
    });
    if (seq === persistSeq) statusMessage.set("");
  } catch (err) {
    if (seq === persistSeq) {
      statusMessage.set(t("saveFailed", { msg: err?.message || "storage unavailable" }));
    }
  }
}

async function loadWorkspaceTasks() {
  loading.set(true);
  statusMessage.set("");
  await Promise.all([syncHostLocale(), syncPluginSettings()]);

  let ws = null;
  try {
    ws = await host.call("vibex.workspace.activeWorkspace", {});
  } catch {
    ws = null;
  }

  const wsId = ws?.workspaceId || ws?.id || "global";
  const wsTitle = ws?.projectName || ws?.name || "";
  const wsChanged = wsId !== workspaceId();
  workspaceId.set(wsId);
  workspaceName.set(wsTitle);
  if (wsChanged) {
    expandedTaskId.set(null);
    tagFilter.set(null);
    lastDeleted.set(null);
    statusFilter.set(pluginSettings().defaultFilter || "all");
  }

  try {
    const saved = await host.call("vibex.storage.kv.get", {
      key: storageKeyFor(wsId),
    });
    const storedItems = Array.isArray(saved?.value?.items)
      ? saved.value.items
      : Array.isArray(saved?.items)
        ? saved.items
        : null;

    if (storedItems) {
      const migrated = storedItems.map(normalizeTask).filter((x) => x.title.length > 0);
      tasks.set(migrated);
      await syncStatusBadge(migrated);
    } else {
      const now = Date.now();
      const seeded = [
        normalizeTask({
          id: `seed-1-${now}`,
          title: t("seed1Title"),
          notes: t("seed1Note"),
          status: "doing",
          priority: "high",
          tags: ["review"],
          dueDate: isoDayOffset(0),
          subtasks: [
            { id: `s1-${now}`, title: t("seed1Sub1"), done: false },
            { id: `s2-${now}`, title: t("seed1Sub2"), done: false },
          ],
          createdAt: now,
        }),
        normalizeTask({
          id: `seed-2-${now + 1}`,
          title: t("seed2Title"),
          notes: t("seed2Note"),
          status: "todo",
          priority: "medium",
          tags: ["workflow"],
          createdAt: now - 1000,
        }),
      ];
      await persistTasks(seeded);
    }
  } catch {
    tasks.set([]);
  } finally {
    loading.set(false);
  }
}

// ---------------------------------------------------------------------------
// Task Mutations & Deep Workspace Actions
// ---------------------------------------------------------------------------

function addTaskFromDraft(rawOverride) {
  const input = rawOverride !== undefined ? rawOverride : draft();
  const parsed = parseQuickTaskInput(input, draftPriority(), draftDuePreset());
  if (!parsed.title) return;
  const item = normalizeTask({
    ...parsed,
    status: "todo",
    done: false,
    createdAt: Date.now(),
  });
  draft.set("");
  draftDuePreset.set("none");
  draftPriority.set(pluginSettings().defaultPriority);
  persistTasks([item, ...tasks()]).catch(() => {});
}

function updateTask(id, updater) {
  const next = tasks().map((item) => (item.id === id ? normalizeTask(updater(item)) : item));
  persistTasks(next).catch(() => {});
}

function toggleTaskDone(id, explicitDone) {
  updateTask(id, (item) => {
    const nextDone = typeof explicitDone === "boolean" ? explicitDone : !item.done;
    return {
      ...item,
      done: nextDone,
      status: nextDone ? "done" : "todo",
    };
  });
}

function cycleTaskStatus(id) {
  updateTask(id, (item) => {
    const idx = STATUSES.indexOf(item.status);
    const nextStatus = STATUSES[(idx + 1) % STATUSES.length];
    return { ...item, status: nextStatus, done: nextStatus === "done" };
  });
}

function removeTask(id) {
  const current = tasks();
  const index = current.findIndex((x) => x.id === id);
  if (index < 0) return;
  const removed = current[index];
  if (expandedTaskId() === id) expandedTaskId.set(null);
  lastDeleted.set({ task: removed, index });
  const next = current.filter((x) => x.id !== id);
  persistTasks(next).catch(() => {});
}

function undoDelete() {
  const snap = lastDeleted();
  if (!snap) return;
  const next = [...tasks()];
  const insertAt = Math.min(Math.max(0, snap.index), next.length);
  next.splice(insertAt, 0, snap.task);
  lastDeleted.set(null);
  persistTasks(next).catch(() => {});
}

function duplicateTask(id) {
  const orig = tasks().find((x) => x.id === id);
  if (!orig) return;
  const copy = normalizeTask({
    ...orig,
    id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    status: "todo",
    done: false,
    pinned: false,
    subtasks: (orig.subtasks || []).map((s, i) => ({
      id: `sub-${Date.now()}-${i}`,
      title: s.title,
      done: false,
    })),
    createdAt: Date.now(),
  });
  persistTasks([copy, ...tasks()]).catch(() => {});
  expandedTaskId.set(copy.id);
}

function clearCompleted() {
  const completed = doneCount();
  if (completed === 0) return;
  const next = tasks().filter((x) => x.status !== "done");
  if (expandedTaskId() && !next.some((x) => x.id === expandedTaskId())) {
    expandedTaskId.set(null);
  }
  persistTasks(next).catch(() => {});
  showToast(t("toastCleared", { count: completed }), "info");
}

function addSubtask(taskId, rawTitle) {
  const title = String(rawTitle || "").trim();
  if (!title) return;
  subtaskDraft.set("");
  updateTask(taskId, (item) => ({
    ...item,
    subtasks: [
      ...(item.subtasks || []),
      { id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title, done: false },
    ],
  }));
}

function toggleSubtask(taskId, subId) {
  updateTask(taskId, (item) => ({
    ...item,
    subtasks: (item.subtasks || []).map((s) => (s.id === subId ? { ...s, done: !s.done } : s)),
  }));
}

function removeSubtask(taskId, subId) {
  updateTask(taskId, (item) => ({
    ...item,
    subtasks: (item.subtasks || []).filter((s) => s.id !== subId),
  }));
}

function addTagToTask(taskId, rawTag) {
  const clean = String(rawTag || "")
    .trim()
    .toLowerCase()
    .replace(/^#/, "")
    .replace(/\s+/g, "-");
  if (!clean) return;
  tagDraft.set("");
  updateTask(taskId, (item) => ({
    ...item,
    tags: item.tags.includes(clean) ? item.tags : [...item.tags, clean],
  }));
}

function removeTagFromTask(taskId, tag) {
  updateTask(taskId, (item) => ({
    ...item,
    tags: item.tags.filter((x) => x !== tag),
  }));
}

async function openWorkspaceFile(ref) {
  const parsed = parseFileRef(ref);
  if (!parsed) return;
  try {
    await host.call("vibex.workspace.openFileAt", {
      path: parsed.path,
      ...(parsed.line ? { line: parsed.line } : {}),
    });
    showToast(t("toastOpenedFile", { file: ref }), "info");
  } catch (err) {
    showToast(t("toastOpenFileFailed", { msg: err?.message || "unavailable" }), "warning");
  }
}

function mergeImportedTasks(incoming) {
  const existing = tasks();
  const seen = new Set(existing.map((x) => `${x.title.toLowerCase()}|${x.fileRef.toLowerCase()}`));
  const fresh = [];
  for (const item of incoming) {
    const key = `${item.title.toLowerCase()}|${item.fileRef.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      fresh.push(item);
    }
  }
  if (fresh.length > 0) {
    persistTasks([...fresh, ...existing]).catch(() => {});
  }
  return fresh.length;
}

async function importFromWorkspaceTodoMd() {
  const candidates = ["TODO.md", "docs/TODO.md", "todo.md"];
  for (const file of candidates) {
    try {
      const res = await host.call("vibex.workspace.readFile", { path: file });
      const content = typeof res?.content === "string" ? res.content : "";
      if (!content.trim()) continue;
      const parsed = parseMarkdownChecklist(content);
      const added = mergeImportedTasks(parsed);
      if (added > 0) {
        showToast(t("toastImportedMd", { count: added, file }), "success");
      } else {
        showToast(t("toastNoNewItems"), "info");
      }
      return;
    } catch {
      // Try next candidate path.
    }
  }
  showToast(t("toastNoTodoMd"), "info");
}

const CODE_EXT_RE = /\.(rs|ts|tsx|js|jsx|mjs|py|go|java|kt|swift|c|cpp|h|hpp|md)$/i;
const TODO_COMMENT_RE = /(?:\/\/|#|\/\*|--)\s*(TODO|FIXME)(?:\(([^)]+)\))?\s*[:\-]\s*(.+?)(?:\*\/)?$/i;

async function scanCodebaseTodos() {
  if (scanning()) return;
  scanning.set(true);
  try {
    const rootEntries = await host.call("vibex.workspace.listFiles", { path: "" });
    const filePaths = [];
    const dirsToVisit = [];

    if (Array.isArray(rootEntries)) {
      for (const e of rootEntries) {
        const name = String(e?.name || "");
        if (!name || name.startsWith(".") || name === "node_modules" || name === "target" || name === "dist") {
          continue;
        }
        if (e?.isDir) {
          if (["src", "app", "apps", "crates", "lib", "packages"].includes(name)) {
            dirsToVisit.push(name);
          }
        } else if (CODE_EXT_RE.test(name)) {
          filePaths.push(name);
        }
      }
    }

    // Walk up to 2 levels into common source roots (bounded to stay fast in sandbox).
    for (const dir of dirsToVisit.slice(0, 4)) {
      if (filePaths.length >= 24) break;
      try {
        const children = await host.call("vibex.workspace.listFiles", { path: dir });
        if (!Array.isArray(children)) continue;
        for (const c of children) {
          if (filePaths.length >= 24) break;
          const cname = String(c?.name || "");
          if (!cname || cname.startsWith(".")) continue;
          const rel = `${dir}/${cname}`;
          if (c?.isDir) {
            try {
              const sub = await host.call("vibex.workspace.listFiles", { path: `${rel}/src` });
              if (Array.isArray(sub)) {
                for (const sc of sub) {
                  if (filePaths.length >= 24) break;
                  if (!sc?.isDir && CODE_EXT_RE.test(String(sc?.name || ""))) {
                    filePaths.push(`${rel}/src/${sc.name}`);
                  }
                }
              }
            } catch {
              // No nested src/ folder; check direct files inside child dir.
              try {
                const sub2 = await host.call("vibex.workspace.listFiles", { path: rel });
                if (Array.isArray(sub2)) {
                  for (const sc of sub2) {
                    if (filePaths.length >= 24) break;
                    if (!sc?.isDir && CODE_EXT_RE.test(String(sc?.name || ""))) {
                      filePaths.push(`${rel}/${sc.name}`);
                    }
                  }
                }
              } catch {
                // Skip unreadable dir.
              }
            }
          } else if (CODE_EXT_RE.test(cname)) {
            filePaths.push(rel);
          }
        }
      } catch {
        // Ignore directory listing errors.
      }
    }

    const found = [];
    for (const relPath of filePaths.slice(0, 24)) {
      try {
        const fileRes = await host.call("vibex.workspace.readFile", { path: relPath });
        const content = typeof fileRes?.content === "string" ? fileRes.content : "";
        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length; i += 1) {
          const m = TODO_COMMENT_RE.exec(lines[i]);
          if (!m) continue;
          const kind = m[1].toUpperCase();
          const scope = m[2] ? m[2].trim().toLowerCase() : "";
          const msg = m[3].trim();
          if (!msg || msg.length < 3) continue;
          const tags = [kind.toLowerCase()];
          if (scope && !tags.includes(scope)) tags.push(scope);
          found.push(
            normalizeTask({
              title: msg.slice(0, 140),
              status: "todo",
              done: false,
              priority: kind === "FIXME" ? "high" : "medium",
              tags,
              fileRef: `${relPath}:${i + 1}`,
              createdAt: Date.now() - found.length,
            }),
          );
          if (found.length >= 25) break;
        }
      } catch {
        // Skip binary/unreadable files.
      }
      if (found.length >= 25) break;
    }

    const added = mergeImportedTasks(found);
    if (added > 0) {
      showToast(t("toastScanned", { count: added }), "success");
    } else {
      showToast(t("toastNoCodeTodos"), "info");
    }
  } catch {
    showToast(t("toastNoCodeTodos"), "info");
  } finally {
    scanning.set(false);
  }
}

function importFromMarkdownPaste() {
  const parsed = parseMarkdownChecklist(markdownImportText());
  const added = mergeImportedTasks(parsed);
  if (added > 0) {
    markdownImportText.set("");
    showToast(t("toastImportedPaste", { count: added }), "success");
  } else {
    showToast(t("toastNoNewItems"), "info");
  }
}

// ---------------------------------------------------------------------------
// UI Primitives & Visual Components
// ---------------------------------------------------------------------------

function priorityLabel(p) {
  if (p === "high") return t("priHigh");
  if (p === "low") return t("priLow");
  return t("priMedium");
}

function priorityDotClass(p) {
  if (p === "high") return "w-2 h-2 rounded-full bg-destructive";
  if (p === "low") return "w-2 h-2 rounded-full bg-muted-foreground opacity-50";
  return "w-2 h-2 rounded-full bg-primary";
}

function statusLabel(s) {
  if (s === "doing") return t("filterDoing");
  if (s === "done") return t("filterDone");
  return t("filterTodo");
}

function sortLabel(m) {
  if (m === "priority") return t("sortPriority");
  if (m === "due") return t("sortDue");
  if (m === "newest") return t("sortNewest");
  return t("sortSmart");
}

function smallActionPill(labelFn, onPress, activeFn = null) {
  return Button({
    get class() {
      const active = activeFn ? activeFn() : false;
      return active
        ? "px-2 py-1 rounded-md bg-primary"
        : "px-2 py-1 rounded-md bg-muted";
    },
    onPress,
    children: Text({
      get class() {
        const active = activeFn ? activeFn() : false;
        return active
          ? "text-[11px] font-medium text-primary-foreground"
          : "text-[11px] font-medium text-muted-foreground";
      },
      children: labelFn,
    }),
  });
}

function statusTabButton(id, labelFn, countFn) {
  return Button({
    get selected() {
      return statusFilter() === id;
    },
    get class() {
      return statusFilter() === id
        ? "flex-1 py-1 px-2 rounded-md bg-card items-center justify-center"
        : "flex-1 py-1 px-2 rounded-md items-center justify-center";
    },
    onPress: () => statusFilter.set(id),
    children: Text({
      get class() {
        return statusFilter() === id
          ? "text-[11px] font-semibold text-foreground"
          : "text-[11px] font-medium text-muted-foreground";
      },
      children: () => {
        const c = countFn();
        return c > 0 ? `${labelFn()} ${c}` : labelFn();
      },
    }),
  });
}

function taskDetailInspector(item) {
  return View({
    class: "mt-2 pt-2.5 border-t border-border flex-col gap-2.5",
    children: [
      // Editable title
      View({
        class: "flex-col gap-1",
        children: [
          Text({
            class: "text-[10px] font-semibold text-muted-foreground",
            children: () => t("titleLabel"),
          }),
          Input({
            class: "h-7 px-2 rounded-md border border-input bg-background text-xs text-foreground",
            get value() {
              return item().title;
            },
            onChange: (ev) => {
              const val = typeof ev === "string" ? ev : String(ev?.value ?? "");
              updateTask(item().id, (cur) => ({ ...cur, title: val }));
            },
          }),
        ],
      }),

      // Notes
      View({
        class: "flex-col gap-1",
        children: [
          Text({
            class: "text-[10px] font-semibold text-muted-foreground",
            children: () => t("notesLabel"),
          }),
          Input({
            class: "h-7 px-2 rounded-md border border-input bg-background text-xs text-foreground",
            get placeholder() {
              return t("notesPlaceholder");
            },
            get value() {
              return item().notes || "";
            },
            onChange: (ev) => {
              const val = typeof ev === "string" ? ev : String(ev?.value ?? "");
              updateTask(item().id, (cur) => ({ ...cur, notes: val }));
            },
          }),
        ],
      }),

      // Status + Priority selectors
      View({
        class: "flex-row flex-wrap items-center gap-1.5",
        children: [
          ...STATUSES.map((st) =>
            smallActionPill(
              () => statusLabel(st),
              () => updateTask(item().id, (cur) => ({ ...cur, status: st, done: st === "done" })),
              () => item().status === st,
            ),
          ),
          View({ class: "w-1" }),
          ...PRIORITIES.map((pr) =>
            smallActionPill(
              () => priorityLabel(pr),
              () => updateTask(item().id, (cur) => ({ ...cur, priority: pr })),
              () => item().priority === pr,
            ),
          ),
        ],
      }),

      // Due date presets
      View({
        class: "flex-row flex-wrap items-center gap-1.5",
        children: [
          Text({
            class: "text-[10px] font-semibold text-muted-foreground",
            children: () => `${t("dueLabel")}:`,
          }),
          smallActionPill(
            () => t("dueNone"),
            () => updateTask(item().id, (cur) => ({ ...cur, dueDate: null })),
            () => !item().dueDate,
          ),
          smallActionPill(
            () => t("dueToday"),
            () => updateTask(item().id, (cur) => ({ ...cur, dueDate: isoDayOffset(0) })),
            () => item().dueDate === isoDayOffset(0),
          ),
          smallActionPill(
            () => t("dueTomorrow"),
            () => updateTask(item().id, (cur) => ({ ...cur, dueDate: isoDayOffset(1) })),
            () => item().dueDate === isoDayOffset(1),
          ),
          smallActionPill(
            () => t("dueWeek"),
            () => updateTask(item().id, (cur) => ({ ...cur, dueDate: isoDayOffset(7) })),
            () => item().dueDate === isoDayOffset(7),
          ),
        ],
      }),

      // Subtasks section
      View({
        class: "flex-col gap-1.5",
        children: [
          Text({
            class: "text-[10px] font-semibold text-muted-foreground",
            children: () => {
              const subs = item().subtasks || [];
              const done = subs.filter((s) => s.done).length;
              return subs.length > 0 ? `${t("subtasksLabel")} (${done}/${subs.length})` : t("subtasksLabel");
            },
          }),
          each(
            () => item().subtasks || [],
            (sub) =>
              View({
                class: "flex-row items-center gap-2 px-2 py-1 rounded bg-background",
                children: [
                  Checkbox({
                    get checked() {
                      return Boolean(sub().done);
                    },
                    indicatorClass:
                      "w-3.5 h-3.5 rounded border border-border items-center justify-center bg-card checked:bg-primary checked:border-primary",
                    indicator: cond(
                      () => Boolean(sub().done),
                      () => Text({ class: "text-[9px] font-bold text-primary-foreground", children: "✓" }),
                      () => null,
                    ),
                    onChange: () => toggleSubtask(item().id, sub().id),
                  }),
                  Text({
                    get class() {
                      return sub().done
                        ? "flex-1 text-xs text-muted-foreground line-through"
                        : "flex-1 text-xs text-foreground";
                    },
                    children: () => sub().title,
                  }),
                  Button({
                    class: "px-1 py-0.5 rounded bg-muted",
                    onPress: () => removeSubtask(item().id, sub().id),
                    children: Text({ class: "text-[10px] text-muted-foreground", children: "×" }),
                  }),
                ],
              }),
            (sub) => sub.id,
          ),
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              Input({
                class: "flex-1 h-7 px-2 rounded-md border border-input bg-background text-xs text-foreground",
                get placeholder() {
                  return t("addSubtaskPlaceholder");
                },
                get value() {
                  return subtaskDraft();
                },
                onChange: (ev) => {
                  subtaskDraft.set(typeof ev === "string" ? ev : String(ev?.value ?? ""));
                },
                onSubmit: (ev) => addSubtask(item().id, ev?.text ?? subtaskDraft()),
              }),
              Button({
                class: "h-7 px-2.5 rounded-md bg-secondary items-center justify-center",
                onPress: () => addSubtask(item().id, subtaskDraft()),
                children: Text({
                  class: "text-[11px] font-medium text-secondary-foreground",
                  children: "+",
                }),
              }),
            ],
          }),
        ],
      }),

      // Linked Workspace File (jump to editor line!)
      View({
        class: "flex-col gap-1",
        children: [
          Text({
            class: "text-[10px] font-semibold text-muted-foreground",
            children: () => t("fileLinkLabel"),
          }),
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              Input({
                class: "flex-1 h-7 px-2 rounded-md border border-input bg-background text-xs text-foreground",
                get placeholder() {
                  return t("fileLinkPlaceholder");
                },
                get value() {
                  return item().fileRef || "";
                },
                onChange: (ev) => {
                  const val = typeof ev === "string" ? ev : String(ev?.value ?? "");
                  updateTask(item().id, (cur) => ({ ...cur, fileRef: val }));
                },
              }),
              cond(
                () => Boolean(parseFileRef(item().fileRef)),
                () =>
                  Button({
                    class: "h-7 px-2.5 rounded-md bg-primary items-center justify-center",
                    onPress: () => openWorkspaceFile(item().fileRef),
                    children: Text({
                      class: "text-[11px] font-medium text-primary-foreground",
                      children: () => t("openFile"),
                    }),
                  }),
                () => null,
              ),
            ],
          }),
        ],
      }),

      // Tags editor
      View({
        class: "flex-col gap-1.5",
        children: [
          Text({
            class: "text-[10px] font-semibold text-muted-foreground",
            children: () => t("tagsLabel"),
          }),
          View({
            class: "flex-row flex-wrap items-center gap-1",
            children: each(
              () => item().tags || [],
              (tg) =>
                Button({
                  class: "px-2 py-0.5 rounded-full bg-secondary",
                  onPress: () => removeTagFromTask(item().id, tg()),
                  children: Text({
                    class: "text-[10px] text-secondary-foreground",
                    children: () => `#${tg()} ×`,
                  }),
                }),
              (tg) => tg,
            ),
          }),
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              Input({
                class: "flex-1 h-7 px-2 rounded-md border border-input bg-background text-xs text-foreground",
                get placeholder() {
                  return t("addTagPlaceholder");
                },
                get value() {
                  return tagDraft();
                },
                onChange: (ev) => {
                  tagDraft.set(typeof ev === "string" ? ev : String(ev?.value ?? ""));
                },
                onSubmit: (ev) => addTagToTask(item().id, ev?.text ?? tagDraft()),
              }),
              Button({
                class: "h-7 px-2.5 rounded-md bg-secondary items-center justify-center",
                onPress: () => addTagToTask(item().id, tagDraft()),
                children: Text({
                  class: "text-[11px] font-medium text-secondary-foreground",
                  children: "#",
                }),
              }),
            ],
          }),
        ],
      }),

      // Footer actions: Pin / Duplicate / Delete
      View({
        class: "flex-row items-center justify-between pt-1",
        children: [
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              smallActionPill(
                () => (item().pinned ? `★ ${t("unpin")}` : `☆ ${t("pin")}`),
                () => updateTask(item().id, (cur) => ({ ...cur, pinned: !cur.pinned })),
                () => Boolean(item().pinned),
              ),
              smallActionPill(
                () => t("duplicate"),
                () => duplicateTask(item().id),
              ),
            ],
          }),
          Button({
            class: "px-2 py-1 rounded-md bg-muted",
            onPress: () => removeTask(item().id),
            children: Text({
              class: "text-[11px] font-medium text-destructive",
              children: () => t("deleteBtn"),
            }),
          }),
        ],
      }),
    ],
  });
}

function taskCard(item) {
  const isExpanded = () => expandedTaskId() === item().id;
  return View({
    get class() {
      const activeBorder = isExpanded() ? "border-primary" : "border-border";
      return `flex-col px-2.5 py-2 rounded-lg border ${activeBorder} bg-card`;
    },
    children: [
      // Top compact row
      View({
        class: "flex-row items-start gap-2",
        children: [
          View({
            class: "pt-0.5",
            children: Checkbox({
              get checked() {
                return Boolean(item().done);
              },
              indicatorClass:
                "w-4 h-4 rounded border border-border items-center justify-center bg-background checked:bg-primary checked:border-primary",
              indicator: cond(
                () => Boolean(item().done),
                () => Text({ class: "text-[10px] font-bold text-primary-foreground", children: "✓" }),
                () => null,
              ),
              onChange: (ev) => {
                const checked = typeof ev === "boolean" ? ev : Boolean(ev?.checked);
                toggleTaskDone(item().id, checked);
              },
            }),
          }),

          // Main title + metadata block (clickable to expand/collapse)
          Button({
            class: "flex-1 min-w-0 flex-col items-start gap-1",
            onPress: () => {
              const id = item().id;
              expandedTaskId.set(expandedTaskId() === id ? null : id);
              subtaskDraft.set("");
              tagDraft.set("");
            },
            children: [
              View({
                class: "w-full flex-row items-center gap-1.5",
                children: [
                  View({
                    get class() {
                      return priorityDotClass(item().priority);
                    },
                  }),
                  cond(
                    () => Boolean(item().pinned),
                    () => Text({ class: "text-[10px] text-primary", children: "★" }),
                    () => null,
                  ),
                  Text({
                    get class() {
                      return item().done
                        ? "flex-1 text-xs font-medium text-muted-foreground line-through"
                        : "flex-1 text-xs font-medium text-foreground";
                    },
                    children: () => item().title,
                  }),
                ],
              }),

              // Metadata chips row (subtasks, due date, tags, file link)
              cond(
                () =>
                  item().status === "doing" ||
                  (item().subtasks || []).length > 0 ||
                  Boolean(item().dueDate) ||
                  (item().tags || []).length > 0 ||
                  Boolean(item().fileRef) ||
                  Boolean(item().notes),
                () =>
                  View({
                    class: "w-full flex-row flex-wrap items-center gap-1",
                    children: [
                      cond(
                        () => item().status === "doing",
                        () =>
                          View({
                            class: "px-1.5 py-0.5 rounded bg-primary",
                            children: Text({
                              class: "text-[10px] font-semibold text-primary-foreground",
                              children: () => t("filterDoing"),
                            }),
                          }),
                        () => null,
                      ),
                      cond(
                        () => (item().subtasks || []).length > 0,
                        () =>
                          View({
                            class: "px-1.5 py-0.5 rounded bg-muted",
                            children: Text({
                              class: "text-[10px] text-muted-foreground",
                              children: () => {
                                const subs = item().subtasks || [];
                                const done = subs.filter((s) => s.done).length;
                                return `☑ ${done}/${subs.length}`;
                              },
                            }),
                          }),
                        () => null,
                      ),
                      cond(
                        () => Boolean(item().dueDate),
                        () =>
                          View({
                            class: "px-1.5 py-0.5 rounded bg-muted",
                            children: Text({
                              get class() {
                                const badge = formatDueBadge(item().dueDate);
                                return badge?.overdue
                                  ? "text-[10px] font-semibold text-destructive"
                                  : "text-[10px] text-muted-foreground";
                              },
                              children: () => formatDueBadge(item().dueDate)?.label || "",
                            }),
                          }),
                        () => null,
                      ),
                      each(
                        () => (item().tags || []).slice(0, 3),
                        (tg) =>
                          View({
                            class: "px-1.5 py-0.5 rounded-full bg-secondary",
                            children: Text({
                              class: "text-[10px] text-secondary-foreground",
                              children: () => `#${tg()}`,
                            }),
                          }),
                        (tg) => tg,
                      ),
                      cond(
                        () => Boolean(parseFileRef(item().fileRef)),
                        () =>
                          Button({
                            class: "px-1.5 py-0.5 rounded bg-muted",
                            onPress: () => openWorkspaceFile(item().fileRef),
                            children: Text({
                              class: "text-[10px] text-primary",
                              children: () => `↗ ${item().fileRef}`,
                            }),
                          }),
                        () => null,
                      ),
                    ],
                  }),
                () => null,
              ),
            ],
          }),

          // Quick status cycler + expand indicator
          View({
            class: "flex-row items-center gap-1",
            children: [
              Button({
                class: "px-1.5 py-0.5 rounded bg-muted",
                onPress: () => cycleTaskStatus(item().id),
                children: Text({
                  class: "text-[10px] font-medium text-muted-foreground",
                  children: () => (item().status === "doing" ? "▶" : item().status === "done" ? "✓" : "○"),
                }),
              }),
              Button({
                class: "px-1 py-0.5 rounded",
                onPress: () => {
                  const id = item().id;
                  expandedTaskId.set(expandedTaskId() === id ? null : id);
                },
                children: Text({
                  class: "text-[10px] text-muted-foreground",
                  children: () => (isExpanded() ? "▴" : "▾"),
                }),
              }),
            ],
          }),
        ],
      }),

      // Inline detail inspector when expanded
      cond(isExpanded, () => taskDetailInspector(item), () => null),
    ],
  });
}

function markdownDrawerCard() {
  return View({
    class: "p-2.5 rounded-lg border border-border bg-card flex-col gap-2",
    children: [
      View({
        class: "flex-row items-center justify-between",
        children: [
          Text({
            class: "text-xs font-semibold text-foreground",
            children: () => t("mdExportTitle"),
          }),
          Button({
            class: "px-2 py-0.5 rounded bg-muted",
            onPress: () => markdownOpen.set(false),
            children: Text({
              class: "text-[10px] text-muted-foreground",
              children: () => t("close"),
            }),
          }),
        ],
      }),
      // Import input row
      View({
        class: "flex-row items-center gap-1.5",
        children: [
          Input({
            class: "flex-1 h-7 px-2 rounded-md border border-input bg-background text-xs text-foreground",
            get placeholder() {
              return t("mdImportPlaceholder");
            },
            get value() {
              return markdownImportText();
            },
            onChange: (ev) => {
              markdownImportText.set(typeof ev === "string" ? ev : String(ev?.value ?? ""));
            },
            onSubmit: () => importFromMarkdownPaste(),
          }),
          Button({
            class: "h-7 px-2.5 rounded-md bg-primary items-center justify-center",
            onPress: () => importFromMarkdownPaste(),
            children: Text({
              class: "text-[11px] font-medium text-primary-foreground",
              children: () => t("mdImportBtn"),
            }),
          }),
        ],
      }),
      // Formatted Markdown snapshot of active list
      View({
        class: "p-2 rounded-md bg-background border border-border",
        children: Text({
          class: "text-[11px] text-muted-foreground",
          children: () => formatTasksAsMarkdown(filteredTasks()) || "- [ ] ...",
        }),
      }),
    ],
  });
}

function App() {
  return View({
    class: "flex-1 flex-col bg-background p-3 gap-2.5",
    children: [
      // 1. Progress & Workspace Header Card
      View({
        class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-2",
        children: [
          View({
            class: "flex-row items-center justify-between gap-2",
            children: [
              View({
                class: "flex-col flex-1 min-w-0",
                children: [
                  Text({
                    class: "text-sm font-semibold text-foreground",
                    children: () => workspaceName() || t("workspaceFallback"),
                  }),
                  Text({
                    class: "text-[11px] text-muted-foreground",
                    children: () =>
                      t("progressSummary", {
                        doing: doingCount(),
                        todo: todoCount(),
                        done: doneCount(),
                      }),
                  }),
                ],
              }),
              Text({
                class: "text-xs font-semibold text-primary",
                children: () => `${progressPercent()}%`,
              }),
            ],
          }),

          // Proportional progress bar
          View({
            class: "w-full h-1.5 rounded-full bg-muted overflow-hidden flex-row",
            children: [
              View({
                class: "h-full bg-primary rounded-full",
                style: () => ({ flexGrow: progressPercent() }),
              }),
              View({
                class: "h-full",
                style: () => ({ flexGrow: Math.max(0, 100 - progressPercent()) }),
              }),
            ],
          }),

          // Quick workbench tools row
          View({
            class: "flex-row flex-wrap items-center gap-1.5",
            children: [
              smallActionPill(
                () => (scanning() ? t("scanning") : t("scanCode")),
                () => {
                  scanCodebaseTodos().catch(() => {});
                },
              ),
              smallActionPill(
                () => t("importTodoMd"),
                () => {
                  importFromWorkspaceTodoMd().catch(() => {});
                },
              ),
              smallActionPill(
                () => t("markdownDrawer"),
                () => markdownOpen.set(!markdownOpen()),
                () => markdownOpen(),
              ),
              smallActionPill(
                () => `↕ ${sortLabel(sortMode())}`,
                () => {
                  const idx = SORT_MODES.indexOf(sortMode());
                  sortMode.set(SORT_MODES[(idx + 1) % SORT_MODES.length]);
                },
              ),
              cond(
                () => doneCount() > 0,
                () =>
                  smallActionPill(
                    () => t("clearDone"),
                    () => clearCompleted(),
                  ),
                () => null,
              ),
            ],
          }),
        ],
      }),

      // 2. Smart Quick-Add Composer
      View({
        class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-1.5",
        children: [
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              Input({
                class:
                  "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                get placeholder() {
                  return t("addPlaceholder");
                },
                get value() {
                  return draft();
                },
                onChange: (ev) => {
                  draft.set(typeof ev === "string" ? ev : String(ev?.value ?? ""));
                },
                onSubmit: (ev) => addTaskFromDraft(ev?.text ?? draft()),
              }),
              Button({
                class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                onPress: () => addTaskFromDraft(draft()),
                children: Text({
                  class: "text-xs font-semibold text-primary-foreground",
                  children: () => t("addBtn"),
                }),
              }),
            ],
          }),
          View({
            class: "flex-row flex-wrap items-center justify-between gap-1",
            children: [
              View({
                class: "flex-row items-center gap-1",
                children: PRIORITIES.map((p) =>
                  smallActionPill(
                    () => priorityLabel(p),
                    () => draftPriority.set(p),
                    () => draftPriority() === p,
                  ),
                ),
              }),
              View({
                class: "flex-row items-center gap-1",
                children: ["today", "tomorrow", "week"].map((preset) =>
                  smallActionPill(
                    () =>
                      preset === "today"
                        ? t("dueToday")
                        : preset === "tomorrow"
                          ? t("dueTomorrow")
                          : t("dueWeek"),
                    () => draftDuePreset.set(draftDuePreset() === preset ? "none" : preset),
                    () => draftDuePreset() === preset,
                  ),
                ),
              }),
            ],
          }),
          Text({
            class: "text-[10px] text-muted-foreground",
            children: () => t("syntaxHint"),
          }),
        ],
      }),

      // Optional Markdown import/export drawer
      cond(() => markdownOpen(), () => markdownDrawerCard(), () => null),

      // 3. Search + Segmented Status Filter + Tag Filter Strip
      View({
        class: "flex-col gap-1.5",
        children: [
          Input({
            class: "h-7 px-2.5 rounded-lg border border-input bg-card text-xs text-foreground",
            get placeholder() {
              return t("searchPlaceholder");
            },
            get value() {
              return searchQuery();
            },
            onChange: (ev) => {
              searchQuery.set(typeof ev === "string" ? ev : String(ev?.value ?? ""));
            },
          }),
          View({
            class: "flex-row items-center gap-1 p-0.5 rounded-lg bg-muted",
            children: [
              statusTabButton("all", () => t("filterAll"), () => totalCount()),
              statusTabButton("todo", () => t("filterTodo"), () => todoCount()),
              statusTabButton("doing", () => t("filterDoing"), () => doingCount()),
              statusTabButton("done", () => t("filterDone"), () => doneCount()),
            ],
          }),
          cond(
            () => allTags().length > 0,
            () =>
              View({
                class: "flex-row flex-wrap items-center gap-1",
                children: each(
                  () => allTags(),
                  (tg) =>
                    smallActionPill(
                      () => `#${tg().name} (${tg().count})`,
                      () => tagFilter.set(tagFilter() === tg().name ? null : tg().name),
                      () => tagFilter() === tg().name,
                    ),
                  (tg) => tg.name,
                ),
              }),
            () => null,
          ),
        ],
      }),

      // Undo delete banner
      cond(
        () => lastDeleted() !== null,
        () =>
          View({
            class: "px-2.5 py-1.5 rounded-lg bg-muted flex-row items-center justify-between gap-2",
            children: [
              Text({
                class: "flex-1 text-xs text-foreground",
                children: () => t("deletedNotice", { title: lastDeleted()?.task?.title || "" }),
              }),
              Button({
                class: "px-2 py-0.5 rounded bg-primary",
                onPress: () => undoDelete(),
                children: Text({
                  class: "text-[11px] font-semibold text-primary-foreground",
                  children: () => t("undo"),
                }),
              }),
            ],
          }),
        () => null,
      ),

      // Inline error banner
      cond(
        () => statusMessage().length > 0,
        () =>
          View({
            class: "px-2.5 py-1.5 rounded-lg border border-border bg-muted",
            children: Text({
              class: "text-xs text-destructive",
              children: () => statusMessage(),
            }),
          }),
        () => null,
      ),

      // 4. Scrollable Task Cards List
      Scroll({
        class: "flex-1",
        contentClass: "flex-col gap-1.5 pb-3",
        children: cond(
          () => loading(),
          () =>
            View({
              class: "py-8 items-center justify-center",
              children: Text({
                class: "text-xs text-muted-foreground",
                children: () => t("loading"),
              }),
            }),
          () =>
            cond(
              () => filteredTasks().length === 0,
              () =>
                View({
                  class: "py-8 px-4 rounded-xl border border-border bg-card items-center gap-1.5",
                  children: [
                    Text({
                      class: "text-xs font-semibold text-foreground",
                      children: () => (totalCount() === 0 ? t("emptyTitle") : t("emptyFilteredTitle")),
                    }),
                    Text({
                      class: "text-[11px] text-muted-foreground",
                      children: () =>
                        totalCount() === 0 ? t("emptySubtitle") : t("emptyFilteredSubtitle"),
                    }),
                    cond(
                      () =>
                        totalCount() > 0 &&
                        (statusFilter() !== "all" ||
                          Boolean(tagFilter()) ||
                          searchQuery().trim().length > 0),
                      () =>
                        Button({
                          class: "mt-1 px-2.5 py-1 rounded-md bg-secondary",
                          onPress: () => {
                            statusFilter.set("all");
                            tagFilter.set(null);
                            searchQuery.set("");
                          },
                          children: Text({
                            class: "text-[11px] font-medium text-secondary-foreground",
                            children: () => t("clearFilters"),
                          }),
                        }),
                      () => null,
                    ),
                  ],
                }),
              () =>
                each(
                  () => filteredTasks(),
                  (item) => taskCard(item),
                  (item) => item.id,
                ),
            ),
        ),
      }),
    ],
  });
}

host.on("workspace.changed", () => {
  loadWorkspaceTasks().catch(() => {});
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : payload?.locale || payload?.bcp47;
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

host.on("visibility", (state) => {
  if (state === "visible") {
    loadWorkspaceTasks().catch(() => {});
  }
});

mount(() => App());
loadWorkspaceTasks().catch(() => {});
