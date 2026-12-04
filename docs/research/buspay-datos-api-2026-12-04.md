# BusPay: datos y API según las bases y el contrato (2026-12-04)

Corte: 4-dic-2026. Esta nota trae **solo lo nuevo** frente a `docs/research/buspay-2026-12-02.md` y `docs/research/busapp-tarjeta-2026-12-03.md`. Esas notas tratan el sitio mibusapp.cl y la API de su buscador; esta trata los documentos públicos del contrato y las normas de datos.

**Fuentes** (todas públicas, bajadas como PDF y leídas en texto):

- Bases REC0004, Dec. 74/2024 (18-oct-2024): https://apps.dtpr.cl/ConsultaLicitaciones/Descargar?documentoId=22330155
- Contrato, aprobado por el Dec. Ex. 2186/2026 (3-jun-2026): https://apps.dtpr.cl/ConsultaLicitaciones/Descargar?documentoId=23023850
- Licitación 577290-2-LP26, ficha MercadoPúblico: https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=577290-2-LP26
- Res. Ex. 3668/2021, 1529/2023 y 4777/2024; Res. Ex. 1247/2015; Res. Ex. 4241/2026; términos de Red Regional (enlaces en §4).

**Qué no se hizo**:

- No se consultó ninguna API de mibusapp.cl ni la fuente de GPS en vivo.
- No se copian endpoints de ingesta.
- No se nombran personas: el contrato trae nombre y cédula de representantes, que no se reproducen.

## 1. Resumen

- **No hay API pública ni datos abiertos del recaudo**, ni compromiso de publicarlos. Las bases y el contrato no dicen «datos abiertos», SIRI, NeTEx ni tarifas en formato GTFS.
- **Las bases sí piden una API para terceros**, pero «previa autorización del Ministerio» (§3.2.8 g). Quien decide si alguien externo usa datos o funciones del recaudo es el MTT, no el consorcio.
- **El MTT es «dueño exclusivo»** de toda la información del recaudo. El operador no puede compartir información del sistema sin autorización del Ministerio (§2.3).
- **El recaudo consume GTFS-RT de la DTPR** («servicios centrales de la DTPR»; §3.2.10.6 a). El feed existe y alimenta un sistema en producción, pero es interno.
- **El MTT ya recibe** el registro semanal de puntos de venta (Anexo 4) y cada transacción, exitosa o no (Anexo 5). El Anexo 5 trae datos personales: nombre y RUT del conductor e ID de la cuenta del usuario. Solo se puede pedir agregado.
- **Consecuencia para el visor**: `api/card-balance.ts` sigue apagada. Para activarla haría falta autorización escrita del MTT (§3.2.8 g y §2.3), además de la del consorcio. La nota del 3-dic pedía solo la de Busmatick.

## 2. Bases REC0004: citas textuales

**§2.3 Propiedad de la información**

> «El operador de Recaudo Electrónico deberá enviar, transmitir y poner a disposición la totalidad de esta información con el fin de que el Ministerio tenga acceso bajo los estándares y definiciones que éste determine y para los fines que estime conveniente.»

> «El Ministerio de Transportes y Telecomunicaciones será el dueño exclusivo de toda la información generada y/o recolectada por los servicios de Recaudación Electrónica en su totalidad.»

> «…el operador de recaudo no podrá compartir, bajo ningún medio físico o electrónico, información sobre el desarrollo, implementación y operación de los sistemas de recaudo electrónico para la zona de operación que comprende los perímetros de exclusión establecidos en las comunas del Gran Concepción […] sin contar previamente con la autorización del Ministerio.»

La Res. Ex. 4777/2024 copia el mismo texto como §2.1.2 del Anexo 3 de la Res. Ex. 3668 («PROPIEDAD DE LA INFORMACIÓN»).

**§3.2.8 g) API**

> «API: Disponibilizar una API, u otro medio similar, a través del cual una empresa externa pueda utilizar la información o las funcionalidades del sistema de recaudo electrónico, previa autorización del Ministerio.»

**§3.2.10.2 Dimensionamiento**

> «…deberá soportar el acceso al sistema de todas aquellas empresas externas que de común acuerdo y a través de integraciones tecnológicas puedan utilizar la información o funcionalidades del sistema de recaudo electrónico.»

**§3.2.10.4 Almacenamiento**

> «…tanto para datos en tiempo real, como el acceso a datos históricos. Esta última podrá estar disponible de manera off-line, para consulta bajo demanda…»

**§3.2.10.6 Integración con otros sistemas**

- a) AVL de la DTPR:

  > «El operador de recaudo contratado, deberá integrarse con los servicios centrales de la DTPR, los cuales le proporcionarán información asociada a la operación de cada bus a través de los archivos GTFS-RT.»

  > «…la definición del canal de comunicación que se utilizará, así como también, el formato de la transacción de requerimiento para solicitar esta información, su periodicidad y las respectivas credenciales de acceso, serán entregadas al momento de realizar esta implementación.»

  El validador lee `route_id` y `direction_id` del GTFS-RT para completar cada transacción.

- c) App Red Regional: puntos de venta y centros de atención georreferenciados, carga de saldo y boleto QR. Este último va «mediante los protocolos que se definan para su implementación, como por ejemplo una interfaz de programación de aplicaciones (API)». El alcance «será entregada al oferente adjudicado al momento de realizar esta implementación».

- d) Interoperabilidad nacional: el oferente deberá considerar, «en el mediano plazo, integrarse a una "meta capa" que permita la interoperabilidad de los diferentes sistemas de recaudo». No tiene plazo.

**Confidencialidad**

> «Sin perjuicio de lo dispuesto en la Ley N° 20.285 sobre acceso a la información pública, el contratado deberá guardar confidencialidad de todos los antecedentes que conozca con motivo de la ejecución del contrato…»

La reserva obliga al contratista. No cierra el acceso por transparencia a lo que tiene el MTT.

**Anexo 4, registro de puntos de venta (PDV)**

- Semanal, por correo a tt@mtt.gob.cl, con el asunto «Listado de PDV- Recaudo electrónico Región del Biobío, semana SS/AAAA».
- Campos: ID, fecha, fecha de habilitación, nombre, dirección, comuna, ciudad, días, horario, función y estado.
- «el Ministerio podrá exigir el envío de este documento a través de un sistema informático».

**Anexo 5, formato de cada transacción** (exitosas y no exitosas, enviadas a la DTPR):

- Campos GTFS-RT del bus: `timestamp`, `route_id`, `direction_id`, `trip_id`, `license_plate` y posición.
- Datos de la transacción: tipo de tarifa, monto, monto pagado, saldo de la cuenta ABT, tipo de medio de acceso (código QR, entre otros) e ID de transacción.
- Datos personales: «Nombre del Conductor», «Rut del Conductor» e «ID cuenta ABT».
- «Esta estructura de datos puede estar sujeta a cambios de acuerdo a las exigencias del Ministerio.»

Por esos campos, una solicitud solo puede pedir agregados (Ley 19.628).

**Anexo 9, hitos**

- Hito 0: marcha blanca de 30 a 60 días.
- Hito 1: régimen.
- Hito 2, «implementado 45 días después de cumplido el Hito 1»: PDV y centros de atención en Red Regional.
- Hito 3, a 90 días del Hito 1: carga de saldo y boleto QR en Red Regional.
- Hito 4, a 90 días del Hito 1: «medios de acceso EMV y billeteras electrónica».
- «El Ministerio podrá modificar estos hitos de forma coordinada con el operador de recaudo contratado en función de mejorar los tiempos de implementación.»

## 3. Contrato (Dec. Ex. 2186/2026): citas textuales

Cláusula quinta, obligaciones:

- 9) «Proporcionar al MTT, toda la información requerida directamente o que se solicite a través de la Contraparte Técnica…»
- 11) «Compartir dicha información de forma oportuna e íntegra con el Ministerio o quien éste determine.» Se refiere a la información de monitoreo del servicio.
- 12) «…reportar al Ministerio […] el estado de operación del servicio…»

Cláusula octava:

> La operación «deberá iniciar en un plazo que no podrá superar un plazo máximo de 6 meses contado desde la fecha de total tramitación del acto administrativo que apruebe el presente contrato».

Aprobado el 3-jun-2026, ese plazo calza con la marcha blanca del 1-dic-2026 (cálculo).

Multa grave n.º 1:

> «La entrega parcial o discordante de información on-line u off-line […] que afecte la trazabilidad de las transacciones o los indicadores asociados a cálculos del sistema», con un descuento de 10 UF por evento.

El contrato no tiene cláusula sobre API para terceros ni sobre datos abiertos. Lo que obliga a la API es el §3.2.8 g) de las bases, que forman parte del contrato.

## 4. Normas de datos de la DTPR que enmarcan esto

| Norma | Qué dice | Enlace |
|---|---|---|
| Res. Ex. 3668/2021 | La información de los equipos a bordo «podrá ser solicitada y utilizada sin limitación alguna por la Subsecretaría de Transportes […] o quien éste determine». Su Anexo 1 es un canal de **ingesta** para proveedores (con token), no un feed público. | https://dtpr.gob.cl/wp-content/uploads/2025/12/REX_3668.pdf |
| Res. Ex. 1529/2023 | GTFS-RT por ciudad «en un único mensaje cada 30 segundos», las 24 horas; integración AVL con recaudo y conteo de pasajeros. | https://dtpr.gob.cl/wp-content/uploads/2025/12/Rex_Modificacion_3668.pdf |
| Res. Ex. 4777/2024 (2-dic-2024) | Nuevo Anexo 1 (datos operacionales en GTFS-RT) y la cláusula de propiedad del MTT. | https://dtpr.gob.cl/wp-content/uploads/2025/12/Rex_4777_Modifica_Rex_3668_Tecnologia_Complementaria_PE_OK_DL_firmado_JDL.pdf |
| Res. Ex. 1247/2015 | Entrega mensual al MTT de seguimiento, expediciones e indicadores de frecuencia, regularidad y puntualidad (tablas 1 a 6). Sin cláusula de publicación. | https://dtpr.gob.cl/wp-content/uploads/2025/12/ResEx1247.pdf |
| Res. Ex. 4241/2026 (30-sep-2026) | Recaudo obligatorio en el PE Gran Concepción; multa de 5 UF por evento por no enviar AVL en línea. | https://dtpr.gob.cl/wp-content/uploads/2026/10/Rex-N%C2%B04240-2026_Mod-Res29-Recaudo-Afectacion_firmado_LDGC.pdf |
| Términos de Red Regional | Uso personal; «queda prohibida al Usuario la cesión, reproducción, recirculación, retransmisión, comercialización y/o distribución…». La Subsecretaría «podrá solicitar a terceros el análisis de información despersonalizada». | https://dtpr.gob.cl/terminos/ |

## 5. Licitación 577290-2-LP26, «Servicio tecnológico integral Red Regional»

- Subsecretaría de Transportes. Publicada el 8-sep-2026; cierre el 10-nov-2026; **adjudicación el 23-dic-2026** (fecha de la ficha). 28 meses.
- Ficha:
  > «DTPR proporcionará acceso a datos GTFSRT del territorio nacional, según lo establecido en el Anexo N° 9»
  
  Ese acceso es para que los oferentes midan la precisión de sus estimaciones de llegada. Este Anexo 9 es de esta licitación, no el de REC0004.
- Ficha:
  > «Las ofertas técnicas serán de público conocimiento una vez realizada la apertura técnica de las ofertas.»
  
  La apertura fue el 10-nov-2026, así que las ofertas técnicas deberían estar visibles en MercadoPúblico.
- No se leyeron: las bases (Res. Ex. 259/2026) ni ese Anexo 9.

## 6. Qué no se sabe

- Si la oferta técnica de Buspay prometió la API del §3.2.8 g) y con qué alcance.
- Si la Res. Ex. 3552/2025 (respuestas a consultas) cambió el §2.3, el §3.2.8 g) o el Anexo 9. El portal pide un formulario para bajarla; no se bajó.
- Si el MTT ya autorizó a alguna empresa externa.
- El canal y la licencia del GTFS-RT que la DTPR entrega a los oferentes de 577290-2-LP26.
- El texto completo del Dec. 147/2025: está escaneado y no se pasó por OCR.

## 7. Qué vigilar y cuándo

| Cuándo | Qué | Dónde |
|---|---|---|
| Desde ya | Ofertas técnicas de 577290-2-LP26, que la ficha declara públicas tras la apertura: condiciones del acceso a GTFS-RT nacional | MercadoPúblico, ficha 577290-2-LP26 |
| 23-dic-2026 | Adjudicación de 577290-2-LP26 y bases (Res. Ex. 259/2026, Anexo 9) | MercadoPúblico |
| 31-dic-2026 a 30-ene-2027 (cálculo: 30–60 días desde el 1-dic) | Hito 1, régimen. Buscar un acto o aviso que lo declare | portal DTPR, ficha REC0004 (10381); dtpr.gob.cl |
| Hito 1 + 45 días (feb–mar-2027, cálculo) | Hito 2: PDV y centros de atención en Red Regional. Ver si la DTPR publica esos puntos fuera de la app | dtpr.gob.cl; datos.gob.cl |
| Hito 1 + 90 días (mar–abr-2027, cálculo) | Hitos 3 y 4: recarga y QR en Red Regional; EMV y billeteras. Ver si aparece una API documentada | dtpr.gob.cl; mibusapp.cl (solo páginas públicas) |
| 28-feb-2027 | Fin del efectivo (prensa; ya está en `src/lib/bus-payment.ts`) | — |
| Cada semana | El registro de PDV llega al MTT: pedirlo por transparencia sin nombres (ver `solicitud-feed-oficial-2026-12-04.md`) | portaltransparencia.cl |
| 22-oct-2028 | Vencen las boletas de garantía del contrato | contrato |
| Sin fecha | «Meta capa» nacional de interoperabilidad (§3.2.10.6 d) | MTT |

## 8. Qué cambia en el repo

- **Aplicado el 4-dic-2026 en `AGENTS.md` y `README.md`** (tarjeta BusApp): agregar que `api/card-balance.ts` necesita autorización escrita del MTT (bases REC0004 §2.3 y §3.2.8 g), además de la del consorcio, antes de activar `BUSAPP_BALANCE_LOOKUP`.
- **`docs/research/busapp-tarjeta-2026-12-03.md`, pendientes**: cambiar «Pedir a Busmatick / Consorcio Buspay Concepción permiso escrito» por «Pedir autorización al MTT (tt@mtt.gob.cl) y al consorcio (correo del contrato)».
- **Wiki `buspay`**: sección «Datos del recaudo y API» (`wiki-plan.md` §1).
