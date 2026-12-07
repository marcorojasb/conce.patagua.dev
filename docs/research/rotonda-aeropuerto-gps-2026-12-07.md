# Paradero Rotonda Aeropuerto Carriel Sur: líneas del GTFS, de la fuente en vivo y del GPS — 2026-12-07

Pregunta: la ficha del paradero Rotonda Aeropuerto Carriel Sur (código 4950739, en el acceso al aeropuerto Carriel Sur) muestra muchas líneas en «Llegadas en vivo». ¿Es un error del visor, de la fuente en vivo o del GTFS?

Respuesta corta: **no es un error del cálculo del visor**. Las líneas de más vienen de la fuente en vivo (Transapp/DTPR) y el GPS confirma que pasan por ahí. El que está desactualizado es el GTFS publicado por la DTPR (versión del 28-02-2025): hace parar a la **60K**, que ya no pasa, y no tiene a la **44E**, **60M**, **63G** ni **30Z**, que sí pasan. Lo mismo ocurre en otros ~220 paraderos de la red (ver «Otros paraderos»).

## Qué muestra la ficha y de dónde sale cada parte

El 7-dic-2026 a las 12:45 (hora de Chile):

| Parte de la ficha | Líneas | Fuente |
|---|---|---|
| Encabezado («3 recorridos»), «Recorridos que pasan» y «Próximas pasadas · horario» | 44A, 60K, B02 | GTFS de la DTPR: los viajes que en `stop_times` paran en el paradero 4950739, tal cual |
| «Llegadas en vivo · GPS» | 44A, 44E, 60M, 63G, B02, 30Z (27 filas) y el aviso «63I · pasa cada 30 minutos aprox.» | Lo que la fuente en vivo anuncia para el paradero `P4950739` |

Revisado en el código del visor:

- **Sin paraderos fusionados ni radio de búsqueda.** Los recorridos de un paradero salen de su `stop_id` exacto (`buildStopIndex`, `src/data/routes.ts`), y las llegadas en vivo son la respuesta de la fuente para ese código. Las distancias de 4 a 10 km de algunas filas son la distancia en línea recta de la micro al paradero, no un radio.
- **Sin trazados mal asignados ni sentidos duplicados.** Cada servicio de la fuente («60M», «63G») calza con su sentido del GTFS por el nombre del letrero (`visorServiceName`); el bloque en vivo busca el calce en toda la red a propósito, porque la fuente puede anunciar líneas que el GTFS no hace pasar por el paradero (`live-arrivals-block.tsx`).
- **Las 27 filas** son todas las micros que la fuente anunciaba, hasta ~55 min y contando las que esperaban en la cabecera («sale 13:00»). El visor no agrega ni quita líneas, y tampoco junta las de una misma línea: la 60M aparecía 6 veces.

## Qué dice el GPS

Dos pruebas independientes:

1. **Historia del recolector de velocidad** (propio y privado), 6 y 7 dic 2026 (~70 ciclos de 15 min, domingo en la tarde y lunes en la mañana). Guarda el avance de cada micro en metros sobre el trazado del GTFS de su servicio, solo si iba a menos de 60 m de ese trazado (no guarda coordenadas). Con eso se cuenta qué micros cruzaron el punto del paradero y qué tramos de cada trazado nunca recorrió nadie.
2. **GPS en vivo del visor** (`/api/route-vehicles`, la misma fuente), muestreado cada 45 s durante 35 min el 7 dic (12:47 a 13:22), para 16 servicios de la zona.

| Línea | ¿El GTFS la hace parar aquí? | Fuente en vivo | Historia GPS (6 y 7 dic) | GPS en vivo (35 min, 7 dic) | Conclusión |
|---|---|---|---|---|---|
| 44A | Sí | La anuncia | Cruzaron el punto 12 de las 19 micros del lunes y 9 de 13 del domingo | La más cercana iba a 85 m, en camino | **Pasa** |
| 44E | No: su trazado pasa a 6 m, pero su paradero más cercano está a 500 m | La anuncia | 8 de 17 el lunes, 7 de 13 el domingo | Una pasó a 27 m | **Pasa**. Al GTFS le falta la parada |
| B02 | Sí | La anuncia | Domingo 4 de 4; lunes 1 de 13: ese día la mayoría dejó su trazado unos 3 km antes | En el sentido contrario, dos pasaron a 7 y 18 m | **Pasa**, aunque en día hábil pocas B02 llegan hasta aquí |
| 60K | Sí | No la anuncia | 0 de 13 micros cada día. Su trazado queda vacío del km 21,5 al 24: Tierras Coloradas, Rotonda Aeropuerto, Thomas Jefferson School, Clínica Biobío | 12 micros, ninguna a menos de 500 m: cruzan por dentro de la población, al este | **No pasa**. Error del GTFS |
| 60M (60ZM) | No: su trazado pasa a 1,6 km | La anuncia | Su propio trazado queda vacío 1 km (Janequeo, entre Juan de Dios Rivera y Ventus) | Pasó a 57 m; la 60Z, la misma línea de vuelta, a 73 m | **Pasa**: hace hoy el tramo que el GTFS le da a la 60K |
| 63G (63IG) | No: su trazado pasa a 2,4 km | La anuncia (y la 63I con un aviso) | Los últimos 5,3 km de su trazado, vacíos; la 63I, de vuelta, deja vacíos los km 1 a 4 | Dos pasaron a 11 y 37 m; la 63I, a 103 m | **Pasa**: cambió de recorrido |
| 30Z | No está en el GTFS | La anuncia | No se mide: sin trazado en el GTFS | Tres pasaron a 45, 48 y 72 m | **Pasa**. Es una de las 11 líneas que la fuente sigue y el GTFS no tiene |



## Conclusión

- El visor muestra bien lo que dicen sus dos fuentes: el GTFS en el horario y en «Recorridos que pasan», la fuente en vivo en «Llegadas en vivo». No fusiona paraderos ni amplía la búsqueda.
- La fuente en vivo tiene la red actual. El GTFS de la DTPR (28-02-2025) no: en este paradero sobra la 60K y faltan 44E, 60M, 63G y 30Z. Lo que se ve raro (una ficha que dice «3 recorridos» con seis líneas llegando) es esa diferencia.
- Quien espere la 60K aquí guiándose por «Próximas pasadas · horario» («cada ~5 min») no la va a ver pasar.
- La lista en vivo se hace larga porque muestra cada micro por separado (27 filas, la 60M seis veces). Es una decisión de presentación del visor, no un error de datos.

## Otros paraderos

Con la misma historia GPS se revisó toda la red: cada trazado del GTFS se partió en tramos de 250 m y se contaron las micros distintas que pasaron por cada uno. Un tramo sin micros (o con a lo más el 10 % de las de la mediana de su trazado), con micros antes y después, es un desvío: la línea va hoy por otra calle. Resultado con ~70 ciclos del 6 y 7 dic:

- **31 desvíos a mitad de recorrido**, en 28 sentidos, con **128 paraderos** donde el GTFS hace parar una línea que el GPS no ve pasar.
- **27 finales o comienzos de recorrido** sin micros en 1 km o más, con **124 paraderos**. Estos son menos seguros: cerca de la cabecera la fuente a veces pasa la micro al sentido siguiente antes de que llegue, y el recolector no mide en los terminales. El de la 63G (5,3 km) sí está confirmado en vivo.
- En total, sin repetir, **221 paraderos**.
- 5 tramos más sin paraderos: casi siempre un trazado del GTFS que se aparta más de 60 m de la calle, no un desvío.

Son dos días (domingo en la tarde y lunes en la mañana): un servicio que solo corre a otras horas puede aparecer como desvío. Vale repetirlo con una semana de datos antes de usarlo para corregir algo.

Tramos con paraderos (los nombres, como los trae el GTFS; entre paréntesis el código):

### A mitad de recorrido
| línea · sentido | hacia | km del trazado | micros en el tramo / mediana | paraderos del GTFS en el tramo |
|---|---|---|---|---|
| 10DM · 10M | Los Bloques | 29,75–32,50 | 0 / 6 | 8: B Ohiggins esq Caupolican (40951); Bdo O Higgins esq Calle1 Poniente (40952); Bdo O Higgins esq Colon Poniente (40953)… |
| 10BO · 10O | Pobl. Porvenir | 24,50–25,00 | 0 / 11 | 1: Pedro De Valdivia esq La Mochita (49301) |
| 10CP · 10P | Leonera | 10,25–10,75 | 0 / 5 | 1: Camino A Tumbes esq Los Araucanos (41970) |
| 11EQ · 11E | Talcahuano | 25,50–27,50 | 2 / 26 | 8: Autopista Conce. Talcahuano esq Los Aleites (38536); Gomez Carreno esq Autopista (38537); Autop. entre Los Claves y Los Gladiolos (4838437)… |
| 11EQ · 11E | Talcahuano | 33,50–34,75 | 2 / 26 | 5: Banco Encalada esq Angamos (49361); Banco Encalada esq Baquedano (49362); Banco Encalada esq Esmeralda Norte (49363)… |
| 11FR · 11F | Talcahuano | 26,00–26,75 | 2 / 23 | 3: Las Hortensias esq El Tamarugo Oriente (45089); Las Magnolias esq El Cipres (45090); Las Magnolias esq Los Cerezos (45091) |
| 11FR · 11F | Talcahuano | 34,00–34,75 | 0 / 23 | 3: Banco Encalada esq Baquedano (49362); Banco Encalada esq Esmeralda Norte (49363); Banco Encalada Norte (49364) |
| 11FR · 11R | Porvenir | 8,25–9,00 | 0 / 20 | 3: Las Magnolias esq Los Cerezos (45091); Las Magnolias Los Almendros (42266); Las Hortensias esq El Tamarugo Oriente (45089) |
| 16IV · 16V | Leonera | 8,75–9,75 | 1 / 22 | 6: Volcan Osorno esq Los Saucos Poniente (43329); Volcan Osorno esq Las Palmeras (43330); Volcan Osorno esq El Pehuen (43331)… |
| 30MB · 30B | Penco Lirquen | 2,75–3,25 | 1 / 27 | 2: Las Magnolias esq El Cipres (45090); Las Magnolias Los Almendros (42266) |
| 30RD · 30D | Ríos de Chile | 33,50–36,25 | 3 / 30 | 11: Ruta 150 esq Mirador Lirquen (51120); Rio Bío-Bío esq. Río Llaima Sur (91170); Calle Río Laja con Rio Ñuble (50014)… |
| 30NC · 30N | Industrias | 24,00–28,50 | 0 / 26 | 19: Cristobal Colon esq Canete (49326); Canete esq Chaiten (37425); Liceo Simon Bolivar Norte (37426)… |
| 30QE · 30Q | Higueras | 30,50–31,00 | 1 / 27 | 1: Colon esq Los Geranios (45085) |
| 30RD · 30R | Higueras | 28,25–29,00 | 1 / 31 | 3: Las Hortensias esq El Tamarugo Oriente (45089); Las Magnolias esq El Cipres (45090); Las Magnolias esq Los Cerezos (45091) |
| 32EG · 32E | Lobos Viejos | 1,25–2,50 | 1 / 11 | 7: Río Bío-Bío esq. Río Llaima (50015); Rio Bío-Bío esq. Río Llaima Sur (91170); Río Bío-Bío 3 (O) (91171)… |
| 32EG · 32G | Rios De Chile | 40,00–42,75 | 1 / 10 | 10: Ruta 150 esq Mirador Lirquen (51120); Rio Bío-Bío esq. Río Llaima Sur (91170); Río Bío-Bío 3 (O) (91171)… |
| 32JK · 32J | Lobos Viejos | 0,25–3,50 | 0 / 11 | 12: Liceo Rios de Chile (51119); Ruta 150 esq Mirador Lirquen (51120); Rio Bío-Bío esq. Río Llaima Sur (91170)… |
| 50SU · 50S | Concepción | 1,25–3,75 | 0 / 23 | 7: Juan Antonio Rios esq Igancio Diaz Poniente (42246); Juan Antonio Rios Poniente (38779); Juan Antonio Rios esq Alto Horno Poniente (42247)… |
| 50SU · 50S | Concepción | 7,25–7,75 | 0 / 23 | 3: Las Hortensias esq El Tamarugo Oriente (45089); Las Hortensias esq Alto Horno Poniente (42268); Colegio Los Condores (42269) |
| 50SU · 50U | Higueras - Gaete | 22,50–25,25 | 0 / 23 | 7: Gran Bretana 1200 Poniente (42365); Juan Antonio Rios esq Gran Bretana Oriente (49349); Juan Antonio Rios esq Isla Sta Maria (49350)… |
| 50YP · 50Y | Cosmito | 6,75–7,25 | 1 / 20 | 3: Las Magnolias esq Los Manzanos (42265); Las Magnolias Los Almendros (42266); Las Hortensias esq El Tamarugo Poniente (42267) |
| 60YK · 60K | Sta. Sabina | 21,50–24,00 | 0 / 21 | 5: Tierras Coloradas esq Parques de Carriel (16027103); Rotonda Aeropuerto Carriel Sur (4950739); Av. Jorge Alessandri esq. Thomas Jefferson School (95000)… |
| 60ZM · 60M | Consultorio Sta. Sabina | 6,50–7,50 | 0 / 19 | 6: Juan De Dios Rivera esq Janequeo (39718); Janequeo esq Montriou (39494); Manuel Gutierrez esq Janequeo (39613)… |
| 60XL · 60X | Hualpencillo | 3,00–5,00 | 0 / 24 | 4: El Comercio (42000); Univ. De Las Americas (40977); Jardin de los Carmines 469 (16206049)… |
| 62HM · 62H | Lirquen | 32,25–34,00 | 2 / 25 | 4: Infante esq Blanco (50131); VICTOR ORTALY (50129); Central esq Pje 5 Oriente (39950)… |
| 62HM · 62M | San Vicente | 1,50–3,25 | 0 / 26 | 8: Central Norte (50126); Central esq Pje 7 Oriente (50128); Central esq El Faro Oriente (39949)… |
| 63IG · 63I | Recodo | 1,00–4,00 | 0 / 15 | 11: Juan De Dios Rivera esq Janequeo (39718); Juan De Dios Rivera esq Ongolmo (39719); Juan De Dioss Rivera esq Los Retamos (39720)… |
| 65ER · 65R | Sta. Sabina | 3,75–4,25 | 0 / 33 | 1: Postdam esq La Reconquista (40040) |
| 70G · 70G | Km 10 | 32,75–33,25 | 3 / 39 | 1: Villa Juan Riquelme (N) (50012) |
| 81SC · 81C | Hualqui | 42,00–42,50 | 0 / 11 | 5: La Concepcion esq Colon (49217); Errazuriz esq La Concepcion (49214); Plaza De Hualqui esq Irrarazaval Norte (49249)… |
| 90EJ · 90J | Parque Central | 11,50–12,00 | 0 / 22 | 2: Entrada Av Sta Maria (49517); Rotonda (49511) |

### Al principio o al final del recorrido
| línea · sentido | hacia | km del trazado | micros en el tramo / mediana | paraderos del GTFS en el tramo |
|---|---|---|---|---|
| 02AD · 02A | Mirador del Pacífico | 29,00–30,00 | 0 / 15 | 1: Interior Urba Playa Pingueral (41947) |
| 10JL · 10J | Centinela | 35,50–37,75 | 1 / 15 | 6: San Vicente esq Caleta Coliumo (40546); San Vicente esq Playa El Parron Norte (40547); San Vicente esq Camino Al Litral (40548)… |
| 11EQ · 11Q | Los Bloques | 33,75–35,50 | 0 / 23 | 5: Los Andes esq. Escocia (91142); Nuevo Amanecer esq. Escuela Balmaceda (91143); Calle 1 esq. Pasaje 4 (91144)… |
| 16HK · 16H | San Vicente | 33,75–35,75 | 1 / 22 | 5: Valdivia esq Anibal Pinto (42857); Valdivia 451 (38562); Valdivia esq Tumbes Poniente (38563)… |
| 16IV · 16I | San Vicente | 34,00–37,00 | 2 / 23 | 9: Valdivia esq Anibal Pinto (42857); Valdivia 451 (38562); Valdivia esq Tumbes Poniente (38563)… |
| 16HK · 16K | Leonera | 0,25–3,00 | 0 / 21 | 10: Pedro Montt esq Lautaro (37447); Brasil esq Pedro Montt (40929); Municipalidad De Talcahuano (40946)… |
| 16IV · 16V | Leonera | 0,25–3,00 | 1 / 22 | 10: Pedro Montt esq Lautaro (37447); Brasil esq Pedro Montt (40929); Municipalidad De Talcahuano (40946)… |
| 17AW · 17A | Cerro Verde | 31,00–32,25 | 0 / 29 | 2: Central Sur (91175); C Al Puerto Lirquen Sur (34529) |
| 17MC · 17C | Leonera | 0,25–1,50 | 0 / 13 | 4: Ruta 150 esq. El Manzano (51038); 28 (51037); 27A (51036)… |
| 17MC · 17M | Montahue | 31,50–32,75 | 0 / 14 | 3: Central esq Pje 5 Oriente (39950); Central Sur (91175); C Al Puerto Lirquen Sur (34529) |
| 17AW · 17W | Leonera | 0,25–1,25 | 0 / 29 | 3: Ruta 150 esq. El Manzano (51038); 28 (51037); 27A (51036) |
| 201 · 201R | Santa Juana | 63,00–64,00 | 0 / 13 | 1: Plaza de Armas Santa Juana (20101) |
| 21QB · 21B | Candelaria | 17,25–19,00 | 2 / 23 | 6: Central esq Carlos Condell Norte (35852); Central esq Aviacion Norte (35853); Central esq Ejercito Norte (35854)… |
| 22RC · 22R | U.Bio Bio | 24,75–26,00 | 1 / 10 | 4: Universidad del Biobío (S) 2 (50061); Universidad del Biobío (S) 3 (50062); Av Collao esq P1 Norte (38833)… |
| 30MB · 30M | Industrias | 0,25–4,25 | 0 / 31 | 15: Balmaceda esq David Quiroga (44881); Balmaceda (S) (50028); Liceo Rios de Chile (51119)… |
| 32JK · 32K | Ríos de Chile | 39,25–43,50 | 0 / 12 | 17: Camilo Henriquez esq Pedro Aguirre Cerda (37474); Plaza de Lirquen (44879); Balmaceda esq Malaquias Concha (44880)… |
| 40GN · 40G | Candelaria | 23,75–24,75 | 0 / 19 | 4: Av. Diagonal Biobio esq Av Las Torres (35668); Av Las Torres esq La Marina (35669); Av Las Torres esq Ejercito (35670)… |
| 40GN · 40N | 4 Esquinas | 25,25–26,25 | 0 / 18 | 1: Gran Bretana esq Dinamarca Oriente (49342) |
| 40BP · 40P | 4 Esquinas | 18,25–19,25 | 0 / 18 | 1: Gran Bretana esq Dinamarca Oriente (49342) |
| 43JT · 43T | Hualpencillo | 19,25–20,25 | 0 / 26 | 1: Suecia esq Milan (37442) |
| 44AB · 44B | Hualpencillo | 19,50–20,75 | 0 / 20 | 5: Suecia esq Milan (37442); Chiloe esq Dalcahue (37850); Tarapaca esq Chiloe (32692)… |
| 44EU · 44U | Hualpencillo | 19,75–21,00 | 0 / 20 | 5: Suecia esq Milan (37442); Chiloe esq Dalcahue (37850); Tarapaca esq Chiloe (32692)… |
| 50SU · 50S | Concepción | 16,50–18,25 | 0 / 23 | 5: Av. Paicavi esq. O'Higgins (38281); O'Higgins esq. Orompello (37506); Ex YMCA (45069)… |
| 63IG · 63G | Barrio Norte | 9,25–14,50 | 0 / 15 | 11: Lincoyan esq San Martin (39548); Lincoyan esq Freire (39549); Lincoyan esq Los Carrera (39550)… |
| 70I · 70I | Centinela | 32,50–33,50 | 0 / 41 | 1: Interior Urba Playa Pingueral (41947) |
| 81SC · 81C | Hualqui | 0,25–4,50 | 0 / 11 | 14: Valdivia esq Colon (38560); Mercado (Entre Valdivia y San Martín) (38697); Mirador Cerro David Fuentes (Entre Eugenio Campos y Buin) (38632)… |
| 81SC · 81S | Puerto | 43,75–49,00 | 0 / 11 | 18: Juan Antonio Rios esq Gran Bretana Oriente (49349); Juan Antonio Rios esq Isla Sta Maria (49350); Juan Antonio Rios esq Isla Navarino (49351)… |

## Cómo se repite

- Historia GPS: el recolector de velocidad (repositorio privado) tiene dos consultas de solo lectura en su workflow de informe: `paradero` (qué micros cruzan un paradero y la cobertura del trazado de las líneas que se le pidan) y `tramos` (la revisión de toda la red de arriba).
- GPS en vivo: `/api/route-vehicles?services=60M:R,60K:R,…` del visor público, unos minutos, y comparar las posiciones con los trazados del GTFS.

## Qué se puede hacer en el visor

Nada de esto cambia todavía; quedan como opciones:

1. Juntar en «Llegadas en vivo» las micros de una misma línea y sentido en una fila («60M · 2, 11 y 18 min»): en este paradero, de 27 filas a 7.
2. Marcar en la ficha del paradero, en el horario y en el planificador las líneas que el GPS no ve pasar (la 60K aquí), con una lista que el recolector rehaga cada semana.
3. Sumar esta evidencia a la solicitud de un GTFS al día a la DTPR (`solicitud-feed-oficial-2026-12-04.md`).
