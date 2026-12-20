// Lectura de un informe público de Power BI («Publicar en la web»), como el
// Localizador Nacional de Ferias Libres de ODEPA (scripts/fetch-ferias.ts).
//
// Un informe público no tiene API documentada: la página del informe le pide
// los datos a su clúster con la clave del enlace público (el `k` del `r=` de
// app.powerbi.com/view). Aquí se hace lo mismo y nada más:
// - modelsAndExploration: el modelo (dbName = DatasetId), el informe
//   (objectId = ReportId) y los cuadros de texto del informe, de donde sale
//   la fecha de actualización que el informe dice;
// - querydata: una consulta semántica (las columnas pedidas, con filtros) que
//   responde en el formato DSR del informe (decodeDsr).
//
// Con curl y no con fetch, como los demás sync (overpass.ts).

import { spawn } from 'node:child_process';

/** curl con estos argumentos y, si va, este cuerpo; responde lo que sale. */
function curl(args: readonly string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', ['-sS', '-f', '-L', '--compressed', ...args]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (b: Buffer) => {
      stdout += b.toString('utf8');
    });
    child.stderr.on('data', (b: Buffer) => {
      stderr += b.toString('utf8');
    });
    child.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`curl exited ${code}: ${stderr.trim()}`));
    });
    child.on('error', reject);
    child.stdin.end(input ?? '');
  });
}

const headerArgs = (headers: Record<string, string>) => Object.entries(headers).flatMap(([name, value]) => ['-H', `${name}: ${value}`]);

/** GET con estas cabeceras; responde el cuerpo. */
export function curlGetWith(url: string, headers: Record<string, string>, timeoutSec = 60): Promise<string> {
  return curl(['-m', String(timeoutSec), ...headerArgs(headers), url]);
}

/** POST de JSON con estas cabeceras; responde el cuerpo. */
export function curlPostJson(url: string, body: unknown, headers: Record<string, string>, timeoutSec = 60): Promise<string> {
  return curl(['-m', String(timeoutSec), '-X', 'POST', '-H', 'Content-Type: application/json', ...headerArgs(headers), '--data-binary', '@-', url], JSON.stringify(body));
}

/** Un informe público: su clúster y la clave de su enlace público. */
export interface PublicReport {
  /** «https://wabi-south-central-us-api.analysis.windows.net». */
  api: string;
  resourceKey: string;
}

/** Lo que hace falta para consultar el informe, sacado de su definición. */
export interface ReportModel {
  datasetId: string;
  reportId: string;
  modelId: number;
  /** Todos los textos de los cuadros de texto del informe, en orden. */
  texts: string[];
}

/** El modelo y el informe de un informe público, y los textos de sus cuadros de texto. */
export async function readReportModel(report: PublicReport, headers: Record<string, string> = {}): Promise<ReportModel> {
  const raw = await curlGetWith(`${report.api}/public/reports/${report.resourceKey}/modelsAndExploration?preferReadOnlySession=true`, {
    ...headers,
    'X-PowerBI-ResourceKey': report.resourceKey,
  });
  return parseReportModel(raw);
}

/** Lee la respuesta de modelsAndExploration (aparte para probarla sin red). */
export function parseReportModel(raw: string): ReportModel {
  const parsed = JSON.parse(raw) as {
    models?: Array<{ id?: unknown; dbName?: unknown }>;
    exploration?: { report?: { objectId?: unknown }; sections?: Array<{ visualContainers?: Array<{ config?: unknown }> }> };
  };
  const model = parsed.models?.[0];
  const reportId = parsed.exploration?.report?.objectId;
  if (!model || typeof model.dbName !== 'string' || typeof model.id !== 'number' || typeof reportId !== 'string') {
    throw new Error('modelsAndExploration sin modelo o sin informe');
  }
  const texts: string[] = [];
  for (const section of parsed.exploration?.sections ?? []) {
    for (const visual of section.visualContainers ?? []) {
      if (typeof visual.config !== 'string') continue;
      // Cada cuadro de texto: singleVisual.objects.general[].properties.paragraphs[].textRuns[].value.
      for (const m of visual.config.matchAll(/"value":"((?:[^"\\]|\\.)*)"/g)) {
        const text = JSON.parse(`"${m[1]}"`) as string;
        if (text.trim()) texts.push(text.trim());
      }
    }
  }
  return { datasetId: model.dbName, reportId, modelId: model.id, texts };
}

/** Una columna de una tabla del modelo, con el alias de la tabla en la consulta. */
export interface QueryColumn {
  source: string;
  property: string;
}

/** Un filtro «columna en estos valores» (texto). */
export interface QueryIn {
  column: QueryColumn;
  values: readonly string[];
}

const columnExpr = (c: QueryColumn) => ({ Column: { Expression: { SourceRef: { Source: c.source } }, Property: c.property } });

/** El cuerpo de una consulta de querydata: las columnas pedidas, agrupadas, con filtros «en». */
export function queryBody(
  model: Pick<ReportModel, 'datasetId' | 'reportId' | 'modelId'>,
  from: ReadonlyArray<{ name: string; entity: string }>,
  select: readonly QueryColumn[],
  where: readonly QueryIn[] = [],
  top = 30_000,
): unknown {
  const query: Record<string, unknown> = {
    Version: 2,
    From: from.map((f) => ({ Name: f.name, Entity: f.entity, Type: 0 })),
    Select: select.map((c) => ({ ...columnExpr(c), Name: `${c.source}.${c.property}` })),
  };
  if (where.length > 0) {
    query.Where = where.map((w) => ({
      Condition: {
        In: {
          Expressions: [columnExpr(w.column)],
          // Un literal de texto va entre comillas simples, con las simples dobladas.
          Values: w.values.map((v) => [{ Literal: { Value: `'${v.replaceAll("'", "''")}'` } }]),
        },
      },
    }));
  }
  return {
    version: '1.0.0',
    queries: [
      {
        Query: {
          Commands: [
            {
              SemanticQueryDataShapeCommand: {
                Query: query,
                Binding: {
                  Primary: { Groupings: [{ Projections: select.map((_, i) => i) }] },
                  DataReduction: { DataVolume: 4, Primary: { Window: { Count: top } } },
                  Version: 1,
                },
                ExecutionMetricsKind: 1,
              },
            },
          ],
        },
        QueryId: '',
        ApplicationContext: { DatasetId: model.datasetId, Sources: [{ ReportId: model.reportId }] },
      },
    ],
    cancelQueries: [],
    modelId: model.modelId,
  };
}

type DsrValue = string | number | boolean | null;

interface DsrRow {
  /** Esquema de las columnas (viene en la primera fila; DN = diccionario de valores de la columna). */
  S?: Array<{ N?: string; DN?: string }>;
  /** Valores de las columnas que no se repiten ni son nulas, en orden. */
  C?: DsrValue[];
  /** Bits de las columnas que repiten el valor de la fila anterior. */
  R?: number;
  /** Bits de las columnas nulas. */
  'Ø'?: number;
}

/**
 * Las filas de una respuesta de querydata, cada una con `n` columnas en el
 * orden pedido. El formato DSR comprime: una columna que repite el valor de
 * la fila anterior va en el bit R y no en C, una nula en el bit Ø, y el
 * texto de una columna con diccionario (DN) va como índice en ValueDicts.
 */
export function decodeDsr(response: unknown, n: number): DsrValue[][] {
  const ds = (response as { results?: Array<{ result?: { data?: { dsr?: { DS?: unknown[] } } } }> }).results?.[0]?.result?.data?.dsr?.DS?.[0] as
    | { PH?: Array<Record<string, DsrRow[]>>; ValueDicts?: Record<string, DsrValue[]>; IC?: boolean }
    | undefined;
  if (!ds?.PH?.[0]) throw new Error('querydata sin datos (DSR)');
  const dicts = ds.ValueDicts ?? {};
  const key = Object.keys(ds.PH[0]).find((k) => k.startsWith('DM'));
  if (!key) throw new Error('querydata sin filas (DM)');
  const out: DsrValue[][] = [];
  let schema: DsrRow['S'] | undefined;
  let prev: DsrValue[] = Array.from({ length: n }, () => null);
  for (const item of ds.PH[0][key]) {
    if (item.S) schema = item.S;
    // Con una sola columna el valor no va en C sino con el nombre de la columna («G0»).
    const values = item.C ?? (schema ?? []).flatMap((column) => (column.N && column.N in item ? [(item as Record<string, DsrValue>)[column.N]] : []));
    const repeat = item.R ?? 0;
    const nulls = item['Ø'] ?? 0;
    const row: DsrValue[] = [];
    let next = 0;
    for (let i = 0; i < n; i++) {
      if (repeat & (1 << i)) {
        row.push(prev[i]);
      } else if (nulls & (1 << i)) {
        row.push(null);
      } else {
        let value = values[next++] ?? null;
        const dict = schema?.[i]?.DN;
        if (dict && typeof value === 'number') value = dicts[dict]?.[value] ?? null;
        row.push(value);
      }
    }
    prev = row;
    out.push(row);
  }
  return out;
}
