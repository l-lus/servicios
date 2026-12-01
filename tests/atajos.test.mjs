import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarAtajos, alternarAtajo, ATAJOS_POR_DEFECTO, MAX_ATAJOS } from '../src/services/atajos.js';
import { normalizarOrdenCards, columnasDesdeOrden, leerLayout, clavesDeLayout } from '../src/services/orden-cards.js';
import { CARDS } from '../src/core/constantes.js';

const VALIDOS = ['nueva-factura', 'nuevo-servicio', 'bajar', 'subir', 'deshacer', 'personalizar', 'respaldo', 'ayuda', 'ajustes'];

test('atajos: sin lista guardada quedan los de por defecto (nueva factura, personalizar, respaldo y ayuda)', () => {
    assert.deepEqual([...ATAJOS_POR_DEFECTO], ['nueva-factura', 'personalizar', 'respaldo', 'ayuda']);
    assert.deepEqual(normalizarAtajos(null, VALIDOS), [...ATAJOS_POR_DEFECTO]);
    assert.deepEqual(normalizarAtajos('basura', VALIDOS), [...ATAJOS_POR_DEFECTO]);
});

test('atajos: una lista vacía guardada se respeta', () => {
    assert.deepEqual(normalizarAtajos([], VALIDOS), []);
});

test('atajos: descarta desconocidos, repetidos y lo que no es texto, y respeta el máximo', () => {
    assert.deepEqual(normalizarAtajos(['respaldo', 'nada', 'respaldo', 7, 'ayuda', 'constructor'], VALIDOS), ['respaldo', 'ayuda']);
    const muchos = Array.from({ length: MAX_ATAJOS + 5 }, (_, i) => `a${i}`);
    assert.equal(normalizarAtajos(muchos, muchos).length, MAX_ATAJOS);
});

test('atajos: alternar agrega al final, quita y no pasa del máximo', () => {
    assert.deepEqual(alternarAtajo(['ayuda'], 'respaldo'), { lista: ['ayuda', 'respaldo'], lleno: false });
    assert.deepEqual(alternarAtajo(['ayuda', 'respaldo'], 'ayuda'), { lista: ['respaldo'], lleno: false });
    const llena = Array.from({ length: MAX_ATAJOS }, (_, i) => `a${i}`);
    assert.deepEqual(alternarAtajo(llena, 'otro'), { lista: llena, lleno: true });
    assert.equal(alternarAtajo(llena, llena[0]).lista.length, MAX_ATAJOS - 1);
});

test('tarjeta de atajos: va última y, sin diseño guardado, en la columna derecha junto a Servicios', () => {
    assert.equal(CARDS[CARDS.length - 1], 'atajos');
    assert.deepEqual(columnasDesdeOrden(normalizarOrdenCards(null)), [['resumen', 'estadisticas', 'calendario'], ['servicios', 'atajos']]);
});

test('tarjeta de atajos: un diseño guardado antes de que existiera la suma a la columna de la última, sin mover las demás', () => {
    const k2 = clavesDeLayout(2);
    const guardado = { [k2.orden]: ['resumen', 'estadisticas', 'calendario', 'servicios'], [k2.columnas]: [2, 2] };
    const { orden, tamanos } = leerLayout(2, (clave) => guardado[clave] ?? null);
    assert.deepEqual(columnasDesdeOrden(orden, tamanos), [['resumen', 'estadisticas'], ['calendario', 'servicios', 'atajos']]);
});
