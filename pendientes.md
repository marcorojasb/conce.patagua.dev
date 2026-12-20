# Pendientes

Corte: 20 dic 2026, con `main` en 9d49538 (PR #19). Es la lista de lo que falta, con lo necesario para retomarlo sin el contexto de la sesión que lo planificó. Al terminar un ítem, se borra de aquí en el mismo PR.

La lista se escribió el 5 dic y se revisó contra `main` el 20 dic. Ya no están porque se hicieron: L2-07 (seguir un paradero), L2-08 (planificador por sentido, después rehecho con transbordos y minutos del GPS), L3-01 en lo principal (botón «Agregar al mapa» / «Quitar del mapa», tira del día en `service-day-strip.tsx`), L3-02 (micros sobre la lista de paraderos, `vehiclesOnStops`), L3-06 (aviso antes de bajar, hoy dentro de «Ir»), L3-07 (recientes en ⌘K) y las listas de la 201 para sábado, domingo y festivos. Tampoco el selector Horario / GPS en vivo de L2-06: el visor ya solo usa el GPS. De los ítems que siguen se anota lo que ya está hecho; lo que no se pudo comprobar en el código dice «sin revisar».

Antes de dar algo por terminado vale lo de `AGENTS.md`: `npm run check`, más `check:full` si toca el mapa, la navegación o el wiki, y `bench:map -- --assert` si toca el dibujo del mapa. Todo corre sin `TRANSAPP_PHONE_ID` y con `/api/*` interceptado.

## 1. Interfaz: lote 2

### Decisiones que siguen abiertas (4-dic-2026)

| | Decisión |
|---|---|
| D2 | «Cerca de ti» en el teléfono como hoja inferior propia con dos alturas (L2-05). |
| D4 | Sin punto verde de «Operando ahora»: solo se marca la excepción «Fuera de horario» (L2-10). La barra rediseñada (PR #107) todavía pone el punto en los dos estados. |
| D6 | Ayuda en su propio panel (`?panel=ayuda`), bienvenida solo en la primera visita (L3-03). El switch «Paraderos GTFS» ya no existe. |
| D10 | Sin la estética de puntos de inspora (dither, adornos): un punto solo si es un dato. |
| D11 | Fichas de proyecto sin campo de hitos: se usan los campos que ya existen (L2-12). |

D1, D3, D5, D7, D8 y D9 ya están aplicadas.

### Resto de L2-03

- Hook `use-line-selection` (líneas del mapa y sus acciones fuera de `App.tsx`).
- `useVehicleSources` devuelve `addedLines {focus, nearby}`, para que L2-06 explique qué líneas suma el foco o «Cerca de ti».
- `stop-index.ts` también para terminales y POI (etiquetas), no solo paraderos.
- `initNavigationStore()` explícito desde `main.tsx`; `escapeOnlyClosedHint` pasa a `src/lib/`.
- `use-view-state.test.ts` con `history` simulado (jsdom).
- `ui-contract.ts` suma `data-snap`, `data-nearby-*`, `data-fare-*` y `data-busapp-card*` cuando un ítem los toque, y se revisa que no quede ninguna guarda negativa sin un selector positivo que la ancle.

### Orden sugerido

L2-06 → L2-09 → L2-10 → L2-11 → L2-04 → L2-05 → L2-12 → L2-02. L2-05 necesita `use-sheet-drag` de L2-04.

### L2-06 · Detalle GPS como filas (M)

El selector Horario / GPS en vivo ya no existe (PR #188 a #192): queda el detalle de las líneas consultadas. `micros-control.tsx` tiene 343 líneas y todavía las variables `let` de módulo.

- Detalle GPS como lista (`ListRow`):
  - estado en texto coloreado, sin pastilla: «3 micros · recién», «sin GPS ahora», «no se pudo consultar»;
  - primero las líneas con micros, y sin el prefijo «Biotrén:»;
  - resumen en dos líneas: «5 micros con GPS» y, en gris, «1 de 3 líneas · 1 con dato viejo».
- Micrográfico `aria-hidden`, un punto por línea consultada: lleno con micros, hueco sin GPS y punteado si falló la consulta.
- Un solo `CompactNotice`; `useStickyState` en vez de las variables `let` de módulo (`detailOpenChoice`, `statusOpenChoice`). En escritorio, «Ocultar» muestra la palabra y conserva el `aria-label` «Ocultar micros».
- Aceptación:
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

Hecho en el PR #107: casillas por fila sin el ojo tachado y «En el mapa» como fila de insignias. La paleta ⌘K ya busca paraderos (`src/lib/stop-search.ts`). Queda:

- Paraderos también en la búsqueda de la barra (hasta 5, y «+N paraderos» abre la paleta con la consulta). Elegir un paradero abre su ficha (push).
- D4: sin punto verde. Solo «Fuera de horario», con `data-operating` en la fila; S4 lo lee por `ui-contract.ts`.
- Partición de `sidebar.tsx` (713 líneas) en `src/components/sidebar/`: `index`, `search-results`, `on-map-section`, `catalog-section` y `footer`, con `index.tsx` ≤ 250 líneas.
- Barra móvil modal:
  - `role=dialog` con `aria-modal`, foco al buscador, `main` y `header` con `inert`;
  - el foco vuelve a «Mostrar u ocultar barra lateral»;
  - `transition-[width]` con `motion-reduce`, e `invalidateSize` del mapa en `transitionend`.
- Aceptación: «Nonguen» en la barra muestra al menos un paradero; en el teléfono, Tab no llega al mapa con la barra abierta; pasan S1, S4, N7, N9 y `bench:map --assert`.

### L2-11 · Micros y puntos legibles en el mapa (M)

- `placeTabs(candidates, reserved)`, pura, en `vehicle-draw.ts`. La prioridad es la seleccionada, luego las que vienen al paradero, luego GPS y al final el resto. Acepta una lengüeta solo si no choca con otra ni con un rect reservado, como los pines «N min» de `map-markers.tsx`. El círculo de la micro se pinta siempre.
- A zoom ≤ 11, las micros del foco son puntos de 9 px con contorno del color de la línea; desde zoom 12 vuelven las insignias.
- Recarga BusApp con forma propia: cuadrado con borde neutro, no el verde de las líneas.
  - «Vende y recarga» frente a «solo recarga» se distingue por el relleno, no solo por el radio.
  - El radio crece con el zoom hasta 24 px de objetivo táctil a nivel de calle.
- El canvas expone `data-tabs` y `data-tabs-hidden`.
- Aceptación: `vehicle-draw.test.ts` (con superposición, solo el de mayor prioridad tiene lengüeta; un rect reservado bloquea), ninguna pareja de lengüetas se cruza en la escena de «Cerca de ti», la muestra de recarga en la leyenda calza con la del mapa, y `bench:map --assert` pasa en f20 y all.

### L2-04 · Resumen y arrastre de las fichas (L)

Hecho: la barra compacta al desplazar (`data-scrolled` en `floating-info-panel.tsx`) y la × con los íconos de `headerTools` arriba a la derecha (PR #17). Queda:

- Slot `summary` en el panel: una línea de 13 px, visible también con la hoja asomada.
- `routeSummaryLine(data, now)`, pura: «Próxima 08:35 · lista del operador», «Próximo tren 08:12 · itinerario EFE», la frecuencia medida con el GPS donde la hay y, si no, la del programa rotulada «programada», o «Sin servicio ahora · vuelve 05:48». En el paradero, la primera llegada en vivo; en el proyecto, `statusLabel`.
- El arrastre pasa a `src/hooks/use-sheet-drag.ts`, que también usa L2-05.
- En las herramientas, la descripción usa `line-clamp-1` a media altura y se quita el rótulo «Herramienta».
- Aceptación: a 390×664 y media altura, el summary de la 201 empieza con «Próxima»; con `reducedMotion` no hay transición; pasan N1–N14, S11, S13–S16 y `bench:map --assert`.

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

Hecho: «Ir hasta aquí» y «Salir desde aquí» (`plan-here-buttons.tsx`) y «Todavía no existe» en la ficha de proyecto. Lo demás, sin revisar:

- `NearbyStopsSection` en `src/components/place/`: paraderos y estaciones cercanos, con la distancia a pie y sus insignias.
- Orden fijo de acciones en todas las fichas: mapa, planificador, wiki y enlaces externos.
- Terminal: paraderos y estaciones a 200 m o menos; sin filas «Sin dato»; el OSM ID va al pie.
- Centro de atracción: 2 o 3 paraderos cercanos con sus líneas, «Ver los 81 recorridos» como botón con `aria-expanded`, coordenadas al pie y «distancia en línea recta al recorrido» en llano.
- Proyecto: 6 puntos de etapa con el texto accesible «Etapa 3 de 6: licitación», filas clave-valor con los campos que ya existen (D11), fuentes en un `<details>` y su trazado en un pane superior no interactivo.
- En la ficha de recorrido, una fila «Proyecto en esta vía»: primero se filtra por bounds; solo si se cruzan, se carga el chunk de geometría y se exige que ≥ 30 % del trazado del proyecto quede a 150 m o menos; siempre dice «Todavía no existe».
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

### L3-03 · Riel, ayuda y acciones en ⌘K (L, D6)

Hecho: el aviso «N … fuera de la vista · Ver» al encender una capa (PR #183, `src/lib/layer-extent.ts`); el switch «Paraderos GTFS» ya no existe. Queda:

- `src/lib/tools.ts`: un registro único de herramientas (`{id, label, description, group}`).
- Riel: Capas, Planificador y Tarjeta a la vista. «Más herramientas» trae los grupos «Para viajar» y «Datos». GitHub sale de la cabecera móvil.
- «?» abre `?panel=ayuda` (push): marcadores, qué es estimado y qué es GPS, atajos y enlaces. La bienvenida queda solo para la primera visita, con «Ver qué pasa cerca de mí» y «Elegir líneas».
- ⌘K gana el grupo «Acciones» (Cerca de mí, Planificar, Tarjeta, Capas, Fuentes, Tema): push para paneles y replace para preferencias.

### L3-04 · Wiki (L)

Hecho: migas, «Más en esta categoría» y «En esta página» (`src/wiki/article-page.tsx`). Sin revisar:

- Cruces con la Tarjeta BusApp: `MapLink panel="tarjeta"` desde el artículo de BusPay, y el conteo de comercios desde `busapp-points.generated.ts`.
- `TraceFigure` más baja, con las líneas existentes en gris de contexto.
- Portada del índice organizada por tareas, y lo técnico en «Para quien mantiene el visor».

### L3-05 · Herramientas largas (L, sin revisar)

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

## 3. Datos

- **Frecuencia de la DTPR vencida.** La red (líneas, recorridos, paraderos) ya sale de la copia del GTFS de Transapp, que se pone al día sola, y las líneas nuevas entran solas (`AGENTS.md`). Lo que sigue vencido es la frecuencia: el programa de la DTPR de feb-2025, donde el GPS todavía no la midió. Cuando la DTPR publique otro zip: actualizar la URL y la versión en `scripts/sync-gtfs-official.ts`, correr `npm run sync:gtfs` y revisar `MERGED_ROUTE_REFS`.
- **La 201 antes de las 06:30.** Ya tiene las listas del operador de día hábil, sábado y domingo, y los festivos van con la del domingo (PR #25, #49 y #109). Queda confirmar si hay salidas desde Santa Juana antes de las 06:30 en día hábil: la página de la empresa dice 05:30, pero la de kupos.cl se genera de madrugada y solo trae lo que sigue a la venta. Leer las dos páginas por ruta antes de las 05:30. Bitácora: `docs/research/kupos-201-2026-12-03.md`.
- **Buses con acceso universal.** El visor ya marca las micros con GPS que la fuente da con acceso universal y los recorridos que lo tienen de forma recurrente (`/api/fleet`). Para las micros estimadas hace falta la lista por patente, que se pide en la solicitud a la DTPR (sección 4).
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
- **Llegadas en vivo y micros GPS.** Dependen de `TRANSAPP_PHONE_ID`, secret del Worker de Cloudflare, y de una fuente no oficial que puede cambiar o cortarse sin aviso. Si deja de responder, el visor lo dice, pero hay que revisar el contrato en `api/_transapp.ts`.
