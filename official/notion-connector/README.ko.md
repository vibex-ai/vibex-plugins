# Notion 커넥터

**Vibex** 공식 무의존성 Notion 커넥터입니다. 네이티브 GPUI 우측 패널과 독립 플로팅 리더에서 Notion 페이지를 검색·열람·생성·추가하고 현재 Agent 세션으로 원클릭 전송할 수 있으며, 별도 Node.js/Python 런타임 없이 4개의 순수 JS Agent 도구를 제공합니다.

## 주요 기능

- **OS 키체인 기반 호스트 HTTP 프록시**: 토큰은 OS 키체인에만 보관되며 `https://api.notion.com/v1/*` 요청 시 Rust 호스트가 직접 헤더에 주입합니다.
- **이중 인증**: 내부 통합 토큰 및 Notion OAuth 2.0 브라우저 인증 지원.
- **순수 JS Agent 도구 4종**: `search_pages`, `get_page`, `create_page`, `append_blocks`.
- **명령 팔레트, Skill, Prompt, 상태 표시줄 배지, 10개 언어 UI** 기본 탑재.

## 빠른 시작

1. [Notion Integrations](https://www.notion.so/profile/integrations)에서 내부 통합을 만들고 토큰을 복사합니다.
2. Notion 페이지의 **⋯ → Connections**에서 해당 통합을 연결합니다.
3. Vibex **설정 센터 → 플러그인 → Notion 커넥터 → 설정**에 토큰을 저장합니다.
