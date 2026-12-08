// Desvíos de ejemplo para pruebas y smokes (/api/detours): los que vio el
// detector del recolector el 8-12-2026 a media mañana (feriado de la
// Inmaculada Concepción), con líneas y paraderos reales del GTFS. Sin imports
// del visor: lo leen también los scripts de Playwright.

export interface GpsDetoursFixture {
  network: string;
  generatedAt: string;
  detours: { route: string; directionId: 0 | 1; stops: string[]; micros: number; since: string; lastJump: string }[];
}

const MIN = 60_000;

export function gpsDetoursFixture(nowMs: number): GpsDetoursFixture {
  const at = (minutesAgo: number) => new Date(nowMs - minutesAgo * MIN).toISOString();
  return {
    network: '3e1a4837d13c',
    generatedAt: at(12),
    detours: [
      // Bajando por Lientur hacia el centro: van por Freire y Paicaví.
      { route: '14ZU', directionId: 1, stops: ['39600', '37496', '45064'], micros: 4, since: at(170), lastJump: at(35) },
      { route: '24MF', directionId: 1, stops: ['39600', '37496', '45064'], micros: 5, since: at(165), lastJump: at(60) },
      // Penco, Las Magnolias.
      { route: '30MB', directionId: 1, stops: ['45092', '45091'], micros: 4, since: at(165), lastJump: at(30) },
      { route: '50YP', directionId: 0, stops: ['45092'], micros: 6, since: at(170), lastJump: at(30) },
      // Hualpencillo, Bulgaria.
      { route: '71ZI', directionId: 0, stops: ['39658', '39659', '39660'], micros: 5, since: at(105), lastJump: at(32) },
      { route: '30QE', directionId: 1, stops: ['39660', '39659', '37581'], micros: 4, since: at(155), lastJump: at(89) },
    ],
  };
}
