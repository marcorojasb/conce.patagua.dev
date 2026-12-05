# conce.patagua.dev

Visor open source del transporte público del Gran Concepción, Chile: Biotrén, buses, terminales, ciclovías, colegios, áreas verdes, puntos de interés y calidad del aire, sobre un mapa Leaflet. Incluye además un mini-wiki (`/wiki`) con artículos sobre el sistema de transporte de la región (recorridos interurbanos, GTFS, Ley 20.378, SEREMITT, etc.).

## Stack

- React 19 + TypeScript + Vite 6
- Tailwind CSS + shadcn/ui (Radix primitives) — configuración en `components.json`
- react-leaflet / Leaflet para el mapa, sobre un mapa base vectorial (MapLibre GL + teselas de OpenFreeMap)
- Vitest para tests
- Desplegado en Vercel (ver `vercel.json`)

## Qué se ve al entrar

- `conce.patagua.dev` (`/`) — el visor: mapa Leaflet con capas conmutables (Biotrén, buses urbanos GTFS, terminales, ciclovías, áreas verdes, colegios, POIs, calidad del aire, puntos de recarga BusApp), "Mi ubicación" con los paraderos cercanos y un planificador de viajes.
- `conce.patagua.dev/wiki` — el wiki: un sitio de artículos con navegación lateral por secciones, buscable por índice, sin mapa. Cada artículo puede enlazar de vuelta a una vista específica del visor (ver "Wiki ↔ visor" más abajo).

Son dos productos distintos que comparten build, estilos (Tailwind/shadcn) y despliegue, pero no comparten pantalla ni estado: no hay forma de tener el mapa y un artículo abiertos a la vez, son rutas separadas.

## Estructura

- `src/App.tsx` — cascarón del visor: une la navegación, el mapa, los controles sobre el mapa y la superficie de fichas (`src/components/surface-host.tsx`).
- `src/lib/view-state.ts` + `src/hooks/use-view-state.ts` — qué hay en pantalla, leído y escrito en la URL y el historial (ver "Navegación" más abajo).
- `src/wiki/` — segunda app (`wiki-app.tsx`), montada en `/wiki`. `src/main.tsx` decide cuál renderizar según `window.location.pathname`; ambas se cargan como chunks lazy independientes (`lazy(() => import(...))`), así que un usuario que solo visita `/` nunca descarga el código del wiki y viceversa.
- `src/data/*.generated.ts` — datasets generados por los scripts `sync:*` (no editar a mano).
- `src/data/*.ts` (sin `.generated`) — datos curados a mano (`routes.ts`, `bus-lines.ts`, `interurban-corridors.ts`, `static-service-patterns.ts`, `operator-timetables.ts` con las salidas que vende el operador de la 201 y `fleets.ts` con las flotas oficiales conocidas).
- `src/lib/` — lógica de dominio (planner, routing, horarios de operación, exportación GeoJSON, calidad de datos).
- `src/hooks/` — hooks de datos en vivo (calidad del aire vía SINCA, llegadas en vivo al paradero abierto).
- `api/` — funciones de Vercel, intermediarias de la fuente en vivo: `stop-arrivals.ts` (llegadas al paradero abierto) y `route-vehicles.ts` (micros con GPS por línea y sentido). `_transapp.ts` es lo común a ambas; por empezar con `_`, Vercel no lo publica como función. Además `card-balance.ts`, el saldo de la tarjeta BusApp, **apagado por defecto** (ver "Tarjeta BusApp").
- `scripts/` — scripts de sync/generación de datos y de verificación (`check`).

## De dónde salen los datos

- **Buses**: el [GTFS oficial de la DTPR](https://dtpr.gob.cl/pe/gran-concepcion/gtfs-2/) para el Gran Concepción ([`granconcepcion.zip`](https://dtpr.gob.cl/wp-content/uploads/2025/12/granconcepcion.zip)), versión `Gran Concepción20250228` (programa del 28-02-2025). Su calendario declarado (01-01-2024 a 31-12-2025) ya venció, pero es la última publicación oficial; el visor la usa como el programa más reciente y lo dice en la ficha de cada recorrido. Trae 102 recorridos con 188 sentidos (16 recorridos publican uno solo), 2.239 paraderos y 57.019 viajes (29.240 por día hábil, 14.405 el sábado y 13.374 el domingo). Incluye los interurbanos 201/201-AU (Santa Juana), 401/401Y/411/421 (Tomé y Dichato) y 302/304 (Lota ↔ Concepción). La 201-AU son los buses de la 201 con acceso universal, con el mismo trazado y paraderos: `sync:gtfs` junta sus viajes con los de la 201 y el visor muestra 101 recorridos (en vivo, las llegadas y micros con GPS de esos buses dicen «acceso universal»). Hasta noviembre de 2026 el visor usaba el feed 2019 de la Subsecretaría de Transportes (169 servicios, uno por letra), procesado con sqlite; ese pipeline ya no existe.
- **Programa a intervalo fijo, no itinerario**: los viajes del GTFS (trip_id `POT-…`, sin `block_id`) reparten las salidas a un solo intervalo de la primera a la última; en día hábil, 182 de 188 sentidos (141 cada 5 min). Su conteo no son salidas reales: la 201 trae 420 en día hábil para 23 buses. `src/lib/schedule-program.ts` detecta en tiempo de ejecución, por sentido y día, los que son programa (12 salidas o más y 80 % de los intervalos iguales al más frecuente, ±1 min por redondeo), sin regenerar datos; en esos días la ficha muestra frecuencia y ventana, sin conteos ni salidas por hora.
- **La 201 de lunes a viernes**: usa la lista de venta del operador leída en kupos.cl el 25-11-2026 (53 + 60 salidas, `src/data/operator-timetables.ts`) en vez del programa; sábado y domingo siguen con el programa como frecuencia. Las flotas con cifra oficial de la DTPR (201, Tomé, 11, 63 y 80) están en `src/data/fleets.ts`.
- **Códigos de recorrido**: el código del GTFS junta las dos letras de un recorrido, una por sentido: `10AN` es el sentido 0 `10A` más el sentido 1 `10N`. La variante es el código que muestra el bus y sale del letrero oficial ("Vía Láctea 10A - Centinela"). En 02AD, 02KP y 23BS el feed trae el letrero cruzado entre sentidos (en 23BS también el destino); la sincronización lo corrige solo cuando viene cruzado (`correctTripHeadsign` en `scripts/lib/gtfs-transform.ts`).
- **Biotrén**: estaciones y vía desde OpenStreetMap; horarios de los [itinerarios oficiales de EFE](https://www.efe.cl/itinerario-biotren/) vigentes desde el 15-07-2026, transcritos tren por tren en `src/data/static-service-patterns.ts` (día hábil: L1 37 trenes, L2 104). EFE no publica GTFS.
- **Florida y Yumbel**: no tienen GTFS; en el mapa son solo un pin de corredor con enlace al wiki (`src/data/interurban-corridors.ts`).
- **Tramos futuros**: proyectos que todavía no existen pero tienen un respaldo oficial verificable, leído en la fuente primaria: un acto (licitación publicada en el Diario Oficial, adjudicación, contrato, decreto, RS o RCA) o un documento del organismo sin número de acto a la vista; la ficha dice cuál de los dos es. X y las redes no son fuente. Datos curados en `src/data/future-projects.ts` (respaldo, fuentes con fecha, verificación, precisión del trazado) y geometría en `src/data/future-projects-geometry.ts`, que se descarga solo con la capa encendida o un proyecto abierto. Hoy: la extensión del Biotrén de Coronel a Lota (documento de EFE; dibujada sobre la vía del ramal en OSM) y el corredor de buses de la Ruta 160 entre San Pedro de la Paz y Coronel (licitación del estudio de ingeniería de detalle de la Ruta 160 en el Diario Oficial; dibujado sobre el eje de la ruta en OSM).
- **Pago electrónico (BusApp)**: centros de atención y comercios de recarga desde la API pública del buscador "Dónde recargar" de [mibusapp.cl](https://mibusapp.cl/puntos-de-atencion/) (Busmatick, operador del recaudo), con `sync:busapp`. Se guarda solo dirección, posición y si el comercio vende la tarjeta: nunca el nombre del local (muchos son de personas naturales). Las fechas de la marcha blanca (efectivo hasta el 28-02-2027) están en `src/lib/bus-payment.ts`; la ficha de cada recorrido dice con eso qué medios se aceptan. mibusapp.cl no declara licencia para esos datos.
- **Llegadas en vivo**: fuente no oficial de la app de Transapp, solo para el paradero abierto (ver más abajo).
- **Micros con GPS por línea**: la misma fuente, consultada por servicio y sentido a través de `/api/route-vehicles`; nunca se mezcla con la estimación de abajo (ver más abajo).
- **Micros estimadas (modo Horario)**: estimación según el programa (GTFS, la lista del operador de la 201 y EFE), nunca GPS; la UI la rotula como estimación. En las líneas con flota oficial conocida se ralean las salidas del programa para no dibujar más micros que buses (`capToKnownFleets` en `src/realtime/schedule-index.ts`).

## Correr en local

```bash
npm install
npm run dev
```

Con esto alcanza para trabajar en el visor y en el wiki: ninguno de los dos necesita descargar datos para levantar el dev server, porque los `*.generated.ts` ya están commiteados en el repo (ver más abajo los scripts `sync:*` que los regeneran).

## Antes de un PR

```bash
npm run check
```

Esto corre en orden: `typecheck` → `test` (Vitest) → `data:validate` (valida los `*.generated.ts`) → `maplinks:validate` (MapLinks del wiki + índice reverso) → `build` → `bundle:budget` (chequea tamaño del bundle) → `smoke` (smoke test del dev server).

`npm run check:full` agrega además `smoke:services`, que usa Playwright para probar el visor en un browser real — más lento, útil antes de mergear cambios que tocan capas de datos o UI del mapa. Recorre la navegación (Atrás/Adelante, Escape, enlaces, elegir puntos del planificador, móvil), el modo GPS y las capas, con `/api/*` interceptado: falla si una consulta a `/api` se escapa. `SMOKE_PORT=5285 SMOKE_ONLY=N1,G3 npm run smoke:services` corre solo esos pasos en otro puerto. Después corre `smoke:visual`: 64 capturas deterministas (16 estados a 390 × 664 y 1280 × 800, en claro y oscuro, con el reloj fijo) en `.cache/smoke-visual/latest`, con axe en cada una; falla si aparece una falla de accesibilidad que no está en `scripts/smoke-visual.axe-baseline.json` (hoy vacío). Para comparar antes y después de un cambio: `SMOKE_VISUAL_OUT=.cache/smoke-visual/antes npm run smoke:visual` y luego `npm run smoke:visual -- --compare .cache/smoke-visual/antes .cache/smoke-visual/latest --max-diff 0.1`. Los nombres accesibles y `data-*` que leen los dos smokes están en `scripts/lib/ui-contract.ts`, y el arnés común (servidor, fixtures, reloj) en `scripts/lib/smoke-harness.ts`. Las pruebas de componentes usan jsdom por archivo (`// @vitest-environment jsdom`) y Testing Library.

`npm run bench:map` (fuera de `check`) mide el mapa en el build de producción con Playwright: tiempo bloqueado en reposo (también a zoom 16, donde las micros llevan letrero), al arrastrar (con el evento de soltar, que redibuja el mapa) y al hacer zoom, eventos al prender líneas, nodos del DOM, capas y memoria, con 20 líneas, toda la red, GPS y toda la red con las capas temáticas (`--scenario default,f20,all,gps-f20,layers --throttle 1|4 --assert`). Correrlo después de `npm run build` cuando un cambio toca el mapa; los umbrales están en `scripts/bench-map.ts`.

## Navegación del visor

La URL más `history.state` son la única fuente de verdad de lo que hay en pantalla (`src/lib/view-state.ts`, puro y con pruebas; el store que lo aplica al navegador es `src/hooks/use-view-state.ts`).

- **Navegación** (propia de cada entrada del historial): la selección (`route` + `dir` + `tab`, `stop`, `terminal`, `poi`, `corredor`, `proyecto`) y el panel (`panel=planificador|operadores|calidad|exportar|fondo|fuentes`). Abrir una ficha o un panel es una entrada nueva; pestaña, sentido y pasar de una herramienta a otra ajustan la misma. Elegir lo que ya está abierto no lo cierra.
- **Preferencias** (van en la URL con replace y Atrás no las deshace): `lineas=30QE,10AN,L1` (líneas en el mapa en orden de agregado; sin el parámetro, las por defecto; `lineas=` vacío, ninguna), `activos=1`, `micros=gps|off`, `red=1`, las capas (`paraderos`, `terminales`, `pois`, `aire`, `cobertura=1|mal`, `ciclovias`, `verdes`, `educacion`, `corredores`, `recarga`, `futuros`) y los puntos del planificador (`a=lat,lng`, `b=lat,lng`).
- **Capas transitorias** (solo en `history.state`, nunca en la URL): la barra lateral en móvil, el popover de Capas y elegir un punto del planificador. Atrás y Escape las cierran; una recarga o un enlace nunca vuelven "eligiendo un punto". Elegir un punto existe solo sobre el planificador: cerrarlo termina la elección.
- Fichas, herramientas y fuentes comparten un único espacio (panel derecho en escritorio, hoja inferior en móvil) con "← anterior" y "×". Atrás y Adelante vuelven a cada superficie con el encuadre del mapa que tenía (cada entrada guarda el suyo mientras se mira).
- Un enlace con algo abierto (`/?route=30QE`) agrega una entrada base debajo: el primer Atrás cierra la ficha y deja al usuario en el visor. Desde un `<MapLink>` del wiki no: ahí el primer Atrás vuelve al artículo. Un recorrido, paradero o línea del enlace que no existe se avisa sobre el mapa, sale de la URL y no deja una entrada muerta en el historial (la de un recorrido se agrega recién cuando llega el chunk GTFS y se sabe si existe).
- Una recarga con una capa transitoria abierta no la trae de vuelta y retrocede a la entrada de abajo (la misma pantalla sin la capa), así ningún Atrás cae en una pantalla idéntica.
- Escape se maneja en un solo lugar y no hace nada con ⌘K abierto ni con el foco en un campo de texto. Un tooltip de ayuda abierto no se lo queda: el mismo Escape cierra la ficha.
- Los puntos A/B del planificador siguen en el mapa (y en el enlace) con el planificador cerrado: un aviso sobre el mapa ("Puntos A/B del planificador · Ver · Quitar") los explica y los quita, y tocar un pin abre el planificador.
- La selección no cambia lo visible: el recorrido abierto se dibuja destacado aunque no esté "En el mapa" o lo oculte "Operando ahora", y abrirlo no lo agrega.

## Micros en el mapa

Un control siempre visible sobre el mapa, "Micros en el mapa: Horario | GPS en vivo" (más "Ocultar micros"), elige la única fuente que dibuja el mapa; nunca se mezclan.

- **Horario** (por defecto): micros estimadas según el programa, redondas y planas con aro blanco (la insignia de siempre) y rotuladas "según el programa, no es GPS". Como el GTFS es un programa a intervalo fijo, el estado avisa que "en la calle puede haber otra cantidad de micros, casi siempre menos" y, si las urbanas pasan de las 1.894 inscritas en el perímetro, lo dice con la cifra; las líneas con flota conocida no pasan de ella (raleo en `src/realtime/schedule-index.ts`, nunca salidas inventadas). Pueden ser las de mis líneas o las de toda la red (`red=1`); sin líneas en el mapa lo dice ("No hay líneas en tu mapa"). Avanzan a saltos de 1 s, sin animación (no parecen GPS y no gastan CPU en reposo).
- **GPS en vivo** (`micros=gps`): solo posiciones GPS de la fuente no oficial, cuadradas con anillo verde (anillo ámbar y relleno desteñido pasados 2 min; desaparecen a los 5). Las edades se miden en el reloj del servidor cuando el del equipo está corrido más de 1 min. Se consultan las líneas en el mapa, primero la abierta y luego las agregadas más recientemente, hasta 16 sentidos por consulta; el estado dice cuántas quedaron sin consultar y el detalle por línea cuáles tienen micros (contadas como en el mapa, sin repetir patente), cuáles no transmiten ("sin GPS ahora"), cuáles la fuente no sigue (Biotrén, 302/304) y cuáles quedaron fuera del tope. El modo GPS nunca se rellena con estimaciones. En un teléfono con una ficha abierta el control queda en el selector más una línea cuando algo falta (servidor sin GPS, consulta fallida, la línea abierta sin GPS).
- Las micros con GPS del paradero abierto se suman al mapa **solo en modo GPS** y con la misma regla con que la ficha lo dice (dato de hasta 5 min). En Horario la ficha del paradero las lista y ofrece "Ver en el mapa con GPS en vivo", que cambia el modo.
- Las píldoras de código (sidebar, buscador, fichas y letreros de micros a zoom 15+) llevan texto blanco o negro según el contraste WCAG con el color de la línea, siempre opacas; "30Q/E" se puede buscar tal cual.

## Mi ubicación

El botón sobre el zoom (abajo a la derecha) pide la ubicación con `watchPosition` (`src/lib/my-location.ts`, un store fuera de React como `map-viewport.ts`) y la dibuja con su círculo de precisión (`src/components/map/my-location-layer.tsx`). Con la primera posición el mapa vuela al punto; después lo sigue solo cuando el punto se acerca al borde, y arrastrar el mapa deja de seguir (el botón vuelve a centrar). Fuera del Gran Concepción no se mueve el mapa y se avisa. Con la pestaña oculta deja de pedir la posición.

- **Privacidad**: la posición vive solo en la memoria de la pestaña: no va a la URL, al historial, a `localStorage` ni a un servidor. Solo sale si el usuario la usa como punto A o B del planificador ("Usar mi ubicación", "Salir desde aquí"), redondeada a 5 decimales, y entonces va en el enlace como cualquier punto.
- **Cerca de ti** (`src/components/nearby-card.tsx`): con la ubicación encendida, los paraderos a 800 m o menos (dos en el teléfono, tres en escritorio) con los minutos a pie en línea recta, las próximas micros del más cercano según el GPS (por línea: "62H 1, ~6 min"; verde con GPS, "~" sin GPS; sin dato en vivo no se muestra nada en su lugar), el punto de recarga BusApp más cercano y "Salir desde aquí". El estado es uno para la tarjeta y el mapa (`src/lib/nearby.ts`) y se recalcula solo al moverse unos 25 m. El primer vuelo encuadra el punto con sus paraderos.
- **En el mapa** (mientras no hay una ficha abierta): cada paradero cercano lleva un pin con los minutos a pie (tocarlo abre sus llegadas) y se destacan las micros que **vienen** a ellos (`src/lib/nearby-approach.ts`): las de un sentido que pasa por el paradero, que todavía no llegan y están a 3 km o menos por el recorrido; las demás se atenúan. En Horario son estimadas (se suman a la simulación las líneas de esos paraderos, y las que no vienen de esas líneas no se dibujan); en GPS se proyecta cada posición sobre el trazado (a más de 150 m no cuenta) y se consultan las llegadas en vivo del paradero más cercano, una sola consulta como al abrir su ficha. El canvas expone `data-coming`.

Mapa base (`src/components/map/basemap-layer.tsx`, estilo en `src/lib/basemap-style.ts`): teselas vectoriales de OpenFreeMap (esquema OpenMapTiles, datos de OSM, sin clave ni cuota) dibujadas por MapLibre GL en un canvas WebGL bajo todo lo demás, con un puente propio (`src/components/map/basemap-gl.ts`): Leaflet sigue manejando gestos, zoom y capas, y el mapa GL solo copia el encuadre. Durante un gesto el canvas GL se escala por CSS con la misma cuenta que los canvas de Leaflet (recorridos, paraderos, micros) y se redibuja de una vez cada 200 ms y al terminar, reubicando el contenedor y dibujando en la misma tarea: el fondo y las líneas no se desfasan al pellizcar ni al arrastrar. El estilo es propio y gris, claro u oscuro según el tema (cambiar de tema solo cambia colores, no vuelve a pedir teselas), con la tierra del mismo color con que se midió el contraste de líneas y micros (`MAP_THEME.land`). Las teselas llegan a z14 y desde ahí se sobreescalan como vector: nítido hasta el zoom 19 y a cualquier densidad de pantalla. MapLibre (~300 KB gzip) y su worker van en chunks aparte que se piden al montar el mapa; mientras cargan se ve la tierra. Sin WebGL2 o si ese chunk no carga queda Esri Gray Canvas en teselas de imagen, real hasta z16. El zoom va en cuartos de nivel (pellizco y trackpad quedan donde se sueltan; botones y teclado, de a uno), entre 8 y 19. Smokes y benchmark sirven el mapa base desde `scripts/lib/basemap-fixture.ts` (teselas vacías, sin salir a internet). El generador de fondos de pantalla (`src/lib/wallpaper.ts`) sigue componiendo con teselas Esri.

Cómo se dibuja (`src/components/conce-map.tsx` y `src/components/map/`): trazados, paradas de recorrido, paraderos y capas temáticas comparten el único canvas por defecto de Leaflet (un solo canvas recibe los clics), salvo la cobertura, que es una sola imagen de la grilla en un panel sin eventos (Leaflet solo la escala); las micros van en un canvas propio sin eventos, con su propia detección de toques; quedan como marcadores DOM solo los pines (paradero abierto, A/B, terminales, lugares, aire, corredores). Zoom y encuadre no pasan por React. Con la pestaña oculta no se calcula la simulación de Horario ni avanzan los relojes de la interfaz; al volver se ponen al día en el acto. Las paradas de la red se ven desde zoom 13, o desde 14 cuando hay más de 800 a la vista (con muchas líneas, a zoom 13 son una alfombra de puntos); las del recorrido abierto, desde 11.

## Tarjeta BusApp

Herramienta "Tarjeta BusApp" (`?panel=tarjeta`; en la columna de herramientas, en "Más herramientas" del teléfono y en "Tu tarjeta: saldo y recarga" de la tarifa de cada recorrido): `src/components/busapp-card-tool.tsx` con la lógica en `src/lib/busapp-card.ts`.

- **Recargar y ver el saldo en mibusapp.cl**: con el número escrito, el botón principal abre `https://mibusapp.cl/recargar/?c=<Base64 del número>`, el mismo enlace que arma el botón "Recargar esta tarjeta" del sitio oficial: muestra el saldo, se elige el monto y se paga allá (hoy, transferencia desde el banco). El visor no arma formularios de pago ni llama a la API de recarga. mibusapp.cl no manda CORS ni se deja mostrar dentro de otro sitio (`frame-ancestors 'self'`), así que el saldo dentro del visor necesita `api/card-balance.ts`.
- **Tarifas** (`src/lib/fares.ts`): la de cada red, una sola fuente para la ficha del recorrido, el planificador (pasaje adulto junto a cada recorrido que sirve; cada micro se paga aparte, no hay transbordo) y esta herramienta.
- **¿Cuánto te alcanza?**: pasajes por monto con la tarifa urbana (adulto $580, persona mayor $290, estudiante con TNE $190), montos de recarga y saldo máximo de `BUSAPP_SOURCE.rechargeRules` (`sync:busapp`). Recarga en persona: lleva a la capa Recarga BusApp. Enlaces a la app BusApp (Android, iPhone).
- **Privacidad**: el número es un dato personal. Vive en la memoria de la pestaña; solo si se elige "Recordar en este equipo" se guarda en `localStorage` (`conce.busapp-card`, con la tarifa elegida), y "Olvidar" lo borra. Nunca va a la URL, al historial ni a logs; en pantalla se ve enmascarado (`•••• 01AB`).
- **Saldo dentro del visor (`api/card-balance.ts`), apagado por defecto**: solo con `BUSAPP_BALANCE_LOOKUP=1` en Vercel. Usa la consulta pública que usa la página "Consultar saldo" de mibusapp.cl (`POST /api/public/balance/`, sin login), que **no es una API publicada para terceros**: los términos de BusApp autorizan el uso personal y el número y los movimientos son datos personales (Ley 21.719, vigente desde el 1-12-2026). Activarla es decisión de quien administra el sitio, con permiso del consorcio y del MTT: las bases del recaudo (REC0004, §2.3 y §3.2.8 g) hacen al Ministerio dueño exclusivo de la información y piden su autorización para que una empresa externa use datos o funciones del sistema (`docs/research/buspay-datos-api-2026-12-04.md`). Contrato: `GET` → `{"enabled": bool}` sin consultar nada; `POST {"cardNumber": "…"}` → `{"balance": <pesos>}` y nada más (ni los últimos movimientos, ni el tipo de tarjeta, que dice edad o discapacidad, ni el id de cuenta); errores `{"error": "disabled"|"forbidden"|"bad_request"|"not_found"|"blocked"|"not_enabled"|"rate_limited"|"upstream"}`. `cache-control: no-store`, sin caché ni registros del número, solo desde el propio visor (`Sec-Fetch-Site`/`Origin`, no es una barrera de seguridad) y tope de 20 consultas por minuto por instancia. Apagada, la herramienta no muestra "Consultar saldo" y el botón principal dice "Ver saldo y recargar en mibusapp.cl".
- Pruebas: `src/lib/busapp-card.test.ts` y `api/card-balance.test.ts` (con `fetch` simulado y un número inventado); smoke C1–C3 con `/api/card-balance` interceptado. Nunca se consulta mibusapp.cl con un número real.

## El wiki (`/wiki`)

El wiki es la segunda mini-app del proyecto: un conjunto de artículos sobre el sistema de transporte del Gran Concepción y el Biobío (perímetros de exclusión, BusPay, subsidio Ley 20.378, corredores interurbanos, Biotrén, GTFS, OSM, taxis colectivos, marco institucional SEREMITT/DTPR, etc.) que complementa al visor con contexto que no cabe en un mapa: regulación, licitaciones, historia, tarifas, instituciones.

**Para quién es**: para cualquier persona que llega a `conce.patagua.dev/wiki` buscando entender el sistema (usuario final), y también como bitácora editorial del equipo — cada artículo cita sus fuentes y se marca como "pendiente de verificación" cuando corresponde, así que sirve de registro de qué se sabe con certeza y qué no.

### Cómo está armado

- `src/wiki/articles/*.tsx` — un componente React por artículo (contenido en JSX, no Markdown). El nombre del archivo es el slug de la URL (`src/wiki/articles/biotren.tsx` → `/wiki/biotren`).
- `src/wiki/articles.ts` — registro central: un array `ARTICLES` con metadata de cada artículo (`slug`, `title`, `summary`, `section`, `updated`, y el componente cargado con `lazy()`). Todo artículo nuevo se agrega acá manualmente, además de crear su archivo; no hay auto-descubrimiento de archivos.
- `src/wiki/articles/_components.tsx` — componentes de layout compartidos por los artículos (`Section`, `KeyValueList`, y similares para tablas/cronologías), para que las fichas se vean consistentes sin repetir clases de Tailwind en cada una.
- `src/wiki/wiki-app.tsx` — shell del wiki: header, panel lateral de navegación agrupado por `section` (`SECTION_LABELS`), y el área de contenido. Enrutamiento propio sin librería de routing: lee `window.location.pathname` con `useSyncExternalStore` + `popstate`, navega con `history.pushState`. Es completamente independiente del router (inexistente) del visor.
- `src/wiki/map-link.tsx` / `map-links.ts` — puente bidireccional wiki ↔ visor:
  - **Wiki → mapa:** componente `<MapLink>` que genera `/?focus=<kind>:<id>` (ej. `<MapLink route="L1">`). Si el id no existe, el visor hace fallback graceful (vista por defecto).
  - **Mapa → wiki:** índice `MAP_WIKI_LINKS` en `map-links.ts` (por `route.code`, `corridorId`, `terminalId`). Las detail sheets del visor muestran "Ver en el wiki" vía `WikiLinkButton` cuando hay match.

### Cómo agregar o editar una página

1. Crear `src/wiki/articles/mi-slug.tsx` exportando un componente default (ver cualquier artículo existente como plantilla, o `src/wiki/articles/sobre-este-wiki.tsx` para el manual de estilo editorial completo: voz, formato de montos, banners de verificación, cross-links, largo objetivo de 400-700 líneas).
2. Agregar una entrada en el array `ARTICLES` de `src/wiki/articles.ts` con `slug`, `title`, `summary`, `section` (una de `estructural | interurbanos | urbanos | fuentes | metodologia`) y `updated`, apuntando el `Component` a `lazy(() => import('./articles/mi-slug'))`.
3. No hace falta tocar `wiki-app.tsx`: la navegación lateral y la home del wiki (`WikiHome`) se generan automáticamente a partir de `ARTICLES`.
4. Cada artículo publicado incluye automáticamente un link "Editar en GitHub" (`ArticleHeader` en `wiki-app.tsx`) hacia `github.com/marcorojasb/conce.patagua.dev/edit/main/src/wiki/articles/<slug>.tsx`, pensado para que alguien proponga una corrección vía PR sin clonar el repo.

### Wiki ↔ visor

Ambas apps viven en el mismo build de Vite y el mismo despliegue de Vercel, pero no comparten componentes de UI ni estado entre sí (el wiki no importa `src/App.tsx`). El único acoplamiento es el puente de enlaces:

1. Un artículo puede apuntar al mapa con `<MapLink>` (`/?focus=…`).
2. Una entidad del mapa puede apuntar a su artículo con el índice de `map-links.ts` + `WikiLinkButton` (también la ficha de corredor interurbano).
3. La flecha "Volver al visor" del wiki vuelve con `history.back()` a la misma entrada del visor (con la ficha que estaba abierta) cuando se llegó desde el visor; si se entró directo al wiki es un enlace a `/`.

Para agregar un enlace mapa→wiki: crear o identificar el artículo, añadir la entrada en `MAP_WIKI_LINKS` (`byRouteCode` / `byCorridorId` / `byTerminalId`), y —si es un corredor sin GTFS— la entrada en `src/data/interurban-corridors.ts`. Un tramo futuro lleva su artículo en el propio dato (`wikiSlug` de `src/data/future-projects.ts`) y se enlaza desde el wiki con `<MapLink project="…">`.

## Scripts de sincronización de datos (`sync:*`)

Los datasets en `src/data/*.generated.ts` no se escriben a mano: se generan a partir de fuentes externas (Overpass/OSM, GTFS, Wikidata) corriendo los scripts correspondientes en `scripts/`. Un workflow de GitHub Actions (`.github/workflows/sync-data.yml`) corre `sync:osm`, `sync:busapp` y `sync:gtfs` (lo mismo que `sync:all`) diariamente (06:30 UTC) y abre un PR automático si hay cambios en `src/data`. Si falla el paso del GTFS (por ejemplo, dtpr.gob.cl caído) o el de BusApp, el PR igual se abre con el resto y esos archivos quedan como estaban.

| Script | Fuente | Genera |
|---|---|---|
| `sync:biotren` | Overpass (`railway=station`, operador EFE) | `biotren.generated.ts` |
| `sync:biotren-track` | Overpass (`railway=rail`) + Dijkstra | `biotren-track.generated.ts` |
| `sync:terminals` | Overpass (`amenity=bus_station`) | `terminals.generated.ts` |
| `sync:gtfs` | GTFS oficial de la DTPR (`granconcepcion.zip` en dtpr.gob.cl), luego corre `sync:coverage` | `gtfs-stops.generated.ts` (+ `GTFS_CONCEPCION_SOURCE`), `gtfs-bus-routes.generated.ts` (con ambos sentidos), `gtfs-concepcion.generated.ts` (barrel), `gtfs-schedule.generated.ts`, `gtfs-stop-frequency.generated.ts`, `gtfs-stop-services.generated.ts` |
| `sync:coverage` | `gtfs-stops.generated.ts` | `coverage.generated.ts` (grilla de cobertura) |
| `sync:pois` | Overpass | `pois.generated.ts` |
| `sync:wikidata` | SPARQL de Wikidata (Q-ids ya presentes en `biotren.generated.ts`) | `wikidata.generated.ts` |
| `sync:cycleways` | Overpass | `cycleways.generated.ts` |
| `sync:greenspace` | Overpass | `greenspace.generated.ts` |
| `sync:schools` | Overpass | `schools.generated.ts` |
| `sync:interurban-routes` | Overpass | `interurban-routes.generated.ts` (trazados OSM de 201/401/411/421 digitalizados a mano; el visor ya no los usa ni `sync:osm` los regenera: esos servicios vienen del GTFS oficial) |
| `sync:busapp` | API pública del buscador de [mibusapp.cl](https://mibusapp.cl/puntos-de-atencion/) (centros de atención, comercios de recarga y montos de recarga) | `busapp-points.generated.ts` (sin nombres de locales; deja fuera los de otras regiones, corrige longitudes con el signo cambiado y junta los duplicados en el mismo punto; falla sin escribir si llegan menos de 100 comercios) |
| `sync:all` | — | `sync:osm` + `sync:busapp` + `sync:gtfs` (todos los anteriores) |

`sync:gtfs` (`scripts/sync-gtfs-official.ts`) no necesita credenciales ni binarios del sistema: descarga el zip oficial y lo lee en streaming con Node (`stop_times.txt` pesa ~300 MB descomprimido). Detalles:

- **Fuente**: `GTFS_URL` (por defecto `https://dtpr.gob.cl/wp-content/uploads/2025/12/granconcepcion.zip`). El zip queda en `.cache/gtfs/` (ignorado por git) y se reutiliza mientras el servidor informe el mismo ETag/Last-Modified y tamaño; una descarga que no es un zip GTFS completo falla sin reemplazar la caché. Con `GTFS_ZIP_PATH=/ruta/al.zip` se lee un zip local sin descargar. Detrás de un proxy HTTPS, Node ≥ 22.21 necesita `NODE_USE_ENV_PROXY=1`.
- **Vigencia**: la versión publicada (`feed_version` "Gran Concepción20250228") declara calendario 2024-01-01 a 2025-12-31 y no hay una posterior. Los días de servicio salen de los flags de `calendar.txt` sin filtrar por fecha; el rango declarado, la URL, el sha256 y la fecha de descarga quedan en `GTFS_CONCEPCION_SOURCE`.
- **Horas**: las horas vacías de `stop_times` (paradas que no son timepoint) se ignoran, nunca se leen como 00:00. Un viaje va de la primera salida con hora a la última llegada con hora; solo se descartan viajes rotos (sin horas, duración ≤ 0 o > 6 h) y el script los cuenta por ruta en su resumen.
- **Sentidos y letreros**: cada recorrido trae sus dos sentidos (`direction_id` 0 y 1), con la secuencia de paraderos más común, su shape y su letrero; del letrero salen la variante (`10A`) y el destino. Si el letrero de un sentido viene cruzado con el del otro (hoy 02AD, 02KP y 23BS), `correctTripHeadsign` lo corrige; la evidencia es el orden de letras del código, los paraderos terminales de cada sentido y la red publicada en la app Transapp/DTPR.
- **Formato**: horarios y ventanas por paradero se guardan compactos (ver `scripts/lib/gtfs-encode.ts`) y se decodifican al cargar el módulo, para respetar los presupuestos de `bundle:budget`. Si lo único que cambia es la marca de tiempo, ni estos archivos ni `coverage.generated.ts` se reescriben.

El resto de los scripts (Overpass, Wikidata, mibusapp.cl) no requieren credenciales: usan endpoints públicos con un User-Agent identificándose como este proyecto.

## Llegadas en vivo (fuente no oficial)

Al abrir un paradero GTFS, la ficha muestra las micros que vienen a ese paradero con su GPS real (línea, sentido, minutos, distancia y patente). El mapa las dibuja (cuadradas, con anillo verde) solo en el modo "GPS en vivo"; en Horario la ficha ofrece "Ver en el mapa con GPS en vivo" y el mapa sigue mostrando solo la **estimación según el programa** (redondas y planas, con aro blanco), así rotulada (ver "Micros en el mapa").

- Fuente: `phone.dtpr.transapp.cl`, la que usa la app de Transapp para la DTPR. No es oficial ni documentada y no manda CORS, así que el navegador consulta `api/stop-arrivals.ts` (función de Vercel): caché de 25 s por paradero en la CDN y en memoria, consultas en vuelo compartidas, tope de 30 consultas por minuto por instancia y un nombre de cliente genérico. De la respuesta reenvía solo los campos que lee el visor (por predicción: línea, sentido, hora, minutos, distancia, `realtime`, posición, patente y viaje; de `routeInfo`, servicio y mensaje; de cada alerta, el texto), con valores simples: el identificador del equipo GPS y el resto no salen. Solo acepta códigos con la forma de los paraderos del GTFS (`P` + `stop_id`, más los `PF…` que la fuente renombró), en mayúsculas, y descarta lo guardado a los 10 min. Un paradero que solo recorren líneas que la fuente no sigue (302/304) no se consulta.
- Variable de entorno: `TRANSAPP_PHONE_ID`, el identificador de cliente que pide la fuente (configurado en Vercel; nunca va en el repo). Sin ella la función responde 503 y la ficha dice que las llegadas en vivo no están activadas.
- Qué trae (comprobado con respuestas reales el 24-11-2026 en paraderos de Concepción, Tomé, San Pedro, Talcahuano y Coronel): por micro, línea, sentido, minutos, posición GPS, patente y distancia en línea recta al paradero (no por la ruta). Las líneas sin GPS llegan como "sin datos en vivo · pasa cada N".
- Calce con el GTFS: el código de paradero de la fuente es `P` + el `stop_id` oficial (2.202 de 2.239 paraderos; 6 más con otro nombre; 31 no existen en la fuente). La fuente nombra las líneas por sentido (`20A`, `401I`): 183 de los 188 sentidos oficiales tienen par. Sigue 11 servicios de 2026 sin par en el GTFS 2025 (02H 02L 20F 20N 30H 30Z 50SY 70FY 70HY 80B 80V; la 02L solo está como la variante 02L-Y, 2 viajes en día hábil, que la fuente no nombra así) y no sigue en vivo la 302 ni la 304. Sus coordenadas de paradero coinciden con las oficiales (mediana 3 m, 97% a menos de 20 m), lo que respalda la ubicación oficial de los paraderos.
- Reglas (en `src/realtime/live-arrivals.ts`, con pruebas): respuesta ilegible = falla; minutos desde `epochTime` o `timeLabel`; se descarta la micro que debía pasar hace más de 2 min; una respuesta vacía de golpe no borra un dato con micros por llegar; un dato vale 10 min mostrando su edad (destacada pasados 2 min); sin un dato vigente (vencido, o micros ya pasadas y la consulta siguiente fallida) nunca se dice "sin micros"; "sin datos en vivo · pasa cada N" cuando la fuente avisa que la línea no transmite GPS. Solo `realtime: true` cuenta como GPS: el resto se rotula "estimado, sin GPS" y no va al mapa. En modo GPS, las micros del paradero en el mapa siguen la regla del mapa con su propio reloj: se atenúan pasados 2 min y salen del mapa a los 5, aunque la ficha las siga listando (con su edad) hasta los 10. Consulta cada 30 s, 60 s tras una falla y 5 min tras tres seguidas, solo con la pestaña visible.
- En local, `npm run dev` monta los mismos handlers de `api/` (plugin en `vite.config.ts`); los smoke tests interceptan `/api/stop-arrivals` y `/api/route-vehicles` con respuestas de ejemplo y nunca consultan la fuente real.

### Micros con GPS por línea (`/api/route-vehicles`)

- `GET /api/route-vehicles?services=24F:R,401I:I`: de 1 a 16 pares `<SERVICIO>:<I|R>` con el nombre de la fuente, uno por sentido (`visorServiceName` en `src/realtime/live-arrivals.ts`: `23BS` sentido 0 → `23B:I`, sentido 1 → `23S:R`; `401` → `401I:I`/`401R:R`; `02C-Y` → `02CY`). El servicio debe calzar con `^[0-9A-Z]{2,7}$` después de pasarlo a mayúsculas y los repetidos se quitan. Otra cosa → 400 `{"error":"bad_request"}`; sin `TRANSAPP_PHONE_ID` → 503 `{"error":"unconfigured"}`. Ninguno de los dos consulta la fuente.
- La fuente (`…/synoptic/machines?route=<servicio>&direction=<I|R>`, forma comprobada el 24-11-2026) solo responde por servicio y sentido: sin `route` devuelve una lista vacía, no la red completa. Por eso se piden varios pares de una vez y la función los consulta en paralelo, con 10 s de espera máxima.
- Respuesta 200 (`cache-control: public, max-age=0, s-maxage=15`): `{"fetchedAt": <ms>, "services": {"24F:R": {"status": "ok", "fetchedAt": <ms>, "vehicles": [{"plate": "ABCD12", "lat": -36.82, "lng": -73.05, "bearing": 239, "reportedAt": <ms>}]}, "401I:I": {"status": "unavailable"}}}`; un par también puede venir `"rate_limited"`. De cada micro salen solo patente (`ABCD12`/`AB1234`, si no `null`), posición, rumbo (grados enteros, `null` si falta o está fuera de 0–360) y hora del reporte (ms; `null` si no es ISO con zona o viene más de 1 min en el futuro): nunca el identificador del equipo GPS ni otros campos. Las posiciones fuera de la caja del Gran Concepción (lat −37,6..−36,3, lng −73,6..−72,5) o en 0,0 se descartan.
- Una lista vacía es una respuesta válida: la línea no transmite GPS en ese momento (pasa a ratos con la 401/411/421 en Tomé). Se muestra como tal ("sin GPS ahora") y nunca se rellena con la estimación por horario. El Biotrén no tiene GPS y la 302/304 no está en la fuente: esos sentidos no se piden.
- Cuidado con la fuente: caché de 20 s por par en la memoria de la instancia y consultas en vuelo compartidas; tope de 60 consultas por minuto por instancia (aparte de las 30 de los paraderos). Pasado el tope, o si la fuente falla, se sirve lo último del par si tiene menos de 2 min, marcado con su propio `fetchedAt`; si no, `rate_limited` o `unavailable`. Lo guardado se descarta a los 10 min.
- Pruebas en `api/route-vehicles.test.ts`, con `fetch` simulado y datos inventados. Ninguna prueba ni smoke test consulta la fuente real: en un equipo que tiene `TRANSAPP_PHONE_ID` se corren sin ella (`env -u TRANSAPP_PHONE_ID …`) e interceptando `/api/route-vehicles` con respuestas de ejemplo.

## Despliegue

Configurado para Vercel (`vercel.json`). Ajustes no default: rewrites de `/wiki` y `/wiki/:slug*` hacia `/index.html`, para que el router basado en `pathname` de `src/main.tsx` reciba la ruta y monte la wiki en el cliente (SPA); las funciones `api/stop-arrivals.ts` y `api/route-vehicles.ts` (requieren `TRANSAPP_PHONE_ID` en las variables de entorno del proyecto) y `api/card-balance.ts` (apagada salvo con `BUSAPP_BALANCE_LOOKUP=1`, ver "Tarjeta BusApp"); y `.vercelignore` para que las pruebas de `api/` no se publiquen como funciones.
