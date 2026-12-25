/**
 * Связь проверки с открытой картой.
 */
import { useEffect, useMemo } from 'react';
import { PROJECT_MAP_PATH } from '../../lib/project/project-paths';
import { useAppStore } from '../../store/app-store';
import { useChecksStore, type CheckedMap } from '../../store/checks-store';
import { useMapSourceStore } from '../../store/map-source-store';

/** Имя карты: из неё самой, иначе по источнику — записи каталога или файлу; null — карты нет или она без имени. */
function useMapName(): string | null {
  const name = useAppStore((s) => s.document?.project.name);
  const hasMap = useAppStore((s) => s.document !== null);
  const source = useMapSourceStore((s) => s.source);
  if (!hasMap) {
    return null;
  }
  return name ?? (source === null ? null : source.kind === 'catalog' ? source.id : source.name);
}

/** Открытая карта для проверки: карту проекта сервер читает с диска, прочие получает целиком. */
export function useCheckedMap(): CheckedMap | null {
  const document = useAppStore((s) => s.document);
  const name = useMapName();
  const source = useMapSourceStore((s) => s.source);
  const fromProject = source?.kind === 'catalog' && source.path === PROJECT_MAP_PATH;
  return useMemo(() => (document === null || name === null ? null : { name, document: fromProject ? null : document }), [document, name, fromProject]);
}

/** Хук корня: отчёт последней проверки открытой карты — для значков на экранах и вида «Проверка». */
export function useChecks(): void {
  const mapName = useMapName();
  const load = useChecksStore((s) => s.load);
  useEffect(() => {
    if (mapName !== null) {
      void load(mapName);
    }
  }, [mapName, load]);
}
