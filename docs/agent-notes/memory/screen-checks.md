---
name: screen-checks
description: "Проверка всех экранов: bun run check и вид «Проверка», отчёты .lam-checks, как не получить ложных ошибок"
metadata:
  node_type: memory
  type: project
  originSessionId: 4f84a008-6f6b-410e-a66f-b0ae8e9ef57f
  modified: 2026-12-25T13:04:09.569Z
---

С 2026-12-25 Live App Map сам проверяет экраны (packages/checks, SPA lib/checks). korbor: 165 экранов, около 2,5 мин.

**Why:** первый прогон дал 36 ложных «пустых экранов» и случайные 401/502; отчёту с ложными ошибками не верят.

**How to apply:**
- Новое правило — в CHECK_RULES и rules.ts; ошибка и медленное подтверждаются вторым открытием (confirm.ts).
- Две программы с одной сессией (визуализатор и check) — korbor отзывает её (SESSION_REUSE_DETECTED); проверка входит заново, шлюз перевыдаёт вход после 401.
- На korbor без настроенных документов согласия все экраны кабинета — один шаг «Документы сервиса»; сайт без NEXT_PUBLIC_SITE_URL отвечает 500. Это состояние локальной базы и окружения, не ошибка проверки.
См. [[lam-dev-auth-autologin]], [[helium-ublock-headless]], [[korbor-local-run]].
