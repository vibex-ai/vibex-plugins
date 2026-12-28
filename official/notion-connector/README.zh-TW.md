# Notion

在 Vibex 裡直接搜尋、閱讀、建立與更新 Notion 頁面，寫程式時不用來回切瀏覽器查文件。

## 你可以用它做什麼

- **邊寫程式邊查文件**：在右側欄搜尋頁面、收藏常用文件，也能彈出獨立視窗專心閱讀。
- **一鍵交給 Agent**：把某篇需求文件或技術方案直接傳給目前的 Agent 當參考，減少複製貼上。
- **讓 Agent 幫你寫 Notion**：可以直接說：
  - *「幫我在 Notion 裡搜一下登入流程文件」*
  - *「把剛才的排查結論整理成新頁面存到 Notion」*
  - *「在會議紀錄頁面末尾追加今天的待辦清單」*

## 開始使用

1. 前往 [Notion Integrations](https://www.notion.so/profile/integrations) 建立一個內部整合（Internal Integration）並複製 Token（`ntn_...` 或 `secret_...`）。
2. 在 Notion 中打開要讓 Vibex 存取的頁面，點擊右上角 **⋯ → Connections** 關聯這個整合。
3. 打開 **設定 → 外掛 → Notion → 設定**，填入 Token 並儲存。（也支援填寫 OAuth Client ID / Secret 透過瀏覽器授權登入。）
4. 點擊右側欄 **Notion** 圖示即可開始使用。

> **安全提示**：你的 Notion 權杖儲存在系統鑰匙圈裡，外掛本身看不到明文。
