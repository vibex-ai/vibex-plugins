# Secret Guard

Automatically detects and handles sensitive information before messages are sent to AI models—and before responses come back—so you don't accidentally leak keys or personal data.

## What it protects

- **API keys & cloud tokens**: OpenAI, Anthropic, GitHub, AWS, Slack, and more.
- **Private keys**: PEM private key blocks.
- **Personal info**: Mobile phone numbers and email addresses.
- **Custom terms**: Up to 16 internal code names or sensitive keywords (comma-separated, at least 3 characters each).

## Two modes

- **Redact (default)**: Replaces sensitive values with `[REDACTED:...]` before sending, keeping your conversation flowing.
- **Block**: Rejects requests containing sensitive data outright—ideal for stricter environments.

## Getting started

Works automatically as soon as it's installed. You can:
- Open **Settings → Plugins → Secret Guard → Configure** to switch between redact and block, toggle each detector, or add custom keywords.
- Open the right sidebar panel or click the status-bar shield to test detection rules on any sample text.
