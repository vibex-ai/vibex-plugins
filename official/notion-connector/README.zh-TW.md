# Notion 知識庫連接器

**Vibex** 官方零依賴 Notion 知識庫連接器。在原生 GPUI 側欄與獨立浮窗中搜尋、閱讀、建立與追加 Notion 頁面，一鍵將知識庫頁面注入目前 Agent 會話，並內建 4 個純 JS Agent 工具，無需外部 Node.js 或 Python 執行環境。

## 核心特色

- **系統鑰匙圈宿主代簽代理**：憑證全程保存在 OS Keychain 中，僅由 Vibex Rust 宿主在請求 `https://api.notion.com/v1/*` 時注入標頭，明文金鑰絕不進入外掛沙盒。
- **雙模驗證**：支援「內部整合 Token（一步配置）」與「Notion OAuth 2.0 瀏覽器授權」。
- **4 個純 JS Agent 工具**：`search_pages`、`get_page`、`create_page`、`append_blocks`，自動暴露給所有 Vibex Agent。
- **完整殼層整合**：包含右側欄、獨立浮窗閱讀器、底部狀態列指示器、命令面板動作、Skills、Prompts、Hooks 與 10 種語言介面。

## 快速開始

1. 在 [Notion Integrations](https://www.notion.so/profile/integrations) 建立內部整合並複製 Token。
2. 在 Notion 頁面右上角 **⋯ → Connections** 將頁面授權給該整合。
3. 於 Vibex **設定中心 → 外掛 → Notion 知識庫連接器 → 設定** 貼上 Token 並儲存。
