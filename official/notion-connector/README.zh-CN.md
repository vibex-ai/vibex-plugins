# Notion

在 Vibex 里直接搜索、阅读、创建和更新 Notion 页面，写代码时不用来回切浏览器查文档。

## 你可以用它做什么

- **边写代码边查文档**：在右侧栏搜索页面、收藏常用文档，也能弹出独立窗口沉浸阅读。
- **一键交给 Agent**：把某篇需求文档或技术方案直接发给当前 Agent 作为参考，减少复制粘贴。
- **让 Agent 帮你写 Notion**：可以直接说：
  - *「帮我在 Notion 里搜一下登录流程文档」*
  - *「把刚才的排查结论整理成新页面保存到 Notion」*
  - *「在会议纪要页面末尾追加今天的待办清单」*

## 开始使用

1. 前往 [Notion Integrations](https://www.notion.so/profile/integrations) 创建一个内部集成（Internal Integration）并复制 Token（`ntn_...` 或 `secret_...`）。
2. 在 Notion 中打开需要让 Vibex 访问的页面，点击右上角 **⋯ → Connections** 关联这个集成。
3. 打开 **配置中心 → 插件 → Notion → 配置**，填入 Token 并保存。（也支持填写 OAuth Client ID / Secret 通过浏览器授权登录。）
4. 点击右侧栏 **Notion** 图标即可开始使用。

> **安全提示**：你的 Notion 令牌保存在系统钥匙串里，插件本身看不到明文。
