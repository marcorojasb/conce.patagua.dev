# Copia del GTFS de la app Transapp

`gtfs.json` es una copia del GTFS que publica la app Transapp de la DTPR para
el Gran Concepción, con la red vigente desde el 1-09-2026 (calendario hasta el
1-01-2028). El visor saca de aquí las líneas, los recorridos, los paraderos y
el horario de servicio de las micros (`npm run sync:gtfs`,
`scripts/sync-gtfs-official.ts` y `scripts/lib/transapp-gtfs.ts`). La
frecuencia sigue saliendo del programa de 2025 del GTFS oficial de la DTPR.

- **Nunca se consulta Transapp para esto**: ni el sync diario ni el visor. La
  copia sale del recolector privado de velocidades, que guarda cada versión
  nueva que publica Transapp (la mira una vez al día).
- **Se actualiza sola**: el sync diario (`.github/workflows/sync-data.yml`)
  corre `npm run sync:transapp` (`scripts/sync-transapp-gtfs.ts`), que pide la
  última versión al recolector por `/api/app-gtfs` (`worker/app-gtfs.ts` deja
  pasar solo estos campos), la pasa a la forma de este archivo y la revisa
  contra la de hoy (`scripts/lib/transapp-copy.ts`). Solo la reemplaza si:
  no faltan de golpe más del 5 % de los servicios, de los días de cada uno ni
  de los paraderos; cada recorrido tiene trazado y al menos 2 paraderos, todos
  en la lista; los paraderos están en la zona; y el calendario sigue vigente.
  Si algo no cuadra o el recolector no responde, la copia queda como estaba,
  lo demás del sync sigue y la corrida termina en rojo con el motivo. Si con
  la copia nueva `sync:gtfs` falla, se vuelve a la anterior. Una versión que
  no pasa se revisa a mano: `npm run sync:transapp -- --from archivo.json`
  con el export del recolector (workflow «Informe de recolección», consulta
  `gtfs-app`).
- **Qué trae**: por servicio y sentido (el nombre de la fuente en vivo: `02A`
  ida, `02D` regreso, `201I`) y tipo de día (`L` hábil, `S` sábado, `D`
  domingo y festivo), el letrero, el trazado (`shape`, en `shapes` como
  polilínea codificada a 5 decimales), las ventanas de salida desde la cabecera
  (`schedule`, `"06:00:00-21:00:00"`, varias con `|`) y los códigos de
  paradero en orden; y los paraderos con nombre y posición. No trae salidas,
  frecuencias, colores ni operadores.
- **Qué no trae**: identificadores de la app ni de equipos, URLs ni nada
  personal. Una copia nueva tampoco puede traerlos.
- **Líneas nuevas**: un servicio de la copia que ninguna línea usa entra solo
  como línea nueva (`newLineOfService` en `scripts/lib/transapp-gtfs.ts`, el
  inverso del nombre en vivo: `80T` ida y `80C` regreso dan `80T` y `80C`, que
  la regla de `one-way-pairs.ts` junta en `80TC`), con el operador de su
  número si es uno solo y sin frecuencia del programa. `TRANSAPP_NEW_LINES`
  queda para las que piden un ajuste a mano (otro código, operador o
  destino). Un servicio con un nombre de otra forma deja `sync:gtfs` en error.
- **Después**: la red del recolector (`build:network` en su repo) se rehace a
  mano para que siga el GPS de la línea nueva.
