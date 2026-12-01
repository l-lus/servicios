import test from 'node:test';
import assert from 'node:assert/strict';

// Sin `document`: solo localStorage simulado. Lo guardado con el estilo de antes (una sola pieza) se migra en init().
const almacen = new Map([['estilo-calendario', 'cuadrado-aro']]);
globalThis.localStorage = {
    getItem: (k) => (almacen.has(k) ? almacen.get(k) : null),
    setItem: (k, v) => almacen.set(k, String(v)),
    removeItem: (k) => almacen.delete(k),
};

const { EstiloCalendario, esEstiloValido, esVarianteValida, ATRIBUTOS_POR_DEFECTO } = await import('../src/core/estilo-calendario.js');

test('init: el estilo de antes (cuadrado-aro) pasa a Cuadrado + Relleno con aro y deja los atributos para el primer pintado', () => {
    EstiloCalendario.init();
    assert.equal(EstiloCalendario.actual(), 'cuadrado');
    assert.equal(EstiloCalendario.variante(), 'relleno-aro');
    assert.equal(almacen.get('estilo-calendario'), 'cuadrado');
    assert.equal(almacen.get('estilo-calendario-variante-aro'), 'relleno-aro');
    assert.equal(almacen.get('calendario-atributos'), 'cuadrado aro relleno-aro');
    assert.equal(EstiloCalendario.resumen(), 'Cuadrado · Relleno con aro');
});

test('cada familia guarda su variante: al pasar a Mínimo y volver sigue la que estaba', () => {
    EstiloCalendario.siguienteVariante();
    assert.equal(EstiloCalendario.variante(), 'aro-tinte');
    EstiloCalendario.setEstilo('minimo');
    assert.equal(EstiloCalendario.familia(), 'minimo');
    assert.equal(EstiloCalendario.variante(), 'subrayado');
    EstiloCalendario.siguienteVariante();
    assert.equal(EstiloCalendario.variante(), 'punto');
    EstiloCalendario.setEstilo('capsula');
    assert.equal(EstiloCalendario.variante(), 'aro-tinte');
    assert.deepEqual(EstiloCalendario.variantes(), { aro: 'aro-tinte', minimo: 'punto' });
    assert.equal(almacen.get('calendario-atributos'), 'capsula aro aro-tinte');
});

test('respaldos: un estilo de antes se acepta y se convierte; lo desconocido no', () => {
    assert.equal(esEstiloValido('redondeado'), true);
    assert.equal(esEstiloValido('aro-grueso'), true);
    assert.equal(esEstiloValido('constructor'), false);
    assert.equal(esVarianteValida('minimo', 'punto'), true);
    assert.equal(esVarianteValida('minimo', 'legacy'), false);
    assert.equal(esVarianteValida('otra', 'legacy'), false);
    EstiloCalendario.setEstilo('aro-grueso');
    assert.equal(EstiloCalendario.actual(), 'redondeado');
    assert.equal(EstiloCalendario.variante(), 'aro-grueso');
    EstiloCalendario.setEstilo('inexistente');
    assert.equal(EstiloCalendario.actual(), 'redondeado', 'un id desconocido no cambia nada');
    assert.deepEqual(ATRIBUTOS_POR_DEFECTO, { estilo: 'redondeado', familia: 'aro', variante: 'legacy' });
});
