# Viaducto Chacabuco: el viraje de Costanera a Esmeralda y lo que vio el GPS — 2026-12-22

Pregunta: con la apertura del viaducto Chacabuco (Puente Bicentenario ↔ Av. Chacabuco), ¿qué micros lo usan y qué cambia en el visor?

Respuesta corta: **ninguna línea tiene el viaducto en su recorrido**. Lo que cambió es el viraje de Costanera a Esmeralda: se eliminó el giro a la izquierda y, desde las 10:00 del 22-dic-2026, los servicios que doblaban ahí entran al acceso del Puente Bicentenario, dan la vuelta y salen por Esmeralda. Desde ahí siguen igual: **ningún paradero cambia**. El GTFS de la app todavía trae el viraje directo, así que el visor lo dibuja así hasta que la app publique el trazado nuevo (la copia se pone al día sola; no se edita a mano).

## El anuncio

- Apertura: martes 22-dic-2026 en la mañana, cerca de las 09:00 (Sabes y Diario Concepción del 22-dic; el MOP la anunció el 21-dic).
- Seremi de Transportes (publicación en X del 22-dic, 09:43, citada por Diario Concepción): «Modificación del viraje desde la Avenida Costanera Cardenal Raúl Silva Henríquez hacia calle Esmeralda», desde las 10:00, para «ocho servicios». Su tabla trae siete: Nueva Llacolén 20J, Riviera Biobío 21Q, San Pedro 22J, 22R y 22S, Las Golondrinas 40N y Rengo Lientur 63G. Su mapa dibuja el tramo nuevo como una vuelta por el acceso al puente.
- Prensa: Diario Concepción (siguen por la pista derecha de Costanera, acceden al Puente Bicentenario y salen por Esmeralda) y Sabes (se eliminó el viraje a la izquierda de Costanera a Esmeralda).

## Lo que vio el GPS

Dos fuentes, las de siempre:

1. **Recolector** (privado): las posiciones de cada micro a más de 60 m de su trazado (`away_positions`). Como ningún trazado pasa por el viaducto, toda micro sobre él queda ahí. Se cuenta solo al oeste de la vía férrea: entre Padre Hurtado y Prat hay calle a nivel bajo el viaducto y las micros a Tomé (401R, 411R) giran ahí todos los días.
2. **GPS en vivo de toda la red** (`/api/route-vehicles`, la misma fuente del visor), cada 30 s, de 10:00 a 10:27 y de 11:13 a 11:25.

Micros que bajaban por Costanera hacia Esmeralda (servicios del anuncio y la 22X):

| Hora | Por la vuelta | Llegan a Esmeralda sin un reporte en la vuelta | Por el viaducto |
|---|---|---|---|
| hasta 09:45 (recolector) | – | – | 5 (22X, 40N, 22S, 21Q y la 24T, que viene del puente) |
| 10:00–10:27 | 9 | 5 | 1 (22S) |
| 11:13–11:25 | 2 | 1 | 0 |

- «Por la vuelta»: un reporte al oeste de Costanera, en el acceso al puente, antes de llegar a Esmeralda. Con un reporte cada ~30 s, una micro puede hacer la vuelta entre dos reportes.
- Las 5 de antes de las 10:00 siguieron por el viaducto hasta Chacabuco, sin pasar por Esmeralda. El detector de desvíos del recolector lo marcó solo en el paradero 39546 (Esmeralda esq. Nueva Costanera; 21Q, 22S, 24T y 40N) de 09:33 a 09:51.
- La **22X**, de la misma empresa que la 22J, 22R y 22S, también baja por Costanera y da la vuelta: es probablemente el octavo servicio del anuncio.
- Ninguna micro bajó por el viaducto hacia el puente.
- La 24T viene del puente y ya bajaba a Esmeralda por el acceso: sigue igual. La 23C/23H va por Costanera ↔ Los Carrera: sin cambio.

## En el visor

- Paraderos: el primero de estos servicios en Esmeralda es el 39546, después de donde la vuelta vuelve a Esmeralda. No se pierde ninguno.
- Trazado: la copia del GTFS de la app (versión `b78ba198`, 17-dic-2026) trae el viraje directo. Cuando la app publique la vuelta, entra sola con el sync diario.
- Artículo del wiki: `/wiki/viaducto-chacabuco`.
