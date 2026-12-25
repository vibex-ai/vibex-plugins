# Notion コネクタ

**Vibex** 公式のゼロ依存 Notion コネクタです。ネイティブ GPUI サイドパネルおよび独立フローティングリーダーで Notion ページを検索・閲覧・作成・追記し、アクティブな Agent セッションへワンクリックで送信できます。さらに外部ランタイム不要の 4 つの純 JS Agent ツールをすべての Agent に提供します。

## 主な機能

- **キーチェーン連動ホスト HTTP プロキシ**：トークンは OS キーチェーンのみに保存され、`https://api.notion.com/v1/*` への通信時だけ Rust ホストがヘッダーに注入します。
- **2 方式認証**：内部インテグレーショントークン（1 ステップ）および Notion OAuth 2.0 ブラウザ認証の両方に対応。
- **4 つの純 JS Agent ツール**：`search_pages` / `get_page` / `create_page` / `append_blocks`。
- **コマンドパレット・Skill・Prompt・ステータスバー・10 言語 UI** を標準搭載。

## セットアップ

1. [Notion Integrations](https://www.notion.so/profile/integrations) で内部インテグレーションを作成してトークンを取得します。
2. 対象の Notion ページで **⋯ → Connections** からインテグレーションを接続します。
3. Vibex の **設定センター → プラグイン → Notion コネクタ → 設定** にトークンを保存します。
