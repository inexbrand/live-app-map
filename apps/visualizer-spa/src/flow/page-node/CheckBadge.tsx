/**
 * Значок ноды: сколько ошибок нашла проверка на этом экране; клик — к ним.
 */
import { plural } from '@live-app-map/checks';
import { checksModel } from '../../lib/checks/checks-view-model';
import { useChecksStore } from '../../store/checks-store';
import { useViewStore } from '../../store/view-store';
import { Badge } from '@/components/ui/badge';

/** Ошибки проверки экрана; нет ошибок — ничего. */
export function CheckBadge(props: { readonly nodeId: string }) {
  const errors = useChecksStore((s) => checksModel(s.data).errorsByNode.get(props.nodeId));
  const [first] = errors ?? [];
  if (errors === undefined || first === undefined) {
    return null;
  }
  const open = (e: { stopPropagation: () => void }): void => {
    e.stopPropagation();
    useChecksStore.getState().select(first.signature);
    useViewStore.getState().setView('checks');
  };
  return (
    <Badge variant="outline" className="chk-badge" render={<button type="button" onClick={open} />} title={errors.map((p) => `${p.title}: ${p.message}`).join('\n')} data-lam-check-errors={errors.length}>
      {plural(errors.length, 'ошибка', 'ошибки', 'ошибок')}
    </Badge>
  );
}
