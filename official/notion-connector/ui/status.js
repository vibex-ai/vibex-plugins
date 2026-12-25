import { mount, signal, computed, host, View, Text, Scroll } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { cond, each } from "nsh:rt";

// Official Vibex Notion Connector v0.1.0
// Surface mode stamped at build time: "rail" | "float" | "status".
const SURFACE_MODE = "status";
const INSTANCE_ID = "notion-" + Math.random().toString(36).slice(2, 10);

const NOTION_VERSION = "2022-06-28";
const KV_PINS_KEY = "notion:pins:v1";
const KV_ACTIVE_PAGE_KEY = "notion:active_page:v1";
const KV_RECENT_KEY = "notion:recent:v1";
const KV_TOOL_LOG_KEY = "notion:tool_log:v1";

// ---------------------------------------------------------------------------
// 10-Language Localization Table (en, zh-CN, zh-TW, ja, ko, de, fr, es, pt-BR, ru)
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "Notion",
    floatTitle: "Notion Reader",
    statusOAuth: "OAuth",
    statusToken: "Keychain Token",
    statusSetup: "Setup Required",
    tabExplore: "Pages",
    tabReader: "Reader",
    tabTools: "Agent Tools",
    searchPlaceholder: "Search Notion pages & databases…",
    searchBtn: "Search",
    refreshBtn: "Refresh",
    newPageBtn: "+ New",
    popOutBtn: "Pop Out",
    sendToAgentBtn: "Send to Agent",
    openInNotionBtn: "Open in Notion",
    pinnedHeading: "Pinned for Workspace",
    resultsHeading: "Notion Pages",
    setupTitle: "Connect Your Notion Workspace",
    setupBody: "Your credentials stay strictly in your OS Keychain and are injected only by Vibex's Rust HTTP proxy (api.notion.com). Plaintext tokens never enter the plugin sandbox.",
    setupStep1: "1. Paste an Internal Integration Token in Config Center → Plugins → Notion Connector → Settings.",
    setupStep2: "2. Or connect via Notion OAuth 2.0 (configure OAuth Client ID & Secret in Settings).",
    connectOAuthBtn: "Connect via OAuth",
    recheckBtn: "Check Connection",
    createTitle: "Create Notion Page",
    pageTitlePlaceholder: "Page title…",
    parentIdPlaceholder: "Parent Page ID (optional if default set in Settings)",
    markdownPlaceholder: "Write Markdown (# heading, - bullets, - [ ] tasks, code blocks)…",
    createSubmitBtn: "Create Page",
    cancelBtn: "Cancel",
    appendPlaceholder: "Append Markdown note, decision, or checklist to this page…",
    appendSubmitBtn: "Append",
    emptyResults: "No matching Notion pages found. Share pages with your integration in Notion, then click Search.",
    emptyReader: "Select a page from Pages or run a search to inspect its Markdown content and send it to your active Agent.",
    toolsHeading: "Pure-JS Agent Tools (Zero External Runtime)",
    toolsSub: "Exposed automatically to every Agent in Vibex via Agent-delegation — no Node.js or Python subprocess required.",
    recentCallsHeading: "Recent Tool Invocations",
    noCallsYet: "Ask any Agent to search or summarize a Notion page to observe live tool calls here.",
    toastSentAgent: "Sent Notion page context to active Agent session",
    toastCreated: "Created Notion page",
    toastAppended: "Appended blocks to Notion page",
    toastAuthOk: "Connected to Notion",
    toastAuthMissing: "Configure notionToken in Settings or connect OAuth first",
    toastErrorPrefix: "Notion API error",
    blocksCount: "{n} blocks",
    updatedPrefix: "Edited",
    statusPillConnected: "Notion · {n} pinned",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · Setup",
  },
  "zh-CN": {
    appTitle: "Notion 知识库",
    floatTitle: "Notion 浮窗阅读器",
    statusOAuth: "OAuth 已授权",
    statusToken: "密钥链 Token",
    statusSetup: "待配置凭证",
    tabExplore: "页面",
    tabReader: "阅读",
    tabTools: "Agent 工具",
    searchPlaceholder: "搜索 Notion 页面与数据库…",
    searchBtn: "搜索",
    refreshBtn: "刷新",
    newPageBtn: "+ 新建",
    popOutBtn: "独立浮窗",
    sendToAgentBtn: "发给 Agent",
    openInNotionBtn: "在 Notion 打开",
    pinnedHeading: "当前工作区收藏",
    resultsHeading: "Notion 页面列表",
    setupTitle: "连接你的 Notion 工作区",
    setupBody: "凭证全程保存在系统密钥链中，仅由 Vibex Rust 宿主代理在请求 api.notion.com 时注入请求头，明文密钥绝不进入插件沙箱。",
    setupStep1: "1. 前往 配置中心 → 插件 → Notion 知识库连接器 → 配置，粘贴内部集成 Token（ntn_ / secret_）。",
    setupStep2: "2. 或填写 OAuth Client ID/Secret 后，点击下方按钮通过浏览器完成 OAuth 2.0 授权。",
    connectOAuthBtn: "通过 OAuth 连接",
    recheckBtn: "重新检测连接",
    createTitle: "创建 Notion 页面",
    pageTitlePlaceholder: "输入页面标题…",
    parentIdPlaceholder: "父页面 ID（已在设置中配置默认值时可留空）",
    markdownPlaceholder: "输入 Markdown 正文（支持 # 标题、- 列表、- [ ] 待办、代码块）…",
    createSubmitBtn: "创建页面",
    cancelBtn: "取消",
    appendPlaceholder: "输入要追加到当前页面的 Markdown 笔记、结论或清单…",
    appendSubmitBtn: "追加写入",
    emptyResults: "未找到匹配的 Notion 页面。请确认已在 Notion 中将目标页面共享给你的 Integration，然后点击搜索。",
    emptyReader: "在「页面」标签中选择任意页面，即可在此原生阅读 Markdown 正文或一键发送给当前 Agent。",
    toolsHeading: "纯 JS Agent 工具（零外部运行时）",
    toolsSub: "已通过 Agent-delegation 自动暴露给所有 Agent，无需 Node.js 或 Python 子进程即可直接读写 Notion。",
    recentCallsHeading: "近期工具调用记录",
    noCallsYet: "在会话中让任意 Agent 搜索或总结 Notion 页面，调用记录会实时出现在这里。",
    toastSentAgent: "已将 Notion 页面上下文发送到当前 Agent 会话",
    toastCreated: "已创建 Notion 页面",
    toastAppended: "已追加内容块到 Notion 页面",
    toastAuthOk: "Notion 已连接",
    toastAuthMissing: "请先在配置中心填写 notionToken 或完成 OAuth 授权",
    toastErrorPrefix: "Notion 接口错误",
    blocksCount: "{n} 个内容块",
    updatedPrefix: "更新于",
    statusPillConnected: "Notion · {n} 收藏",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · 待配置",
  },
  "zh-TW": {
    appTitle: "Notion 知識庫",
    floatTitle: "Notion 浮窗閱讀器",
    statusOAuth: "OAuth 已授權",
    statusToken: "鑰匙圈 Token",
    statusSetup: "待設定憑證",
    tabExplore: "頁面",
    tabReader: "閱讀",
    tabTools: "Agent 工具",
    searchPlaceholder: "搜尋 Notion 頁面與資料庫…",
    searchBtn: "搜尋",
    refreshBtn: "重新整理",
    newPageBtn: "+ 新增",
    popOutBtn: "獨立浮窗",
    sendToAgentBtn: "傳給 Agent",
    openInNotionBtn: "在 Notion 開啟",
    pinnedHeading: "目前工作區收藏",
    resultsHeading: "Notion 頁面清單",
    setupTitle: "連線你的 Notion 工作區",
    setupBody: "憑證全程保存在系統鑰匙圈中，僅由 Vibex Rust 宿主代理在請求 api.notion.com 時注入標頭，明文金鑰絕不進入外掛沙盒。",
    setupStep1: "1. 前往 設定中心 → 外掛 → Notion 知識庫連接器 → 設定，貼上內部整合 Token。",
    setupStep2: "2. 或完成 OAuth Client 設定後，點擊下方按鈕透過瀏覽器進行 OAuth 2.0 授權。",
    connectOAuthBtn: "透過 OAuth 連線",
    recheckBtn: "重新檢查連線",
    createTitle: "建立 Notion 頁面",
    pageTitlePlaceholder: "輸入頁面標題…",
    parentIdPlaceholder: "父頁面 ID（已在設定中指定預設值時可留空）",
    markdownPlaceholder: "輸入 Markdown 內容（支援 # 標題、- 清單、- [ ] 待辦、程式碼）…",
    createSubmitBtn: "建立頁面",
    cancelBtn: "取消",
    appendPlaceholder: "輸入要追加到目前頁面的 Markdown 筆記或清單…",
    appendSubmitBtn: "追加寫入",
    emptyResults: "找不到符合的 Notion 頁面。請確認已在 Notion 中將頁面共享給你的 Integration。",
    emptyReader: "在「頁面」分頁選擇任意頁面，即可原生閱讀或一鍵傳送給目前 Agent。",
    toolsHeading: "純 JS Agent 工具（零外部執行環境）",
    toolsSub: "已自動暴露給所有 Vibex Agent，無需額外安裝 Node.js 或 Python 子程序。",
    recentCallsHeading: "近期工具呼叫紀錄",
    noCallsYet: "讓任意 Agent 搜尋或整理 Notion 頁面，呼叫紀錄會即時顯示於此。",
    toastSentAgent: "已將 Notion 頁面內容傳送到目前 Agent 會話",
    toastCreated: "已建立 Notion 頁面",
    toastAppended: "已追加內容區塊至 Notion 頁面",
    toastAuthOk: "Notion 已連線",
    toastAuthMissing: "請先在設定中心填寫 notionToken 或完成 OAuth 授權",
    toastErrorPrefix: "Notion API 錯誤",
    blocksCount: "{n} 個區塊",
    updatedPrefix: "更新於",
    statusPillConnected: "Notion · {n} 收藏",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · 待設定",
  },
  ja: {
    appTitle: "Notion",
    floatTitle: "Notion リーダー",
    statusOAuth: "OAuth 連携",
    statusToken: "キーチェーン Token",
    statusSetup: "未接続",
    tabExplore: "ページ",
    tabReader: "リーダー",
    tabTools: "Agent ツール",
    searchPlaceholder: "Notion ページ・DB を検索…",
    searchBtn: "検索",
    refreshBtn: "更新",
    newPageBtn: "+ 新規",
    popOutBtn: "浮窗で開く",
    sendToAgentBtn: "Agent に送信",
    openInNotionBtn: "Notion で開く",
    pinnedHeading: "ワークスペースのピン留め",
    resultsHeading: "Notion ページ",
    setupTitle: "Notion ワークスペースを接続",
    setupBody: "認証情報は OS キーチェーンに保管され、Vibex ホスト HTTP プロキシ (api.notion.com) のみがヘッダーに注入します。",
    setupStep1: "1. 設定センター → プラグイン → Notion コネクタ → 設定で内部トークンを保存。",
    setupStep2: "2. または OAuth 設定後に下のボタンからブラウザ認証を実行。",
    connectOAuthBtn: "OAuth で接続",
    recheckBtn: "接続を再確認",
    createTitle: "Notion ページを作成",
    pageTitlePlaceholder: "ページタイトル…",
    parentIdPlaceholder: "親ページ ID（設定に既定値があれば空欄可）",
    markdownPlaceholder: "Markdown 本文を入力（# 見出し、- 箇条書き、- [ ] タスク）…",
    createSubmitBtn: "作成",
    cancelBtn: "キャンセル",
    appendPlaceholder: "このページ末尾に追記する Markdown を入力…",
    appendSubmitBtn: "追記",
    emptyResults: "該当する Notion ページが見つかりません。",
    emptyReader: "ページ一覧から選択すると Markdown プレビューと Agent 送信が使えます。",
    toolsHeading: "純 JS Agent ツール（外部ランタイム不要）",
    toolsSub: "すべての Vibex Agent から自動的に利用できます。",
    recentCallsHeading: "最近のツール実行履歴",
    noCallsYet: "Agent に Notion 検索を依頼すると履歴が表示されます。",
    toastSentAgent: "Notion ページをアクティブな Agent に送信しました",
    toastCreated: "Notion ページを作成しました",
    toastAppended: "Notion ページにブロックを追記しました",
    toastAuthOk: "Notion に接続しました",
    toastAuthMissing: "設定で notionToken を登録するか OAuth 接続してください",
    toastErrorPrefix: "Notion API エラー",
    blocksCount: "{n} ブロック",
    updatedPrefix: "更新",
    statusPillConnected: "Notion · {n} 固定",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · 未設定",
  },
  ko: {
    appTitle: "Notion",
    floatTitle: "Notion 리더",
    statusOAuth: "OAuth 연결",
    statusToken: "키체인 토큰",
    statusSetup: "연결 필요",
    tabExplore: "페이지",
    tabReader: "리더",
    tabTools: "Agent 도구",
    searchPlaceholder: "Notion 페이지 및 데이터베이스 검색…",
    searchBtn: "검색",
    refreshBtn: "새로고침",
    newPageBtn: "+ 새 페이지",
    popOutBtn: "플로팅 창",
    sendToAgentBtn: "Agent로 전송",
    openInNotionBtn: "Notion에서 열기",
    pinnedHeading: "워크스페이스 고정 페이지",
    resultsHeading: "Notion 페이지",
    setupTitle: "Notion 워크스페이스 연결",
    setupBody: "토큰은 OS 키체인에만 안전하게 보관되며 Vibex 호스트 프록시(api.notion.com)에서만 주입됩니다.",
    setupStep1: "1. 설정 센터 → 플러그인 → Notion 커넥터 → 설정에서 내부 통합 토큰을 저장하세요.",
    setupStep2: "2. 또는 OAuth 설정 후 아래 버튼으로 브라우저 인증을 완료하세요.",
    connectOAuthBtn: "OAuth로 연결",
    recheckBtn: "연결 다시 확인",
    createTitle: "새 Notion 페이지 만들기",
    pageTitlePlaceholder: "페이지 제목…",
    parentIdPlaceholder: "상위 페이지 ID(기본값 설정 시 비워둠)",
    markdownPlaceholder: "Markdown 본문 입력 (# 제목, - 목록, - [ ] 체크리스트)…",
    createSubmitBtn: "페이지 생성",
    cancelBtn: "취소",
    appendPlaceholder: "이 페이지 끝에 추가할 Markdown 내용을 입력…",
    appendSubmitBtn: "추가",
    emptyResults: "일치하는 Notion 페이지가 없습니다.",
    emptyReader: "목록에서 페이지를 선택하면 Markdown 내용과 Agent 전송 기능을 사용할 수 있습니다.",
    toolsHeading: "순수 JS Agent 도구(외부 런타임 불필요)",
    toolsSub: "모든 Vibex Agent가 별도 프로세스 없이 즉시 Notion을 검색·편집할 수 있습니다.",
    recentCallsHeading: "최근 도구 호출 기록",
    noCallsYet: "Agent에게 Notion 페이지 검색을 요청하면 호출 기록이 표시됩니다.",
    toastSentAgent: "Notion 페이지를 현재 Agent 세션으로 전송했습니다",
    toastCreated: "Notion 페이지를 생성했습니다",
    toastAppended: "Notion 페이지에 블록을 추가했습니다",
    toastAuthOk: "Notion에 연결되었습니다",
    toastAuthMissing: "설정에서 notionToken을 입력하거나 OAuth로 연결하세요",
    toastErrorPrefix: "Notion API 오류",
    blocksCount: "{n}개 블록",
    updatedPrefix: "수정됨",
    statusPillConnected: "Notion · {n} 고정",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · 설정 필요",
  },
  de: {
    appTitle: "Notion",
    floatTitle: "Notion-Reader",
    statusOAuth: "OAuth",
    statusToken: "Keychain-Token",
    statusSetup: "Einrichtung nötig",
    tabExplore: "Seiten",
    tabReader: "Reader",
    tabTools: "Agent-Tools",
    searchPlaceholder: "Notion-Seiten & Datenbanken durchsuchen…",
    searchBtn: "Suchen",
    refreshBtn: "Aktualisieren",
    newPageBtn: "+ Neu",
    popOutBtn: "Ausdocken",
    sendToAgentBtn: "An Agent senden",
    openInNotionBtn: "In Notion öffnen",
    pinnedHeading: "Im Workspace angeheftet",
    resultsHeading: "Notion-Seiten",
    setupTitle: "Notion-Workspace verbinden",
    setupBody: "Deine Zugangsdaten bleiben im OS-Schlüsselbund und werden nur vom Vibex-Host-Proxy (api.notion.com) injiziert.",
    setupStep1: "1. Füge ein internes Token im Config Center → Plugins → Notion-Connector → Einstellungen ein.",
    setupStep2: "2. Oder verbinde dich nach Hinterlegung der OAuth-Daten per Browser.",
    connectOAuthBtn: "Per OAuth verbinden",
    recheckBtn: "Verbindung prüfen",
    createTitle: "Notion-Seite erstellen",
    pageTitlePlaceholder: "Seitentitel…",
    parentIdPlaceholder: "Elternseiten-ID (optional)",
    markdownPlaceholder: "Markdown-Inhalt (# Überschrift, - Liste, - [ ] Aufgabe)…",
    createSubmitBtn: "Seite erstellen",
    cancelBtn: "Abbrechen",
    appendPlaceholder: "Markdown-Notiz zum Anhängen eingeben…",
    appendSubmitBtn: "Anhängen",
    emptyResults: "Keine passenden Notion-Seiten gefunden.",
    emptyReader: "Wähle eine Seite aus, um sie hier als Markdown zu lesen oder an den Agent zu senden.",
    toolsHeading: "Reine JS-Agent-Tools (ohne externe Runtime)",
    toolsSub: "Automatisch für jeden Agent in Vibex verfügbar.",
    recentCallsHeading: "Letzte Tool-Aufrufe",
    noCallsYet: "Bitte einen Agent, Notion zu durchsuchen, um Aufrufe hier zu sehen.",
    toastSentAgent: "Notion-Seite an aktive Agent-Sitzung gesendet",
    toastCreated: "Notion-Seite erstellt",
    toastAppended: "Blöcke an Notion-Seite angehängt",
    toastAuthOk: "Mit Notion verbunden",
    toastAuthMissing: "Bitte notionToken konfigurieren oder OAuth verbinden",
    toastErrorPrefix: "Notion-API-Fehler",
    blocksCount: "{n} Blöcke",
    updatedPrefix: "Bearbeitet",
    statusPillConnected: "Notion · {n} angeheftet",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · Einrichtung",
  },
  fr: {
    appTitle: "Notion",
    floatTitle: "Lecteur Notion",
    statusOAuth: "OAuth",
    statusToken: "Jeton Trousseau",
    statusSetup: "À configurer",
    tabExplore: "Pages",
    tabReader: "Lecteur",
    tabTools: "Outils Agent",
    searchPlaceholder: "Rechercher dans Notion…",
    searchBtn: "Chercher",
    refreshBtn: "Actualiser",
    newPageBtn: "+ Nouveau",
    popOutBtn: "Détacher",
    sendToAgentBtn: "Envoyer à l'Agent",
    openInNotionBtn: "Ouvrir dans Notion",
    pinnedHeading: "Épinglées pour cet espace",
    resultsHeading: "Pages Notion",
    setupTitle: "Connecter votre espace Notion",
    setupBody: "Vos identifiants restent dans le trousseau du système et sont injectés uniquement par le proxy Rust de Vibex (api.notion.com).",
    setupStep1: "1. Collez un jeton interne dans Centre de config → Plugins → Connecteur Notion → Paramètres.",
    setupStep2: "2. Ou connectez votre compte via Notion OAuth 2.0.",
    connectOAuthBtn: "Connecter via OAuth",
    recheckBtn: "Vérifier",
    createTitle: "Créer une page Notion",
    pageTitlePlaceholder: "Titre de la page…",
    parentIdPlaceholder: "ID page parente (optionnel)",
    markdownPlaceholder: "Contenu Markdown (# titre, - liste, - [ ] tâche)…",
    createSubmitBtn: "Créer la page",
    cancelBtn: "Annuler",
    appendPlaceholder: "Ajouter une note Markdown à cette page…",
    appendSubmitBtn: "Ajouter",
    emptyResults: "Aucune page Notion trouvée.",
    emptyReader: "Sélectionnez une page pour la lire en Markdown ou l'envoyer à l'Agent actif.",
    toolsHeading: "Outils Agent pur JS (zéro runtime externe)",
    toolsSub: "Disponibles automatiquement pour tous les Agents dans Vibex.",
    recentCallsHeading: "Appels d'outils récents",
    noCallsYet: "Demandez à un Agent de consulter Notion pour voir l'activité ici.",
    toastSentAgent: "Contexte de la page envoyé à la session Agent active",
    toastCreated: "Page Notion créée",
    toastAppended: "Blocs ajoutés à la page Notion",
    toastAuthOk: "Connecté à Notion",
    toastAuthMissing: "Configurez notionToken ou connectez OAuth d'abord",
    toastErrorPrefix: "Erreur API Notion",
    blocksCount: "{n} blocs",
    updatedPrefix: "Modifiée",
    statusPillConnected: "Notion · {n} épinglées",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · Config",
  },
  es: {
    appTitle: "Notion",
    floatTitle: "Lector Notion",
    statusOAuth: "OAuth",
    statusToken: "Token en Llavero",
    statusSetup: "Sin conectar",
    tabExplore: "Páginas",
    tabReader: "Lector",
    tabTools: "Herramientas",
    searchPlaceholder: "Buscar páginas y bases de datos…",
    searchBtn: "Buscar",
    refreshBtn: "Actualizar",
    newPageBtn: "+ Nueva",
    popOutBtn: "Ventana",
    sendToAgentBtn: "Enviar al Agent",
    openInNotionBtn: "Abrir en Notion",
    pinnedHeading: "Fijadas en este espacio",
    resultsHeading: "Páginas de Notion",
    setupTitle: "Conecta tu espacio de Notion",
    setupBody: "Tus credenciales permanecen en el llavero del sistema y solo el proxy Rust de Vibex las inyecta hacia api.notion.com.",
    setupStep1: "1. Pega un Token interno en Centro de config → Plugins → Conector de Notion → Ajustes.",
    setupStep2: "2. O autoriza mediante Notion OAuth 2.0 desde el navegador.",
    connectOAuthBtn: "Conectar con OAuth",
    recheckBtn: "Comprobar",
    createTitle: "Crear página en Notion",
    pageTitlePlaceholder: "Título de la página…",
    parentIdPlaceholder: "ID de página padre (opcional)",
    markdownPlaceholder: "Contenido Markdown (# título, - lista, - [ ] tarea)…",
    createSubmitBtn: "Crear página",
    cancelBtn: "Cancelar",
    appendPlaceholder: "Añadir contenido Markdown al final de esta página…",
    appendSubmitBtn: "Añadir",
    emptyResults: "No se encontraron páginas de Notion.",
    emptyReader: "Selecciona una página para leerla en Markdown o enviarla al Agent activo.",
    toolsHeading: "Herramientas Agent en JS puro",
    toolsSub: "Disponibles automáticamente para cada Agent en Vibex sin subprocesos externos.",
    recentCallsHeading: "Invocaciones recientes",
    noCallsYet: "Pide a un Agent que busque en Notion para ver la actividad aquí.",
    toastSentAgent: "Página enviada a la sesión activa del Agent",
    toastCreated: "Página de Notion creada",
    toastAppended: "Bloques añadidos a Notion",
    toastAuthOk: "Conectado a Notion",
    toastAuthMissing: "Configura notionToken o conecta OAuth primero",
    toastErrorPrefix: "Error de API Notion",
    blocksCount: "{n} bloques",
    updatedPrefix: "Editada",
    statusPillConnected: "Notion · {n} fijadas",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · Config",
  },
  "pt-BR": {
    appTitle: "Notion",
    floatTitle: "Leitor Notion",
    statusOAuth: "OAuth",
    statusToken: "Token Keychain",
    statusSetup: "Não conectado",
    tabExplore: "Páginas",
    tabReader: "Leitor",
    tabTools: "Agent Tools",
    searchPlaceholder: "Pesquisar páginas e bancos do Notion…",
    searchBtn: "Buscar",
    refreshBtn: "Atualizar",
    newPageBtn: "+ Nova",
    popOutBtn: "Destacar",
    sendToAgentBtn: "Enviar ao Agent",
    openInNotionBtn: "Abrir no Notion",
    pinnedHeading: "Fixadas no Workspace",
    resultsHeading: "Páginas do Notion",
    setupTitle: "Conecte seu Workspace do Notion",
    setupBody: "Seu token fica apenas no Keychain do sistema e é injetado somente pelo proxy Rust do Vibex (api.notion.com).",
    setupStep1: "1. Cole o Token interno em Config Center → Plugins → Conector Notion → Configurações.",
    setupStep2: "2. Ou conecte-se via Notion OAuth 2.0 pelo navegador.",
    connectOAuthBtn: "Conectar via OAuth",
    recheckBtn: "Verificar conexão",
    createTitle: "Criar página no Notion",
    pageTitlePlaceholder: "Título da página…",
    parentIdPlaceholder: "ID da página pai (opcional)",
    markdownPlaceholder: "Escreva em Markdown (# título, - lista, - [ ] tarefa)…",
    createSubmitBtn: "Criar página",
    cancelBtn: "Cancelar",
    appendPlaceholder: "Anexar nota Markdown a esta página…",
    appendSubmitBtn: "Anexar",
    emptyResults: "Nenhuma página do Notion encontrada.",
    emptyReader: "Selecione uma página para ler em Markdown ou enviar ao Agent ativo.",
    toolsHeading: "Agent Tools em JS puro (sem runtime externo)",
    toolsSub: "Disponíveis automaticamente para todos os Agents no Vibex.",
    recentCallsHeading: "Chamadas recentes",
    noCallsYet: "Peça a um Agent para pesquisar no Notion para acompanhar aqui.",
    toastSentAgent: "Contexto da página enviado ao Agent ativo",
    toastCreated: "Página criada no Notion",
    toastAppended: "Blocos anexados no Notion",
    toastAuthOk: "Conectado ao Notion",
    toastAuthMissing: "Configure notionToken ou conecte via OAuth primeiro",
    toastErrorPrefix: "Erro da API Notion",
    blocksCount: "{n} blocos",
    updatedPrefix: "Editada",
    statusPillConnected: "Notion · {n} fixadas",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · Config",
  },
  ru: {
    appTitle: "Notion",
    floatTitle: "Чтение Notion",
    statusOAuth: "OAuth",
    statusToken: "Токен Keychain",
    statusSetup: "Настройка",
    tabExplore: "Страницы",
    tabReader: "Чтение",
    tabTools: "Инструменты",
    searchPlaceholder: "Поиск страниц и баз Notion…",
    searchBtn: "Найти",
    refreshBtn: "Обновить",
    newPageBtn: "+ Создать",
    popOutBtn: "В окне",
    sendToAgentBtn: "Отправить агенту",
    openInNotionBtn: "Открыть в Notion",
    pinnedHeading: "Закреплено в проекте",
    resultsHeading: "Страницы Notion",
    setupTitle: "Подключите рабочее пространство Notion",
    setupBody: "Токен хранится только в системном хранилище ключей и подставляется Rust-прокси Vibex (api.notion.com), никогда не попадая в песочницу.",
    setupStep1: "1. Вставьте внутренний токен в Центре настроек → Плагины → Коннектор Notion → Настройки.",
    setupStep2: "2. Либо подключитесь через Notion OAuth 2.0.",
    connectOAuthBtn: "Подключить OAuth",
    recheckBtn: "Проверить",
    createTitle: "Создать страницу Notion",
    pageTitlePlaceholder: "Заголовок страницы…",
    parentIdPlaceholder: "ID родительской страницы (необязательно)",
    markdownPlaceholder: "Текст в Markdown (# заголовок, - список, - [ ] задачи)…",
    createSubmitBtn: "Создать",
    cancelBtn: "Отмена",
    appendPlaceholder: "Добавить Markdown-блоки в конец страницы…",
    appendSubmitBtn: "Добавить",
    emptyResults: "Страницы Notion не найдены.",
    emptyReader: "Выберите страницу, чтобы прочитать её в Markdown или отправить активному агенту.",
    toolsHeading: "JS-инструменты агента (без внешних рантаймов)",
    toolsSub: "Доступны каждому агенту в Vibex автоматически через Agent-delegation.",
    recentCallsHeading: "Последние вызовы",
    noCallsYet: "Попросите агента найти страницу в Notion, чтобы увидеть историю вызовов.",
    toastSentAgent: "Контекст страницы отправлен в активную сессию агента",
    toastCreated: "Страница Notion создана",
    toastAppended: "Блоки добавлены на страницу Notion",
    toastAuthOk: "Notion подключён",
    toastAuthMissing: "Сначала укажите notionToken или подключите OAuth",
    toastErrorPrefix: "Ошибка API Notion",
    blocksCount: "{n} блоков",
    updatedPrefix: "Обновлено",
    statusPillConnected: "Notion · {n} закр.",
    statusPillReady: "Notion",
    statusPillSetup: "Notion · Настройка",
  },
};

function resolveLocaleKey(raw) {
  const s = String(raw || "en").trim();
  if (STRINGS[s]) return s;
  const low = s.toLowerCase();
  if (low.startsWith("zh-tw") || low.startsWith("zh-hk") || low.startsWith("zh-hant")) return "zh-TW";
  if (low.startsWith("zh")) return "zh-CN";
  if (low.startsWith("ja")) return "ja";
  if (low.startsWith("ko")) return "ko";
  if (low.startsWith("de")) return "de";
  if (low.startsWith("fr")) return "fr";
  if (low.startsWith("es")) return "es";
  if (low.startsWith("pt")) return "pt-BR";
  if (low.startsWith("ru")) return "ru";
  return "en";
}

// ---------------------------------------------------------------------------
// Reactive Signals
// ---------------------------------------------------------------------------

const activeLocale = signal("en");
const isDarkTheme = signal(true);
const activeTab = signal(SURFACE_MODE === "float" ? "reader" : "explore");
const workspaceId = signal("default");
const workspaceName = signal("");
const activeSessionTitle = signal("");

const hasTokenSecret = signal(false);
const oauthConnected = signal(false);
const oauthAccountLabel = signal("");
const defaultParentPageId = signal("");
const showStatusBadge = signal(true);

const searchQuery = signal("");
const isBusy = signal(false);
const statusError = signal("");
const pages = signal([]);
const pinnedByWs = signal({});
const recentPages = signal([]);
const selectedPage = signal(null);
const selectedMarkdown = signal("");
const selectedBlockCount = signal(0);

const createMode = signal(false);
const draftTitle = signal("");
const draftParentId = signal("");
const draftMarkdown = signal("");
const appendDraft = signal("");
const toolLog = signal([]);

let lastBadgeSent = null;
let isVisible = true;

function t(key, vars) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  let out = table[key] || STRINGS.en[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replace("{" + k + "}", String(v));
    }
  }
  return out;
}

function inputText(ev) {
  return typeof ev === "string" ? ev : String(ev?.value ?? "");
}

const isConnected = computed(() => oauthConnected() || hasTokenSecret());

const currentPins = computed(() => {
  const map = pinnedByWs();
  return Array.isArray(map[workspaceId()]) ? map[workspaceId()] : [];
});

// ---------------------------------------------------------------------------
// Notion REST API via Host-Signed Secret-Injected Proxy (vibex.http.request)
// ---------------------------------------------------------------------------

function normalizeNotionId(raw) {
  return String(raw || "").trim().replace(/[^a-fA-F0-9-]/g, "");
}

function buildAuthConfig() {
  if (oauthConnected()) {
    return { header: "Authorization", prefix: "Bearer ", oauth: true };
  }
  return { header: "Authorization", prefix: "Bearer ", secretKey: "notionToken" };
}

async function notionApi(method, apiPath, body) {
  if (!isConnected()) {
    await refreshAuthStatus();
    if (!isConnected()) {
      throw new Error(t("toastAuthMissing"));
    }
  }
  const req = {
    method,
    url: "https://api.notion.com/v1" + apiPath,
    headers: {
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    auth: buildAuthConfig(),
  };
  if (body !== undefined && body !== null) {
    req.body = body;
  }
  const res = await host.call("vibex.http.request", req);
  if (!res || !res.ok) {
    const msg =
      (res && res.json && res.json.message) ||
      (res && res.body ? String(res.body).slice(0, 200) : "HTTP " + (res ? res.status : "error"));
    throw new Error(msg);
  }
  return res.json || {};
}

function plainTextFromRichText(arr) {
  if (!Array.isArray(arr)) return "";
  return arr.map((item) => (item && item.plain_text ? String(item.plain_text) : "")).join("");
}

function extractPageTitle(item) {
  if (!item || typeof item !== "object") return "Untitled";
  if (item.object === "database" && Array.isArray(item.title)) {
    const title = plainTextFromRichText(item.title).trim();
    return title || "Untitled Database";
  }
  const props = item.properties || {};
  for (const prop of Object.values(props)) {
    if (prop && prop.type === "title" && Array.isArray(prop.title)) {
      const title = plainTextFromRichText(prop.title).trim();
      if (title) return title;
    }
  }
  return "Untitled Page";
}

function extractPageIcon(item) {
  if (!item || !item.icon) return item && item.object === "database" ? "▤" : "📄";
  if (item.icon.type === "emoji" && item.icon.emoji) return item.icon.emoji;
  return item.object === "database" ? "▤" : "📄";
}

function summarizeNotionObject(item) {
  return {
    id: String(item.id || ""),
    object: item.object === "database" ? "database" : "page",
    title: extractPageTitle(item),
    icon: extractPageIcon(item),
    url: String(item.url || ""),
    lastEdited: String(item.last_edited_time || "").slice(0, 10),
  };
}

function blocksToMarkdown(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return "";
  const lines = [];
  for (const b of blocks) {
    if (!b || !b.type) continue;
    const data = b[b.type] || {};
    const txt = plainTextFromRichText(data.rich_text);
    switch (b.type) {
      case "heading_1":
        lines.push("# " + txt);
        break;
      case "heading_2":
        lines.push("## " + txt);
        break;
      case "heading_3":
        lines.push("### " + txt);
        break;
      case "bulleted_list_item":
        lines.push("- " + txt);
        break;
      case "numbered_list_item":
        lines.push("1. " + txt);
        break;
      case "to_do":
        lines.push((data.checked ? "- [x] " : "- [ ] ") + txt);
        break;
      case "quote":
      case "callout":
        lines.push("> " + txt);
        break;
      case "code":
        lines.push("```" + (data.language || "") + "\n" + txt + "\n```");
        break;
      case "divider":
        lines.push("---");
        break;
      default:
        if (txt.trim()) lines.push(txt);
        break;
    }
  }
  return lines.join("\n\n");
}

function richText(content) {
  return [{ type: "text", text: { content: String(content || "").slice(0, 1900) } }];
}

function markdownToNotionBlocks(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let inCode = false;
  let codeLang = "plain text";
  let codeLines = [];

  for (const rawLine of lines) {
    if (blocks.length >= 80) break;
    if (rawLine.trim().startsWith("```")) {
      if (!inCode) {
        inCode = true;
        codeLang = rawLine.trim().slice(3).trim() || "plain text";
        codeLines = [];
      } else {
        inCode = false;
        blocks.push({
          object: "block",
          type: "code",
          code: {
            rich_text: richText(codeLines.join("\n")),
            language: codeLang,
          },
        });
      }
      continue;
    }
    if (inCode) {
      codeLines.push(rawLine);
      continue;
    }
    const line = rawLine.trim();
    if (!line) continue;
    if (line === "---" || line === "***") {
      blocks.push({ object: "block", type: "divider", divider: {} });
    } else if (line.startsWith("### ")) {
      blocks.push({ object: "block", type: "heading_3", heading_3: { rich_text: richText(line.slice(4)) } });
    } else if (line.startsWith("## ")) {
      blocks.push({ object: "block", type: "heading_2", heading_2: { rich_text: richText(line.slice(3)) } });
    } else if (line.startsWith("# ")) {
      blocks.push({ object: "block", type: "heading_1", heading_1: { rich_text: richText(line.slice(2)) } });
    } else if (line.startsWith("- [x] ") || line.startsWith("- [X] ")) {
      blocks.push({ object: "block", type: "to_do", to_do: { rich_text: richText(line.slice(6)), checked: true } });
    } else if (line.startsWith("- [ ] ")) {
      blocks.push({ object: "block", type: "to_do", to_do: { rich_text: richText(line.slice(6)), checked: false } });
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      blocks.push({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: richText(line.slice(2)) } });
    } else if (/^\d+\.\s+/.test(line)) {
      blocks.push({ object: "block", type: "numbered_list_item", numbered_list_item: { rich_text: richText(line.replace(/^\d+\.\s+/, "")) } });
    } else if (line.startsWith("> ")) {
      blocks.push({ object: "block", type: "quote", quote: { rich_text: richText(line.slice(2)) } });
    } else {
      blocks.push({ object: "block", type: "paragraph", paragraph: { rich_text: richText(line) } });
    }
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// Core Notion Operations (Shared by UI AND Pure-JS Agent Tools)
// ---------------------------------------------------------------------------

async function searchNotionPages({ query = "", filter = "all", pageSize = 12 } = {}) {
  const body = {
    page_size: Math.min(20, Math.max(1, Number(pageSize) || 12)),
    sort: { direction: "descending", timestamp: "last_edited_time" },
  };
  if (query && String(query).trim()) {
    body.query = String(query).trim();
  }
  if (filter === "page" || filter === "database") {
    body.filter = { property: "object", value: filter };
  }
  const data = await notionApi("POST", "/search", body);
  return (Array.isArray(data.results) ? data.results : []).map(summarizeNotionObject);
}

async function fetchNotionPageWithMarkdown(pageId, maxBlocks = 60) {
  const cleanId = normalizeNotionId(pageId);
  if (!cleanId) throw new Error("pageId is required");
  const limit = Math.min(100, Math.max(1, Number(maxBlocks) || 60));
  const [pageJson, blocksJson] = await Promise.all([
    notionApi("GET", "/pages/" + cleanId),
    notionApi("GET", "/blocks/" + cleanId + "/children?page_size=" + limit),
  ]);
  const summary = summarizeNotionObject(pageJson);
  const blocks = Array.isArray(blocksJson.results) ? blocksJson.results : [];
  const markdown = blocksToMarkdown(blocks);
  return {
    page: summary,
    blockCount: blocks.length,
    markdown,
  };
}

async function createNotionPage({ parentPageId, title, markdown = "" }) {
  const targetParent = normalizeNotionId(parentPageId || defaultParentPageId());
  if (!targetParent) {
    throw new Error("parentPageId is required (pass parentPageId or configure defaultParentPageId in Settings)");
  }
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) throw new Error("title is required");

  const payload = {
    parent: { page_id: targetParent },
    properties: {
      title: {
        title: richText(cleanTitle),
      },
    },
  };
  const children = markdownToNotionBlocks(markdown);
  if (children.length > 0) {
    payload.children = children;
  }
  const created = await notionApi("POST", "/pages", payload);
  return summarizeNotionObject(created);
}

async function appendNotionBlocks({ pageId, markdown }) {
  const cleanId = normalizeNotionId(pageId);
  if (!cleanId) throw new Error("pageId is required");
  const children = markdownToNotionBlocks(markdown);
  if (children.length === 0) throw new Error("markdown content is empty");
  const res = await notionApi("PATCH", "/blocks/" + cleanId + "/children", { children });
  return {
    pageId: cleanId,
    appendedBlocks: Array.isArray(res.results) ? res.results.length : children.length,
  };
}

// ---------------------------------------------------------------------------
// Pure-JS Agent Tools Execution Handler (agent.tool.invoke)
// ---------------------------------------------------------------------------

async function recordToolInvocation(toolName, status, summary) {
  const next = [
    {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      toolName,
      status,
      summary: String(summary || "").slice(0, 140),
      at: new Date().toISOString().slice(11, 19),
    },
    ...toolLog(),
  ].slice(0, 16);
  toolLog.set(next);
  try {
    await host.call("vibex.storage.kv.set", { key: KV_TOOL_LOG_KEY, value: next });
  } catch {
    // Non-fatal
  }
}

async function handleAgentToolInvoke(payload) {
  const callId = payload && payload.callId;
  const toolName = payload && payload.toolName;
  const args = (payload && payload.arguments) || {};
  if (!callId || !toolName) return;

  try {
    await refreshAuthStatus();
    await loadSettings();
    let result;
    if (toolName === "search_pages") {
      const items = await searchNotionPages(args);
      result = { count: items.length, results: items };
      await recordToolInvocation(toolName, "ok", "Found " + items.length + " pages");
    } else if (toolName === "get_page") {
      const fetched = await fetchNotionPageWithMarkdown(args.pageId, args.maxBlocks);
      result = {
        id: fetched.page.id,
        title: fetched.page.title,
        url: fetched.page.url,
        lastEdited: fetched.page.lastEdited,
        blockCount: fetched.blockCount,
        markdown: fetched.markdown,
      };
      await recordToolInvocation(toolName, "ok", fetched.page.title);
    } else if (toolName === "create_page") {
      const created = await createNotionPage(args);
      result = created;
      await recordToolInvocation(toolName, "ok", "Created: " + created.title);
    } else if (toolName === "append_blocks") {
      result = await appendNotionBlocks(args);
      await recordToolInvocation(toolName, "ok", "Appended " + result.appendedBlocks + " blocks");
    } else {
      throw new Error("Unsupported Notion tool: " + toolName);
    }
    await host.call("vibex.agent.tools.respond", { callId, result });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    await recordToolInvocation(toolName, "error", message);
    try {
      await host.call("vibex.agent.tools.respond", { callId, error: message });
    } catch {
      // Ignore if host timed out
    }
  }
}

// ---------------------------------------------------------------------------
// Host Sync, Persistence & UI Actions
// ---------------------------------------------------------------------------

async function pushStatusBadge() {
  let nextText = "";
  if (showStatusBadge()) {
    if (!isConnected()) {
      nextText = t("statusPillSetup");
    } else {
      const pinCount = currentPins().length;
      nextText = pinCount > 0 ? t("statusPillConnected", { n: pinCount }) : t("statusPillReady");
    }
  }
  if (nextText === lastBadgeSent) return;
  lastBadgeSent = nextText;
  try {
    await host.call("vibex.ui.setStatusBadge", { text: nextText });
  } catch {
    // Non-fatal
  }
}

async function refreshAuthStatus() {
  const [secRes, oauthRes] = await Promise.allSettled([
    host.call("vibex.secrets.has", { key: "notionToken" }),
    host.call("vibex.auth.status", {}),
  ]);
  if (secRes.status === "fulfilled" && secRes.value) {
    hasTokenSecret.set(Boolean(secRes.value.configured || secRes.value.has));
  }
  if (oauthRes.status === "fulfilled" && oauthRes.value) {
    oauthConnected.set(Boolean(oauthRes.value.connected));
    oauthAccountLabel.set(String(oauthRes.value.accountLabel || ""));
  }
  pushStatusBadge().catch(() => {});
}

async function loadSettings() {
  try {
    const res = await host.call("vibex.settings.get", {});
    const values = (res && (res.values || res.settings || res)) || {};
    if (typeof values.defaultParentPageId === "string") {
      defaultParentPageId.set(values.defaultParentPageId.trim());
    }
    if (typeof values.showStatusBadge === "boolean") {
      showStatusBadge.set(values.showStatusBadge);
    }
  } catch {
    // Keep defaults
  }
}

async function persistPins(nextMap) {
  pinnedByWs.set(nextMap);
  pushStatusBadge().catch(() => {});
  try {
    await host.call("vibex.storage.kv.set", { key: KV_PINS_KEY, value: nextMap });
  } catch {
    // Non-fatal
  }
}

async function persistActivePage(page, markdown, blockCount) {
  selectedPage.set(page);
  selectedMarkdown.set(markdown);
  selectedBlockCount.set(blockCount);
  try {
    await host.call("vibex.storage.kv.set", {
      key: KV_ACTIVE_PAGE_KEY,
      value: { page, markdown, blockCount, writerId: INSTANCE_ID, updatedAt: Date.now() },
    });
  } catch {
    // Non-fatal
  }
}

async function runSearch() {
  statusError.set("");
  isBusy.set(true);
  try {
    const items = await searchNotionPages({ query: searchQuery(), pageSize: 15 });
    pages.set(items);
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function openPage(item) {
  if (!item || !item.id) return;
  statusError.set("");
  isBusy.set(true);
  activeTab.set("reader");
  try {
    const fetched = await fetchNotionPageWithMarkdown(item.id, 60);
    await persistActivePage(fetched.page, fetched.markdown, fetched.blockCount);
    const nextRecent = [fetched.page, ...recentPages().filter((p) => p.id !== fetched.page.id)].slice(0, 8);
    recentPages.set(nextRecent);
    host.call("vibex.storage.kv.set", { key: KV_RECENT_KEY, value: nextRecent }).catch(() => {});
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

function togglePin(item) {
  if (!item || !item.id) return;
  const ws = workspaceId();
  const map = { ...pinnedByWs() };
  const list = Array.isArray(map[ws]) ? [...map[ws]] : [];
  const exists = list.some((p) => p.id === item.id);
  map[ws] = exists ? list.filter((p) => p.id !== item.id) : [item, ...list].slice(0, 12);
  persistPins(map).catch(() => {});
}

async function sendSelectedPageToAgent() {
  const page = selectedPage();
  if (!page) return;
  const md = selectedMarkdown() || "(empty page)";
  const message =
    "Notion Page Context: **" + page.title + "**\n" +
    (page.url ? "URL: " + page.url + "\n" : "") +
    "Page ID: `" + page.id + "`\n\n" +
    md.slice(0, 6500);
  try {
    await host.call("vibex.agent.sendMessage", { text: message });
    await host.call("vibex.ui.toast", {
      title: t("appTitle"),
      message: t("toastSentAgent"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  }
}

async function submitCreatePage() {
  statusError.set("");
  isBusy.set(true);
  try {
    const created = await createNotionPage({
      parentPageId: draftParentId(),
      title: draftTitle(),
      markdown: draftMarkdown(),
    });
    createMode.set(false);
    draftTitle.set("");
    draftMarkdown.set("");
    await host.call("vibex.ui.toast", {
      title: t("appTitle"),
      message: t("toastCreated") + ": " + created.title,
      level: "success",
    });
    await openPage(created);
    await runSearch();
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function submitAppendBlock() {
  const page = selectedPage();
  const content = appendDraft().trim();
  if (!page || !content) return;
  statusError.set("");
  isBusy.set(true);
  try {
    await appendNotionBlocks({ pageId: page.id, markdown: content });
    appendDraft.set("");
    await host.call("vibex.ui.toast", {
      title: t("appTitle"),
      message: t("toastAppended"),
      level: "success",
    });
    await openPage(page);
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function connectOAuth() {
  statusError.set("");
  isBusy.set(true);
  try {
    await host.call("vibex.auth.connect", {});
    await refreshAuthStatus();
    await host.call("vibex.ui.toast", {
      title: t("appTitle"),
      message: t("toastAuthOk"),
      level: "success",
    });
    if (isConnected()) await runSearch();
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function openFloatingReader() {
  try {
    await host.call("vibex.ui.openWindow", {
      viewId: "notion-reader-float",
      title: t("floatTitle"),
      width: 560,
      height: 620,
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  }
}

async function hydrateFromHost(initialBoot) {
  if (initialBoot) {
    const [locRes, themeRes, wsRes, sessRes] = await Promise.allSettled([
      host.call("vibex.app.locale", {}),
      host.call("vibex.theme.current", {}),
      host.call("vibex.workspace.activeWorkspace", {}),
      host.call("vibex.agent.activeSession", {}),
    ]);
    if (locRes.status === "fulfilled" && locRes.value) {
      const raw = locRes.value.locale || locRes.value.bcp47 || locRes.value.language;
      if (raw) activeLocale.set(resolveLocaleKey(raw));
    }
    if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
      isDarkTheme.set(themeRes.value.isDark);
    }
    if (wsRes.status === "fulfilled" && wsRes.value && wsRes.value.workspaceId) {
      workspaceId.set(String(wsRes.value.workspaceId));
      workspaceName.set(String(wsRes.value.projectName || ""));
    }
    if (sessRes.status === "fulfilled" && sessRes.value && sessRes.value.title) {
      activeSessionTitle.set(String(sessRes.value.title));
    }
  }

  const [pinsRes, recentRes, activeRes, logRes] = await Promise.allSettled([
    host.call("vibex.storage.kv.get", { key: KV_PINS_KEY }),
    host.call("vibex.storage.kv.get", { key: KV_RECENT_KEY }),
    host.call("vibex.storage.kv.get", { key: KV_ACTIVE_PAGE_KEY }),
    host.call("vibex.storage.kv.get", { key: KV_TOOL_LOG_KEY }),
  ]);

  if (pinsRes.status === "fulfilled" && pinsRes.value && typeof pinsRes.value === "object") {
    pinnedByWs.set(pinsRes.value);
  }
  if (recentRes.status === "fulfilled" && Array.isArray(recentRes.value)) {
    recentPages.set(recentRes.value);
  }
  if (activeRes.status === "fulfilled" && activeRes.value && activeRes.value.page) {
    selectedPage.set(activeRes.value.page);
    selectedMarkdown.set(String(activeRes.value.markdown || ""));
    selectedBlockCount.set(Number(activeRes.value.blockCount || 0));
  }
  if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) {
    toolLog.set(logRes.value);
  }

  if (initialBoot) {
    await loadSettings();
    await refreshAuthStatus();
    if (isConnected() && SURFACE_MODE === "rail") {
      runSearch().catch(() => {});
    }
  }
}

// ---------------------------------------------------------------------------
// Host Event Subscriptions (Commands, Hooks, Agent Tools, Settings, Theme)
// ---------------------------------------------------------------------------

host.on("agent.tool.invoke", (payload) => {
  handleAgentToolInvoke(payload).catch(() => {});
});

host.on("command.invoked", (payload) => {
  const cmd = payload && payload.commandId;
  if (cmd === "notion.search") {
    activeTab.set("explore");
    createMode.set(false);
    runSearch().catch(() => {});
  } else if (cmd === "notion.create-page") {
    activeTab.set("explore");
    createMode.set(true);
  } else if (cmd === "notion.send-active-to-agent") {
    sendSelectedPageToAgent().catch(() => {});
  } else if (cmd === "notion.open-floating-reader") {
    openFloatingReader().catch(() => {});
  }
});

host.on("hook.triggered", () => {
  pushStatusBadge().catch(() => {});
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

host.on("workspace.changed", (payload) => {
  if (payload && payload.workspaceId) {
    workspaceId.set(String(payload.workspaceId));
    workspaceName.set(String(payload.projectName || ""));
    pushStatusBadge().catch(() => {});
  }
});

host.on("session.changed", (payload) => {
  activeSessionTitle.set(payload && payload.title ? String(payload.title) : "");
});

host.on("settings.changed", () => {
  loadSettings().then(() => refreshAuthStatus()).catch(() => {});
});

host.on("visibility", (state) => {
  isVisible = state !== "hidden";
  if (isVisible) {
    hydrateFromHost(false).catch(() => {});
  }
});

setInterval(() => {
  if (!isVisible) return;
  if (SURFACE_MODE === "float") {
    hydrateFromHost(false).catch(() => {});
  }
}, 2500);

// ---------------------------------------------------------------------------
// Native GPUI UI Components
// ---------------------------------------------------------------------------

function statusChip() {
  return View({
    class: "px-2 py-0.5 rounded-full flex-row items-center gap-1",
    get style() {
      const ok = isConnected();
      const dark = isDarkTheme();
      return {
        backgroundColor: ok
          ? dark ? "rgba(16,185,129,0.16)" : "rgba(5,150,105,0.12)"
          : dark ? "rgba(245,158,11,0.16)" : "rgba(217,119,6,0.12)",
        borderWidth: 1,
        borderColor: ok ? "#10b981" : "#f59e0b",
      };
    },
    children: [
      Text({
        class: "text-[10.5px] font-semibold",
        get style() {
          return { color: isConnected() ? "#10b981" : "#f59e0b" };
        },
        children: () =>
          oauthConnected()
            ? t("statusOAuth")
            : hasTokenSecret()
              ? t("statusToken")
              : t("statusSetup"),
      }),
    ],
  });
}

function pageRow(itemAccessor) {
  return View({
    class: "p-2.5 rounded-xl border flex-row items-center justify-between gap-2",
    get style() {
      const item = itemAccessor();
      const selected = selectedPage() && item && selectedPage().id === item.id;
      const dark = isDarkTheme();
      return {
        backgroundColor: selected
          ? dark ? "rgba(99,102,241,0.16)" : "rgba(79,70,229,0.09)"
          : undefined,
        borderColor: selected ? "#6366f1" : undefined,
      };
    },
    children: [
      Button({
        class: "flex-1 flex-col items-start gap-0.5",
        onPress: () => openPage(itemAccessor()),
        children: [
          Text({
            class: "text-xs font-semibold text-foreground",
            children: () => {
              const item = itemAccessor();
              return item ? (item.icon || "📄") + "  " + item.title : "";
            },
          }),
          Text({
            class: "text-[10.5px] text-muted-foreground",
            children: () => {
              const item = itemAccessor();
              if (!item) return "";
              return (item.object === "database" ? "Database" : "Page") +
                (item.lastEdited ? " · " + item.lastEdited : "");
            },
          }),
        ],
      }),
      Button({
        class: "px-2 py-1 rounded-lg bg-muted items-center justify-center",
        onPress: () => togglePin(itemAccessor()),
        children: Text({
          class: "text-xs text-foreground",
          children: () => {
            const item = itemAccessor();
            return item && currentPins().some((p) => p.id === item.id) ? "★" : "☆";
          },
        }),
      }),
    ],
  });
}

function renderSetupCard() {
  return View({
    class: "p-3.5 rounded-2xl bg-card border border-border flex-col gap-2.5",
    children: [
      Text({
        class: "text-sm font-semibold text-foreground",
        children: () => t("setupTitle"),
      }),
      Text({
        class: "text-xs text-muted-foreground",
        children: () => t("setupBody"),
      }),
      Text({
        class: "text-xs text-foreground",
        children: () => t("setupStep1"),
      }),
      Text({
        class: "text-xs text-foreground",
        children: () => t("setupStep2"),
      }),
      View({
        class: "flex-row items-center gap-2 pt-1",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => connectOAuth(),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("connectOAuthBtn"),
            }),
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
            onPress: () => refreshAuthStatus().then(() => { if (isConnected()) runSearch(); }),
            children: Text({
              class: "text-xs font-medium text-secondary-foreground",
              children: () => t("recheckBtn"),
            }),
          }),
        ],
      }),
    ],
  });
}

function renderExploreTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: [
      cond(
        () => !isConnected(),
        () => renderSetupCard(),
        () =>
          View({
            class: "flex-1 flex-col gap-2.5",
            children: [
              // Search + New row
              View({
                class: "flex-row items-center gap-1.5",
                children: [
                  Input({
                    class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                    get placeholder() { return t("searchPlaceholder"); },
                    get value() { return searchQuery(); },
                    onChange: (ev) => searchQuery.set(inputText(ev)),
                    onSubmit: () => runSearch(),
                  }),
                  Button({
                    class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                    onPress: () => runSearch(),
                    children: Text({
                      class: "text-xs font-semibold text-primary-foreground",
                      children: () => (isBusy() ? "…" : t("searchBtn")),
                    }),
                  }),
                  Button({
                    class: "h-8 px-2.5 rounded-lg bg-secondary items-center justify-center",
                    onPress: () => createMode.set(!createMode()),
                    children: Text({
                      class: "text-xs font-medium text-secondary-foreground",
                      children: () => t("newPageBtn"),
                    }),
                  }),
                ],
              }),

              // Inline Create Page composer
              cond(
                () => createMode(),
                () =>
                  View({
                    class: "p-3 rounded-xl bg-card border border-border flex-col gap-2",
                    children: [
                      Text({
                        class: "text-xs font-semibold text-foreground",
                        children: () => t("createTitle"),
                      }),
                      Input({
                        class: "h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                        get placeholder() { return t("pageTitlePlaceholder"); },
                        get value() { return draftTitle(); },
                        onChange: (ev) => draftTitle.set(inputText(ev)),
                      }),
                      Input({
                        class: "h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                        get placeholder() { return t("parentIdPlaceholder"); },
                        get value() { return draftParentId(); },
                        onChange: (ev) => draftParentId.set(inputText(ev)),
                      }),
                      Input({
                        multiline: true,
                        class: "w-full min-h-[84px] p-2 rounded-lg border border-input bg-background text-xs text-foreground",
                        get placeholder() { return t("markdownPlaceholder"); },
                        get value() { return draftMarkdown(); },
                        onChange: (ev) => draftMarkdown.set(inputText(ev)),
                      }),
                      View({
                        class: "flex-row items-center gap-2",
                        children: [
                          Button({
                            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                            onPress: () => submitCreatePage(),
                            children: Text({
                              class: "text-xs font-semibold text-primary-foreground",
                              children: () => t("createSubmitBtn"),
                            }),
                          }),
                          Button({
                            class: "h-8 px-2.5 rounded-lg bg-muted items-center justify-center",
                            onPress: () => createMode.set(false),
                            children: Text({
                              class: "text-xs font-medium text-muted-foreground",
                              children: () => t("cancelBtn"),
                            }),
                          }),
                        ],
                      }),
                    ],
                  }),
                () => null,
              ),

              // Pinned & Search results scroll
              Scroll({
                class: "flex-1",
                contentClass: "flex-col gap-2 pb-3",
                children: [
                  cond(
                    () => currentPins().length > 0,
                    () =>
                      View({
                        class: "flex-col gap-1.5",
                        children: [
                          Text({
                            class: "text-[11px] font-semibold text-muted-foreground",
                            children: () => t("pinnedHeading"),
                          }),
                          each(
                            () => currentPins(),
                            (item) => pageRow(item),
                            (item) => "pin-" + item.id,
                          ),
                        ],
                      }),
                    () => null,
                  ),
                  Text({
                    class: "text-[11px] font-semibold text-muted-foreground pt-1",
                    children: () => t("resultsHeading"),
                  }),
                  cond(
                    () => pages().length > 0,
                    () =>
                      View({
                        class: "flex-col gap-1.5",
                        children: each(
                          () => pages(),
                          (item) => pageRow(item),
                          (item) => "res-" + item.id,
                        ),
                      }),
                    () =>
                      Text({
                        class: "text-xs text-muted-foreground py-2",
                        children: () => t("emptyResults"),
                      }),
                  ),
                ],
              }),
            ],
          }),
      ),
    ],
  });
}

function renderReaderTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: [
      cond(
        () => selectedPage() === null,
        () =>
          View({
            class: "p-4 rounded-2xl bg-card border border-border",
            children: Text({
              class: "text-xs text-muted-foreground",
              children: () => t("emptyReader"),
            }),
          }),
        () =>
          View({
            class: "flex-1 flex-col gap-2",
            children: [
              // Page Metadata & Actions Card
              View({
                class: "p-3 rounded-xl bg-card border border-border flex-col gap-2",
                children: [
                  Text({
                    class: "text-sm font-semibold text-foreground",
                    children: () => {
                      const p = selectedPage();
                      return p ? (p.icon || "📄") + "  " + p.title : "";
                    },
                  }),
                  Text({
                    class: "text-[11px] text-muted-foreground",
                    children: () => {
                      const p = selectedPage();
                      return (
                        t("blocksCount", { n: selectedBlockCount() }) +
                        (p && p.lastEdited ? " · " + t("updatedPrefix") + " " + p.lastEdited : "")
                      );
                    },
                  }),
                  View({
                    class: "flex-row flex-wrap items-center gap-1.5 pt-0.5",
                    children: [
                      Button({
                        class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
                        onPress: () => sendSelectedPageToAgent(),
                        children: Text({
                          class: "text-[11px] font-semibold text-primary-foreground",
                          children: () => t("sendToAgentBtn"),
                        }),
                      }),
                      Button({
                        class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
                        onPress: () => {
                          const p = selectedPage();
                          if (p && p.url) host.openUrl(p.url);
                        },
                        children: Text({
                          class: "text-[11px] font-medium text-secondary-foreground",
                          children: () => t("openInNotionBtn"),
                        }),
                      }),
                      cond(
                        () => SURFACE_MODE !== "float",
                        () =>
                          Button({
                            class: "h-7 px-2.5 rounded-lg bg-muted items-center justify-center",
                            onPress: () => openFloatingReader(),
                            children: Text({
                              class: "text-[11px] font-medium text-foreground",
                              children: () => t("popOutBtn"),
                            }),
                          }),
                        () => null,
                      ),
                    ],
                  }),
                ],
              }),

              // Native Markdown Reader
              Scroll({
                class: "flex-1 rounded-xl bg-card border border-border",
                contentClass: "p-3",
                children: TextView({
                  get markdown() {
                    return selectedMarkdown() || "_(No text blocks on this page)_";
                  },
                }),
              }),

              // Quick Append Bar
              View({
                class: "flex-row items-center gap-1.5",
                children: [
                  Input({
                    class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                    get placeholder() { return t("appendPlaceholder"); },
                    get value() { return appendDraft(); },
                    onChange: (ev) => appendDraft.set(inputText(ev)),
                    onSubmit: () => submitAppendBlock(),
                  }),
                  Button({
                    class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
                    onPress: () => submitAppendBlock(),
                    children: Text({
                      class: "text-xs font-medium text-secondary-foreground",
                      children: () => t("appendSubmitBtn"),
                    }),
                  }),
                ],
              }),
            ],
          }),
      ),
    ],
  });
}

const TOOL_SPECS = [
  { name: "plugin__notion-connector__search_pages", desc: "Search Notion pages & databases by keyword" },
  { name: "plugin__notion-connector__get_page", desc: "Fetch page metadata & child blocks as Markdown" },
  { name: "plugin__notion-connector__create_page", desc: "Create a structured Notion page from Markdown" },
  { name: "plugin__notion-connector__append_blocks", desc: "Append headings, checklists & code blocks" },
];

function renderToolsTab() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2 pb-3",
    children: [
      Text({
        class: "text-xs font-semibold text-foreground",
        children: () => t("toolsHeading"),
      }),
      Text({
        class: "text-[11px] text-muted-foreground",
        children: () => t("toolsSub"),
      }),
      ...TOOL_SPECS.map((tool) =>
        View({
          class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-0.5",
          children: [
            Text({
              class: "text-[11.5px] font-semibold text-foreground",
              children: tool.name,
            }),
            Text({
              class: "text-[11px] text-muted-foreground",
              children: tool.desc,
            }),
          ],
        }),
      ),
      Text({
        class: "text-xs font-semibold text-foreground pt-1",
        children: () => t("recentCallsHeading"),
      }),
      cond(
        () => toolLog().length > 0,
        () =>
          View({
            class: "flex-col gap-1.5",
            children: each(
              () => toolLog(),
              (entry) =>
                View({
                  class: "p-2 rounded-lg bg-card border border-border flex-col gap-0.5",
                  children: [
                    Text({
                      class: "text-[11px] font-semibold text-foreground",
                      children: () => entry().at + " · " + entry().toolName,
                    }),
                    Text({
                      class: "text-[11px] text-muted-foreground",
                      children: () => entry().summary,
                    }),
                  ],
                }),
              (entry) => entry.id,
            ),
          }),
        () =>
          Text({
            class: "text-xs text-muted-foreground",
            children: () => t("noCallsYet"),
          }),
      ),
    ],
  });
}

function renderStatusSurface() {
  return View({
    class: "size-full p-3.5 bg-background flex-col gap-3",
    children: [
      View({
        class: "flex-row items-center justify-between gap-2",
        children: [
          Text({
            class: "text-sm font-semibold text-foreground",
            children: () => t("appTitle"),
          }),
          statusChip(),
        ],
      }),
      Text({
        class: "text-xs text-muted-foreground",
        children: () => t("pinnedHeading") + ": " + currentPins().length,
      }),
      View({
        class: "flex-row items-center gap-2",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => host.call("vibex.ui.openSlot", { viewId: "notion-explorer" }),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("tabExplore"),
            }),
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
            onPress: () => openFloatingReader(),
            children: Text({
              class: "text-xs font-medium text-secondary-foreground",
              children: () => t("popOutBtn"),
            }),
          }),
        ],
      }),
    ],
  });
}

function App() {
  if (SURFACE_MODE === "status") {
    return renderStatusSurface();
  }
  const tabs = [
    { id: "explore", label: () => t("tabExplore") },
    { id: "reader", label: () => t("tabReader") },
    { id: "tools", label: () => t("tabTools") },
  ];
  return View({
    class: "size-full p-3 bg-background flex-col gap-2.5",
    children: [
      // Header Bar
      View({
        class: "flex-row items-center justify-between gap-2",
        children: [
          View({
            class: "flex-row items-center gap-2",
            children: [
              Text({
                class: "text-sm font-semibold text-foreground",
                children: () => (SURFACE_MODE === "float" ? t("floatTitle") : t("appTitle")),
              }),
              statusChip(),
            ],
          }),
          Button({
            class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
            onPress: () => refreshAuthStatus().then(() => { if (isConnected()) runSearch(); }),
            children: Text({
              class: "text-[11px] font-medium text-foreground",
              children: () => t("refreshBtn"),
            }),
          }),
        ],
      }),

      // Error Banner
      cond(
        () => Boolean(statusError()),
        () =>
          View({
            class: "px-2.5 py-1.5 rounded-lg border",
            get style() {
              return {
                backgroundColor: isDarkTheme() ? "rgba(239,68,68,0.14)" : "rgba(220,38,38,0.09)",
                borderColor: "#ef4444",
              };
            },
            children: Text({
              class: "text-[11px]",
              style: { color: "#ef4444" },
              children: () => t("toastErrorPrefix") + ": " + statusError(),
            }),
          }),
        () => null,
      ),

      // Segmented Tabs
      View({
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
      }),

      // Tab Content
      cond(
        () => activeTab() === "explore",
        () => renderExploreTab(),
        () =>
          cond(
            () => activeTab() === "reader",
            () => renderReaderTab(),
            () => renderToolsTab(),
          ),
      ),
    ],
  });
}

mount(() => App());
hydrateFromHost(true).catch(() => {});
