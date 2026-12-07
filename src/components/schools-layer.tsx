// Capa «Educación»: colegios del directorio oficial del Mineduc (con
// dependencia, matrícula y niveles) y jardines, institutos y universidades de
// OSM. Puntos en el único canvas del mapa con el globo compartido; los dos
// datos bajan al prenderla.

import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { School, SchoolKind } from '@/data/schools.generated';
import type { OfficialSchool, SchoolDependency, SchoolLevel } from '@/data/school-directory.generated';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { bindMapTooltip } from '@/components/map/map-tooltip';
import { SCHOOL_COLOR } from '@/lib/map-theme';

export const SCHOOL_KIND_LABEL: Record<SchoolKind, string> = {
  kindergarten: 'Jardín infantil',
  school: 'Colegio o liceo',
  college: 'Instituto o CFT',
  university: 'Universidad',
};

const DEPENDENCY_LABEL: Record<SchoolDependency, string> = {
  municipal: 'Municipal',
  slep: 'Pública',
  subsidized: 'Particular subvencionado',
  private: 'Particular pagado',
  delegated: 'Administración delegada',
};

const LEVEL_LABEL: Record<SchoolLevel, string> = {
  parvularia: 'parvularia',
  basica: 'básica',
  media: 'media',
  tecnica: 'técnico-profesional',
  especial: 'especial',
  adultos: 'adultos',
};

/** «parvularia, básica y media». */
function joinLevels(levels: readonly SchoolLevel[]): string {
  const words = levels.map((l) => LEVEL_LABEL[l]);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}` : (words[0] ?? '');
}

/** Segunda línea del globo de un colegio: dependencia, matrícula, niveles y comuna. */
export function officialSchoolDetail(s: OfficialSchool): string {
  const dependency = s.dependency === 'slep' && s.slep ? `Pública, SLEP ${s.slep}` : DEPENDENCY_LABEL[s.dependency];
  const students = `${s.enrollment.toLocaleString('es-CL')} ${s.enrollment === 1 ? 'estudiante' : 'estudiantes'}`;
  const levels = joinLevels(s.levels);
  return [dependency, students, levels && levels[0].toUpperCase() + levels.slice(1), s.commune].filter(Boolean).join(' · ');
}

function osmDetail(s: School): string {
  return `${SCHOOL_KIND_LABEL[s.kind]}${s.operator ? ` · ${s.operator}` : ''}${
    s.religion && s.religion !== 'none' ? ` · ${s.religion}` : ''
  }`;
}

interface EducationPoint {
  kind: SchoolKind;
  name: string;
  detail: string;
  lat: number;
  lng: number;
}

let dataCache: readonly EducationPoint[] | null = null;
let dataPromise: Promise<readonly EducationPoint[]> | null = null;
function loadEducation(): Promise<readonly EducationPoint[]> {
  if (dataCache) return Promise.resolve(dataCache);
  dataPromise ??= Promise.all([import('@/data/schools.generated'), import('@/data/school-directory.generated')]).then(
    ([osm, mineduc]) => {
      dataCache = [
        ...mineduc.OFFICIAL_SCHOOLS.map((s) => ({ kind: 'school' as const, name: s.name, detail: officialSchoolDetail(s), lat: s.lat, lng: s.lng })),
        // Las universidades al final: quedan encima de los colegios vecinos.
        ...osm.SCHOOLS.filter((s) => s.kind !== 'school')
          .sort((a, b) => (a.kind === 'university' ? 1 : 0) - (b.kind === 'university' ? 1 : 0))
          .map((s) => ({ kind: s.kind, name: s.name, detail: osmDetail(s), lat: s.lat, lng: s.lng })),
      ];
      return dataCache;
    },
  );
  return dataPromise;
}

/** Punto de un establecimiento (lo usan el mapa y la leyenda). Colores: SCHOOL_COLOR de map-theme.ts. */
export function schoolMarkerStyle(kind: SchoolKind): { radius: number; color: string; weight: number; fillColor: string; fillOpacity: number } {
  return {
    radius: kind === 'university' ? 6 : kind === 'school' ? 4.5 : 3.5,
    color: '#ffffff',
    weight: 1.2,
    fillColor: SCHOOL_COLOR[kind],
    fillOpacity: 0.92,
  };
}

interface Props {
  enabled: boolean;
  retryKey: number;
  loadStatus: LayerStatusControls;
}

export function SchoolsLayer({
  enabled,
  retryKey,
  loadStatus,
}: Props) {
  const map = useMap();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const group = L.featureGroup();

    const draw = (items: readonly EducationPoint[]) => {
      if (cancelled) return;
      for (const s of items) {
        const marker = L.circleMarker([s.lat, s.lng], schoolMarkerStyle(s.kind));
        bindMapTooltip(marker, map, () => ({ primary: s.name, secondary: s.detail, at: [s.lat, s.lng] }));
        group.addLayer(marker);
      }
      group.addTo(map);
      loadStatus.succeed();
    };

    if (dataCache) {
      draw(dataCache);
    } else {
      loadStatus.start();
      void loadEducation()
        .then(draw)
        .catch((err) => {
          dataPromise = null;
          if (!cancelled) {
            loadStatus.fail(err, 'No se pudo cargar educación');
          }
        });
    }

    return () => {
      cancelled = true;
      group.eachLayer((layer) => {
        layer.off();
      });
      group.remove();
    };
  }, [enabled, map, loadStatus, retryKey]);

  return null;
}
