# Pendientes

Corte: 5 dic 2026, con `main` en 5772258 (PR #17). Es la lista de lo que falta, con lo necesario para retomarlo sin el contexto de la sesión que lo planificó. Al terminar un ítem, se borra de aquí en el mismo PR.

Antes de dar algo por terminado vale lo de `AGENTS.md`: `npm run check`, más `check:full` si toca el mapa, la navegación o el wiki, y `bench:map -- --assert` si toca el dibujo del mapa. Todo corre sin `TRANSAPP_PHONE_ID` y con `/api/*` interceptado.

## 1. Interfaz: lote 2 (en curso)

Del lote 2 ya están L2-01 (contrato de UI, `smoke:visual` con axe, jsdom) y L2-03 (cascarón en hooks, cortes de ancho, índice de paraderos). El lote 1 está completo.

### Decisiones ya tomadas (4-dic-2026)

Valen para este lote y el siguiente:

| | Decisión |
|---|---|
| D1 | Convenciones de estilo en `AGENTS.md` (hecho). |
| D2 | «Cerca de ti» en el teléfono como hoja inferior propia con dos alturas (L2-05). |
| D3 | La ficha de recorrido se rehace por etapas y se mantienen las secciones plegables de Recorrido (L3-01). |
| D4 | Sin punto verde de «Operando ahora»: solo se marca la excepción «Fuera de horario» (L2-10). |
| D5 | jsdom, testing-library y axe (hecho). |
| D6 | Ayuda en su propio panel (`?panel=ayuda`), bienvenida solo en la primera visita, y el switch «Paraderos GTFS» pasa a «Paraderos» (L3-03). |
| D7 | «Seguir un paradero» se apaga solo a los 30 min sin tocarlo (L2-07). |
| D8 | Solo recientes en memoria; **no** hay paraderos guardados en el equipo (L3-07). |
| D9 | «Avisarme antes de bajar»: una vibración más el aviso en pantalla (L3-06). |
| D10 | Sin la estética de puntos de inspora (dither, adornos): un punto solo si es un dato. |
| D11 | Fichas de proyecto sin campo de hitos: se usan los campos que ya existen (L2-12). |

### Resto de L2-03

- Hook `use-line-selection` (líneas del mapa y sus acciones fuera de `App.tsx`).
- `useVehicleSources` devuelve `addedLines {focus, nearby}`, para que L2-06 explique qué líneas suma el foco o «Cerca de ti».
- `stop-index.ts` también para terminales y POI (etiquetas), no solo paraderos.
- `initNavigationStore()` explícito desde `main.tsx`; `escapeOnlyClosedHint` pasa a `src/lib/`.
- `use-view-state.test.ts` con `history` simulado (jsdom).
- `ui-contract.ts` suma `data-snap`, `data-nearby-*`, `data-fare-*` y `data-busapp-card*` cuando un ítem los toque, y se revisa que no quede ninguna guarda negativa sin un selector positivo que la ancle.

### Orden sugerido

L2-08 → L2-07 → L2-06 → L2-09 → L2-10 → L2-11 → L2-04 → L2-05 → L2-12 → L2-02. L2-05 y L2-12 necesitan L2-04 (`SurfaceSheet` y `use-sheet-drag`).

### L2-08 · Planificador con el sentido correcto y pase de viaje (L)

- `planTrips(a, b, routes)` en `src/lib/planner.ts` reemplaza a `findRoutes`.
  - En cada sentido (`route.directions`; en el Biotrén, `route.stops` hacia adelante o hacia atrás) busca el paradero más cercano a A, a 400 m o menos, y el más cercano a B, a 400 m o menos, que quede **después** en la secuencia.
  - Devuelve `directionId`, `board`, `alight`, `stopsBetween` y los km por el trazado del sentido.
- Los que solo calzan al revés quedan fuera, y el encabezado lo dice: «2 recorridos pasan cerca, pero en el otro sentido».
- Fila del resultado (`ListRow`): insignia del sentido, «hacia Higueras», «sube a 40 m de A · baja a 0 m de B · 12 paradas» y la tarifa.
- Pase desplegable (`aria-expanded`) con filas clave-valor:
  - Sube en, con los minutos a pie;
  - Baja en;
  - Trayecto;
  - Próxima, con la fuente rotulada: «cada ~6 min según el programa», «08:35 · lista del operador» o «08:41 · itinerario EFE, paso aprox.»;
  - Tarifa.
- Acciones: «Llegadas en vivo en …» (push a la ficha) y, si ya está L2-07, «Seguir este paradero».
- Sin minutos de viaje en micro: las duraciones del programa no son fiables (la 201 trae 2 h 46 min contra 1 h 54 min del operador). Sin transbordos: habría que inventar las esperas.
- Aceptación:
  - `planner.test.ts` cubre tres casos: A antes que B solo en el sentido 1 da `directionId` 1 con las paradas correctas; al revés en los dos sentidos queda fuera y se cuenta aparte; en el Biotrén el sentido sigue `route.stops`.
  - N4/N5 actualizados: la fila de la 30Q/E dice sentido y destino, y no «A 0 m · B 0 m».
  - El pase urbano no muestra cifras de salidas ni minutos de viaje. La 201 un martes (reloj simulado) muestra una hora rotulada «lista del operador».
  - «Llegadas en vivo en …» abre la ficha con push, y Atrás vuelve a los mismos resultados.
- Archivos: `src/lib/planner.ts`, `planner.test.ts`, `src/hooks/use-planner-state.ts`, `src/components/planner-panel.tsx`, `src/lib/stop-services.ts`, `scripts/smoke-services-browser.ts`.

### L2-07 · Seguir un paradero: isla «próxima micro» sobre el mapa (M)

- `src/lib/followed-stop.ts`: guarda `{stopId, since}` en memoria de módulo. Nunca a la URL, a `history.state`, a `localStorage` ni a logs.
- Botón «Seguir» / «Siguiendo» (`aria-pressed`) en la ficha de paradero. Solo aparece si el paradero tiene `liveStopCode` y no es `onlyUntrackedLines`, así que la 302 y la 304 no lo muestran.
- Una consulta a la vez: `liveSource` prioriza la ficha de paradero abierta, después el seguido y al final el más cercano de «Cerca de ti». El tope de 30 consultas/min no cambia.
- Isla (`stop-island.tsx`), primera en la columna sobre el mapa:
  - nombre corto del paradero y hasta dos pasadas («62H 1 min · 30Q 4 min»): en verde con GPS, con «~» sin GPS, y «sale 08:42» si la micro está en cabecera;
  - tocarla abre la ficha (push); la × deja de seguir.
- Estados de la isla:
  - cargando: skeleton;
  - sin micros: «Sin micros con GPS ahora», nunca horas del programa;
  - fuente caída: «Llegadas en vivo no disponibles»;
  - con la ficha de otro paradero abierta: «En pausa», sin consultar;
  - con la ficha del mismo paradero abierta: oculta.
- A los 30 min sin tocarla deja de seguir, con un aviso «Seguir otra vez» (D7).
- Una región `role=status` anuncia solo los cambios de la primera línea, o cuando la primera micro está a 3 min o menos.
- Aceptación:
  - `followed-stop.test.ts`: seguir y dejar de seguir; apagado a los 30 min con reloj simulado; un espía de `localStorage` y `sessionStorage` no ve escrituras.
  - Smoke con `/api/stop-arrivals` interceptado: en 37477, «Seguir» y cerrar muestra la isla con «62H 1 min» en verde; tocarla reabre la ficha y Atrás la cierra.
  - Con la ficha de otro paradero abierta, las peticiones llevan solo ese paradero y la isla dice «En pausa».
  - Con un fixture vacío, «Sin micros con GPS ahora» y ninguna hora del programa.
  - Ni `location.href` ni `history.state` contienen el código del paradero seguido.

### L2-06 · Control de micros en el teléfono y detalle GPS como filas (M)

- `micros-control.tsx` se parte en `MicrosModePicker`, `MicrosScope` y `MicrosStatus`.
- En el teléfono:
  - `fit='equal'`, dos líneas por opción («Horario / 127 estimadas», «GPS en vivo / 5 micros») y `min-h-11`;
  - el mismo nombre visible «GPS en vivo» que en escritorio;
  - plegado, dice «5 micros · 1 de 3 líneas».
- Detalle GPS como lista (`ListRow`):
  - estado en texto coloreado, sin pastilla: «3 micros · recién», «sin GPS ahora», «no se pudo consultar»;
  - primero las líneas con micros, y sin el prefijo «Biotrén:»;
  - resumen en dos líneas: «5 micros con GPS» y, en gris, «1 de 3 líneas · 1 con dato viejo».
- Micrográfico `aria-hidden`, un punto por línea consultada: lleno con micros, hueco sin GPS y punteado si falló la consulta.
- Un solo `CompactNotice`; `useStickyState` en vez de las variables `let` de módulo (`detailOpenChoice`, `statusOpenChoice`). En escritorio, «Ocultar» muestra la palabra y conserva el `aria-label` «Ocultar micros».
- Aceptación:
  - a 390 px, los botones de modo miden ≥ 44 px de alto y ≥ 40 % del riel cada uno;
  - cada línea GPS es un `<li>` sin `StatusChip`;
  - `micros-control.tsx` ≤ 300 líneas y sin `let` de módulo;
  - pasan los pasos G del smoke y `micros-meta.test.ts`, con el orden de líneas y los textos plegados.

### L2-09 · Biotrén en «Cerca de ti» y servicio del paradero a esta hora (M)

- `nearby.ts` suma `station`: la estación más cercana a 1.500 m o menos (`BIOTREN_L1_STOPS`, `BIOTREN_L2_STOPS`), con metros y minutos a pie. Los tres paraderos de micro no cambian.
- En la tarjeta (o la hoja de L2-05) aparece la fila «Estación Concepción · 650 m · 9 min a pie», con «L2 → Coronel 08:41 · L1 → Hualqui 08:47» debajo y «aprox.» en las estaciones intermedias. Tocarla abre la ficha (push).
- En una ficha de estación, y en los paraderos de la 201 de lunes a viernes, «Próximas pasadas» lista las tres próximas por sentido cuando la fuente es `static-trips`. Las del programa siguen en una fila con su intervalo.
- En la ficha de paradero va la frase «32 de 48 recorridos con servicio programado a esta hora», calculada con `STOP_SERVICE_WINDOWS` de hoy. Cuenta recorridos, nunca pasadas.
- Aceptación: `nearby.test.ts` (en la Estación Concepción, `station` es Concepción; a 2 km de toda estación, `null`), `stop-services.test.ts` (las horas coinciden con el patrón EFE del día) y un smoke L* cerca de la Estación Concepción un día hábil a las 08:30.

### L2-10 · Barra lateral y búsqueda unificada (L)

- `src/lib/search.ts`, puro y probado, con `searchRoutes`, `searchStops` (primero la palabra que empieza igual) y `searchArticles`. Lo usan la paleta y la barra.
- La barra muestra «Recorridos» y «Paraderos» (hasta 5, y «+N paraderos» abre la paleta con la consulta). Elegir un paradero abre su ficha (push). Con la barra abierta en escritorio, la cabecera deja solo el ícono de búsqueda y la bienvenida pierde su buscador.
- «En el mapa» se pliega a una fila de insignias con el conteo al lado y «Editar» (`aria-expanded`), que despliega las filas, «Quitar todo» y «Restaurar vista inicial».
- Cada fila del catálogo tiene un interruptor «+» / «✓» con `aria-pressed` y el nombre «Agregar 30Q/E al mapa» / «Quitar 30Q/E del mapa». El ojo tachado queda solo en el control de micros.
- D4: sin punto verde. Solo «Fuera de horario» en texto de 11 px, con `data-operating` en la fila; S4 lo lee por `ui-contract.ts`.
- Partición en `src/components/sidebar/`: `index`, `search-results`, `on-map-section`, `catalog-section` y `footer`.
- Barra móvil modal:
  - `role=dialog` con `aria-modal`, foco al buscador, `main` y `header` con `inert`;
  - el foco vuelve a «Mostrar u ocultar barra lateral»;
  - `transition-[width]` con `motion-reduce`, e `invalidateSize` del mapa en `transitionend`.
- Aceptación:
  - «correos» encuentra el paradero Correos de Chile; «Nonguen» en la barra muestra al menos un paradero;
  - a 1440×900, «Micros urbanas» aparece antes de y=500;
  - las filas no tienen `Eye`/`EyeOff`;
  - en el teléfono, Tab no llega al mapa con la barra abierta;
  - `sidebar/index.tsx` ≤ 250 líneas;
  - pasan S1, S4, N7, N9 y `bench:map --assert`.

### L2-11 · Micros y puntos legibles en el mapa (M)

- `placeTabs(candidates, reserved)`, pura, en `vehicle-draw.ts`. La prioridad es la seleccionada, luego las que vienen al paradero, luego GPS y al final el resto. Acepta una lengüeta solo si no choca con otra ni con un rect reservado, como los pines «N min» de `map-markers.tsx`. El círculo de la micro se pinta siempre.
- A zoom ≤ 11, las micros del foco son puntos de 9 px con contorno del color de la línea; desde zoom 12 vuelven las insignias.
- Recarga BusApp con forma propia: cuadrado con borde neutro, no el verde de las líneas.
  - «Vende y recarga» frente a «solo recarga» se distingue por el relleno, no solo por el radio.
  - El radio crece con el zoom hasta 24 px de objetivo táctil a nivel de calle.
- El canvas expone `data-tabs` y `data-tabs-hidden`.
- Aceptación: `vehicle-draw.test.ts` (con superposición, solo el de mayor prioridad tiene lengüeta; un rect reservado bloquea), ninguna pareja de lengüetas se cruza en la escena de «Cerca de ti», la muestra de recarga en la leyenda calza con la del mapa, y `bench:map --assert` pasa en f20 y all.

### L2-04 · Marco de superficie `SurfaceSheet` (L)

- `floating-info-panel.tsx` pasa a `SurfaceSheet`. Conserva `data-surface`, `data-snap`, «Expandir panel» / «Reducir panel» y las alturas peek, half y full.
- Slots:
  - `header`: se desplaza con el contenido;
  - `summary`: una línea de 13 px, visible también con la hoja asomada;
  - `sticky`: pestañas y sentido, hasta 44 px en el teléfono;
  - `children`.
- Cuando el h2 sale de la vista (IntersectionObserver con histéresis), aparece una barra compacta de 48 px con la insignia, el título truncado y la ×. Lleva `data-scrolled` y `border-b`. La transición es solo de opacidad y solo con `motion-safe`.
- La × y los íconos de `headerTools` ya flotan arriba a la derecha (PR #17). Wiki y Reportar van como íconos junto a la ×, a pedido del 5-dic: no volver al «⋯».
- En las herramientas, la descripción usa `line-clamp-1` a media altura y se quita el rótulo «Herramienta».
- El arrastre pasa a `src/hooks/use-sheet-drag.ts`, que también usa L2-05.
- `routeSummaryLine(data, now)` es pura y da «Programa: cada 5 min · 05:48–21:48», «Próxima 08:35 · lista del operador», «Próximo tren 08:12 · itinerario EFE» o «Sin servicio ahora · vuelve 05:48». En el paradero, la primera llegada en vivo (rotulada como fuente no oficial) o la próxima pasada; en el proyecto, `statusLabel`.
- Aceptación:
  - a 390×664 y media altura, el summary de la 30QE empieza con «Programa:» y el de la 201 con «Próxima»;
  - a altura completa y con el contenido desplazado, la zona fija mide ≤ 96 px;
  - con `reducedMotion` no hay transición;
  - pasan N1–N14, S11, S13–S16 y `bench:map --assert`.

### L2-05 · «Cerca de ti» en el teléfono como hoja inferior (M, D2)

- Bajo `sm`, `NearbyCard` se dibuja como `NearbySheet`: hoja propia sin `data-surface`, con `data-nearby-card` y `data-placement="bottom"`.
- Dos alturas con `useSheetDrag`:
  - mínima, de 128 a 140 px: el paradero más cercano («100 m · 2 min a pie»), sus próximas 3 pasadas en vivo y «Salir desde aquí»;
  - expandida: los 3 paraderos, la recarga más cercana y la precisión en metros.
- La manija es un botón con `aria-expanded`.
- En el mapa:
  - `map-cover.ts` descuenta la hoja;
  - el punto azul y los pines «N min» quedan en la franja visible;
  - la leyenda y los controles de abajo suben con `--map-inset-bottom` (ResizeObserver).
- Con una ficha abierta se oculta. Desde `sm` sigue siendo la tarjeta de la columna. La altura vive en estado de React: nada a la URL ni a `localStorage`.
- Aceptación:
  - en altura mínima, la hoja mide ≤ 140 px y su top queda bajo el 60 % de la pantalla;
  - el punto azul y el pin más cercano quedan fuera de la hoja y del control de micros;
  - a 1440×900 la tarjeta no se mueve (±2 px);
  - la latitud simulada no aparece en `localStorage`, `location` ni `history.state`;
  - pasan L1, L2 y `bench:map --assert`.

### L2-12 · Fichas de lugar (L, D11)

- Piezas comunes en `src/components/place/`:
  - `PlanActions`: «Ir hasta aquí» como acción principal y «Salir desde aquí»;
  - `NearbyStopsSection`: paraderos y estaciones cercanos, con la distancia a pie y sus insignias.
- Orden fijo de acciones en todas las fichas: mapa, planificador, wiki y enlaces externos.
- Terminal: paraderos y estaciones a 200 m o menos; sin filas «Sin dato»; el OSM ID va al pie.
- Centro de atracción: 2 o 3 paraderos cercanos con sus líneas, «Ver los 81 recorridos» como botón con `aria-expanded`, coordenadas al pie y «distancia en línea recta al recorrido» en llano.
- Proyecto:
  - chip de estado y 6 puntos de etapa (`FutureProjectStage`), con el texto accesible «Etapa 3 de 6: licitación»;
  - «Trazado referencial: todavía no existe»;
  - filas clave-valor con los campos que ya existen (D11);
  - fuentes en un `<details>`;
  - con la ficha abierta, su trazado en un pane superior no interactivo.
- En la ficha de recorrido va una fila «Proyecto en esta vía»:
  - primero se filtra por bounds;
  - solo si se cruzan, se carga el chunk de geometría y se exige que ≥ 30 % del trazado del proyecto quede a 150 m o menos;
  - siempre dice «Todavía no existe».
- Aceptación: `future-projects.test.ts` (la 302 y la 304 calzan con `corredor-ruta-160`, la L2 con `biotren-extension-coronel-lota` y la 10AN con ninguno; abrir la 30QE no baja el chunk de geometría), F1 y `bench:map --assert`.

### L2-02 · Escala tipográfica y un solo formato de fecha (L)

- Paso 1, sin diferencia visual:
  - `fontSize` con nombre (caption 11, meta 12, ui 13);
  - codemod de `text-[11px]`, `text-[12px]` y `text-[13px]`;
  - `smoke:visual --compare` ≤ 0,1 % y `rg "text-\[(11|12|13)px\]" src` vacío.
- Paso 2: las secciones hermanas de una ficha se separan con `[&>section+section]:border-t pt-4`.
- Paso 3:
  - `formatDateEs` en `src/lib/format.ts` («2026-11-25» → «25 nov 2026», «2025-04» → «abr 2025», con `whitespace-nowrap`);
  - se usa en la cabecera y la FactStrip del wiki, Novedades, Fuentes de datos y la ficha de proyecto;
  - se quita `tabular-nums` de las fechas con mes en letras y de las coordenadas con signo.

## 2. Interfaz: lote 3

### L3-01 · Ficha de recorrido: arquitectura nueva (L, D3; necesita L2-04)

- Cabecera sin repeticiones: la 201 deja de decir «Santa Juana» tres veces.
- La pertenencia al mapa va en el botón («Agregar al mapa», o «En tu mapa ✓ · Quitar») y se borra el chip «No está en tu mapa».
- Wiki y Reportar quedan como íconos junto a la × (ya hecho en el PR #17).
- Pestañas y sentido en el slot sticky, en una fila.
- Tile «Ahora» con la tira de servicio de hoy: en micros, presencia por hora desde `serviceSpans`; en la 201 de lunes a viernes y en el Biotrén, el conteo real por hora rotulado «salidas publicadas».
- Recorrido mantiene las secciones plegables. Carga y error con `LoadingState` y `ErrorRetry`.
- Aceptación:
  - en la L1, un día hábil, la hora 14 queda vacía;
  - ninguna ficha urbana pone «pasadas» ni «salidas» junto a una cifra del programa;
  - en la 201 un martes, la tira suma lo mismo que `OPERATOR_TIMETABLES`.

### L3-02 · Micros con GPS de este sentido sobre la línea de paraderos (M; necesita L3-01 y L2-06)

- En Recorrido, con un sentido elegido y «GPS en vivo», va un marcador por micro entre los dos paraderos donde va. La variante de dato viejo se aplica si viene `stale`.
- Cada fila dice «GPS · hace 40 s · patente …», y el encabezado «2 micros con GPS en este sentido» o «Sin micros con GPS ahora en este sentido».
- La proyección se exporta desde `nearby-approach.ts`. Una micro a más de 150 m del trazado va aparte.
- En Horario no se listan posiciones: hay una fila «Ver dónde van con GPS en vivo» (replace). En el Biotrén y en la 302/304: «Esta línea no tiene GPS en la fuente».

### L3-03 · Riel, Capas, leyenda y ayuda; acciones en ⌘K (L, D6)

- `src/lib/tools.ts`: un registro único de herramientas (`{id, label, description, group}`).
- Riel: Capas, Planificador y Tarjeta a la vista. «Más herramientas» trae los grupos «Para viajar» y «Datos». GitHub sale de la cabecera móvil.
- Capas en «Transporte» y «Ciudad»; el switch «Paraderos GTFS» pasa a «Paraderos» (D6).
- Al encender una capa con elementos fuera de la vista, un aviso «2 tramos fuera de la vista · Ver» encuadra con `coveredBySurface`.
- «?» abre `?panel=ayuda` (push): marcadores, Horario frente a GPS, atajos y enlaces. La bienvenida queda solo para la primera visita, con «Ver qué pasa cerca de mí» y «Elegir líneas».
- ⌘K gana el grupo «Acciones» (Cerca de mí, Planificar, Tarjeta, GPS/Horario, Capas, Fuentes, Tema): push para paneles y replace para preferencias.

### L3-04 · Wiki: navegación real y anclas (L; necesita L2-02)

- `WikiLink` pasa a ser un `<a href>` que navega con `pushState` solo con el clic primario. Un codemod reemplaza los `href="/wiki/…"`. Al navegar se resetea el scroll y el foco va al h1.
- Navegación y anclas:
  - migas;
  - «Más en …» con anterior y siguiente;
  - ids en cada sección;
  - «En esta página» fijo desde 1280 px.
- Preámbulo corto:
  - un solo sello de verificación;
  - FactStrip como `dl` sin bordes;
  - NewsPulse como línea de tiempo;
  - fuentes sin caja.
- Lo técnico va a «Para quien mantiene el visor».
- Portada del índice organizada por tareas.
- Cruces con la Tarjeta BusApp:
  - `MapLink panel="tarjeta"` desde el artículo de BusPay;
  - el conteo de comercios sale de `busapp-points.generated.ts`.
- `TraceFigure` más baja, con las líneas existentes en gris de contexto.

### L3-05 · Herramientas largas (L)

- Fondo de pantalla:
  - `wallpaper-render.ts` puro y probado;
  - estado idle, loading, ready y error, con los timers limpios;
  - la vista previa se regenera sola (debounce de 600 ms).
- Fuentes de datos: cada fuente con un chip de confianza (Oficial, No oficial, Estimación, Comunitaria OSM), su fecha y su licencia. El calce de paraderos se calcula, no se escribe a mano.
- Calidad de datos: conteos dentro del filtro.
- Exportar: un solo `SegmentedControl` «En el mapa (N) · Todos · Ninguno».
- Operadores: filas desplegables con «Agregar N».
- Tarjeta BusApp:
  - «Olvidar» actúa en el acto y ofrece «Deshacer» por 10 s, con lo pendiente en una variable de módulo, nunca en storage;
  - «Actualizar» junto al monto;
  - «Cargas» pasa a «Recarga».

### L3-06 · Avisarme antes de bajar (M, D9; necesita L2-07, L2-08 y L3-02)

- `src/lib/ride-alert.ts`, en memoria, guarda `{routeId, directionId, stopId}`. Proyecta cada posición sobre el trazado del sentido.
- La isla de L2-07 pasa a modo «a bordo»:
  - «Bajas en Plaza Perú · faltan 4 paradas · 1,2 km»;
  - con una parada o 300 m por delante, «Bájate en la próxima», con **una** vibración y un solo `role=alert`;
  - «Llegaste» durante 10 s, y se apaga.
- A más de 150 m del trazado o con precisión peor que 100 m: «No te ubicamos sobre el recorrido». Se apaga a las 2 h.
- La posición y el paradero de bajada nunca salen de la memoria.

### L3-07 · Recientes en ⌘K (M, D8)

- `src/lib/saved-places.ts` guarda en memoria de módulo los últimos 6 paraderos y recorridos abiertos. Con la búsqueda vacía, ⌘K muestra «Recientes». Se pierden al recargar.
- **Sin paraderos guardados en el equipo (D8):** no se escribe nada en `localStorage`.

## 3. Datos

- **GTFS vencido.** El calendario terminó el 31-12-2025 y la DTPR no ha publicado otro. Los 11 servicios nuevos que la fuente en vivo ya sigue (02H 02L 20F 20N 30H 30Z 50SY 70FY 70HY 80B 80V) no están en el visor. Cuando salga un zip nuevo: actualizar la URL y la versión en `scripts/sync-gtfs-official.ts`, correr `npm run sync:gtfs` y revisar `MERGED_ROUTE_REFS` y los letreros cruzados.
- **La 201 sábado, domingo y festivos.** Leer las dos páginas por ruta de kupos.cl esos días, temprano y antes de la primera salida, y agregarlas a `src/data/operator-timetables.ts` con sus `days`. Confirmar también si hay salidas desde Santa Juana antes de las 06:30 en día hábil (leer antes de las 05:30). Bitácora: `docs/research/kupos-201-2026-12-03.md`.
- **Buses con acceso universal.** Solo la 201 los separa en la fuente en vivo. Para las demás líneas hace falta la lista por patente, que se pide en la solicitud a la DTPR (sección 4).
- `interurban-routes.generated.ts` ya no se usa en el visor. Se conserva porque el wiki lo cita.

## 4. Investigación y gestiones

- **Solicitud de feed oficial** (`docs/research/solicitud-feed-oficial-2026-12-04.md`). Hay dos borradores listos:
  - A, un correo a la DTPR con copia a la SEREMITT Biobío;
  - B, una solicitud por Ley 20.285 a la Subsecretaría de Transportes.

  Falta:
  - completar los marcadores ([NOMBRE], [CORREO], [URL DEL VISOR], [URL DEL REPOSITORIO], [LICENCIA DEL REPOSITORIO]);
  - confirmar la casilla de la SEREMITT Biobío;
  - enviarlas (lo hace la persona responsable);
  - anotar las fechas: el plazo legal de B es de 20 días hábiles, prorrogables por 10, y si no hay respuesta, amparo ante el CPLT dentro de 15 días hábiles.
- **Saldo de la Tarjeta BusApp.** `api/card-balance.ts` sigue apagada. Para encenderla (`BUSAPP_BALANCE_LOOKUP=1`) hace falta autorización escrita del MTT (tt@mtt.gob.cl) y del consorcio (`docs/research/buspay-datos-api-2026-12-04.md`). Además:
  - en `docs/research/busapp-tarjeta-2026-12-03.md`, cambiar el pendiente «Pedir a Busmatick / Consorcio Buspay Concepción permiso escrito» por «Pedir autorización al MTT (tt@mtt.gob.cl) y al consorcio»;
  - confirmar el monto mínimo de recarga: la API dice $580 y las preguntas frecuentes $4.000;
  - preguntar si habrá enlace directo a la app con el número y tarifas en GTFS fares.
- **Corredores MOP** (`docs/research/corredores-transporte-publico-mop-biobio-2026-12-04.md`):
  - resoluciones de cierre de la DGC, oficio a los licitantes y devolución de las boletas;
  - texto del Oficio Ord. N° 1673 de Hacienda;
  - códigos BIP, fechas y montos de las dos RS de 2026;
  - bases del diseño de la Ruta 160 (detrás de un captcha): tramo, alcance ambiental, paraderos y desniveles;
  - licitación del diseño de la Ruta 150 + Tramo II, y si mantiene el soterramiento frente al Mall El Trébol;
  - posible reclamo de Azvi o Cointer;
  - ingreso de los corredores al SEIA;
  - glosa final del Presupuesto 2027.
- **Estudio de la Ruta 160** (Mercado Público 5048-74-O126): el presupuesto oficial se publica en la apertura económica del **10-feb-2027**. Agregarlo al artículo y a la bitácora después de esa fecha, **no antes**. Adjudicación estimada: 11-ago-2027.
- **Otros proyectos** para la capa «Tramos futuros» y el wiki: seguir con el radar de `docs/wiki-research-queries.md` (skill `wiki-x-research`; X no es fuente primaria).

## 5. Operación

- **Revisión automática de Claude en los PR.** Se omite porque la organización no tiene saldo de uso extra. Quien administra puede cargarlo en claude.ai/admin-settings/usage; después, comentar `@claude review` en el PR.
- **Llegadas en vivo y micros GPS.** Dependen de `TRANSAPP_PHONE_ID` en Vercel y de una fuente no oficial que puede cambiar o cortarse sin aviso. Si deja de responder, el visor lo dice, pero hay que revisar el contrato en `api/_transapp.ts`.
