import { describe, expect, it } from 'vitest';
import {
  PLATE,
  busOfRow,
  formFields,
  mergeSighting,
  normalizeMake,
  parseRntPage,
  renderRegistry,
  rowsOfGenerated,
  type RegistryBus,
} from './fleet-registry';

// Forma de la respuesta de https://apps.mtt.cl/consultaweb/ (8-dic-2026), con
// datos inventados.
const PAGE = `
<table id="MainContent_tablaDatos" cellspacing="0">
  <tr><th colspan="2">DATOS DEL VEHÍCULO</th></tr>
  <tr><td class="label">Placa Patente</td><td><span id="MainContent_patenteT">ZZZZ99</span></td></tr>
  <tr><td class="label">Fecha de Entrada RNT</td><td><span id="MainContent_FechaIngresoRNT">19-05-2026</span></td></tr>
  <tr><td class="label">Tipo de Servicio</td><td><span id="MainContent_tipo_servicio">P&#218;BLICO - URBANO BUS CORRIENTE</span></td></tr>
  <tr><td class="label">Capacidad</td><td><span id="MainContent_capacidad"> </span></td></tr>
  <tr><td class="label">Estado de Vehículo</td><td><span id="MainContent_estado_vehiculo">VIGENTE</span></td></tr>
  <tr><td class="label">Región</td><td><span id="MainContent_region">8</span></td></tr>
  <tr><td class="label">Año de fabricación</td><td><span id="MainContent_anio_fabricacion">2025</span></td></tr>
  <tr><td class="label">Marca(**)</td><td><span id="MainContent_marca">ZHONG TONG</span></td></tr>
  <tr><td class="label">Modelo(**)</td><td><span id="MainContent_modelo">lck6850  evg</span></td></tr>
  <tr><th colspan="2">DATOS DEL SERVICIO ASOCIADO</th></tr>
  <tr><td class="label">Folio Servicio</td><td><span id="MainContent_folio_servicio">400999</span></td></tr>
  <tr><td class="label">Flota Asociada al Servicio</td><td><span id="MainContent_flota_servicio">94</span></td></tr>
  <tr><td class="label">Nombre del Responsable del Servicio</td><td><span id="MainContent_responsable_servicio">PERSONA INVENTADA</span></td></tr>
  <tr><td class="label">Estado del Servicio</td><td><span id="MainContent_lblEstadoServicio">VIGENTE</span></td></tr>
</table>`;

describe('consulta del registro por patente', () => {
  it('lee año, marca, modelo, entrada al registro y folio', () => {
    expect(parseRntPage(PAGE)).toEqual({
      rntSince: '2026-05-19',
      serviceType: 'PÚBLICO - URBANO BUS CORRIENTE',
      status: 'VIGENTE',
      region: '8',
      year: 2025,
      make: 'Zhongtong',
      model: 'LCK6850 EVG',
      folio: '400999',
      folioFleet: 94,
    });
  });

  it('nunca guarda el nombre del responsable del servicio', () => {
    expect(JSON.stringify(parseRntPage(PAGE))).not.toContain('PERSONA INVENTADA');
  });

  it('una patente que no está en el registro da null', () => {
    expect(parseRntPage('<span id="MainContent_lblMensaje">No se encontraron datos</span>')).toBeNull();
  });

  it('lee los campos ocultos del formulario y avisa si faltan', () => {
    const form = `<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="/wE&#43;x" />
      <input type="hidden" name="__VIEWSTATEGENERATOR" id="__VIEWSTATEGENERATOR" value="522DF3F1" />
      <input type="hidden" name="__EVENTVALIDATION" id="__EVENTVALIDATION" value="/wEd" />`;
    expect(formFields(form)).toEqual({ __VIEWSTATE: '/wE+x', __VIEWSTATEGENERATOR: '522DF3F1', __EVENTVALIDATION: '/wEd' });
    expect(() => formFields('<form></form>')).toThrow(/__VIEWSTATE/);
  });
});

describe('modelos', () => {
  it('escribe igual el mismo chasis', async () => {
    const { normalizeModel } = await import('./fleet-registry');
    expect(normalizeModel('lo916')).toBe('LO 916');
    expect(normalizeModel('LO 916  45')).toBe('LO 916 45');
    expect(normalizeModel('MA9.2')).toBe('MA9.2');
  });
});

describe('marcas', () => {
  it('junta las escrituras de una misma marca', () => {
    expect(normalizeMake('ZHONG TONG')).toBe('Zhongtong');
    expect(normalizeMake('ZHONGTONG')).toBe('Zhongtong');
    expect(normalizeMake('MERCEDES BENZ')).toBe('Mercedes-Benz');
    expect(normalizeMake('KING LONG')).toBe('King Long');
    expect(normalizeMake('VOLARE')).toBe('Volare');
  });
});

describe('patentes', () => {
  it('acepta las de 4 letras y 2 números y las antiguas', () => {
    expect(PLATE.test('VTRH35')).toBe(true);
    expect(PLATE.test('BBFT99')).toBe(true);
    expect(PLATE.test('AB1234')).toBe(true);
    expect(PLATE.test('PRUEBA')).toBe(false);
    expect(PLATE.test('')).toBe(false);
  });
});

describe('lista de micros', () => {
  it('suma recorridos y conserva el primer y último día', () => {
    const first = mergeSighting(undefined, { routes: ['30ZH', '30ZH'], universal: false, firstSeen: '2026-12-08', lastSeen: '2026-12-08' });
    const merged = mergeSighting(first, { routes: ['30BC'], universal: true, firstSeen: '2026-12-09', lastSeen: '2026-12-09' });
    expect(merged).toEqual({ routes: ['30BC', '30ZH'], universal: true, firstSeen: '2026-12-08', lastSeen: '2026-12-09' });
  });

  it('el archivo generado se vuelve a leer igual', () => {
    const buses: RegistryBus[] = [
      {
        plate: 'ZZZZ99',
        routes: ['30ZH'],
        universal: true,
        firstSeen: '2026-12-08',
        lastSeen: '2026-12-08',
        checked: '2026-12-08',
        rnt: parseRntPage(PAGE),
      },
      { plate: 'YYYY11', routes: [], universal: false, firstSeen: '2026-12-08', lastSeen: '2026-12-08', checked: null, rnt: null },
    ];
    const source = renderRegistry(buses, '2026-12-08T12:00:00.000Z');
    const back = rowsOfGenerated(source).map(busOfRow);
    expect(back.map((bus) => bus.plate)).toEqual(['YYYY11', 'ZZZZ99']);
    expect(back[0]).toEqual(buses[1]);
    expect(back[1]).toMatchObject({ plate: 'ZZZZ99', routes: ['30ZH'], universal: true, checked: '2026-12-08' });
    expect(back[1].rnt).toMatchObject({ year: 2025, make: 'Zhongtong', model: 'LCK6850 EVG', rntSince: '2026-05-19', folio: '400999', folioFleet: 94 });
    expect(rowsOfGenerated(renderRegistry([], '2026-12-08T12:00:00.000Z'))).toEqual([]);
  });
});
