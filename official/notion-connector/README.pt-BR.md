# Notion

Busque, leia, crie e atualize páginas do Notion direto no Vibex, sem ficar alternando para o navegador enquanto programa.

## O que você pode fazer

- **Consultar docs enquanto codifica**: pesquise páginas, favorite itens na barra lateral e abra qualquer página em uma janela flutuante de leitura.
- **Enviar contexto para o Agent**: encaminhe uma especificação ou nota para a sessão atual em um clique.
- **Deixar o Agent escrever no Notion**: experimente pedir:
  - *“Encontre a documentação de login no Notion”*
  - *“Salve este resumo de depuração como uma nova página no Notion”*
  - *“Adicione as tarefas de hoje às notas da reunião”*

## Como começar

1. Acesse [Notion Integrations](https://www.notion.so/profile/integrations), crie uma integração interna e copie o token (`ntn_...` ou `secret_...`).
2. No Notion, abra as páginas desejadas, clique em **⋯ → Connections** e adicione sua integração.
3. Abra **Configurações → Plugins → Notion → Configurar**, cole o token e salve. (Também é possível usar OAuth Client ID / Secret para entrar pelo navegador.)
4. Clique no ícone **Notion** na barra lateral direita para começar.

> **Segurança**: seu token do Notion fica salvo no chaveiro do sistema e nunca é exposto em texto simples ao plugin.
