import test from 'node:test';
import assert from 'node:assert/strict';

// opcionGuardada usa StorageHelper: alcanza con un localStorage en memoria
const almacen = new Map();
globalThis.localStorage = {
    getItem: (k) => (almacen.has(k) ? almacen.get(k) : null),
    setItem: (k, v) => almacen.set(k, String(v)),
    removeItem: (k) => almacen.delete(k),
};

const { siguienteEnCiclo, catalogoCiclico, opcionGuardada } = await import('../src/core/catalogo.js');
const { StorageHelper } = await import('../src/core/almacenamiento.js');

const LISTA = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }];

test('siguienteEnCiclo: avanza, vuelve al primero al terminar y un id desconocido da el primero', () => {
    assert.equal(siguienteEnCiclo(['a', 'b', 'c'], 'a'), 'b');
    assert.equal(siguienteEnCiclo(['a', 'b', 'c'], 'c'), 'a');
    assert.equal(siguienteEnCiclo(['a', 'b', 'c'], 'zzz'), 'a');
});

test('catalogoCiclico: valida, normaliza y etiqueta con el valor por defecto para lo desconocido', () => {
    const cat = catalogoCiclico(LISTA, { porDefecto: 'b' });
    assert.deepEqual([...cat.ids], ['a', 'b', 'c']);
    assert.equal(cat.esValido('c'), true);
    assert.equal(cat.esValido('constructor'), false);
    assert.equal(cat.normalizar('x'), 'b');
    assert.equal(cat.etiqueta('x'), 'B');
    assert.equal(cat.etiqueta('c'), 'C');
    assert.equal(cat.siguiente('x'), 'a', 'sin desconocidoEsPorDefecto, lo desconocido pasa al primero');
    assert.equal(catalogoCiclico(LISTA, { porDefecto: 'b', desconocidoEsPorDefecto: true }).siguiente('x'), 'c');
});

test('opcionGuardada: lee una vez, ignora lo inválido, guarda solo ids del catálogo y olvidar vuelve a leer', () => {
    const cat = catalogoCiclico(LISTA);
    const clave = 'prueba_catalogo';
    StorageHelper.setItem(clave, 'zzz');
    const op = opcionGuardada(clave, cat, { porDefecto: () => 'c' });
    assert.equal(op.get(), 'c', 'lo guardado inválido vale el por defecto');
    assert.equal(op.set('nada'), false);
    assert.equal(op.set('b'), true);
    assert.equal(StorageHelper.getItem(clave), 'b');
    StorageHelper.setItem(clave, 'a');
    assert.equal(op.get(), 'b', 'queda en memoria hasta olvidar');
    op.olvidar();
    assert.equal(op.get(), 'a');
});
