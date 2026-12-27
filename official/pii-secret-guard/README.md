# PII & Secret Guard (Model Gateway Wasm Filter)

Official zero-dependency **WebAssembly 1.0** DLP & compliance filter for **Vibex Model Gateway**. Runs inside Vibex's deterministic, fuel-metered pure-Rust Wasm runtime (`wasm/pii-guard.wasm`, 8 KiB, zero host imports) across **OpenAI Chat, OpenAI Responses, Anthropic Messages, and Gemini** traffic through Vibex's Canonical IR.

## What It Protects

- **API Keys & Cloud Tokens**: OpenAI / Anthropic (`sk-`, `sk-proj-`, `sk-ant-`), GitHub PATs (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`), AWS Access Key IDs (`AKIA...`), Slack tokens (`xoxb-`, `xoxp-`, `xoxa-`, `xoxr-`).
- **Private Keys**: PEM private key blocks (`-----BEGIN ... PRIVATE KEY-----`).
- **Personal Identifiable Information (PII)**: 11-digit mobile phone numbers and email addresses.
- **Enterprise Custom Keywords**: Up to 16 comma-separated internal codenames, hostnames, or confidential identifiers configured in Settings.

## Enforcement Modes

- **`redact` (default)**: Replaces matched spans in-flight with JSON-safe `[REDACTED:...]` tokens while keeping the prompt and reply structure intact. Clean requests hit the zero-allocation fast path (`allow`).
- **`block`**: Rejects any request containing detected secrets or PII with HTTP `403` (`pii_secret_blocked`) before it leaves your machine.

## Rebuilding `wasm/pii-guard.wasm` from Source

```bash
rustup target add wasm32-unknown-unknown
RUSTFLAGS="-C target-feature=-simd128,-multivalue,-reference-types" \
  cargo build --manifest-path wasm-src/Cargo.toml --target wasm32-unknown-unknown --release
cp wasm-src/target/wasm32-unknown-unknown/release/vibex_pii_secret_guard_wasm.wasm wasm/pii-guard.wasm
```
