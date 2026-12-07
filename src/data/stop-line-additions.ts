// Líneas que paran donde el GTFS oficial no las trae.
//
// El GTFS de la DTPR (versión 20250228) no le da a cada línea todos los
// paraderos en que para hoy: en el centro de Concepción y en Talcahuano hay
// líneas que pasan por la puerta de un paradero sin tenerlo en su lista, y el
// paradero queda sin esa línea en la ficha, en el buscador y en el planificador.
// Esta lista las suma, revisadas una por una contra lo que pasa en la calle.
//
// Cada entrada cumplió todo esto en la revisión de STOP_LINE_ADDITIONS_CHECKED:
// - la fuente en vivo anunció micros de la línea en camino al paradero, ya
//   salidas de su cabecera (no las que esperan para salir);
// - el trazado del GTFS de ese sentido pasa a menos de 60 m, por el mismo lado
//   de la calle que las otras líneas que paran ahí;
// - el GPS de las micros la ve pasar por ese tramo al menos la mitad de lo que
//   pasa por el resto de su recorrido (historial guardado del 6 y 7 de
//   diciembre de 2026);
// - queda a más de 600 m del inicio y del final del recorrido (en las
//   cabeceras la fuente puede cambiar el sentido antes de tiempo);
// - la línea no se salta la mayoría de los paraderos de su lado (un expreso
//   puede pasar sin parar).
// Las que la fuente anuncia sin cumplir el resto (otra calle, final de
// recorrido, GPS escaso, servicios que el GTFS no tiene) no entran.
//
// `npm run sync:gtfs` las pone en la lista de paraderos del sentido, en el
// orden del trazado y con el horario estimado entre el paradero anterior y el
// siguiente, y las marca en `extraStopIds`: la ficha del paradero avisa que no
// vienen del GTFS. Si un GTFS nuevo ya las trae, el sync las salta y lo dice.

/** Día de la revisión (fuente en vivo, GPS y GTFS). */
export const STOP_LINE_ADDITIONS_CHECKED = '2026-12-07';

/** [stop_id del GTFS, recorrido (route_short_name), direction_id]. */
export type StopLineAddition = readonly [stopId: string, route: string, directionId: 0 | 1];

export const STOP_LINE_ADDITIONS: readonly StopLineAddition[] = [
  ['38547', '02AD', 0], // Colon esq Manuel Montt
  ['38566', '02AD', 0], // Espana esq Malaquias Concha
  ['38397', '02AD', 0], // Los Araucanos esq Runcamanque  Oriente
  ['40589', '02AD', 0], // Camino Al Litral esq Bahia Inglesa
  ['40932', '02AD', 1], // Valdivia esq Miranda
  ['42854', '02AD', 1], // Valdivia esq Freire Bajo
  ['38718', '02AD', 1], // Colon esq Juan Guillermo Sosa  Poniente
  ['36929', '02AD', 1], // Gibraltar esq Seis Nte
  ['36932', '02AD', 1], // Gibraltar esq Sidney
  ['38545', '02KP', 0], // Colon esq Manuel Zanartu
  ['38547', '02KP', 0], // Colon esq Manuel Montt
  ['38566', '02KP', 0], // Espana esq Malaquias Concha
  ['38395', '02KP', 0], // Los Araucanos 1351  Sur
  ['38397', '02KP', 0], // Los Araucanos esq Runcamanque  Oriente
  ['38501', '02KP', 1], // Colon esq Aga  Poniente
  ['42299', '10AN', 0], // Cno. Chiguayante esq Abraham Romero  Oriente
  ['49295', '10AN', 0], // Cno. A Chiguayate esq Errazuriz  Oriente
  ['38547', '10AN', 0], // Colon esq Manuel Montt
  ['49362', '10AN', 0], // Banco Encalada esq Baquedano
  ['38394', '10AN', 0], // Los Araucanos esq Rucamanque
  ['91150', '10AN', 1], // 12 de Octubre esq. Calle 1
  ['38540', '10BO', 0], // Colon esq Juan Guillermo Sosa
  ['38547', '10BO', 0], // Colon esq Manuel Montt
  ['38394', '10BO', 0], // Los Araucanos esq Rucamanque
  ['40993', '10BO', 1], // Inacap  Poniente
  ['39615', '10BO', 1], // Paicavi esq Paredes
  ['39616', '10BO', 1], // Paicavi esq Brasil  Sur
  ['39617', '10BO', 1], // Paicavi esq Bandera  Sur
  ['39618', '10BO', 1], // Paicavi esq Gral Cruz
  ['39619', '10BO', 1], // Paicavi esq Manuel Bulnes
  ['39620', '10BO', 1], // Paicavi esq Las Heras
  ['38549', '10CP', 0], // Colon esq Itata
  ['38551', '10CP', 0], // Perez Gacitua esq Hualpen
  ['38394', '10CP', 0], // Los Araucanos esq Rucamanque
  ['38539', '10DM', 0], // Colon esq Las Rosas
  ['38540', '10DM', 0], // Colon esq Juan Guillermo Sosa
  ['40540', '10DM', 0], // Tumbes esq Baldomero Lara
  ['40993', '10DM', 1], // Inacap  Poniente
  ['38547', '10JL', 0], // Colon esq Manuel Montt
  ['16705477', '10JL', 0], // Playa Blanca  606
  ['42201', '10JL', 1], // Pedro De Valdivia esq Sanders  Poniente
  ['42233', '10JL', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['91143', '10JL', 1], // Nuevo Amanecer esq. Escuela Balmaceda
  ['38547', '10TK', 0], // Colon esq Manuel Montt
  ['45069', '10TK', 1], // Ex YMCA
  ['37520', '10TK', 1], // Correos de Chile
  ['37523', '10TK', 1], // O Higgins con Lincoyan
  ['37470', '10TK', 1], // O Higgins con Angol
  ['42204', '10TK', 1], // Pedro De Valdivia esq Av. Alemana  Poniente
  ['91151', '10TK', 1], // 12 de Octubre esq. Escocia
  ['91150', '10TK', 1], // 12 de Octubre esq. Calle 1
  ['91145', '10TK', 1], // 12 de Octubre esq. Los Andes
  ['38547', '11EQ', 0], // Colon esq Manuel Montt
  ['38548', '11EQ', 0], // Colon esq Buzo Sobenez
  ['38549', '11EQ', 0], // Colon esq Itata
  ['38551', '11EQ', 0], // Perez Gacitua esq Hualpen
  ['40993', '11EQ', 1], // Inacap  Poniente
  ['42233', '11FR', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['39643', '12QA', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '12QA', 0], // Cristobal Colon esq Maxiahorro
  ['49350', '12QA', 0], // Juan Antonio Rios esq Isla Sta Maria
  ['49351', '12QA', 0], // Juan Antonio Rios esq Isla Navarino
  ['42233', '12QA', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['49203', '12QA', 1], // Manuel Rodriguez esq Francia
  ['42295', '12RB', 0], // Cno. A Chiguayante esq Pje C  Oriente
  ['39643', '12RB', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['49354', '12RB', 0], // Juan Antonio Rios esq Ignacio Diaz  Oriente
  ['42233', '12RB', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['42234', '12RB', 1], // Manuel Rodriguez esq Porvenir  Poniente
  ['49203', '12RB', 1], // Manuel Rodriguez esq Francia
  ['49204', '12RB', 1], // Manuel Rodriguez esq 9 De Abril
  ['49266', '12RB', 1], // Manuel Rodriguez esq Pje 4
  ['49267', '12RB', 1], // Manuel Rodriguez esq Espana
  ['20540213', '12RB', 1], // Esperanza  74
  ['20540214', '12RB', 1], // Esperanza  123
  ['20540215', '12RB', 1], // Esperanza  151
  ['38539', '13GS', 0], // Colon esq Las Rosas
  ['38545', '13GS', 0], // Colon esq Manuel Zanartu
  ['38547', '13GS', 0], // Colon esq Manuel Montt
  ['42233', '13GS', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['38569', '14HT', 0], // Espana esq Juan De La Cruz Tapia
  ['43080', '14HT', 1], // Jorge Montt esq Los Alamos
  ['38530', '16HK', 0], // Mall Plaza Trebol  hacia el Norte (Paradero Sur)
  ['38547', '16HK', 0], // Colon esq Manuel Montt
  ['39614', '16HK', 1], // Paicavi esq Manuel Gutierrez
  ['39617', '16HK', 1], // Paicavi esq Bandera  Sur
  ['39618', '16HK', 1], // Paicavi esq Gral Cruz
  ['39619', '16HK', 1], // Paicavi esq Manuel Bulnes
  ['39620', '16HK', 1], // Paicavi esq Las Heras
  ['42233', '16HK', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['39617', '16IV', 1], // Paicavi esq Bandera  Sur
  ['39618', '16IV', 1], // Paicavi esq Gral Cruz
  ['39619', '16IV', 1], // Paicavi esq Manuel Bulnes
  ['39620', '16IV', 1], // Paicavi esq Las Heras
  ['42206', '16IV', 1], // Cno. A Chiguayante esq Errazuriz  Poniente
  ['42224', '16IV', 1], // Manuel Rodriguez esq Emilio Rojas
  ['42233', '16IV', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['42224', '17AW', 1], // Manuel Rodriguez esq Emilio Rojas
  ['42225', '17AW', 1], // Manuel Rodriguez esq Bolshauzer
  ['42226', '17AW', 1], // Manuel Rodriguez esq Las Condes
  ['42227', '17AW', 1], // Manuel Rodriguez esq Corbeta Chacabuco
  ['42233', '17AW', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['42242', '17AW', 1], // Porvenir esq 12 De Octubre
  ['91155', '17AW', 1], // Italia esq. Potugal
  ['42233', '17MC', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['91155', '17MC', 1], // Italia esq. Potugal
  ['50061', '17OX', 0], // Universidad del Biobío (S) 2
  ['42206', '17OX', 1], // Cno. A Chiguayante esq Errazuriz  Poniente
  ['42242', '17OX', 1], // Porvenir esq 12 De Octubre
  ['91155', '17OX', 1], // Italia esq. Potugal
  ['49262', '18PY', 0], // O60 esq. Periquillo
  ['49263', '18PY', 0], // O60 esq. Juan Antonio Ríos (N)
  ['35729', '18PY', 1], // Av. Collao esq Chiloe
  ['42201', '18PY', 1], // Pedro De Valdivia esq Sanders  Poniente
  ['42233', '18PY', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['35791', '201', 1], // Av. Pedro Aguirre Cerda (Versluys)  Sur
  ['10217', '201', 1], // Pedro de Valdivia esquina San Cristóbal - Lado S
  ['38547', '20JL', 0], // Colon esq Manuel Montt
  ['38530', '20TM', 0], // Mall Plaza Trebol  hacia el Norte (Paradero Sur)
  ['91093', '20TM', 1], // Fresia esq. Pasaje Las Violetas
  ['38547', '20VA', 0], // Colon esq Manuel Montt
  ['38530', '20ZW', 0], // Mall Plaza Trebol  hacia el Norte (Paradero Sur)
  ['91039', '20ZW', 1], // Calle Nueva 1 esq. Calle 10
  ['91040', '20ZW', 1], // Calle Nueva 1 esq. Tucapel
  ['91066', '20ZW', 1], // Las Rosas esq. Central
  ['91066', '22JO', 1], // Las Rosas esq. Central
  ['35523', '22KD', 0], // Rodriguez Aldea esq Pasaje Seis  Sur
  ['35203', '22KD', 1], // Museo Historia Natural
  ['39599', '22KD', 1], // Lientur esq Freire
  ['35766', '22KD', 1], // Las Amazonas esq Segunda Longitudinal
  ['91055', '22KD', 1], // Manuel Rodíguez esq. CESFAM Boca Sur
  ['39599', '22RC', 1], // Lientur esq Freire
  ['91055', '22SN', 1], // Manuel Rodíguez esq. CESFAM Boca Sur
  ['35677', '22XE', 0], // Diagonal Biobio esq Las Torres  Poniente
  ['35668', '22XE', 1], // Av. Diagonal Biobio esq Av Las Torres
  ['35701', '23AQ', 0], // Maipu esq Rengo
  ['35847', '23AQ', 1], // Enrique Soro esq. Los Claveles
  ['49420', '24MF', 0], // Gral Gorostiaga esq Los Lirios
  ['39633', '30MB', 0], // Arturo Prat esq Los Carrera
  ['39642', '30MB', 0], // 21 De Mayo esq Mencia de los Nidos
  ['39643', '30MB', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['39643', '30NC', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['39633', '30NC', 1], // Arturo Prat esq Los Carrera
  ['39633', '30QE', 0], // Arturo Prat esq Los Carrera
  ['45097', '30QE', 0], // Alto Horno esq Taltal
  ['37578', '30QE', 1], // Alemania esq Belgica  Poniente
  ['39633', '30RD', 0], // Arturo Prat esq Los Carrera
  ['39642', '30RD', 0], // 21 De Mayo esq Mencia de los Nidos
  ['49324', '30RD', 0], // Cristobal Colon esq Maxiahorro
  ['50028', '30RD', 1], // Balmaceda (S)
  ['51033', '31DF', 0], // Yerbas Buenas esq Freire
  ['39633', '31DF', 0], // Arturo Prat esq Los Carrera
  ['39643', '31DF', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['38539', '31DF', 0], // Colon esq Las Rosas
  ['38547', '31DF', 0], // Colon esq Manuel Montt
  ['38566', '31DF', 0], // Espana esq Malaquias Concha
  ['42270', '31DF', 1], // Colon esq Petunias  Poniente
  ['42271', '31DF', 1], // Colon esq La Camelia  Poniente
  ['51025', '32EG', 0], // Camino a Penco esq Enlace Penco
  ['39633', '32EG', 0], // Arturo Prat esq Los Carrera
  ['39643', '32EG', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['38546', '32EG', 0], // Colon esq Iquique
  ['38547', '32EG', 0], // Colon esq Manuel Montt
  ['38566', '32EG', 0], // Espana esq Malaquias Concha
  ['42857', '32EG', 1], // Valdivia esq Anibal Pinto
  ['38718', '32EG', 1], // Colon esq Juan Guillermo Sosa  Poniente
  ['38735', '32EG', 1], // Colon esq Los Condores
  ['35691', '32EG', 1], // 21 De Mayo esq Vega Monumental
  ['51105', '32EG', 1], // San Vicente esq Pedro de Ona
  ['51202', '32EG', 1], // Parque Industrial  Oriente
  ['39633', '32JK', 0], // Arturo Prat esq Los Carrera
  ['39634', '32JK', 0], // Arturo Prat esq Las Heras
  ['39643', '32JK', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '32JK', 0], // Cristobal Colon esq Maxiahorro
  ['45097', '32JK', 0], // Alto Horno esq Taltal
  ['42365', '32JK', 0], // Gran Bretana 1200  Poniente
  ['38635', '32JK', 1], // Cristobal Colon 8526
  ['38642', '32JK', 1], // Crsitobal Colon esq Los Escritores
  ['40101', '401', 0], // Av. San Juan Bosco esq Hospital Clinico del Sur
  ['8276831', '401', 0], // Avenida los Carrera  1887
  ['35701', '40BP', 0], // Maipu esq Rengo
  ['35702', '40BP', 0], // Maipu esq Caupolican
  ['50034', '40BP', 0], // Av. San Juan Bosco esq Colegio Salesiano Concepc
  ['39633', '40BP', 1], // Arturo Prat esq Los Carrera
  ['39642', '40BP', 1], // 21 De Mayo esq Mencia de los Nidos
  ['39643', '40BP', 1], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '40BP', 1], // Cristobal Colon esq Maxiahorro
  ['40101', '411', 0], // Av. San Juan Bosco esq Hospital Clinico del Sur
  ['35701', '41CR', 0], // Maipu esq Rengo
  ['35702', '41CR', 0], // Maipu esq Caupolican
  ['39633', '41CR', 1], // Arturo Prat esq Los Carrera
  ['39643', '41CR', 1], // Veintiuno De Mayo esq Pto Saavedra
  ['39231', '41CR', 1], // Trasera Calmar  Oriente
  ['39620', '42FW', 0], // Paicavi esq Las Heras
  ['40903', '42UH', 0], // San Juan Bosco (Lider Collao)
  ['39633', '42UH', 1], // Arturo Prat esq Los Carrera
  ['39643', '42UH', 1], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '42UH', 1], // Cristobal Colon esq Maxiahorro
  ['35702', '43JT', 0], // Maipu esq Caupolican
  ['37300', '43JT', 0], // Santa Sabina
  ['38024', '43JT', 0], // Los Lleuques esq Coihue
  ['39633', '43JT', 1], // Arturo Prat esq Los Carrera
  ['39643', '43JT', 1], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '43JT', 1], // Cristobal Colon esq Maxiahorro
  ['35691', '44AB', 0], // 21 De Mayo esq Vega Monumental
  ['35696', '44AB', 0], // 21 De Mayo esq Argomedo  Poniente
  ['40999', '44AB', 0], // Rengo esq Freire
  ['40998', '44AB', 0], // Rengo esq O'higgins
  ['38024', '44AB', 0], // Los Lleuques esq Coihue
  ['91021', '44AB', 0], // Av. San Sebastián esq. Las Palmas
  ['39633', '44AB', 1], // Arturo Prat esq Los Carrera
  ['39643', '44AB', 1], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '44AB', 1], // Cristobal Colon esq Maxiahorro
  ['39530', '44EU', 0], // Andalien esq Campos Deportivos  Norte
  ['91021', '44EU', 0], // Av. San Sebastián esq. Las Palmas
  ['4950739', '44EU', 0], // Rotonda Aeropuerto Carriel Sur
  ['39633', '44EU', 1], // Arturo Prat esq Los Carrera
  ['39642', '44EU', 1], // 21 De Mayo esq Mencia de los Nidos
  ['39643', '44EU', 1], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '44EU', 1], // Cristobal Colon esq Maxiahorro
  ['38566', '50SU', 1], // Espana esq Malaquias Concha
  ['38568', '50SU', 1], // Espana esq Schuyler
  ['39633', '50YP', 0], // Arturo Prat esq Los Carrera
  ['49354', '50YP', 1], // Juan Antonio Rios esq Ignacio Diaz  Oriente
  ['38566', '50YP', 1], // Espana esq Malaquias Concha
  ['38568', '50YP', 1], // Espana esq Schuyler
  ['38547', '52AD', 0], // Colon esq Manuel Montt
  ['50034', '52AD', 1], // Av. San Juan Bosco esq Colegio Salesiano Concepc
  ['40922', '52AD', 1], // Av. Collao esq Central  Sur
  ['49423', '56VO', 0], // Gral Gorostiaga esq Eloisa Urrutia  Sur
  ['39633', '56VO', 1], // Arturo Prat esq Los Carrera
  ['38537', '56VO', 1], // Gomez Carreno esq Autopista
  ['38547', '56VO', 1], // Colon esq Manuel Montt
  ['39633', '60XL', 0], // Arturo Prat esq Los Carrera
  ['35702', '60XL', 1], // Maipu esq Caupolican
  ['16201786', '60XL', 1], // Alonso Garcia de Ramon  135
  ['39633', '60YK', 0], // Arturo Prat esq Los Carrera
  ['39642', '60YK', 0], // 21 De Mayo esq Mencia de los Nidos
  ['49324', '60YK', 0], // Cristobal Colon esq Maxiahorro
  ['38503', '60YK', 1], // Cristobal Colon esq Pto Saavedra
  ['39628', '60ZM', 0], // Freire esq Lincoyan
  ['51106', '62HM', 0], // San Vicente esq Vicente Perez Rosales
  ['39633', '62HM', 1], // Arturo Prat esq Los Carrera
  ['39643', '62HM', 1], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '62HM', 1], // Cristobal Colon esq Maxiahorro
  ['38539', '62HM', 1], // Colon esq Las Rosas
  ['45097', '62HM', 1], // Alto Horno esq Taltal
  ['49354', '62HM', 1], // Juan Antonio Rios esq Ignacio Diaz  Oriente
  ['38566', '62HM', 1], // Espana esq Malaquias Concha
  ['38674', '62ON', 0], // Colon 3646
  ['38718', '62ON', 0], // Colon esq Juan Guillermo Sosa  Poniente
  ['38735', '62ON', 0], // Colon esq Los Condores
  ['35696', '62ON', 0], // 21 De Mayo esq Argomedo  Poniente
  ['35702', '62ON', 0], // Maipu esq Caupolican
  ['39633', '62ON', 1], // Arturo Prat esq Los Carrera
  ['38539', '62ON', 1], // Colon esq Las Rosas
  ['38540', '62ON', 1], // Colon esq Juan Guillermo Sosa
  ['45097', '62ON', 1], // Alto Horno esq Taltal
  ['38566', '62ON', 1], // Espana esq Malaquias Concha
  ['39624', '63KP', 0], // Freire esq Castellon
  ['39628', '63KP', 0], // Freire esq Lincoyan
  ['39633', '63KP', 0], // Arturo Prat esq Los Carrera
  ['39642', '65DQ', 0], // 21 De Mayo esq Mencia de los Nidos
  ['39633', '65ER', 0], // Arturo Prat esq Los Carrera
  ['39643', '65ER', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['35702', '65ER', 1], // Maipu esq Caupolican
  ['35691', '70F', 1], // 21 De Mayo esq Vega Monumental
  ['35701', '70F', 1], // Maipu esq Rengo
  ['35702', '70F', 1], // Maipu esq Caupolican
  ['50034', '70F', 1], // Av. San Juan Bosco esq Colegio Salesiano Concepc
  ['35826', '70F', 1], // Cesfam Villa Nonguen  Poniente
  ['38718', '70G', 1], // Colon esq Juan Guillermo Sosa  Poniente
  ['38735', '70G', 1], // Colon esq Los Condores
  ['35701', '70G', 1], // Maipu esq Rengo
  ['35702', '70G', 1], // Maipu esq Caupolican
  ['50034', '70G', 1], // Av. San Juan Bosco esq Colegio Salesiano Concepc
  ['38813', '70G', 1], // Chile esq Julio Diestre  Poniente
  ['39642', '70I', 0], // 21 De Mayo esq Mencia de los Nidos
  ['39643', '70I', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '70I', 0], // Cristobal Colon esq Maxiahorro
  ['38547', '70I', 0], // Colon esq Manuel Montt
  ['40589', '70I', 0], // Camino Al Litral esq Bahia Inglesa
  ['39599', '70J', 0], // Lientur esq Freire
  ['39633', '70J', 0], // Arturo Prat esq Los Carrera
  ['39643', '70J', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '70J', 0], // Cristobal Colon esq Maxiahorro
  ['45119', '70J', 0], // Alemparte esq. Benavente
  ['45120', '70J', 0], // Alemparte esq. Río Colorado
  ['38537', '70J', 0], // Gomez Carreno esq Autopista
  ['38547', '70J', 0], // Colon esq Manuel Montt
  ['38550', '70J', 0], // Colon esq Lircay
  ['38547', '70KH', 0], // Colon esq Manuel Montt
  ['38661', '70KH', 1], // Colon esq Hualpen
  ['40993', '70KH', 1], // Inacap  Poniente
  ['39620', '70KH', 1], // Paicavi esq Las Heras
  ['35701', '70KH', 1], // Maipu esq Rengo
  ['35702', '70KH', 1], // Maipu esq Caupolican
  ['50044', '70KH', 1], // Maipú esq. Lientur
  ['50034', '70KH', 1], // Av. San Juan Bosco esq Colegio Salesiano Concepc
  ['35826', '70KH', 1], // Cesfam Villa Nonguen  Poniente
  ['39633', '71ZI', 0], // Arturo Prat esq Los Carrera
  ['39643', '71ZI', 0], // Veintiuno De Mayo esq Pto Saavedra
  ['49324', '71ZI', 0], // Cristobal Colon esq Maxiahorro
  ['42426', '71ZI', 0], // Gran Bretana esq Camino A Lenga
  ['35701', '71ZI', 1], // Maipu esq Rengo
  ['35702', '71ZI', 1], // Maipu esq Caupolican
  ['50044', '71ZI', 1], // Maipú esq. Lientur
  ['50034', '71ZI', 1], // Av. San Juan Bosco esq Colegio Salesiano Concepc
  ['40904', '71ZI', 1], // Maipu esq Plaza Acevedo
  ['35814', '71ZI', 1], // Gral Novoa esq Chacabuco
  ['40993', '80H', 1], // Inacap  Poniente
  ['49266', '80J', 0], // Manuel Rodriguez esq Pje 4
  ['49267', '80J', 0], // Manuel Rodriguez esq Espana
  ['38547', '80J', 0], // Colon esq Manuel Montt
  ['38551', '80J', 0], // Perez Gacitua esq Hualpen
  ['37448', '80J', 0], // Valdivia
  ['49305', '80K', 0], // Pedro De Valdivia esq Alonso De Ercilla
  ['37448', '80K', 0], // Valdivia
  ['38547', '80L', 0], // Colon esq Manuel Montt
  ['39617', '80Z', 1], // Paicavi esq Bandera  Sur
  ['39618', '80Z', 1], // Paicavi esq Gral Cruz
  ['39619', '80Z', 1], // Paicavi esq Manuel Bulnes
  ['39620', '80Z', 1], // Paicavi esq Las Heras
  ['42233', '81SC', 1], // Manuel Rodriguezz esq Esperanza  Poniente
  ['35701', '90EJ', 0], // Maipu esq Rengo
  ['35702', '90EJ', 0], // Maipu esq Caupolican
  ['35201', '90EJ', 1], // Collao (Estadio Ester Roa)
  ['49503', '90EJ', 1], // Arturo Prat esq Manuel Rodriguez
  ['35702', '90YX', 1], // Maipu esq Caupolican
  ['39643', '90YX', 1], // Veintiuno De Mayo esq Pto Saavedra
];
