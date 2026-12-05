# Solicitud de feed oficial (GTFS y GTFS-Realtime): borradores (2026-12-04)

Corte: 4-dic-2026. Son dos piezas distintas que se envían por separado:

- **A. Correo a la DTPR**, con copia a la SEREMITT Biobío. Pide colaboración: publicar o dar acceso a GTFS y GTFS-Realtime con licencia. No tiene plazo legal.
- **B. Solicitud por Ley 20.285** a la Subsecretaría de Transportes. Pide documentos y datos que la norma obliga al Ministerio a tener. Tiene plazo legal y amparo.

Marcadores que hay que completar: [NOMBRE], [CORREO], [URL DEL VISOR], [URL DEL REPOSITORIO], [LICENCIA DEL REPOSITORIO] y [CORREO SEREMITT BIOBÍO]. No llevan datos personales del remitente fuera de esos marcadores.

## Destinatarios y canales

| Pieza | A quién | Canal | Por qué ahí |
|---|---|---|---|
| A | División de Transporte Público Regional (DTPR), Subsecretaría de Transportes | **tt@mtt.gob.cl**; copia a **dtpr@mtt.gob.cl** | tt@mtt.gob.cl es la casilla que usan las bases REC0004 y la convocatoria GTFS-RT de 2024. dtpr@mtt.gob.cl figura en la ficha de la licitación 577290-2-LP26 |
| A (copia) | SEREMITT Biobío | [CORREO SEREMITT BIOBÍO]: confirmar en la página oficial; no se encontró una casilla verificada | La SEREMITT elige por oficio la app de tiempo real del perímetro (Res. Ex. 3668/2021, resuelvo 3) |
| B | Subsecretaría de Transportes (incluye la DTPR y la SEREMITT Biobío) | https://www.portaltransparencia.cl/ → «Solicitud de información» → organismo «Subsecretaría de Transportes» | Dueña de los datos según la Res. Ex. 3668/2021 y las bases REC0004 §2.3. Plazo de 20 días hábiles, prorrogable por 10 (art. 14). Si no hay respuesta o se niega, amparo ante el CPLT dentro de 15 días hábiles (art. 24) |

No usar la casilla de carga de datos para proveedores (Res. Ex. 3668, Anexo 1): es solo para que los operadores carguen información.

---

## A. Correo a la DTPR

**Para:** tt@mtt.gob.cl
**CC:** dtpr@mtt.gob.cl; [CORREO SEREMITT BIOBÍO]
**Asunto:** Solicitud de GTFS y GTFS-Realtime del Gran Concepción para un visor cívico de código abierto

> Estimados equipo de la División de Transporte Público Regional:
>
> Les escribo como responsable de un visor cívico de transporte público del Gran Concepción, de código abierto y sin fines de lucro ([URL DEL VISOR]; código en [URL DEL REPOSITORIO], licencia [LICENCIA DEL REPOSITORIO]). El visor usa el GTFS que publica la DTPR (`granconcepcion.zip`, versión «Gran Concepción20250228») y cita a la DTPR como fuente.
>
> Les pido, si es posible:
>
> 1. **GTFS estático vigente** del Gran Concepción, y si existen también de Tomé, Coronel–Lota y Santa Juana, en una URL estable. El calendario del archivo publicado venció el 31-dic-2025 y no encuentro una versión 2026. Si la DTPR sabe qué viajes hacen buses con acceso universal y qué paraderos son accesibles, pido que vengan en `wheelchair_accessible` y `wheelchair_boarding`: hoy vienen vacíos, y solo la 201 separa esos buses (como 201-AU).
> 2. **GTFS-Realtime del Gran Concepción**: VehiclePositions y, si existen, TripUpdates y ServiceAlerts, en una URL estable. La Res. Ex. 1529/2023 ya exige a los operadores enviar GTFS-RT cada 30 segundos, y las bases REC0004 (§3.2.10.6 a) dicen que la DTPR lo entrega al sistema de recaudo. Pido acceso a ese mismo feed, con la frecuencia y el límite de consultas que la DTPR estime.
> 3. **Una licencia explícita** para ambos, idealmente Creative Commons Atribución 4.0 (CC BY 4.0), y la forma de atribución que prefieran.
> 4. **El resultado de la convocatoria de acceso a datos GTFS-RT de 2024**, cuyo resultado esperado era «Disponibilizar la información GTFS-RT de manera pública», y si hay un plan para publicarlo.
> 5. **Un contacto técnico** para avisos de cambios de formato o de URL.
>
> El visor no trata datos personales de pasajeros y muestra la fuente y la fecha de cada dato.
>
> [Opcional: Hoy, para llegadas en vivo, el visor depende de una fuente no oficial ni documentada, que puede cambiar sin aviso. Un feed oficial permitiría dejarla y mostrar a la DTPR como fuente.]
>
> Hay precedentes:
> - la DTPR ya publica el GTFS del Gran Concepción y de Tomé;
> - el DTPM publica el GTFS de Santiago (versión del 14-nov-2026);
> - la Subsecretaría publica en datos.gob.cl los puntos de carga bip!;
> - en la licitación 577290-2-LP26 la DTPR ofreció «acceso a datos GTFSRT del territorio nacional» a los oferentes.
>
> Quedo atento a cualquier condición de uso que necesiten.
>
> Saludos cordiales,
> [NOMBRE]
> [CORREO]

**Adjuntos:** ninguno. Si piden detalle técnico, mandar el enlace al repositorio.

---

## B. Solicitud por Ley 20.285

**Organismo:** Subsecretaría de Transportes
**Forma de entrega preferida:** electrónica, a [CORREO], en formatos abiertos (CSV, ZIP GTFS, PDF con texto).

**Texto de la solicitud** (pegar en el formulario):

> De acuerdo con la Ley N° 20.285, solicito copia de la siguiente información, que obra en poder de la Subsecretaría de Transportes, de su División de Transporte Público Regional (DTPR) o de la SEREMITT de la Región del Biobío:
>
> 1. **GTFS estático.** La versión más reciente del GTFS del perímetro de exclusión del Gran Concepción que tenga la DTPR, publicada o no, y las de Tomé, Lota–Coronel y el servicio Santa Juana–Concepción si existen.
>
> 2. **Entrega de GTFS-RT a terceros.**
>    - El documento, acto o comunicación que define el canal, el formato, la periodicidad y las condiciones de uso con que la DTPR entrega datos GTFS-RT: (a) al operador de recaudo electrónico del Biobío, según la sección 3.2.10.6 letra a) de las bases aprobadas por el Decreto N° 74/2024; y (b) a los oferentes de la licitación 577290-2-LP26, según su Anexo N° 9.
>    - Cualquier licencia o convenio de uso de esos datos.
>
> 3. **Convocatoria GTFS-RT de 2024.** Resultados de la convocatoria de la DTPR para el acceso a datos GTFS-RT de los sistemas de transporte público regionales, con cierre el 28-jun-2024: número de propuestas recibidas, entidades que obtuvieron acceso (solo personas jurídicas), actos o convenios que se firmaron y su estado.
>
> 4. **App de tiempo real del perímetro.** El oficio de la SEREMITT Biobío que eligió la aplicación de tiempo real del perímetro de exclusión del Gran Concepción, de acuerdo con el resuelvo 3 de la Res. Ex. N° 3668/2021.
>
> 5. **Indicadores de operación.** Los indicadores mensuales de la Res. Ex. N° 1247/2015 (tablas 3 a 6: indicadores mensuales, frecuencia, regularidad y puntualidad) del perímetro del Gran Concepción, por servicio y sentido, de septiembre, octubre y noviembre de 2026, en el formato en que se reciben.
>
> 6. **Validaciones agregadas del recaudo.** El número de validaciones por servicio, sentido y hora del perímetro del Gran Concepción desde el 1-dic-2026 hasta la fecha de respuesta, **sin datos personales**: sin nombre ni RUT de conductores, sin identificador de cuenta o tarjeta y sin registros individuales.
>
> 7. **Niveles de servicio del recaudo.** Los informes de niveles de servicio que el operador de recaudo haya entregado según el Anexo N° 8 de esas bases.
>
> 8. **Puntos de venta.** El último registro semanal de puntos de venta y carga que el operador envía según el Anexo N° 4 de esas bases, **sin la columna «Nombre»**: ID, dirección, comuna, ciudad, días, horario, función y estado.
>
> 9. **API para terceros.** Si se implementó la API de la sección 3.2.8 letra g) de esas bases, los actos con que el Ministerio haya autorizado su uso por empresas externas y el procedimiento para pedir esa autorización.
>
> 10. **Buses con acceso universal.** El listado de buses (placa patente única) del perímetro del Gran Concepción y del servicio Santa Juana–Concepción con piso bajo, rampa o espacio para silla de ruedas, con el servicio al que están asignados, según el Registro Nacional de Transporte Público o los antecedentes de cada contrato.
>
> Si alguna parte estuviera sujeta a reserva o afectara derechos de terceros, pido que se entregue el resto, de acuerdo con el principio de divisibilidad (art. 11, letra e). En los puntos 6 y 8 ya excluyo los datos personales (Ley N° 19.628).

**Base para citar si la respuesta es «no existe» o «no se tiene»**: la información pedida es la que las normas obligan a entregar al Ministerio.

- Res. Ex. 3668/2021: la información de los equipos a bordo «podrá ser solicitada y utilizada sin limitación alguna por la Subsecretaría de Transportes»; https://dtpr.gob.cl/wp-content/uploads/2025/12/REX_3668.pdf
- Res. Ex. 1529/2023: GTFS-RT cada 30 s; https://dtpr.gob.cl/wp-content/uploads/2025/12/Rex_Modificacion_3668.pdf
- Res. Ex. 4777/2024: datos operacionales en GTFS-RT; el MTT es dueño de los datos del recaudo; https://dtpr.gob.cl/wp-content/uploads/2025/12/Rex_4777_Modifica_Rex_3668_Tecnologia_Complementaria_PE_OK_DL_firmado_JDL.pdf
- Res. Ex. 1247/2015: entrega mensual de indicadores; https://dtpr.gob.cl/wp-content/uploads/2025/12/ResEx1247.pdf
- Res. Ex. 4241/2026: AVL en línea obligatorio en el PE Gran Concepción; https://dtpr.gob.cl/wp-content/uploads/2026/10/Rex-N%C2%B04240-2026_Mod-Res29-Recaudo-Afectacion_firmado_LDGC.pdf
- Bases REC0004 (Dec. 74/2024): §2.3, §3.2.8 g), §3.2.10.6 a) y Anexos 4, 5, 8 y 9; https://apps.dtpr.cl/ConsultaLicitaciones/Descargar?documentoId=22330155

**Precedentes**:

| Precedente | Qué muestra | Fuente |
|---|---|---|
| GTFS de la DTPR | La DTPR ya publica GTFS del Gran Concepción y de Tomé | https://dtpr.gob.cl/wp-content/uploads/2025/12/granconcepcion.zip |
| GTFS del DTPM | Santiago publica su GTFS vigente (14-nov-2026) | https://www.dtpm.cl/index.php/gtfs-vigente |
| Convocatoria GTFS-RT 2024 | Resultado esperado: «Disponibilizar la información GTFS-RT de manera pública» | https://dtpr.gob.cl/transformacion-tecno/convocatoria-acceso-a-datos-de-especificacion-general-de-feeds-de-transporte-publico-en-tiempo-real-gtfs-rt-general-transit-feed-specification-real-time-de-los-sistemas-de-transporte-publico-en-re/ |
| Licitación 577290-2-LP26 | La DTPR da acceso a GTFS-RT nacional a terceros con un fin acotado | https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=577290-2-LP26 |
| Puntos bip! en datos.gob.cl | La Subsecretaría ya publica puntos de carga (licencia CC BY-NC) | https://datos.gob.cl/dataset/28198 |
| CPLT, decisión C1644-18 (2-ago-2018) | Rechazó un amparo porque la Subsecretaría no tenía los horarios rurales pedidos. Por eso aquí se piden datos que una norma obliga a entregar al Ministerio | buscar «C1644-18» en el buscador de jurisprudencia del CPLT |

**Qué esperar**:

- El punto 6 puede recibir la respuesta de que requiere procesamiento. Si pasa, aceptar un mes o un solo servicio.
- Los puntos 5 y 7 pueden activar el aviso a terceros (art. 20), es decir, a los operadores y al consorcio. Eso suma plazo.
- Si se niega todo o no hay respuesta en 20 días hábiles (más 10 de prórroga), se puede presentar un amparo ante el CPLT dentro de 15 días hábiles.

---

## Después de enviar

- Anotar la fecha y el número de la solicitud en `docs/research/` y en la wiki (`seremitt-dtpr-biobio`, «Transparencia, datos abiertos y contacto»; `gtfs-gran-concepcion`, «Licencia»).
- No publicar en el repo ni en la wiki datos personales que lleguen por error en la respuesta.
- Si llega un feed con licencia, documentar en el README su URL, licencia, frecuencia y atribución, y tratarlo como fuente nueva. Mientras tanto, no reemplaza ni se mezcla con la fuente actual (reglas de `AGENTS.md`).
