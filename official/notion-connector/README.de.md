# Notion

Suche, lese, erstelle und ergänze Notion-Seiten direkt in Vibex – ohne beim Programmieren ständig zum Browser zu wechseln.

## Was du damit machen kannst

- **Docs beim Coden nachschlagen**: Seiten in der Seitenleiste suchen, Favoriten merken und jede Seite in einem schwebenden Lesefenster öffnen.
- **Kontext an deinen Agent senden**: Specs oder Notizen mit einem Klick direkt in die aktuelle Agent-Sitzung schicken.
- **Dein Agent schreibt für dich**: Frag zum Beispiel:
  - *„Finde die Login-Dokumentation in Notion“*
  - *„Speichere unsere Fehleranalyse als neue Notion-Seite“*
  - *„Hänge die heutigen Aufgaben an die Besprechungsnotiz an“*

## Erste Schritte

1. Erstelle unter [Notion Integrations](https://www.notion.so/profile/integrations) eine interne Integration und kopiere das Token (`ntn_...` oder `secret_...`).
2. Öffne in Notion die gewünschten Seiten, wähle **⋯ → Connections** und füge die Integration hinzu.
3. Öffne **Einstellungen → Plugins → Notion → Konfigurieren**, füge das Token ein und speichere. (Alternativ kannst du per OAuth Client ID / Secret im Browser anmelden.)
4. Klicke rechts auf das **Notion**-Symbol, um zu starten.

> **Sicherheit**: Dein Token liegt im System-Schlüsselbund und wird dem Plugin niemals im Klartext übergeben.
