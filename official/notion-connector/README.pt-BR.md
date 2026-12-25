# Conector Notion

Conector oficial do Notion para o **Vibex** sem dependências externas. Pesquise, leia, crie e anexe blocos em páginas do Notion no painel GPUI nativo ou no leitor flutuante, envie páginas ao Agent ativo com um clique e disponibilize 4 ferramentas em JS puro para todos os Agents.

## Destaques

- **Proxy HTTP do host com Keychain**: credenciais permanecem no Keychain do sistema e são injetadas apenas em `https://api.notion.com/v1/*`.
- **Autenticação dupla**: Token interno ou Notion OAuth 2.0.
- **4 Agent Tools em JS puro**: `search_pages`, `get_page`, `create_page`, `append_blocks`.
- **Paleta de comandos, Skills, Prompts, barra de status e UI em 10 idiomas**.

## Início rápido

1. Crie uma integração interna em [Notion Integrations](https://www.notion.so/profile/integrations) e copie o token.
2. Conecte suas páginas no Notion via **⋯ → Connections**.
3. Salve o token em **Config Center → Plugins → Conector Notion → Configurações**.
