# Research BusApp: saldo y recarga de la tarjeta — 2026-12-03

Pedido: un módulo para recargar la tarjeta del sistema y ver su saldo dentro del visor. Esta bitácora registra qué permite hoy mibusapp.cl y qué se hizo. Retoma lo descartado en `buspay-2026-12-02.md` ("Consultar saldo").

## Qué se miró

- Páginas de mibusapp.cl: portada, `/consultar-saldo/`, `/recargar/`, `/medios-de-acceso/`, `/terminos/`, `/privacidad/`, `/servicio-al-cliente/`, y el código Next.js que las arma (chunks de `/_next/static/`).
- API que usan esas páginas: un preflight `OPTIONS` y un `POST` a `/api/public/balance/` con un número inventado (respuesta: "La tarjeta indicada no existe."), y `GET` a `rechargeRules`, `paymentMethods` y `legal-documents` (sin número de tarjeta). Ninguna consulta con un número real.
- Tiendas de apps: BusApp en Google Play (`com.busmatick.busapp_v2`) y App Store (`id6468486390`).

## Hallazgos

| Tema | Qué hay | Consecuencia para el visor |
|------|---------|----------------------------|
| Saldo | `POST /api/public/balance/` con `{"cardNumber": …}`, sin login ni captcha. Responde `{isSuccess, message, codigoResultado, objectResp}`; `objectResp` trae saldo, tipo de tarjeta (`TD`, `TNE`, `TAM`, `DIS`), id de cuenta y los **últimos 3 movimientos con fecha y hora**. Errores: 404 no existe, 423 bloqueada, mensajes "cuenta abt" / "no asociad" / "no habilitad" = no habilitada. | Se puede, pero no es una API publicada para terceros y devuelve datos personales de viaje. |
| CORS | Sin `Access-Control-Allow-Origin`; el preflight redirige (308) a la URL con barra final, y los navegadores rechazan un preflight redirigido. `X-Frame-Options: SAMEORIGIN` y `frame-ancestors 'self'`. | El navegador no puede consultar ni mostrar mibusapp.cl dentro del visor: hace falta una función propia o un enlace. |
| Recarga | `/recargar/?c=<encodeURIComponent(btoa(NÚMERO))>` deja el número escrito en los dos campos, consulta el saldo y lo muestra antes de pagar. Su página de saldo arma ese mismo enlace ("Recargar esta tarjeta"). Recargar como invitado no pide cuenta: correo, monto, medio de pago y aceptar términos. | Un enlace basta para "ver el saldo y recargar" en el sitio oficial, sin que el visor procese el número. |
| Montos | `rechargeRules`: mínimo $580, máximo $25.000 por recarga, saldo máximo $50.000 (su FAQ dice otra cosa: "mínimos de hasta $4.000, sin máximo"). | Se muestran los de la API (`sync:busapp`). |
| Medios de pago | `paymentMethods` hoy: solo "Paga con tu banco" (transferencia). En persona, red Getnet (FAQ). | El visor no arma pagos: el pago es en mibusapp.cl. |
| App | BusApp (Busmatick) en Android e iOS; sin enlaces que abran una pantalla de la app (no hay `assetlinks.json` ni `apple-app-site-association`). | Solo enlaces a las tiendas. |
| Términos y privacidad | Términos §18: "Se autoriza el uso personal de las aplicaciones y funcionalidades conforme a su finalidad"; §13 prohíbe "acceder sin autorización a información de terceros"; §4: el usuario verifica el identificador de la tarjeta y el monto antes de recargar. Privacidad (11-nov-2026): identificadores de tarjeta, recargas y validaciones son datos personales (Ley 19.628 y Ley 21.719, vigente desde el 1-12-2026). | Consultar el saldo desde un servidor propio necesita una decisión explícita, idealmente con permiso de Busmatick. |

## Aplicado al visor

- Herramienta **Tarjeta BusApp** (`?panel=tarjeta`): número en memoria (en el equipo solo si se pide), enmascarado en pantalla; botón "Ver saldo y recargar en mibusapp.cl" con el número en el enlace; "¿Cuánto te alcanza?" con la tarifa urbana; recarga en persona (capa del mapa); enlaces a la app. Entrada también desde la tarifa de cada recorrido ("Tu tarjeta: saldo y recarga").
- **`api/card-balance.ts`, apagada por defecto** (`BUSAPP_BALANCE_LOOKUP=1`): si quien administra el sitio la activa, la herramienta muestra "Consultar saldo" dentro del visor. Devuelve solo el saldo: ni movimientos, ni tipo de tarjeta (dice edad o discapacidad), ni id de cuenta; sin caché ni registros del número; solo desde el propio visor; tope de 20 consultas por minuto por instancia.

## Descartado

- **Formulario de recarga propio** (llamar a `rechargeSubmit` desde el visor): aceptaría los términos en nombre de la persona e iniciaría un pago con la marca de otro; parecería phishing. El pago queda en mibusapp.cl.
- **Historial de viajes**: necesita la cuenta de la persona (token de mibusapp.cl) y son datos de desplazamiento. Se queda en la app oficial.

## Pendiente

- Pedir a Busmatick / Consorcio Buspay Concepción permiso escrito (o una API para terceros) antes de activar `BUSAPP_BALANCE_LOOKUP`, y preguntar si piensan publicar un enlace a la app con el número (deep link) y reglas de tarifa (GTFS fares).
- Confirmar el monto mínimo de recarga (API $580 vs FAQ $4.000).
