// Lo que Chromium cambia de una impresión a otra del mismo manual, fijado para
// que el mismo manual dé el mismo PDF byte a byte (scripts/build-manual-pdf.ts).
// El workflow manual-pdf.yml sube el PDF a main solo si cambió, y cada subida
// despliega el sitio otra vez: una copia igual con otros bytes es un
// despliegue de más (Workers Builds tiene 3.000 min al mes).
//
// Los dos arreglos mantienen el largo de cada cosa que cambian, así la tabla
// de posiciones del PDF (xref) sigue valiendo sin rehacerla.

/**
 * Chromium escribe la hora de la corrida en /CreationDate y /ModDate. Se
 * cambian por la fecha de la edición ("AAAA-MM-DD"), con el mismo largo.
 */
export function pinPdfDates(pdf: Buffer, editionIso: string): Buffer {
  const stamp = `D:${editionIso.replaceAll('-', '')}000000`;
  const text = pdf.toString('latin1');
  const pinned = text.replace(/\/(CreationDate|ModDate) \(D:(\d{14})([^)]*)\)/g, (_, key: string, _date: string, zone: string) => {
    return `/${key} (${stamp}${zone.replace(/[0-9]/g, '0')})`;
  });
  return Buffer.from(pinned, 'latin1');
}

/**
 * El PDF con etiquetas (tagged) nombra las celdas de las tablas con el número
 * del nodo del DOM: `/ID (node00000092)` y `/Headers [(node00000092)]`. Ese
 * número se corre de una impresión a otra aunque la página sea la misma (del
 * 18 al 20 de diciembre de 2026 hubo tres PDF nuevos con el mismo contenido y
 * solo esos números distintos). Se numeran en el orden en que aparecen, con
 * el mismo ancho: el mismo manual da los mismos nombres.
 */
export function pinStructureIds(pdf: Buffer): Buffer {
  const order = new Map<string, string>();
  const text = pdf.toString('latin1');
  const pinned = text.replace(/\(node(\d+)\)/g, (_, digits: string) => {
    let next = order.get(digits);
    if (next == null) {
      next = String(order.size).padStart(digits.length, '0');
      if (next.length !== digits.length) throw new Error(`Demasiados nodos para ${digits.length} cifras`);
      order.set(digits, next);
    }
    return `(node${next})`;
  });
  return Buffer.from(pinned, 'latin1');
}
