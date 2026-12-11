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

## Al abrir la ficha: la micro que el GPS no trae en esa consulta (20:18–20:43)

- La misma medición, otra vez en los 8 paraderos de la hora punta (94 sentidos, 50 vueltas, ninguna consulta rechazada), con las reglas ya en producción. En 3.153 anuncios con su paso real: error típico de 2,2 min la app y de 1,0 la ficha (p90 de 5,3 y 3,6); con «llegando» la micro estaba a más de 2 min en el 31 % de los casos de la app y en el 1 % de la ficha.
- Quedaba un caso: la primera consulta del GPS deja fuera a algunas micros que la lista sí trae (la fuente omite a cerca del 17 % en cada consulta), y como el visor no las había visto antes, iban con los minutos de la app. En grabaciones de producción de las 20:32–20:33: 9 de 68 micros en vivo en O'Higgins esq. Orompello, 12 de 69 en Autopista Concep Talcahuano esq. Jaime Repullo, 6 de 75 en Banco Encalada esq. Baquedano y 0 de 7 en Correos de Chile. En O'Higgins, una 13S y una 90X salían a «1 min» a 615 y 721 m.
- La lista trae la posición de cada micro, la misma del GPS (252 de 253 micros en 4 paraderos), pero no su hora ni su rumbo. Se le da la hora de la consulta de la lista menos la edad mediana de las posiciones del GPS al consultarlo (las dos salen del mismo servidor de la fuente) y, con eso, los minutos del visor como a cualquier otra.
- En las micros que la primera consulta del GPS dejó fuera y que pasaron durante la medición (24 anuncios de 20 micros): error típico de 2,2 min la app (p90 4,0; pasó más de 2 min antes de lo anunciado en el 20 %, después en el 36 %) y de 0,9 con su posición (p90 2,1; 12 % y 0 %). Con la posición dada por nueva (edad 0) el error sube a 1,3; con 90 s de edad baja a 0,7, pero con 24 casos no se ajustó: queda la mediana, que sale de la misma consulta. El sesgo, +0,7 min (anuncia la micro algo más tarde de lo que pasa), es en parte el de la velocidad de la última hora con el tráfico bajando (+0,3 en todas las micros con GPS en el mismo rato).
- Las mismas grabaciones servidas a producción y a la rama, con el reloj fijo: en O'Higgins, la 90X pasa de «1 min» a 4 min (pasó a los 4,4) y la 13S de «1 min» a 4 min (pasó a los 1,5: esa micro fue más rápido que la velocidad medida de la última hora); en Jaime Repullo, una 32J y una 32E pasan de «llegando» a 1 min (pasaron a los 1,2 y 0,8); en Banco Encalada, una 70J de 7 a 5 min (pasó a los 6,4).
- Resguardos: solo micros en vivo, con patente y posición, en un sentido del paradero que respondió y sin «sale HH:MM» (una con hora de salida puede venir todavía en su viaje anterior, por el otro sentido); nunca se dan por pasadas; y sin rumbo no se usa la posición donde el recorrido pasa dos veces cerca (`passesTwice`: la ida y la vuelta por la misma calle de una vuelta a la manzana), porque no se sabe en cuál de las dos pasadas va: ahí queda lo de la app.

## La micro que ya salió del paradero (10-12-2026)

- Con las tres mediciones juntas (15 paraderos, de 18:29 a 20:43; la salida es cuando la micro pasa 40 m más allá del paradero y la llegada, 30 m antes), de 2.393 «llegando» de la ficha con minutos del GPS, en el 49 % la micro ya había salido del paradero. El 63 % de esos «llegando» tenía la hora que estimó el visor ya pasada: la fila seguía hasta 2 min después de esa hora (lo mismo que se sostiene una de la app) o hasta que un GPS nuevo la mostrara pasada, y el GPS llega con ~45 s de atraso y cada ~30 s.
- Según cuánto había pasado de esa hora (fuera de O'Higgins esq. Orompello, después de las 19:40): con 0–15 s, ya había salido el 52 %; con 15–30 s, el 76 %; con 30–45 s, el 94 %; con 45–60 s, el 97 %. En hora punta (18:29–19:19), con 30–60 s, ya había salido el 90–100 % en Jaime Repullo, Manuel Rodríguez, Las Palmas, Pedro de Valdivia y Banco Encalada, pero solo el 59 % en O'Higgins y el 37 % en Correos de Chile: ahí se forman filas de micros y siguen en el paradero.
- Por eso no sirve un umbral único: hace falta lo que dura la parada en cada paradero. El recolector la mide desde el 10-12-2026 con el GPS de todas las micros (su `lib/dwell.ts`: los segundos entre 30 m antes y 40 m después del paradero, por el trazado) y publica en `/api/speeds` la mediana de la última hora por paradero y la de la red. Con el volcado de Neon del 9-12-2026 de 17 a 20 h (141.673 paradas): mediana de la red 10–11 s; O'Higgins 46 s, Correos de Chile 80 s, Jaime Repullo 7 s, Banco Encalada 6 s, Las Palmas 4 s; 100 paraderos con mediana de 30 s o más, 48 de 45 s o más y 24 de más de 1 min (donde las micros esperan su hora). Las medianas calzan con las de esta medición (O'Higgins 46 contra 48 s, Jaime Repullo 7 contra 8 s).
- La regla: una micro que según su GPS ya llegó se da por ida cuando pasó la mediana de su paradero más 10 s (`stopHoldMs`), aunque la app la siga anunciando, y no vuelve con los minutos de la app. Sobre los mismos 2.393 «llegando», con la mediana del volcado:

| Se da por ida al pasar | «llegando» de micros que ya salieron | Se quitan de las que seguían en el paradero | Se quitan de las que aún venían |
|---|---:|---:|---:|
| (antes) 2 min | 49 % | — | — |
| la mediana | 15 % | 24 % | 8,6 % |
| **la mediana + 10 s** | **24 %** | **11 %** | **3,5 %** |
| la mediana + 20 s | 31 % | 5 % | 1,5 % |
| el p75 | 23 % | 8 % | 6,6 % |

- Las que se quitan y aún venían (el GPS les daba una hora más temprana que la real) vuelven con el GPS siguiente; las que seguían en el paradero estaban al final de su parada. Lo que queda (24 %) es casi todo el atraso del GPS: micros que pasaron antes de la hora que les daba su último GPS, o que salieron dentro de lo que dura la parada; sin un dato más fresco no se puede saber.
- Los porcentajes de la tabla son sobre los «llegando» de antes. Entre los «llegando» que quedan, cerca de un tercio todavía son de micros que ya salieron (24 de cada ~72).
- Las que se quitan mientras siguen en el paradero (54 de 565 en las mediciones del 9-12-2026): les faltaban 9,5 s en la mediana para salir (p75 28 s, p90 55 s). De las 12 que se quedaron más de 1 min, 11 eran micros que la app no anunciaba (en el paradero sin servicio, o esperando): no se les hizo una regla aparte.

### En producción (10-12-2026)

- El recolector publica la parada desde las 00:38 UTC y la ficha la usa desde las 00:57 UTC. La primera foto con un bloque entero de datos (01:00 UTC, 22:00 de Chile) trae 358 paraderos con 5 paradas o más y la red en 9 s: O'Higgins esq. Orompello 33 s, Jaime Repullo 10 s, Banco Encalada 6 s, Las Palmas 4 s. Es lo mismo que midió el arnés con el GPS de esas micros en esa hora (32–34, 10, 5–6 y 4 s).
- Medido en vivo de 21:48 a 22:08 en los mismos 8 paraderos de la hora punta, cada 30 s, con dos fichas por paradero que reciben las mismas respuestas de producción (la regla de antes y la nueva; la nueva, con la parada que mide el arnés hasta que producción la publicó, y desde las 22:02 con la de producción). De 214 «llegando» con minutos del GPS en la ficha de antes, 107 eran de micros que ya habían salido. En la nueva quedaron 137, y 52 de micros idas. Se quitaron 55 de micros idas, 19 que seguían en el paradero y 3 que aún venían, y la app no volvió a mostrar ninguna con sus minutos. Solo con la parada de producción (22:02–22:08): 90 → 52 «llegando», micros idas 52 → 23.
- Captura de O'Higgins esq. Orompello a las 22:03 con las respuestas grabadas de producción servidas a las dos versiones, y lo que hizo cada micro según su GPS de los minutos siguientes: antes, 6 «llegando», 4 de micros que ya se habían ido (una 22C que estuvo detenida 2,5 min en el paradero y se fue 44 s antes, y una 32E que se fue 42 s antes, que la nueva quita; una B02 y una 10K que se fueron 10–20 s antes, cuyo último GPS a la vista las ponía entrando al paradero ~35 s antes, que siguen).

## Qué hace el visor desde ahora

`src/realtime/stop-gps.ts`, «Minutos con el GPS» en `src/realtime/live-arrivals.ts`, y `keepMissingVehicles` en `src/realtime/route-vehicles.ts`. En cada vuelta de la ficha (cada 30 s), después de la lista, se pide el GPS de todos los sentidos del paradero (sin los que nacen o terminan en él), como desde la mañana (bitácora `llegadas-que-la-app-omite-2026-12-09.md`), y:

- **Toda micro que el GPS ve venir** (GPS de 5 min o menos, a 60 m o menos de su trazado, en su sentido, fuera de la cabecera y antes del paradero o a 40 m pasándolo) lleva los minutos que estima el visor desde su GPS con la velocidad medida en la última hora en cada tramo, esté o no en la lista (se reconoce por patente). Son minutos en vivo: en verde, sin «~». Lo que decía la app queda guardado (`announcedAt`). Su distancia es la que le falta ahora según esos minutos («a unos 250 m», `gpsMetersNow`): el GPS llega con ~45 s de atraso, y «llegando · a 676 m» (la distancia del último GPS) parecía el mismo error de la app aunque la micro pasara 40 s después.
- **Una que el GPS ve más allá del paradero ya pasó**: sale de la lista aunque la app la siga anunciando o el visor la retuviera.
- **Una que la app no trae** va marcada «no la anuncia la app», como desde la mañana, si llegaría en 30 min; también una que la app dejó de anunciar y el GPS ve venir (antes quedaba con la última hora de la app). Una que la app trae va con la hora del GPS aunque pase de 30 min: en una captura de Correos de Chile, una 20A iba con los 17 min de la app delante de otra a 28 min según su GPS, porque el GPS de la primera la daba a más de 30 y se descartaba; pasaron en el orden contrario.
- **Sin velocidad medida** en al menos el 70 % del camino, la de la lista queda con los minutos de la app y la que la app no trae, con la distancia por el recorrido. A 40 m o menos del paradero ya está en él: «llegando», con o sin medida.
- **Una micro que el GPS de esta consulta no trae** sigue con su última posición mientras no pase de 5 min (lo mismo que una posición vieja que la fuente sí trae), si no aparece en otro sentido. También en el mapa.
- **Una que el GPS de esta consulta no trae y que el visor no había visto** (al abrir la ficha) va con la posición que trae la lista, con la hora de la consulta de la lista menos la edad mediana del GPS (`listedPositionAt` y `withListedPositions`): ver «Al abrir la ficha».
- **Una que según su GPS ya llegó** se da por ida cuando pasa lo que duran las paradas en ese paradero (la mediana de la última hora que mide el recolector, más 10 s; la de la red si el paradero junta pocas), aunque la app la siga anunciando: ver «La micro que ya salió del paradero». Sin esa medida, hasta 2 min como antes.
- **Sin GPS** (sin patente o sin posición) queda lo de la app, como antes: con «~» si la app la da sin GPS, y retenida hasta 3 min si la app la suelta.
- Lo mismo en la isla del paradero seguido, Cerca de ti y el mapa.

## Lo que no se hizo

- **El planificador** sigue con los minutos de la app corregidos por su error medido (`src/lib/journey-live.ts`, PR del 9-dic). Pasarlo a los minutos del GPS queda para después.
- **Una velocidad más reciente.** Lo que corrige de verdad el sesgo de cuando el tráfico cambia rápido es que el recolector dé también la velocidad del último cuarto de hora y el visor la use cuando tenga suficientes micros medidas. Queda para después.
- **Las micros sin patente o sin posición** siguen con lo de la app.
- **El «llegando» de una micro que ya se fue.** De los «llegando» con minutos del GPS, la micro ya había dejado el paradero (más de 40 m pasado) en el 57 % de los casos fuera de hora punta y en el 46 % en hora punta, y la fila sigue después de que se va 32–40 s en la mediana (p75 48–62 s): es el atraso del GPS (~45 s). En casi todos los paraderos, una micro cuyo último GPS ya la ponía en el paradero se había ido en el 86–100 % de los casos; en O'Higgins esq. Orompello y Correos de Chile en hora punta seguía ahí en el 43 % y el 57 % (filas de micros: pasan 48 y 93 s en la mediana entre 30 m antes y 40 m después del paradero, contra 4–17 s en los demás). Con posiciones cada ~30 s, el momento en que la micro deja el paradero se interpola entre dos reportes: si se quedó detenida después del primero, se fue hasta ~20 s más tarde de lo que se calculó, así que estas cifras exageran algo lo que dura la fila de más. Una regla fija no sirve para los dos casos: hace falta el tiempo en el paradero medido por paradero. Hecho el 10-12-2026 (ver «La micro que ya salió del paradero»); lo que queda es el atraso del GPS. No se cambió la palabra «llegando» (con la hora ya pasada, la micro está en el paradero o recién salió: «pasando» lo diría mejor), porque es un cambio de cómo se lee la ficha y no siempre sería más cierto: en las filas de micros, las que todavía se acercan lento pasan su hora estimada antes de llegar (en la captura de las 22:03, una 20M y una 14T) y saldrían como «pasando».
- **En fin de semana y de madrugada** no se midió. Fuera de hora punta, ver «Comprobación fuera de hora punta».
