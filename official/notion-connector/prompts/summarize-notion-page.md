# Summarize & Ground Task in a Notion Page

Find and read the relevant Notion page before writing any code:

1. Call `plugin__notion-connector__search_pages` with the topic or title I provide.
2. Call `plugin__notion-connector__get_page` on the best matching page.
3. Summarize the requirements, constraints, acceptance criteria, and edge cases in concise bullet points, citing the Notion page title and URL.
4. Cross-check the requirements against the active codebase and highlight any gaps or conflicts before proposing changes.
