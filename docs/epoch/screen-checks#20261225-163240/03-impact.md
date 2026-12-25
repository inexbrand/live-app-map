# Влияние на остальной код

| Символ | Файл | Почему заденет |
|---|---|---|
| launchSnapshotBrowser, launchStreamBrowser | lib/gateway, lib/stream | браузер без фоновых расширений: снимки, трансляция, проверка |
| syncDevAuth | lib/gateway/dev-auth-sync.ts | последний аргумент — options вместо now |
| lamGatewayPlugin | lib/gateway/vite-plugin.ts | принимает проект, подключает третий middleware |
| AppView | store/view-store.ts | новый вид checks: адреса страниц и вкладки |
| devCommand | packages/cli/src/init.ts | печатает `bun run start` |

## Риски

- Визуализатор больше не открыть с телефона по адресу в сети. Живые экраны так и раньше не работали: шлюз слушает только 127.0.0.1.
- Каждая проверка создаёт в приложении новые dev-сессии.
