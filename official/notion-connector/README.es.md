# Conector de Notion

Conector oficial de Notion para **Vibex** sin dependencias externas. Busca, lee, crea y añade contenido a páginas de Notion desde el panel GPUI nativo o el lector flotante, envía páginas al Agent activo en un clic y expone 4 herramientas en JS puro para todos los Agents.

## Características

- **Proxy HTTP firmado desde el llavero del sistema**: las credenciales nunca entran en la sandbox JS y solo se inyectan hacia `https://api.notion.com/v1/*`.
- **Doble autenticación**: Token interno o Notion OAuth 2.0.
- **4 herramientas Agent en JS puro**: `search_pages`, `get_page`, `create_page`, `append_blocks`.
- **Paleta de comandos, Skills, Prompts, barra de estado e interfaz en 10 idiomas**.

## Configuración rápida

1. Crea una integración interna en [Notion Integrations](https://www.notion.so/profile/integrations) y copia el token.
2. Conecta tus páginas en Notion mediante **⋯ → Connections**.
3. Guarda el token en Vibex: **Centro de config → Plugins → Conector de Notion → Ajustes**.
