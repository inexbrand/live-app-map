/**
 * Верх вида «Проверка»: запуск и остановка, ширины, ход, итог и фильтры.
 */
import { Play, Square } from 'lucide-react';
import { plural, type CheckReport } from '@live-app-map/checks';
import type { ChecksModel, ProblemFilter } from '../../lib/checks/checks-view-model';
import { useChecksStore } from '../../store/checks-store';
import { useCheckedMap } from './use-checks';
import { Button } from '@/components/ui/button';

/** Ширины, на которых можно искать вылезшую вёрстку. */
const WIDTHS: readonly { readonly width: number; readonly label: string }[] = [
  { width: 390, label: 'Телефон 390' },
  { width: 768, label: 'Планшет 768' },
];

/** Когда и сколько проверено: «165 экранов, 25.12 в 16:59». */
function reportWhen(report: CheckReport): string {
  const at = new Date(report.finishedAt);
  return `${plural(report.screens.length, 'экран', 'экрана', 'экранов')}, ${at.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })} в ${at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Ход прогона. */
function Progress() {
  const progress = useChecksStore((s) => s.data?.progress ?? null);
  if (progress === null) {
    return null;
  }
  const text = progress.stopping ? 'Останавливаю…' : progress.total === 0 ? 'Вхожу под ролями…' : `Проверено ${progress.done} из ${progress.total}`;
  return (
    <div className="chk-view__progress" role="status" data-testid="checks-progress">
      <span>{text}</span>
      <progress max={Math.max(1, progress.total)} value={progress.done} aria-label="Ход проверки" />
    </div>
  );
}

/** Ширины окна: кнопки-переключатели. */
function WidthToggles(props: { readonly disabled: boolean }) {
  const widths = useChecksStore((s) => s.widths);
  const setWidths = useChecksStore((s) => s.setWidths);
  return (
    <div className="chk-view__widths" role="group" aria-label="Искать вылезшую вёрстку на ширине">
      {WIDTHS.map(({ width, label }) => {
        const on = widths.includes(width);
        return (
          <Button key={width} type="button" size="sm" variant={on ? 'secondary' : 'outline'} aria-pressed={on} disabled={props.disabled} onClick={() => setWidths(on ? widths.filter((w) => w !== width) : [...widths, width])}>
            {label}
          </Button>
        );
      })}
    </div>
  );
}

/** Фильтры со счётом; пустые не показываются. */
function Filters(props: { readonly model: ChecksModel; readonly filter: ProblemFilter; readonly onFilter: (f: ProblemFilter) => void }) {
  const { counts, problems } = props.model;
  const items: readonly { readonly id: ProblemFilter; readonly label: string; readonly count: number }[] = [
    { id: 'all', label: 'Все', count: counts.error + counts.warning + counts.notice },
    { id: 'error', label: 'Ошибки', count: counts.error },
    { id: 'warning', label: 'Предупреждения', count: counts.warning },
    { id: 'notice', label: 'Заметки', count: counts.notice },
    { id: 'new', label: 'Новые', count: problems.filter((p) => p.isNew && !p.ignored).length },
    { id: 'ignored', label: 'Скрытые', count: problems.filter((p) => p.ignored).length },
  ];
  return (
    <div className="chk-view__filters" role="group" aria-label="Какие проблемы показать">
      {items
        .filter((i) => i.id === 'all' || i.count > 0 || i.id === props.filter)
        .map((i) => (
          <Button key={i.id} type="button" size="sm" variant={props.filter === i.id ? 'secondary' : 'ghost'} aria-pressed={props.filter === i.id} onClick={() => props.onFilter(i.id)}>
            {i.label} <span className="chk-view__count">{i.count}</span>
          </Button>
        ))}
    </div>
  );
}

/** Верх вида. */
export function ChecksHeader(props: { readonly model: ChecksModel; readonly report: CheckReport | null; readonly filter: ProblemFilter; readonly onFilter: (f: ProblemFilter) => void }) {
  const { report, model } = props;
  const running = useChecksStore((s) => (s.data?.progress ?? null) !== null);
  const error = useChecksStore((s) => s.error);
  const run = useChecksStore((s) => s.run);
  const stop = useChecksStore((s) => s.stop);
  const map = useCheckedMap();
  return (
    <header className="chk-view__head">
      <div className="chk-view__row">
        <h2>Проверка экранов</h2>
        {report === null ? null : <span className="chk-view__when">{reportWhen(report)}</span>}
        {model.fixed > 0 ? <span className="chk-view__when">исправлено с прошлой: {model.fixed}</span> : null}
        <span className="chk-view__space" />
        <WidthToggles disabled={running} />
        {running ? (
          <Button type="button" size="sm" variant="outline" onClick={() => void stop()}>
            <Square strokeWidth={1.75} />
            Остановить
          </Button>
        ) : (
          <Button type="button" size="sm" disabled={map === null} onClick={() => void (map === null ? undefined : run(map, null))} data-testid="checks-run">
            <Play strokeWidth={1.75} />
            Проверить все экраны
          </Button>
        )}
      </div>
      <Progress />
      {error === null ? null : <p className="chk-view__error" role="alert">{error}</p>}
      {report?.notes.map((n) => <p key={n} className="chk-view__error">{n}</p>)}
      {report === null ? null : <Filters model={model} filter={props.filter} onFilter={props.onFilter} />}
    </header>
  );
}
