/**
 * Подробности проблемы: что случилось, действия и экраны со снимками.
 */
import { Copy, ExternalLink, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { plural, type CheckProblem, type CheckReport, type ScreenResult } from '@live-app-map/checks';
import { shotUrl } from '../../lib/checks/checks-contract';
import { openableUrl } from '../../lib/checks/checks-view-model';
import { useMapNav } from '../../lib/use-map-nav';
import { useAppStore } from '../../store/app-store';
import { useGatewayStore } from '../../store/gateway-store';
import { SeverityMark } from './ProblemList';
import { Button } from '@/components/ui/button';

/** Сколько экранов показать сразу. */
const SHOWN = 24;

/** Снимок экрана; вид изменился — прошлый и новый рядом. */
function Shots(props: { readonly mapName: string; readonly screen: ScreenResult; readonly compare: boolean }) {
  const { shot, previousShot, target } = props.screen;
  const ratio = { aspectRatio: `${target.width} / ${target.height}` };
  if (shot === null) {
    return <span className="chk-view__noshot" style={ratio}>Снимка нет: экран не открылся</span>;
  }
  const image = (rel: string, alt: string) => <img src={shotUrl(props.mapName, rel)} alt={alt} loading="lazy" style={ratio} />;
  if (!props.compare || previousShot === null) {
    return image(shot, `Снимок: ${target.title}`);
  }
  return (
    <span className="chk-view__pair">
      <span>{image(previousShot, `Было: ${target.title}`)}Было</span>
      <span>{image(shot, `Стало: ${target.title}`)}Стало</span>
    </span>
  );
}

/** Карточка экрана: снимок ведёт на холст, ссылка — на сам экран под той же ролью. */
function ScreenCard(props: { readonly mapName: string; readonly screen: ScreenResult; readonly compare: boolean }) {
  const nav = useMapNav();
  const port = useGatewayStore((s) => s.port);
  const { target } = props.screen;
  const onMap = (): void => {
    // Состояния на холсте могут быть выключены — тогда к самому экрану
    const known = useAppStore.getState().index?.nodesById.has(target.nodeId) === true;
    nav({ kind: 'screen', nodeId: known ? target.nodeId : target.screenId });
  };
  return (
    <li className="chk-view__screen">
      <button type="button" className="chk-view__shot" onClick={onMap} title="Показать на карте">
        <Shots mapName={props.mapName} screen={props.screen} compare={props.compare} />
      </button>
      <div className="chk-view__screen-row">
        <span className="chk-view__screen-title" title={target.title}>{target.title}</span>
        <a href={openableUrl(target.url, port)} target="_blank" rel="noreferrer" aria-label={`Открыть ${target.title} в браузере`} title="Открыть в браузере">
          <ExternalLink size={14} strokeWidth={1.75} />
        </a>
      </div>
      <span className="chk-view__when">{target.path} · {target.profile === 'anon' ? 'без входа' : target.profile}</span>
    </li>
  );
}

/** Подробности проблемы. */
export function ProblemDetail(props: {
  readonly problem: CheckProblem;
  readonly report: CheckReport;
  readonly screens: ReadonlyMap<string, ScreenResult>;
  readonly busy: boolean;
  readonly onCopy: () => void;
  readonly onRecheck: () => void;
  readonly onIgnore: () => void;
}) {
  const { problem, report } = props;
  const [all, setAll] = useState(false);
  const screens = problem.screens.map((k) => props.screens.get(k)).filter((s) => s !== undefined);
  const shown = all ? screens : screens.slice(0, SHOWN);
  return (
    <article className="chk-view__detail" data-testid="check-detail">
      <SeverityMark severity={problem.severity} />
      <h3>{problem.title}</h3>
      <p className="chk-view__message">{problem.message}</p>
      {problem.detail.length === 0 ? null : (
        <ul className="chk-view__facts">
          {problem.detail.map((d) => <li key={d}>{d}</li>)}
        </ul>
      )}
      <div className="chk-view__actions">
        <Button type="button" size="sm" onClick={props.onCopy}>
          <Copy strokeWidth={1.75} />
          Скопировать задачу для ИИ
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={props.busy} onClick={props.onRecheck}>
          <RefreshCw strokeWidth={1.75} />
          Перепроверить {plural(screens.length, 'экран', 'экрана', 'экранов')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={props.onIgnore}>
          {problem.ignored ? <Eye strokeWidth={1.75} /> : <EyeOff strokeWidth={1.75} />}
          {problem.ignored ? 'Вернуть' : 'Скрыть'}
        </Button>
      </div>
      <ul className={problem.rule === 'visual-change' ? 'chk-view__screens chk-view__screens--pairs' : 'chk-view__screens'}>
        {shown.map((s) => <ScreenCard key={s.target.key} mapName={report.mapName} screen={s} compare={problem.rule === 'visual-change'} />)}
      </ul>
      {shown.length < screens.length ? (
        <Button type="button" size="sm" variant="outline" onClick={() => setAll(true)}>
          Показать остальные: {screens.length - shown.length}
        </Button>
      ) : null}
    </article>
  );
}
