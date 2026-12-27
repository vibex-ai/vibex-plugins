# 模型网关敏感信息脱敏守卫（PII & Secret Guard）

Vibex 官方零依赖 **WebAssembly 1.0** 模型网关脱敏与合规过滤器。内置编译自 `no_std` Rust 的 8 KiB 零导入 Wasm 模块（`wasm/pii-guard.wasm`），运行于 Vibex 确定性 Fuel 计费沙箱中，借助 Canonical IR **一次通吃 OpenAI Chat / OpenAI Responses / Anthropic Messages / Gemini 所有模型与 CLI Agent 流量**。

## 保护范围

- **API Key 与云令牌**：OpenAI / Anthropic（`sk-`、`sk-proj-`、`sk-ant-`）、GitHub PAT（`ghp_`、`gho_`、`github_pat_` 等）、AWS Access Key（`AKIA...`）、Slack 令牌（`xoxb-`、`xoxp-` 等）。
- **私钥块**：PEM 格式私钥（`-----BEGIN ... PRIVATE KEY-----`）。
- **个人敏感信息（PII）**：11 位手机号与电子邮箱地址。
- **企业自定义机密词**：可在插件配置中填入最多 16 个英文逗号分隔的内部代号或机密标识。

## 处置模式

- **`redact`（默认·实时脱敏）**：在请求发出前及响应返回前将命中片段替换为 `[REDACTED:...]` 占位符，未命中的正常请求走零分配快速放行路径。
- **`block`（强拦截）**：一旦命中敏感密钥或机密词，直接在本地网关以 HTTP `403`（`pii_secret_blocked`）拒绝发出。

## 本地重新编译 Wasm 源码

```bash
rustup target add wasm32-unknown-unknown
RUSTFLAGS="-C target-feature=-simd128,-multivalue,-reference-types" \
  cargo build --manifest-path wasm-src/Cargo.toml --target wasm32-unknown-unknown --release
cp wasm-src/target/wasm32-unknown-unknown/release/vibex_pii_secret_guard_wasm.wasm wasm/pii-guard.wasm
```
