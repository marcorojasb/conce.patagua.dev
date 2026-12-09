# Minutos con el GPS en los paraderos — 2026-12-09

Pregunta: en Correos de Chile (37520), en hora punta, la ficha marcaba «llegando» a micros que estaban lejos: una 22E «llegando» a 1,1 km, una 63I a 694 m, y una 20F, una 21B y una 24F a «1 min» a 700–850 m (captura de las 17:55, hora de Chile, 9-dic-2026). ¿Por qué, y cómo se arregla de verdad, para todos los paraderos?

Respuesta corta: **los minutos de la app de Transapp son optimistas cerca del paradero y su «Llegando» no sirve**. Medido en hora punta, cuando la app daba «Llegando» (o 0 min), la micro estaba a más de 2 min en el 53 % de los casos, y la mitad de las veces a 2,2 min o más. El visor ya tenía con qué hacerlo mejor: el GPS de cada micro, su trazado y la velocidad medida en la última hora en cada tramo. Desde ahora los minutos de toda micro que el GPS de su línea ve venir los estima el visor, esté o no en la lista de la app, y una que el GPS ya ve pasada sale de la lista.

## Cómo se midió

- **Como un usuario, contra producción**: el 9-dic de 18:29 a 19:19 (hora de Chile), cada 30 s, la lista de 8 paraderos (`/api/stop-arrivals`), el GPS de sus 94 sentidos (`/api/route-vehicles`) y la velocidad medida (`/api/speeds`). Los paraderos: Correos de Chile (37520), O'Higgins esq. Orompello (37506, el de más líneas), Camino El Patagual hacia Concepción (20318), Autopista Concepción-Talcahuano esq. Jaime Repullo (38535), Banco Encalada esq. Baquedano (49362), Camino a Chiguayante esq. Las Palmas Oriente (42294), Manuel Rodríguez esq. Esperanza Oriente (42276) y Pedro de Valdivia esq. Corina Vargas de Medina (49296). 100 vueltas; ninguna consulta fue rechazada (429 o 403).
- En cada vuelta las mismas respuestas pasaron por las reglas del visor de antes (lo que mostraba producción) y por las nuevas, y se anotó qué decía cada uno de cada micro. Las patentes se guardaron cifradas con una clave que se borró al terminar.
- **Cuándo pasó de verdad** cada micro: del GPS crudo, el momento en que cruzó un punto 30 m antes del paradero por su trazado, interpolado entre dos reportes (de a lo más 5 min entre sí). 30 m y no el paradero mismo porque en los paraderos con mucha gente las micros hacen fila: una 21B esperó 3 min a 13–25 m de Correos de Chile. Con 10 y 20 m las cifras cambian poco.
- Error = lo anunciado menos lo real, en minutos: negativo es anunciarla antes de que llegue. «Típico» es la mediana del error sin signo.

## Qué se vio

Error típico y p90 (sin signo), según cuánto faltaba de verdad para que pasara:

| Faltaba de verdad | App | Ficha de antes | Ficha nueva |
| --- | --- | --- | --- |
| 0–1 min | 1,0 (p90 2,2) | 0,7 (2,0) | 0,4 (1,3) |
| 1–2 min | 1,3 (3,0) | 1,4 (3,1) | 0,7 (2,7) |
| 2–5 min | 2,1 (4,3) | 2,1 (4,4) | 1,0 (4,1) |
| 5–10 min | 3,0 (6,1) | 3,0 (6,3) | 1,6 (4,8) |
| 10–20 min | 3,2 (7,6) | 3,2 (7,5) | 2,2 (6,4) |
| 20–45 min | 4,6 (12,7) | 4,6 (12,7) | 2,9 (9,8) |

Cuántas veces la micro pasó más de 2 min antes de lo anunciado (quien llega justo la pierde) y más de 2 min después (se espera de más):

| Faltaba de verdad | App: antes / después | Ficha nueva: antes / después |
| --- | --- | --- |
| 0–1 min | 15 % / 0 % | 6 % / 0 % |
| 1–2 min | 28 % / 0 % | 13 % / 1 % |
| 2–5 min | 32 % / 21 % | 24 % / 3 % |
| 5–10 min | 33 % / 35 % | 35 % / 6 % |
| 10–20 min | 31 % / 37 % | 45 % / 8 % |
| 20–45 min | 20 % / 59 % | 24 % / 37 % |

- **«Llegando» lejos.** Cuando la app daba «Llegando» o 0 min, la micro estaba a más de 2 min en el 53 % de los casos. La ficha de antes decía «llegando» con la micro a más de 2 min en el 32 %: por el «Llegando» de la app, y por las micros que la app suelta al vencer la hora que ella misma les estimó y que el visor retenía con ese último dato («llegando · a 1,1 km hace 30 s»; `carryUnannounced`, bitácora del 8-dic). Con las reglas nuevas, en el 6 %.
- **El GPS de la fuente también deja fuera micros.** De las micros que la app anunciaba a menos de 10 min, en el 17 % de las consultas la micro no venía en el GPS de su sentido, y casi siempre (94 % de esas veces) venía en una consulta anterior con un GPS de menos de 5 min: la fuente la deja fuera de una consulta y la vuelve a traer en la siguiente. Sin eso, la ficha volvía a los minutos de la app y el mapa borraba la micro 30 s.
- **Cuántas van con minutos del GPS.** De las micros que muestra la ficha a 30 min o menos (sin las que esperan en la cabecera), el 87 % (76 % sin conservar las que el GPS deja fuera de una consulta) lleva minutos del visor con el GPS; el resto son micros sin patente, que el GPS no ve o que van por un trecho sin velocidad medida.
- **Los minutos del visor salieron largos con el tráfico bajando.** Con micros a 5–20 min, el visor las anunció en la mediana 1,1–1,7 min más tarde de lo que pasaron, y cada vez más a medida que terminaba la hora punta: con micros a 5–10 min, +0,4 min entre 18:29 y 18:44, +1,4 entre 18:44 y 18:59 y +2,4 entre 18:59 y 19:19. La velocidad es la de la última hora, que en ese rato todavía traía el taco de las 18:00. Por eso, con micros a 10–20 min, la ficha nueva acierta más en promedio pero dice más veces que una micro viene más tarde de lo que viene (tabla de arriba). Se probó corregir la velocidad con cómo iban en ese momento las micros que se acercan al paradero (la mediana, entre lo que la velocidad medida decía que tardarían en el trecho que acababan de hacer y lo que tardaron): baja ese sesgo a la mitad al final de la hora punta, pero empeora el comienzo y las micros a más de 20 min, así que no se usó. Con una sola micro, en vez de la mediana, empeora todo.
- **Ejemplos.** En Correos de Chile a las 18:36:05 la app daba «Llegando» a una 24F a 521 m y a una 40G a 699 m: pasaron a las 18:45:11 y a las 18:43:46 (a esa 24F el visor nuevo le daba 5 min). A las 18:48:45 daba «Llegando» a una 22C a 850 m y a una 63I a 650 m: pasaron 10,9 y 3,4 min después; el visor nuevo les daba 10 y 7 min.
- **Sin GPS sigue lo de la app.** De los 1.422 «llegando» de la ficha nueva, 66 (5 %) eran de micros que el GPS no veía hacía más de 5 min: quedan con el «Llegando» de la app, y en casi todas la micro estaba a más de 2 min. Son la mayor parte de lo que falla.

## Comprobación fuera de hora punta (19:40–20:10)

- La misma medición, con las reglas tal como quedaron (también la micro que la fuente deja fuera de una consulta), en otros 8 paraderos: Lientur esq. Freire (39599), Gómez Carreño esq. Autopista (38537), Banco Encalada Norte (49364), Cno. a Chiguayante esq. Pje. C Oriente (42295), Manuel Rodríguez esq. Sta. María (42277), Veintiuno de Mayo esq. Pto. Saavedra (39643), Av. Alemana Oriente (49300) y Colón esq. Buzo Sobenez (38548). 93 sentidos, 60 vueltas, ninguna consulta rechazada.
- En los mismos anuncios (6.970 con su paso real, a 45 min o menos): error típico de 1,7 min la app (y la ficha de antes, que en estos casos dice lo mismo) y de 0,9 la ficha nueva; p90 de 5,8 y 3,3; la micro pasó más de 2 min antes de lo anunciado en el 35 % y el 19 %, y más de 2 min después en el 10 % y el 5 %.

| Faltaba de verdad | App y ficha de antes | Ficha nueva |
| --- | --- | --- |
| 0–1 min | 0,8 (p90 2,2) | 0,2 (0,6) |
| 1–2 min | 1,0 (3,2) | 0,4 (1,0) |
| 2–5 min | 1,4 (3,9) | 0,6 (1,9) |
| 5–10 min | 1,7 (5,7) | 1,0 (2,6) |
| 10–20 min | 2,9 (7,2) | 1,7 (4,5) |
| 20–45 min | 2,5 (8,7) | 2,6 (8,6) |

- Fuera de hora punta la app exagera menos el «Llegando» (7 % con la micro a más de 2 min, contra 53 % en hora punta) y se equivoca para el otro lado: anuncia las micros más tarde de lo que llegan (mediana +1,0 min). La ficha nueva dijo «llegando» con la micro a más de 2 min en el 3 % de los casos.
- **El «sale HH:MM».** La ficha de antes ponía la hora de salida del viaje que da la app («sale 20:00», del `tripId`) en lugar de sus minutos, como si la micro esperara en la cabecera, y esa hora sale también en micros que ya vienen por el recorrido. En 1.544 anuncios así de micros que el GPS veía venir, la hora de salida erraba por 8,1 min (típico; p90 29) y los minutos del GPS por 1,0 (p90 3,3). En Av. Alemana Oriente a las 19:40, tres micros con «sale 20:00» pasaron a los 4,8, 7,0 y 11,3 min; el visor nuevo les daba 4, 8 y 9. Una que el GPS no ve venir (en la cabecera, o sin GPS) sigue con su hora de salida.
- Con micros a 20–45 min no mejora: la velocidad de la última hora queda lenta mientras baja el tráfico (sesgo +1,9 min). Lo arreglaría una velocidad más reciente (ver «Lo que no se hizo»).
- La distancia de una fila con minutos del GPS era la de su último GPS, que llega con ~45 s de atraso: una 10T salía «llegando · a 676 m» y pasó 40 s después. Desde el mismo PR es la que le falta según esos minutos («a unos 290 m»), lo mismo que dibuja el mapa.

## Qué hace el visor desde ahora

`src/realtime/stop-gps.ts`, «Minutos con el GPS» en `src/realtime/live-arrivals.ts`, y `keepMissingVehicles` en `src/realtime/route-vehicles.ts`. En cada vuelta de la ficha (cada 30 s), después de la lista, se pide el GPS de todos los sentidos del paradero (sin los que nacen o terminan en él), como desde la mañana (bitácora `llegadas-que-la-app-omite-2026-12-09.md`), y:

- **Toda micro que el GPS ve venir** (GPS de 5 min o menos, a 60 m o menos de su trazado, en su sentido, fuera de la cabecera y antes del paradero o a 40 m pasándolo) lleva los minutos que estima el visor desde su GPS con la velocidad medida en la última hora en cada tramo, esté o no en la lista (se reconoce por patente). Son minutos en vivo: en verde, sin «~». Lo que decía la app queda guardado (`announcedAt`). Su distancia es la que le falta ahora según esos minutos («a unos 250 m», `gpsMetersNow`): el GPS llega con ~45 s de atraso, y «llegando · a 676 m» (la distancia del último GPS) parecía el mismo error de la app aunque la micro pasara 40 s después.
- **Una que el GPS ve más allá del paradero ya pasó**: sale de la lista aunque la app la siga anunciando o el visor la retuviera.
- **Una que la app no trae** va marcada «no la anuncia la app», como desde la mañana, si llegaría en 30 min; también una que la app dejó de anunciar y el GPS ve venir (antes quedaba con la última hora de la app). Una que la app trae va con la hora del GPS aunque pase de 30 min: en una captura de Correos de Chile, una 20A iba con los 17 min de la app delante de otra a 28 min según su GPS, porque el GPS de la primera la daba a más de 30 y se descartaba; pasaron en el orden contrario.
- **Sin velocidad medida** en al menos el 70 % del camino, la de la lista queda con los minutos de la app y la que la app no trae, con la distancia por el recorrido. A 40 m o menos del paradero ya está en él: «llegando», con o sin medida.
- **Una micro que el GPS de esta consulta no trae** sigue con su última posición mientras no pase de 5 min (lo mismo que una posición vieja que la fuente sí trae), si no aparece en otro sentido. También en el mapa.
- **Sin GPS** (sin patente, o que el GPS no ve) queda lo de la app, como antes: con «~» si la app la da sin GPS, y retenida hasta 3 min si la app la suelta.
- Lo mismo en la isla del paradero seguido, Cerca de ti y el mapa.

## Lo que no se hizo

- **El planificador** sigue con los minutos de la app corregidos por su error medido (`src/lib/journey-live.ts`, PR del 9-dic). Pasarlo a los minutos del GPS queda para después.
- **Una velocidad más reciente.** Lo que corrige de verdad el sesgo de cuando el tráfico cambia rápido es que el recolector dé también la velocidad del último cuarto de hora y el visor la use cuando tenga suficientes micros medidas. Queda para después.
- **Las micros sin GPS** siguen con lo de la app. La lista trae la posición de cada micro, pero no de cuándo es: no se usa para estimar.
- **En fin de semana y de madrugada** no se midió. Fuera de hora punta, ver «Comprobación fuera de hora punta».
