---
name: visualizer-start-vs-dev
description: "Для работы bun run start (собранный интерфейс), dev — только при правке визуализатора; доступ только с этой машины"
metadata:
  node_type: memory
  type: project
  originSessionId: 4f84a008-6f6b-410e-a66f-b0ae8e9ef57f
  modified: 2026-12-25T13:04:10.337Z
---

bun run start -- --project ../korbor открывает сборку (vite preview) и пересобирает её, если исходники новее; список проектов виден за 0,25 с против 0,72 с у dev. Правка кода визуализатора в start не видна до перезапуска.

**Why:** 307 запросов модулей у dev против 29.
**How to apply:** живая проверка и показ — start; HMR — dev. Чужие адреса получают 403 (lib/loopback-only.ts): визуализатор отдаёт исходники и профили входа. См. [[visualizer-dev-runtime]].
