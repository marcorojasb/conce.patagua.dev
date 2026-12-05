# AGENTS.md

Guía para agentes de IA (y colaboradores humanos nuevos) trabajando en este repo.

## Qué es esto

Visor de transporte público del Gran Concepción (React + Vite + TS + Tailwind + shadcn/ui + react-leaflet), más una segunda app mini-wiki en `/wiki`. Ver `README.md` para el detalle de stack, scripts y despliegue.

## Estructura

```
src/
  App.tsx            cascarón del visor (mapa, controles sobre el mapa, superficie de fichas)
  components/ui/      componentes shadcn/ui (Radix)
  data/                *.generated.ts (no editar a mano, ver scripts/) + datos curados (routes.ts, interurban-corridors.ts, static-service-patterns.ts, operator-timetables.ts, fleets.ts)
  hooks/               hooks de datos en vivo (ej. use-air-quality contra SINCA, use-live-arrivals)
  lib/                 lógica de dominio: planner, routing, geo, horarios, calidad de datos, export GeoJSON
  realtime/            llegadas en vivo (live-arrivals.ts), micros con GPS por línea y micros estimadas según el programa (feeds del mapa)
  types/               tipos compartidos
  wiki/                segunda app, montada en /wiki (wiki-app.tsx + articles/)
api/                   funciones de Vercel: stop-arrivals.ts (llegadas al paradero), route-vehicles.ts (micros con GPS por línea) y card-balance.ts (saldo BusApp, apagado por defecto); _transapp.ts es lo común (con "_" no se publica como función)
scripts/               generación de datasets (sync:*) + validación/smoke (data:validate, smoke, bundle:budget)
```

## Datos: fuentes y reglas

- **Buses**: GTFS oficial de la DTPR (`https://dtpr.gob.cl/wp-content/uploads/2025/12/granconcepcion.zip`, versión "Gran Concepción20250228"). Calendario declarado 2024-01-01..2025-12-31, formalmente vencido pero es la última publicación oficial; el visor lo usa sin filtrar por fecha y lo dice en la UI. 102 recorridos, 188 sentidos, 2.239 paraderos. Incluye los interurbanos 201/201-AU, 401/401Y/411/421 y 302/304. El visor junta la 201-AU con la 201 (101 recorridos, 186 sentidos): ver abajo.
- **Programa, no itinerario**: los horarios del GTFS son un **programa a intervalo fijo** (trip_id `POT-…`, sin `block_id`): en día hábil 182 de 188 sentidos salen a un solo intervalo de la primera a la última salida (la 201 trae 420 para 23 buses). Nunca mostrar su conteo como salidas reales. La detección está en `src/lib/schedule-program.ts` (≥ 12 salidas y ≥ 80 % de intervalos iguales a la moda ±1 min, por sentido y día), en tiempo de ejecución y sin regenerar datos; en esos días la ficha muestra frecuencia y ventana.
- **La 201 y las flotas**: de lunes a viernes la 201 usa la lista de venta del operador (`src/data/operator-timetables.ts`, kupos.cl, 25-11-2026) en vez del programa: en la ficha del recorrido, en las próximas pasadas del paradero (`src/lib/stop-services.ts`), en «Operando ahora» (`serviceSpans` de `src/data/routes.ts`) y en el mapa. Las flotas con cifra oficial de la DTPR están en `src/data/fleets.ts`; solo entran cifras con documento citado.
- **201-AU = 201**: son los buses de la 201 con acceso universal, mismo trazado y paraderos. `sync:gtfs` junta sus viajes con los de la 201 (`MERGED_ROUTE_REFS`, `scripts/lib/gtfs-transform.ts`) y `routeCodeKey` lleva «201-AU» a la 201 (enlaces viejos, buscador, `lineas=`). En vivo la fuente sí los separa (servicio `201AUI`/`201AUR`): el visor consulta los dos nombres para la 201 y marca esas llegadas y micros GPS como «acceso universal» (`isUniversalAccessService`, `src/realtime/live-arrivals.ts`). Es la única señal de accesibilidad que existe: el GTFS trae vacíos `wheelchair_accessible` y `wheelchair_boarding`, y para las demás líneas no hay dato por bus. Nunca marcar como accesible una estimación de Horario.
- **Sync**: `npm run sync:gtfs` (`scripts/sync-gtfs-official.ts`, lee el zip con `node:zlib`, sin sqlite), diario en `.github/workflows/sync-data.yml`. Ya no existen los scripts `sync:gtfs-*`/`sync:stop-*` ni la base sqlite del feed 2019.
- **Códigos**: el código del recorrido junta dos variantes, una por sentido (`10AN` = sentido 0 `10A` + sentido 1 `10N`). La variante sale del letrero oficial. `MapLink route=` acepta el código (`10AN`) o una variante (`10A`).
- **Letreros cruzados**: en 02AD, 02KP y 23BS el feed trae el letrero cruzado entre sentidos; `correctTripHeadsign` (`scripts/lib/gtfs-transform.ts`) lo corrige solo cuando viene cruzado. No "arreglar" a mano en los generados.
- **Biotrén**: itinerarios oficiales de EFE (desde 2026-07-15) transcritos tren por tren en `src/data/static-service-patterns.ts`; estaciones y vía desde OSM.
- **Florida y Yumbel**: sin GTFS, solo pins en `src/data/interurban-corridors.ts`.
- **Pago electrónico (BusApp)**: centros de atención y comercios de recarga desde la API pública del buscador de mibusapp.cl (`npm run sync:busapp`, `scripts/fetch-busapp-points.ts` → `src/data/busapp-points.generated.ts`, diario en el workflow). **Nunca guardar el nombre de los comercios** (muchos son personas naturales): solo dirección, posición y si vende la tarjeta (lo prueba `src/data/busapp-points.test.ts`). Fechas de la marcha blanca en `src/lib/bus-payment.ts` (efectivo hasta el 28-02-2027); la tarjeta BusApp no sirve en el Biotrén.
- **Tarjeta BusApp** (`?panel=tarjeta`, `src/lib/busapp-card.ts`): el número de tarjeta es un dato personal. Vive en memoria; en `localStorage` solo si la persona elige "Recordar en este equipo". **Nunca a la URL, al historial, a logs, a tests con números reales ni a commits.** Recargar y pagar se hace en mibusapp.cl (enlace `recargar/?c=<Base64>`): no armar formularios de pago ni llamar a su API de recarga. `api/card-balance.ts` está **apagada por defecto** (`BUSAPP_BALANCE_LOOKUP=1` la activa; no es una API publicada para terceros, decisión de quien administra el sitio y, según las bases REC0004 §2.3 y §3.2.8 g, con autorización del MTT, dueño de la información del recaudo, además de la del consorcio: `docs/research/buspay-datos-api-2026-12-04.md`) y devuelve solo `balance`: nunca movimientos, tipo de tarjeta ni id de cuenta. Pruebas con `fetch` simulado y un número inventado.
- **Cerca de ti en el mapa**: `src/lib/nearby.ts` (paraderos a 800 m, uno para tarjeta y mapa) y `src/lib/nearby-approach.ts` (micros que vienen: sentido que pasa por el paradero, antes de llegar, a 3 km o menos por el recorrido). Con una ficha abierta manda la ficha. Nada de esto va a la URL.
- **Paraderos seguidos y recientes**: «Seguir un paradero» y los recientes del buscador viven solo en memoria (nunca a la URL, al historial, a `localStorage`, a logs ni a un servidor). Seguir un paradero se apaga solo a los 30 min sin tocarlo y no suma consultas a la fuente en vivo: comparte el tope con la ficha abierta y Cerca de ti. No hay paraderos guardados en el equipo (un paradero guardado puede delatar la casa o el trabajo).
- **Mi ubicación**: `src/lib/my-location.ts`. La posición vive solo en memoria: nunca a la URL, al historial, a `localStorage`, a logs ni a un servidor. Solo sale cuando el usuario la elige como punto A/B del planificador (redondeada a 5 decimales). Las pruebas usan una geolocalización simulada.
- **Llegadas en vivo**: fuente NO oficial de la app Transapp (`phone.dtpr.transapp.cl`), vía `api/stop-arrivals.ts` (caché 25 s por paradero, tope 30 consultas/min). El identificador de cliente sale de `TRANSAPP_PHONE_ID` (Vercel). **Nunca escribir su valor (ni ningún UUID o identificador de la fuente) en el repo, la wiki, tests, commits ni logs.**
- **Micros con GPS por línea**: misma fuente, vía `api/route-vehicles.ts` (`GET /api/route-vehicles?services=24F:R,401I:I`, 1–16 pares `<SERVICIO>:<I|R>` con el nombre de `visorServiceName`). La fuente solo responde por servicio y sentido, no hay consulta de toda la red. Caché 20 s por par, consultas en vuelo compartidas, tope 60 consultas/min por instancia (aparte del de paraderos), último dato del par hasta 2 min si hay tope o falla. Una lista vacía es "sin GPS ahora", nunca se rellena con estimaciones. Contrato completo en README ("Micros con GPS por línea").
- **Qué sale de las intermediarias**: solo los campos que lee el visor (whitelist en cada handler); nunca el identificador del equipo GPS (`machineId`) ni otros campos crudos. Pruebas, smoke y dev server de agentes se corren con `env -u TRANSAPP_PHONE_ID` y con la fuente interceptada o simulada: nunca contra la fuente real.
- **Mapa base**: vectorial, MapLibre GL sobre teselas de OpenFreeMap con estilo propio (`src/lib/basemap-style.ts`), dentro de Leaflet con un puente propio (`src/components/map/basemap-layer.tsx` y `basemap-gl.ts`, chunk aparte; sigue la receta de `L.Canvas` para no desfasarse de las capas al pellizcar: no volver a `@maplibre/maplibre-gl-leaflet`); Esri Gray Canvas solo de respaldo sin WebGL2 y en los fondos de pantalla. La tierra del estilo es `MAP_THEME.land`: si cambia, se vuelven a medir los contrastes de líneas y micros (`map-theme.test.ts`). Smokes y benchmark interceptan `tiles.openfreemap.org` con `scripts/lib/basemap-fixture.ts`.
- **Micros en el mapa**: "Horario" (estimación según el programa, nunca GPS; la UI la rotula como estimación y avisa que en la calle puede haber otra cantidad de micros, casi siempre menos) o "GPS en vivo" (solo posiciones GPS). El mapa dibuja una sola fuente a la vez: nunca se mezclan ni se rellena el modo GPS con estimaciones. En las líneas con flota conocida se ralean las salidas de programa hasta caber en la flota (`capToKnownFleets`, `src/realtime/schedule-index.ts`); nunca se inventan salidas.

## Convenciones observadas en el código existente

- **Sin abstracciones especulativas**: funciones puntuales y tipadas directamente para el caso de uso actual (ver `src/lib/data-quality.ts`, `src/hooks/*`), sin capas de indirección, factories o "configurabilidad" no usada.
- **Comentarios solo cuando el "por qué" no es obvio**: bloques de comentario cortos al inicio de un archivo/hook explicando de dónde viene un dato externo, su cadencia de actualización o una decisión no evidente (ej. cabecera de `src/hooks/use-air-quality.ts` explicando el bbox y la frecuencia de polling; cabecera de `scripts/fetch-wikidata.ts` explicando qué propiedades de Wikidata se usan). No hay comentarios redundantes que repitan lo que el código ya dice.
- **Tipado explícito de datos externos**: al parsear respuestas de APIs externas (SINCA, Wikidata, Overpass) se definen interfaces locales para la forma cruda de la respuesta y se valida con guards (`typeof x === 'number'`, etc.) antes de mapear al tipo de dominio interno — no se confía en `any` ni en el shape remoto.
- **Separación estricta datos generados vs. curados**: todo archivo `*.generated.ts` en `src/data/` se regenera con un script `sync:*` (ver README) y no debe editarse a mano; los archivos sin `.generated` son fuente de verdad manual.
- **Tests colocados junto al código**: `*.test.ts` vive al lado del archivo que prueba (`src/lib/planner.test.ts`, `src/lib/routing.test.ts`, `src/data/route-quality.test.ts`), no en una carpeta `__tests__` separada.
- **Navegación en la URL y el historial**: lo que hay en pantalla se lee y escribe con `src/lib/view-state.ts` (puro) y `src/hooks/use-view-state.ts` (store con un solo `popstate` y un solo Escape). Abrir una ficha o panel es `push`; pestaña, sentido y preferencias (líneas, micros, capas) son `replace`; cerrar es `history.back()`. No guardar en estado de React algo que deba sobrevivir a Atrás o a un enlace compartido, y no llamar `history.*` desde componentes.
- **Estilo visual sobrio**: títulos de sección en oración (`SectionLabel`, sin mayúsculas ni letras espaciadas) y sin íconos de adorno; cifras, horas y precios en la letra normal con `tabular-nums` solo donde se alinean en columnas o cambian en vivo (no en fechas con el mes en letras ni en coordenadas con signo; la mono queda para códigos: recorrido, paradero, coordenadas, número de tarjeta); listas como filas separadas por líneas, no una tarjeta con borde por fila; la opción elegida de un `SegmentedControl` y la pestaña activa van en `--control-selected` sobre el riel gris (blanco en claro, un gris más claro que el riel en oscuro: nunca `dark:bg-accent`, que es igual al riel). Ningún texto bajo 11 px. Fechas para leer como «25 nov 2026» («28 feb» en rótulos cortos), con `whitespace-nowrap`; en frases largas y en datos técnicos sigue valiendo «28-02-2027» hasta que se pase todo a un solo formateador. Sin notas que expliquen la interfaz cuando la leyenda o el rótulo ya lo dicen. Sin efectos de adorno (brillos, ondas, dither): un punto o un micrográfico solo si cada marca es un dato.
- **Nombres de rutas/scripts en inglés técnico, contenido/copy en español**: el código (identificadores, nombres de archivo) está en inglés; la UI, comentarios de dominio y artículos de la wiki están en español (el proyecto es para Concepción, Chile).

## Antes de dar por terminado un cambio

```bash
npm run check
```

(`typecheck` + `test` + `data:validate` + `maplinks:validate` + `build` + `bundle:budget` + `smoke`). Si el cambio toca capas de datos, UI del mapa, la navegación o la wiki, correr además `npm run check:full` (agrega `smoke:services` y `smoke:visual`, con Playwright; un renombre de un nombre accesible o un `data-*` que leen los smokes se cambia en `scripts/lib/ui-contract.ts` en el mismo commit, y una falla nueva de axe se arregla, no se suma a la base). Si toca el dibujo del mapa (capas, micros, marcadores), correr también `npm run build && env -u TRANSAPP_PHONE_ID npm run bench:map -- --assert` (umbrales de rendimiento en `scripts/bench-map.ts`; no está dentro de `check`).

Servidores, pruebas, smokes y benchmarks se corren siempre sin `TRANSAPP_PHONE_ID` (`env -u TRANSAPP_PHONE_ID …`) y con `/api/*` interceptado por fixtures: nunca se consulta la fuente en vivo real.

`maplinks:validate` comprueba que cada `<MapLink>` de artículos apunte a una entidad real y que el índice reverso `MAP_WIKI_LINKS` en `src/wiki/map-links.ts` solo use slugs/códigos existentes.

No editar directamente los `*.generated.ts` en `src/data/` — si un dataset necesita cambiar, corre el `sync:*` correspondiente (ver tabla en README.md) o edita el script que lo genera.

## Wiki: legibilidad y radar X

- Plantilla en capas: `FactStrip` → `ArticleSummary` → `NewsPulse` → secciones → `CollapsibleSection` (ver `src/wiki/articles/_components.tsx` y piloto `biotren.tsx`).
- Actualizar con señales de X: skill `.agents/skills/wiki-x-research/SKILL.md`, queries en `docs/wiki-research-queries.md`, bitácoras en `docs/research/`. **X no es fuente primaria.**

## Notas pendientes / no verificado

- Las llegadas en vivo necesitan `TRANSAPP_PHONE_ID` en las variables de entorno (Vercel, o `.env.local` para `npm run dev`). Sin ella `/api/stop-arrivals` y `/api/route-vehicles` responden 503 y el visor dice que no están activadas. La fuente no es oficial ni documentada: puede cambiar o cortarse sin aviso.
- El calendario del GTFS oficial venció el 2025-12-31 y no hay versión posterior: cambios de la red en 2026 (por ejemplo 11 servicios que la fuente en vivo ya sigue: 02H 02L 20F 20N 30H 30Z 50SY 70FY 70HY 80B 80V; la 02L solo como la variante 02L-Y del GTFS) no están en el visor hasta que la DTPR publique otra.
- La lista del operador de la 201 se leyó en días hábiles (25-11 y 3-12-2026, iguales) y no dice qué salidas hacen los buses con acceso universal: sábado, domingo y festivos siguen con el programa del GTFS (201 y 201-AU juntas). Las páginas por ruta de kupos.cl muestran solo el día en que se generan (y solo lo que sigue a la venta a esa hora: desde Santa Juana pueden faltar las primeras, la empresa dice 05:30); `?date_onward=` no cambia nada y la búsqueda por fecha usa una API con token y anti-bots, que no se usa. Leer las mismas páginas un sábado, un domingo y un festivo (bitácora: `docs/research/kupos-201-2026-12-03.md`).
- `interurban-routes.generated.ts` (trazados OSM de 201/401/411/421) ya no se importa ni se regenera en `sync:osm`: esos servicios vienen del GTFS oficial. Se conserva porque el wiki lo cita; `npm run sync:interurban-routes` sigue disponible a mano.
