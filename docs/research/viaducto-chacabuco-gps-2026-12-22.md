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
- En esas dos muestras ninguna micro bajó por el viaducto hacia el puente (ver el día completo abajo).
- La 24T viene del puente y ya bajaba a Esmeralda por el acceso: sigue igual. La 23C/23H va por Costanera ↔ Los Carrera: sin cambio.

## El día completo y la mañana siguiente (revisado el 23-dic)

Solo el recolector (`away_positions`, 21-dic 00:00 a 23-dic 09:35). Cada fila cuenta micros vistas al menos una vez en cada lugar (una micro por cuarto de hora), así que son mínimos.

- «Vuelta»: `a ≤ −110 m` y `0 ≤ o ≤ 140 m` en el eje del viaducto (al oeste de Costanera, en el acceso al puente), solo los ocho servicios.
- «Viaducto»: `60 ≤ a ≤ 410 m`, `|o| ≤ 20 m`; a Chacabuco con rumbo ~63°, al puente con rumbo ~243°.

| Día y hora | Por la vuelta | Viaducto a Chacabuco | Viaducto al puente |
|---|---|---|---|
| 21-dic, todo el día (antes de abrir) | 15 | 0 | 0 |
| 22-dic, hasta 10:00 | 16 | 5 | 0 |
| 22-dic, 10:00–14:00 | 47 | 10 | 0 |
| 22-dic, 14:00–18:00 | 44 | 6 | 2 |
| 22-dic, 18:00–23:00 | 29 | 6 | 2 |
| 23-dic, 06:00–09:35 | 31 | 2 | 11 |

- A Chacabuco, desde las 10:00 del 22-dic: 63G (6), 40N (5), 20J (3), 21Q, 22J, 22S y 22X (2 cada una), 22R y 24T (1). Se saltan Esmeralda.
- Al puente: 40G (5), 63I (4), 22C (2), 22D, 24F, 20A y 21B (1). Son micros que van a San Pedro: en vez de bajar a Costanera, toman el viaducto desde Chacabuco.
- El 23-dic, el detector de desvíos marcó el paradero 35225 (Costanera esq. Central Norte), saltado por diez recorridos de 07:03 a 09:21 (de Serrano esq. Chacabuco directo a San Pedro).
- Sin aviso oficial de las bajadas al 23-dic, 10:00: los posts de @TTIBiobio y @MTTBiobio que guarda el recolector solo hablan del viraje a Esmeralda (el 23-dic, 07:49, TTI repite que está prohibido).
- En vivo, 23-dic 10:03–10:11: ninguna micro sobre el viaducto.
- La app sigue con el GTFS `b78ba198` (17-dic).

## En el visor

- Paraderos: el primero de estos servicios en Esmeralda es el 39546, después de donde la vuelta vuelve a Esmeralda. No se pierde ninguno.
- Trazado: la copia del GTFS de la app (versión `b78ba198`, 17-dic-2026; sin cambios el 23-dic) trae el viraje directo. Cuando la app publique la vuelta, entra sola con el sync diario.
- Artículo del wiki: `/wiki/viaducto-chacabuco`.
