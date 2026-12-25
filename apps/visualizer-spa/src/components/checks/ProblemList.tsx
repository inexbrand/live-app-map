/**
 * Список проблем проверки: важность, суть, сколько экранов задето.
 */
import { plural, type CheckProblem, type CheckSeverity } from '@live-app-map/checks';

const WORD: Readonly<Record<CheckSeverity, string>> = { error: 'Ошибка', warning: 'Предупреждение', notice: 'Заметка' };

/** Метка важности: словом и цветом. */
export function SeverityMark(props: { readonly severity: CheckSeverity }) {
  return <span className={`chk-view__severity chk-view__severity--${props.severity}`}>{WORD[props.severity]}</span>;
}

/** Список проблем. */
export function ProblemList(props: { readonly problems: readonly CheckProblem[]; readonly selected: string; readonly onSelect: (signature: string) => void }) {
  return (
    <ul className="chk-view__list" aria-label="Проблемы">
      {props.problems.map((p) => (
        <li key={p.signature}>
          <button type="button" className="chk-view__item" aria-current={p.signature === props.selected} onClick={() => props.onSelect(p.signature)} data-testid="check-problem" data-rule={p.rule}>
            <span className="chk-view__item-title">{p.title}</span>
            <span className="chk-view__item-text">{p.message}</span>
            <span className="chk-view__item-meta">
              <SeverityMark severity={p.severity} />
              <span>{plural(new Set(p.screens).size, 'экран', 'экрана', 'экранов')}</span>
              {p.isNew ? <span>новая</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
