import test from 'node:test';
import assert from 'node:assert/strict';
import { SERVICIO_INGRESOS_ID, SERVICIO_INVERSIONES_ID, tipoServicioEspecial, esServicioEspecial, serviciosReales, sinInversiones, EstadoFacturas } from '../src/services/estado-facturas.js';
import { ResumenMes } from '../src/services/resumen-mes.js';
import { ResumenAnual } from '../src/services/resumen-anual.js';
import { CalendarioVencimientos } from '../src/services/calendario-vencimientos.js';

const HOY = new Date(2026, 10, 15);
const f = (id, fecha, extra = {}) => ({ id, fecha, monto: 100, moneda: 'ars', pagada: false, ...extra });
const srv = (id, facturas, extra = {}) => ({ id, nombre: id, categoria: '', facturas, ...extra });

test('servicios especiales: tipo, pertenencia y filtros', () => {
    assert.equal(tipoServicioEspecial(SERVICIO_INGRESOS_ID), 'ingresos');
    assert.equal(tipoServicioEspecial(SERVICIO_INVERSIONES_ID), 'inversiones');
    assert.equal(tipoServicioEspecial('luz'), null);
    assert.equal(esServicioEspecial('constructor'), false, 'un id raro no pasa por el prototipo');
    assert.equal(esServicioEspecial('__proto__'), false);

    const todos = [srv('luz', []), srv(SERVICIO_INGRESOS_ID, []), srv(SERVICIO_INVERSIONES_ID, []), srv('gas', [])];
    assert.deepEqual(serviciosReales(todos).map(s => s.id), ['luz', 'gas']);
    assert.deepEqual(sinInversiones(todos).map(s => s.id), ['luz', SERVICIO_INGRESOS_ID, 'gas']);
});

test('la búsqueda por texto nunca devuelve un servicio especial', () => {
    const todos = [srv('inversiones-luz', []), srv(SERVICIO_INGRESOS_ID, [], { nombre: 'Ingresos' }), srv(SERVICIO_INVERSIONES_ID, [], { nombre: 'Inversiones' })];
    assert.deepEqual(EstadoFacturas.filtrar(todos, 'inversiones').map(s => s.id), ['inversiones-luz']);
});

// Un vencimiento de inversión activo es "no pagado": si se leyera como factura, ensuciaría pendientes, colores y calendario.
const BASE = [
    srv('luz', [f('a', '2026-11-05'), f('b', '2026-11-20', { monto: 50 }), f('c', '2026-11-10', { pagada: true, fechaPago: '2026-11-09', monto: 30 })]),
    srv('net', [f('d', '2026-03-05', { monto: 10, moneda: 'usd' })], { categoria: 'Hogar' }),
    srv(SERVICIO_INGRESOS_ID, [f('i', '2026-11-01', { monto: 5000, pagada: true, fechaPago: '2026-11-01' })]),
];
const INVERSIONES = srv(SERVICIO_INVERSIONES_ID, [
    f('v1', '2026-11-16', { monto: 100000, tipo: 'plazo-fijo' }),
    f('v2', '2026-11-02', { monto: 50000, tipo: 'plazo-fijo-uva' }),
    f('v3', '2026-11-12', { monto: 70000, moneda: 'usd', pagada: true, fechaPago: '2026-11-12', tipo: 'plazo-fijo' }),
]);
const CON = [...BASE, INVERSIONES];

test('con inversiones cargadas no cambia nada de lo que ya existía', () => {
    assert.deepEqual(ResumenMes.calcular(CON, HOY), ResumenMes.calcular(BASE, HOY));
    assert.deepEqual(ResumenMes.calcular(CON, HOY, 'Hogar'), ResumenMes.calcular(BASE, HOY, 'Hogar'));
    assert.equal(ResumenMes.colorBorde(CON, HOY), ResumenMes.colorBorde(BASE, HOY));
    assert.deepEqual(ResumenAnual.calcular(CON, 2026), ResumenAnual.calcular(BASE, 2026));
    assert.deepEqual(ResumenAnual.aniosDisponibles(CON, HOY), ResumenAnual.aniosDisponibles(BASE, HOY));
    assert.deepEqual(ResumenAnual.aniosDisponibles([INVERSIONES], new Date(2030, 0, 1)), [2030], 'solo inversiones: no aporta años de facturas');
    const mes = s => JSON.stringify(CalendarioVencimientos.construirMes(s, { anio: 2026, mes: 10 }, HOY));
    assert.equal(mes(CON), mes(BASE));
});
