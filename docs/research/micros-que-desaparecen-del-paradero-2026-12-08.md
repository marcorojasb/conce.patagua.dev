# Micros que desaparecen de la ficha del paradero antes de pasar — 2026-12-08

Pregunta: en modo GPS en vivo, con el paradero Roosevelt (Plaza San Juan Bosco, 49407) abierto, una 24T que todavía no pasaba por él ya no salía en sus llegadas, mientras el paradero siguiente (Av. San Juan Bosco esq. Colegio Salesiano, 50034) sí la mostraba. ¿Por qué?

Respuesta corta: **la fuente en vivo saca a la micro de la lista del paradero apenas vence la hora que ella misma le estimó, no cuando la micro pasa**. Esa hora es optimista cerca del paradero: dice «Llegando» con la micro a 300 o 600 m. El visor reemplazaba la lista con cada respuesta, así que la micro desaparecía también. El paradero siguiente la seguía mostrando porque ahí su hora estimada todavía no vencía.

## Cómo se midió

El 8-dic-2026 (martes festivo) de 11:26 a 12:02 (hora de Chile), contra producción:

- `/api/stop-arrivals` cada 30 s en 6 paraderos con muchas líneas: O'Higgins esq. Salas (37477), Colón esq. Los Geranios (45085), San Martín esq. Lincoyán (42317), Paicaví esq. Manuel Gutiérrez (39614), Roosevelt (Plaza San Juan Bosco) (49407) y Av. San Juan Bosco esq. Colegio Salesiano (50034): 380 consultas.
- `/api/route-vehicles` cada 30 s para cada servicio con una micro a menos de 10 min de alguno de esos paraderos en los 6 min anteriores (hasta 16 pares por consulta).
- Por cada micro que una respuesta traía y la siguiente del mismo paradero ya no (por patente), se proyectaron sobre el trazado GTFS de su sentido el paradero y cada posición GPS posterior de la micro, para saber si ya había pasado. Solo cuentan las posiciones a menos de 60 m del trazado.

## Qué se vio

- **El caso de la 24T.** A las 11:32:00 la fuente anunciaba en 49407 a la 24T patente FXVS87 «Llegando», a 155 m, con la hora estimada vencida hacía 1 s. A las 11:32:30 ya no la traía. Su GPS de ese momento (reportado 32 s antes) la ponía a 13 m de llegar, y 50034 la seguía anunciando («Llegando», a 258 m). Pasó por 49407 en el minuto siguiente.
- **Es la regla, no un caso suelto.** De 419 micros que salieron de la lista de un paradero, 287 salieron «Llegando» o con menos de 200 s (mediana: 15 s de su hora estimada, a 398 m del paradero por el recorrido). La hora estimada vence y la micro sale de la lista, esté donde esté.
- **Y salen antes de llegar.** De las 118 que salieron cerca, no volvieron a aparecer y tuvieron GPS después, 50 seguían antes del paradero (a más de 30 m por el recorrido) después de salir de la lista: la mitad, 47 s o más, y la más lenta, 133 s. Ejemplos: la 40G FFTL54 salió de Paicaví esq. Manuel Gutiérrez a 607 m y un minuto después seguía a 150 m; la 56V KZGP99 salió de 49407 a 567 m y a los 64 s seguía a 179 m.
- **Además parpadea.** 64 de las 287 que salieron cerca y 124 de las 132 que salieron lejos (con «+ de 25 min» o varios minutos) volvieron a aparecer en una consulta posterior: la fuente a veces omite una micro en una respuesta y la vuelve a traer en la siguiente.

## Qué hace el visor desde ahora

`carryUnannounced` (`src/realtime/live-arrivals.ts`): una micro que el dato anterior traía y el nuevo ya no trae (con ningún servicio) sigue en la lista con lo último que se supo de ella hasta que el visor la da por pasada, con la regla de siempre (2 min después de su hora estimada), y nunca más de 3 min desde la última vez que la fuente la anunció. Se reconoce por patente, o por servicio y viaje si no trae patente. La fila dice de cuándo es su distancia («a 155 m hace 40 s»). En el mapa (modo GPS) su posición envejece desde la última vez que la fuente la anunció y, si su línea está en el mapa, vale el reporte de la línea.

Con esa regla, ninguna de las 118 micros medidas desapareció de la lista mientras su GPS todavía estaba antes del paradero. Otras tres, que la fuente soltó y volvió a anunciar al minuto, siguieron antes del paradero más allá de la regla; como volvieron dentro de la retención, en la lista no hubo hueco. El costo: una micro que ya pasó puede seguir como «llegando» hasta 2 min después de su hora estimada, lo mismo que ya pasaba con una micro que la fuente sí seguía anunciando.

## Lo que no se hizo

- Consultar el GPS de la línea de cada micro retenida para soltarla apenas pasa: sumaría una consulta a `/api/route-vehicles` cada 30 s con un paradero abierto (más llamadas al Worker por visita). Si la línea ya está en el mapa en modo GPS, el mapa la dibuja con ese reporte.
- Retener por distancia (más tiempo a la micro más lejana): las que la fuente suelta a más de 1 km con «Llegando» suelen ir fuera de su trazado GTFS (desvíos del cerro La Virgen ese día), y no se puede saber si van a pasar.
