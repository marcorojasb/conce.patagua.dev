# Copia fija del GTFS de la app Transapp

`gtfs.json` es una copia del GTFS que publica la app Transapp de la DTPR para
el Gran Concepción, con la red vigente desde el 1-09-2026 (calendario hasta el
1-01-2028). El visor saca de aquí las líneas, los recorridos, los paraderos y
el horario de servicio de las micros (`npm run sync:gtfs`,
`scripts/sync-gtfs-official.ts` y `scripts/lib/transapp-gtfs.ts`). La
frecuencia sigue saliendo del programa de 2025 del GTFS oficial de la DTPR.

- **Nunca se consulta Transapp para esto**: ni el sync diario ni el visor. La
  copia la bajó el recolector privado de velocidades, que la guarda cuando
  Transapp publica una versión nueva; este archivo se cambia a mano, en un PR.
- **Qué trae**: por servicio y sentido (el nombre de la fuente en vivo: `02A`
  ida, `02D` regreso, `201I`) y tipo de día (`L` hábil, `S` sábado, `D`
  domingo y festivo), el letrero, el trazado (`shape`, en `shapes` como
  polilínea codificada a 5 decimales), las ventanas de salida desde la cabecera
  (`schedule`, `"06:00:00-21:00:00"`, varias con `|`) y los códigos de
  paradero en orden; y los paraderos con nombre y posición. No trae salidas,
  frecuencias, colores ni operadores.
- **Qué no trae**: identificadores de la app ni de equipos, URLs ni nada
  personal. Una copia nueva tampoco puede traerlos.
- **Al cambiarla**: correr `npm run sync:gtfs` y revisar su resumen. Si avisa
  de servicios que ninguna línea usa, sumarlos a `TRANSAPP_NEW_LINES`
  (`scripts/lib/transapp-gtfs.ts`) con su par de ida y regreso.
