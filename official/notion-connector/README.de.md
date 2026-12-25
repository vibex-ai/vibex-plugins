# Notion-Connector

Offizieller Notion-Connector für **Vibex** ohne externe Laufzeitabhängigkeiten. Durchsuche, lies, erstelle und ergänze Notion-Seiten direkt in der nativen GPUI-Seitenleiste oder im schwebenden Reader, sende Seiten mit einem Klick an den aktiven Agent und stelle allen Agents 4 reine JS-Tools bereit.

## Funktionen

- **Keychain-gestützter Host-HTTP-Proxy**: Zugangsdaten bleiben im OS-Schlüsselbund und werden nur für `https://api.notion.com/v1/*` injiziert.
- **Dual-Auth**: Internes Integrationstoken (1 Schritt) oder Notion OAuth 2.0.
- **4 reine JS-Agent-Tools**: `search_pages`, `get_page`, `create_page`, `append_blocks`.
- **Command Palette, Skills, Prompts, Statusleiste & 10 Sprachen** integriert.

## Einrichtung

1. Erstelle unter [Notion Integrations](https://www.notion.so/profile/integrations) eine interne Integration und kopiere das Token.
2. Teile gewünschte Notion-Seiten über **⋯ → Connections** mit deiner Integration.
3. Speichere das Token in Vibex unter **Config Center → Plugins → Notion-Connector → Einstellungen**.
