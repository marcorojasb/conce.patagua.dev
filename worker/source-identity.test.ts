import { describe, expect, it } from 'vitest';
import * as entry from './index';
import { SourceIdentity, sourceIdFromEnv } from './source-identity';

describe('worker/source-identity', () => {
  it('presta el identificador del visor sin espacios, o null si no tiene', () => {
    expect(sourceIdFromEnv({ TRANSAPP_PHONE_ID: '  id-de-prueba\n' })).toBe('id-de-prueba');
    expect(sourceIdFromEnv({ TRANSAPP_PHONE_ID: '   ' })).toBeNull();
    expect(sourceIdFromEnv({})).toBeNull();
    expect(new SourceIdentity({}, { TRANSAPP_PHONE_ID: ' id-de-prueba ' }).sourceId()).toBe('id-de-prueba');
    expect(new SourceIdentity({}, {}).sourceId()).toBeNull();
  });

  it('sale del Worker como entrada con nombre, aparte del fetch público', () => {
    // wrangler expone como entrada con nombre cada clase exportada por worker/index.ts.
    expect(entry.SourceIdentity).toBe(SourceIdentity);
    expect(Object.keys(entry.default)).toEqual(['fetch']);
  });
});
