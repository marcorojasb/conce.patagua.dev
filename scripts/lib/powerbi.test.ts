import { describe, expect, it } from 'vitest';
import { decodeDsr, parseReportModel, queryBody } from './powerbi.ts';

/** Una respuesta de querydata con estas filas DSR y diccionarios. */
const response = (rows: unknown[], dicts: Record<string, unknown[]> = {}) => ({
  results: [{ result: { data: { dsr: { DS: [{ PH: [{ DM0: rows }], ValueDicts: dicts }] } } } }],
});

describe('decodeDsr', () => {
  it('lee valores, diccionarios, repetidos (R) y nulos (Ø)', () => {
    const rows = decodeDsr(
      response(
        [
          { S: [{ N: 'G0', DN: 'D0' }, { N: 'G1' }, { N: 'G2' }], C: [0, 931, 'Martes'] },
          // Repite la comuna (bit 0) y trae el resto.
          { C: [932, 'Viernes'], R: 1 },
          // Otra comuna, el día nulo (bit 2).
          { C: [1, 940], 'Ø': 4 },
        ],
        { D0: ['Concepción', 'Coronel'] },
      ),
      3,
    );
    expect(rows).toEqual([
      ['Concepción', 931, 'Martes'],
      ['Concepción', 932, 'Viernes'],
      ['Coronel', 940, null],
    ]);
  });

  it('con una sola columna el valor viene con su nombre', () => {
    const rows = decodeDsr(response([{ S: [{ N: 'G0', DN: 'D0' }], G0: 0 }, { G0: 1 }], { D0: ['Ñuble', 'Biobío'] }), 1);
    expect(rows).toEqual([['Ñuble'], ['Biobío']]);
  });

  it('una respuesta sin datos es un error', () => {
    expect(() => decodeDsr({ results: [] }, 2)).toThrow(/sin datos/);
  });
});

describe('parseReportModel', () => {
  it('saca el modelo, el informe y los cuadros de texto', () => {
    const config = JSON.stringify({
      singleVisual: { objects: { general: [{ properties: { paragraphs: [{ textRuns: [{ value: 'Fecha de actualización: agosto 2025' }] }] } }] } },
    });
    const model = parseReportModel(
      JSON.stringify({
        models: [{ id: 7, dbName: 'dataset' }],
        exploration: { report: { objectId: 'report' }, sections: [{ visualContainers: [{ config }] }] },
      }),
    );
    expect(model).toEqual({ datasetId: 'dataset', reportId: 'report', modelId: 7, texts: ['Fecha de actualización: agosto 2025'] });
  });
});

describe('queryBody', () => {
  it('pide las columnas agrupadas y filtra con el texto entre comillas', () => {
    const body = queryBody(
      { datasetId: 'd', reportId: 'r', modelId: 1 },
      [{ name: 'h', entity: 'Hoja2' }],
      [{ source: 'h', property: 'Nombre Región' }],
      [{ column: { source: 'h', property: 'Nombre Región' }, values: ["Libertador General Bernardo O'Higgins"] }],
    ) as { queries: Array<{ Query: { Commands: Array<{ SemanticQueryDataShapeCommand: { Query: { Where: unknown[] } } }> } }>; modelId: number };
    const where = JSON.stringify(body.queries[0].Query.Commands[0].SemanticQueryDataShapeCommand.Query.Where);
    expect(where).toContain("'Libertador General Bernardo O''Higgins'");
    expect(body.modelId).toBe(1);
  });
});
