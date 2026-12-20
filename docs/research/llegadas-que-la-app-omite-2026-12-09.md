# Llegadas que la app deja fuera — 2026-12-09

Pregunta: con el paradero Camino El Patagual hacia Concepción (20318) abierto en «GPS en vivo», la ficha no mostraba una 201 AU que el mapa sí dibujaba más cerca (9-dic-2026, 09:51, hora de Chile). Los paraderos de la 201 ya se habían revisado (#127). ¿Por qué?

Respuesta corta: **la lista de llegadas de la fuente en vivo (la que arma el servidor de la app de Transapp) a veces deja fuera una micro que viene, aunque su GPS siga transmitiendo, en cualquier línea**. El mapa en modo GPS dibuja el GPS de cada línea, no esa lista: por eso mostraba una micro que la ficha no tenía. No eran los paraderos ni las reglas del visor.

## Cómo se midió

- **Toda la red**, con la consulta «anuncios» del recolector: en los 120 paraderos de su muestra, cada vez que el GPS vio a una micro cruzar el paradero, se miró si la app la traía (con cualquier servicio) en las consultas de 2 a 15 min antes, sin los paraderos del primer 15 % del recorrido (ahí la micro espera su salida).
- **En vivo**, el 9-dic de 11:01 a 11:51 contra producción: `/api/stop-arrivals` cada 30 s en 20318 y otros paraderos de la 201, y `/api/route-vehicles` de la 201 y la 201 AU en los dos sentidos: 101 consultas en 20318.

## Qué se vio

- **La app sí trae la 201 AU.** En 4 días, cuando una 201 AU venía hacia Concepción, la app la anunció en 50 de 54 consultas (en los paraderos rurales 20309 y 20313, 15 de 15); la 201 común, en el 88 %. La 201 AU de las 09:51 cruzó Ruta de la Madera esq. Avenida Principal (20309, 11,6 km más allá) a las 10:01: estaba en Patagual cuando se miró.
- **Pasa en toda la red.** En el último día (ya con la red de Transapp, 8-dic 16:00 UTC en adelante), de 45.881 consultas en que el GPS veía venir una micro, la app la traía en 42.947 (94 %): deja fuera a cerca de 1 de cada 16. Las que menos anuncia son las de paraderos cerca del comienzo del recorrido (a 2,5–3 km): la 40B en Bulgaria esq. Finlandia (37580) y la 72W en Av. Inglesa Oriente (49299), ninguna vez; la 42F y la 42U en Gran Bretaña esq. Dinamarca Poniente (42428), 1 de 37 y 1 de 34. En 3 días la cifra era peor (89 %) porque juntaba días con la red vieja de la DTPR, que hacía parar 133 pares paradero-línea donde la red de Transapp no los tiene.
- **Omisiones cortas, de una micro entera.** En 20318 la app dejó fuera una micro que venía en 15 de las 101 consultas, de 30 s a 1,5 min cada vez. Una 201 faltó 1,5 min en todos los paraderos de la 201 a la vez: se cae la micro del cálculo de la app, no un paradero.
- **Minutos pegados.** Esa misma 201 volvió a la lista a las 11:06 con «5 a 7 min» y la app los repitió hasta las 11:15 mientras su GPS avanzaba de 14,3 a 2,9 km; pasó por 20318 a las 11:18. La 201 AU de las 11:00 dijo «6 o 7 min» de 11:38 a 11:48, con su GPS de 13,2 a 3,8 km; pasó cerca de las 11:52.
- **Las reglas del visor no la esconden.** Con las respuestas grabadas pasadas por `liveView`, la ficha muestra todo lo que trae la app, con el símbolo de la 201 AU; `sale HH:MM` y `LATER_SHOWN` no la esconden. Si la ficha ya estaba abierta, `carryUnannounced` retiene hasta 3 min una micro que la app suelta; recién abierta, o si la app nunca la trajo, no hay nada que retener.

## Qué hace el visor desde ahora

`src/realtime/stop-gps.ts`, desde `src/hooks/use-live-arrivals.ts`. En cada vuelta de la ficha (cada 30 s), después de la lista:

- Pide el GPS (`/api/route-vehicles`) de todos los sentidos que pasan por el paradero, sin los que nacen o terminan en él: en una llamada hasta 45 y en dos si son más (O'Higgins esq. Orompello tiene 55). Si la fuente rechaza consultas (la intermediaria responde `rate_limited`), un minuto sin pedir. (La primera versión, de la mañana, pedía de a 8 por vuelta en tandas que rotaban: ver «Sin topes propios», abajo.)
- Una micro de esos sentidos viene si su GPS es de 5 min o menos, está a 60 m o menos de su trazado y en su sentido, fuera de la cabecera (200 m) y antes del paradero o a 40 m pasándolo: las mismas reglas con que el mapa la hace avanzar.
- Si la lista no la trae (por patente), entra en la fila de su línea marcada «no la anuncia la app», con la distancia por el recorrido y los minutos que estima el visor desde su GPS con la velocidad medida en la última hora en cada tramo (`/api/speeds`), con «~» y nunca en verde. Si menos del 70 % del camino tiene velocidad medida, solo la distancia (la regla del planificador). Solo las que llegarían en 30 min. Nunca entra una micro sin GPS ni se repite una que la lista trae. (Esa misma tarde los minutos del visor pasaron a toda micro que el GPS ve venir, en verde: ver `minutos-con-el-gps-2026-12-09.md`.)
- Lo mismo en la isla del paradero seguido, Cerca de ti y el mapa (la micro con su GPS; el globo dice que la app no la anuncia en el paradero).

### Cuánto cuesta

Consultas a la fuente por minuto de una ficha abierta, sin contar las que comparte con otras fichas o con el mapa (la caché es de 20 s por sentido):

| | 20318 (2 sentidos) | mediana (4) | O'Higgins esq. Orompello (55) |
| --- | --- | --- | --- |
| solo la lista de la app | 2 | 2 | 2 |
| todos los sentidos en cada vuelta (lo que se hace) | +4 | +8 | +110 |

De 2.075 paraderos con sentidos que pasan, el 76 % tiene 8 o menos, el 87 % tiene 16 o menos y 47 tienen más de 30. Cada ficha abierta suma una llamada al Worker cada 30 s (dos en los paraderos de más de 45 sentidos): una visita de 5 min con la ficha en vivo pasa de unas 11 a unas 21 llamadas, del tope de 100.000 al día del plan gratis.

## Sin topes propios (9-dic, tarde)

La primera versión pedía de a 8 sentidos por vuelta, en tandas que rotaban, porque `/api/route-vehicles` tenía un tope propio de 60 consultas por minuto por instancia (y `/api/stop-arrivals`, de 30) y se suponía que la fuente frenaría con más. Ese mismo día la sonda de carga del recolector (escalones crecientes hasta el primer 429 o 403) midió que la fuente aguantó unas 790 consultas por minuto con la misma identidad, el GPS de todos los sentidos cada 30 s más todos los paraderos cada 5 min, sin un rechazo ni fallas (GPS p50 ~50 ms, paraderos p50 ~90 ms); lo único raro fue un momento lento, no un límite. No se midió un tope diario ni la hora punta.

Con eso se sacaron los topes propios:

- Las intermediarias no cuentan consultas. Frenan juntas solo si la fuente las rechaza (429 o 403; `api/_transapp.ts`): lo que pida su Retry-After o, sin él, 1 min la primera vez y el doble cada vez que vuelve a rechazar, hasta 15 min, y una respuesta buena lo reinicia. Una fuente lenta o con otras fallas no frena (la misma regla del recolector). Con el freno puesto sirven lo último que guardaron o `rate_limited`.
- `/api/route-vehicles` acepta 45 pares por llamada (antes 16) y los consulta de a 6 a la vez: son los límites del plan gratis de Cloudflare (50 consultas salientes por llamada y 6 conexiones abiertas a la vez), no de la fuente. Más pares van en varias llamadas a la vez, de tamaños parejos (`routeVehiclesBatches`).
- La ficha pide todos los sentidos del paradero en cada vuelta, y el mapa en modo GPS todas sus líneas: ya no hay líneas «sin consultar (tope de 16 sentidos)».

## Comprobación con las respuestas grabadas

Con las 101 respuestas de 20318 y el GPS de esos mismos minutos, la ficha completada muestra las 15 micros que la app dejó fuera. En las dos que se pudieron comparar con su paso real, los minutos del visor quedaron más cerca que los de la app: la 201 que faltó a las 11:05, el visor la daba a ~12 min (la app, al volver a traerla, a 7) y pasó a las 11:18; la 201 AU de las 11:00, a las 11:47:45 el visor daba ~4 min (la app, 7) y pasó cerca de las 11:52. En los demás paraderos de la 201, cada micro sumada era una micro real que venía.

## Lo que no se hizo

- **Recordar en el servidor lo que la app anunció** y devolverlo unos minutos: no sirve si la app nunca la anunció o con la ficha recién abierta, y ya lo hace `carryUnannounced` con la ficha abierta.
- **Usar el GPS que junta el recolector**: no gastaría consultas, pero revisa cada línea una vez por minuto, se detiene si la fuente responde 429 y del recolector no salen patentes ni posiciones (AGENTS.md).
- **Corregir los minutos pegados de la app** y **soltar con el GPS una micro retenida apenas pasa** (`carryUnannounced`): quedaron para después y se hicieron esa misma tarde, con los minutos del GPS para toda micro que el GPS ve venir y fuera la que el GPS ve pasada (`minutos-con-el-gps-2026-12-09.md`).
