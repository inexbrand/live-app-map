# План тестов

## Unit

- packages/checks: правила, межэкранные правила, группировка, подтверждение вторым открытием, отчёты на диске.
- check-targets, parseCheckArgs, isFailed, isBuildStale, isLoopback, sampledPath.

## Реальные вызовы

- check-service.test: страницы с известными поломками в настоящем headless Helium.
- checks-middleware.test: шлюз, браузер и приложение на Bun.serve.
- quiet-browser.test: вкладка не перезагружается, расширений нет.
- dev-auth-sync.test: отзыв сессии до срока.
- ChecksView.test: запуск, фильтры, перепроверка, скрытие, переход, отказ сервера.
- korbor: `check` подряд; интерфейс скриптом playwright-core на 1440 и 390.
