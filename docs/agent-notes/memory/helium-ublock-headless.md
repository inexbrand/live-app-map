---
name: helium-ublock-headless
description: "Встроенный uBlock в headless Helium перезагружает вкладки через ~3,5 с и держит первые переходы; закрывать background_page по CDP"
metadata:
  node_type: memory
  type: project
  originSessionId: 4f84a008-6f6b-410e-a66f-b0ae8e9ef57f
  modified: 2026-12-25T13:04:09.969Z
---

В Helium вшит uBlock Origin, он работает и в headless; флаги --disable-extensions и подобные его не выключают. После запуска он перезагружает вкладки, держит первые переходы до 4 с и блокирует часть запросов (отсюда и /slow).

**Why:** страница «сама» сбрасывалась, замеры старта врали на 1–3 с, проверка экранов давала случайные ошибки.
**How to apply:** служебный браузер запускать через launchSnapshotBrowser или launchStreamBrowser (withoutExtensions в lib/gateway/quiet-browser.ts); в своих скриптах на playwright-core закрывать цели background_page так же. См. [[helium-headless-test-pitfalls]], [[live-ui-check-playwright-core]].
