/**
 * Вид «Проверка»: запуск проверки всех экранов, список проблем и подробности
 * выбранной — где видно, снимки, задача для ИИ, перепроверка.
 */
import { useMemo, useState } from 'react';
import { problemPrompt } from '@live-app-map/checks';
import { checksModel, filterProblems, type ProblemFilter } from '../../lib/checks/checks-view-model';
import { useAppStore } from '../../store/app-store';
import { useChecksStore } from '../../store/checks-store';
import { ChecksHeader } from './ChecksHeader';
import { ProblemDetail } from './ProblemDetail';
import { ProblemList } from './ProblemList';
import { useCheckedMap } from './use-checks';

/** Почему список пуст. */
function EmptyText(props: { readonly hasReport: boolean; readonly filter: ProblemFilter }) {
  if (!props.hasReport) {
    return (
      <p className="chk-view__empty">
        Проверка откроет каждый экран карты под каждой ролью и покажет, где ошибки, пустые страницы, упавшие запросы, вылезшая вёрстка и медленная загрузка.
        Приложения проекта должны быть запущены.
      </p>
    );
  }
  return <p className="chk-view__empty">{props.filter === 'all' ? 'Проблем не найдено.' : 'Таких проблем нет.'}</p>;
}

/** Вид «Проверка». */
export function ChecksView() {
  const data = useChecksStore((s) => s.data);
  const selected = useChecksStore((s) => s.selected);
  const select = useChecksStore((s) => s.select);
  const run = useChecksStore((s) => s.run);
  const setIgnored = useChecksStore((s) => s.setIgnored);
  const map = useCheckedMap();
  const [filter, setFilter] = useState<ProblemFilter>('all');
  const model = checksModel(data);
  const shown = useMemo(() => filterProblems(model.problems, filter), [model, filter]);
  const problem = shown.find((p) => p.signature === selected) ?? shown[0];
  const report = data?.report ?? null;

  const copyPrompt = async (): Promise<void> => {
    if (problem !== undefined && report !== null) {
      await navigator.clipboard.writeText(problemPrompt(problem, report));
      useAppStore.getState().setToast('Задача для ИИ скопирована');
    }
  };
  return (
    <section className="chk-view" aria-label="Проверка экранов" data-testid="checks-view">
      <ChecksHeader model={model} report={report} filter={filter} onFilter={setFilter} />
      {problem === undefined || report === null ? (
        <EmptyText hasReport={report !== null} filter={filter} />
      ) : (
        <div className="chk-view__body">
          <ProblemList problems={shown} selected={problem.signature} onSelect={select} />
          <ProblemDetail
            key={problem.signature}
            problem={problem}
            report={report}
            screens={model.screens}
            busy={data?.progress !== null}
            onCopy={() => void copyPrompt()}
            onRecheck={() => void (map === null ? undefined : run(map, problem.screens))}
            onIgnore={() => void setIgnored(problem.signature, !problem.ignored)}
          />
        </div>
      )}
    </section>
  );
}
