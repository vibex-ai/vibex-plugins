# Notion

Busca, lee, crea y actualiza páginas de Notion directamente en Vibex sin tener que estar cambiando al navegador mientras programas.

## Qué puedes hacer

- **Consultar docs mientras programas**: busca páginas, guarda favoritos en la barra lateral y abre cualquier página en una ventana flotante de lectura.
- **Enviar contexto a tu Agent**: manda una especificación o nota a la sesión actual en un clic.
- **Deja que tu Agent escriba en Notion**: prueba a pedir:
  - *«Busca la documentación de inicio de sesión en Notion»*
  - *«Guarda este resumen de depuración como una nueva página de Notion»*
  - *«Añade las tareas de hoy a las notas de la reunión»*

## Cómo empezar

1. Ve a [Notion Integrations](https://www.notion.so/profile/integrations), crea una integración interna y copia el token (`ntn_...` o `secret_...`).
2. Abre en Notion las páginas que quieras compartir, pulsa **⋯ → Connections** y añade la integración.
3. Abre **Ajustes → Plugins → Notion → Configurar**, pega el token y guarda. (También puedes configurar OAuth Client ID / Secret para iniciar sesión desde el navegador.)
4. Pulsa el icono de **Notion** en la barra lateral derecha para empezar.

> **Seguridad**: tu token de Notion se guarda en el llavero del sistema y nunca se expone en texto plano al plugin.
