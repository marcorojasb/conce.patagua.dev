/**
 * Color de una línea sin `route_color` oficial (las que la DTPR no tiene): un
 * tono fijo por empresa, el mismo cada vez. Lo usan routes.ts para esas
 * líneas y las llegadas en vivo para un recorrido que la app ya anuncia y el
 * GTFS todavía no trae, así la fila tiene el color que tendrá la línea.
 */
export function operatorColor(operator: string | undefined, fallbackSeed: string): string {
  const key = operator ?? fallbackSeed;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  const hue = Math.abs(h) % 360;
  return `hsl(${hue} 70% 45%)`;
}
