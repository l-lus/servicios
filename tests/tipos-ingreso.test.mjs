import test from 'node:test';
import assert from 'node:assert/strict';
import { TIPOS_INGRESO, infoTipoIngreso, esTipoIngreso, filtrarPorTipoIngreso, etiquetaFiltroIngreso } from '../src/services/tipos-ingreso.js';
import { Calculadora } from '../src/services/calculadora.js';
import { ReporteDatos } from '../src/services/reporte-datos.js';
import { ReporteHTML } from '../src/services/reporte-html.js';
import { ReportesTexto } from '../src/services/reportes-texto.js';
import { ImportarExportar } from '../src/services/importar-exportar.js';
import { SERVICIO_INGRESOS_ID } from '../src/services/estado-facturas.js';

const ing = (id, fecha, tipo, extra = {}) => ({ id, fecha, monto: 100, moneda: 'ars', pagada: true, fechaPago: fecha, ...(tipo ? { tipo } : {}), ...extra });
const ingresos = () => ({
    id: SERVICIO_INGRESOS_ID, nombre: 'Ingresos', categoria: '',
    facturas: [
        ing('a', '2026-01-10', 'regular', { monto: 1000 }),
        ing('b', '2026-02-10', 'regular', { monto: 1100 }),
        ing('c', '2026-02-15', 'complementario', { monto: 500 }),
        ing('d', '2026-03-10', 'transferencia', { monto: 200 }),
        ing('e', '2026-03-12', undefined, { monto: 50 }),
    ],
});

test('catálogo: los tres tipos conocidos, y lo desconocido o sin tipo cuenta como Regular', () => {
    assert.deepEqual(TIPOS_INGRESO.map(t => t.id), ['regular', 'complementario', 'transferencia']);
    assert.equal(infoTipoIngreso({ tipo: 'transferencia' }).etiqueta, 'Transferencia');
    assert.equal(infoTipoIngreso({ tipo: 'mensual' }).id, 'regular');
    assert.equal(infoTipoIngreso({}).id, 'regular');
    assert.equal(esTipoIngreso('complementario'), true);
    assert.equal(esTipoIngreso(''), false);
    assert.equal(esTipoIngreso('x'), false);
    assert.equal(etiquetaFiltroIngreso('complementario'), 'Complementario');
    assert.equal(etiquetaFiltroIngreso(''), '');
});

test('filtrarPorTipoIngreso: un tipo, todos con "" y un tipo inexistente no filtra', () => {
    const lista = ingresos().facturas;
    assert.deepEqual(filtrarPorTipoIngreso(lista, 'complementario').map(f => f.id), ['c']);
    assert.deepEqual(filtrarPorTipoIngreso(lista, 'regular').map(f => f.id), ['a', 'b', 'e'], 'sin tipo guardado es Regular');
    assert.equal(filtrarPorTipoIngreso(lista, '').length, 5);
    assert.equal(filtrarPorTipoIngreso(lista, 'inventado').length, 5);
});

test('analizarPeriodo: filtra Ingresos por tipo y la variación se calcula sobre el tipo elegido', () => {
    const s = ingresos();
    const antes = JSON.stringify(s);
    const todos = Calculadora.analizarPeriodo(s, '', '');
    assert.equal(todos.totalRegistros, 5);
    assert.equal(todos.arsTotal, 2850);

    const comp = Calculadora.analizarPeriodo(s, '', '', 'complementario');
    assert.equal(comp.totalRegistros, 1);
    assert.equal(comp.arsTotal, 500);
    assert.equal(comp.variacionTexto, 'N/A', 'con un tipo elegido no se descartan los extras');

    const reg = Calculadora.analizarPeriodo(s, '', '', 'regular');
    assert.equal(reg.totalRegistros, 3);
    assert.equal(reg.arsTotal, 2150);

    assert.equal(JSON.stringify(s), antes, 'no muta el servicio');
});

test('analizarPeriodo: el tipo se combina con el rango de fechas y con "Todos" sigue marcando «Solo extras»', () => {
    const s = ingresos();
    assert.equal(Calculadora.analizarPeriodo(s, '2026-02-01', '2026-02-28', 'regular').totalRegistros, 1);
    const soloExtras = { ...s, facturas: [ing('x', '2026-01-01', 'complementario')] };
    assert.equal(Calculadora.analizarPeriodo(soloExtras, '', '').variacionTexto, 'Solo extras');
});

test('el tipo de ingreso se ignora en los demás servicios', () => {
    const luz = { id: 'luz', nombre: 'Luz', categoria: '', facturas: [{ id: 'l1', fecha: '2026-01-05', monto: 10, moneda: 'ars', pagada: false, tipo: 'complementario' }, { id: 'l2', fecha: '2026-02-05', monto: 20, moneda: 'ars', pagada: false }] };
    assert.equal(Calculadora.analizarPeriodo(luz, '', '', 'regular').totalRegistros, 2);
    assert.equal(Calculadora.facturasEnRango(luz, '', '', 'transferencia').length, 2);
});

test('reportes individuales: respetan el tipo y lo dicen en el encabezado', () => {
    const s = ingresos();
    const d = ReporteDatos.individual({ servicio: s, tipoIngreso: 'transferencia' });
    assert.equal(d.facturas.length, 1);
    assert.equal(d.totales.total.ars, 200);
    assert.equal(d.etiquetaTipoIngreso, 'Transferencia');
    assert.equal(ReporteDatos.individual({ servicio: s }).etiquetaTipoIngreso, '');
    assert.equal(ReporteDatos.individual({ servicio: { id: 'luz', nombre: 'Luz', facturas: [] }, tipoIngreso: 'regular' }).etiquetaTipoIngreso, '');

    const txt = ReportesTexto.individual({ servicio: s, tipoIngreso: 'complementario' }).texto;
    assert.match(txt, /Tipo de ingreso: Complementario/);
    assert.match(txt, /DETALLE DE FACTURAS \(1\)/);
    assert.doesNotMatch(ReportesTexto.individual({ servicio: s }).texto, /Tipo de ingreso/);

    const html = ReporteHTML.individual({ servicio: s, tipoIngreso: 'complementario' }).documento;
    assert.match(html, /Complementario/);
});

test('importar: los tipos de ingreso del catálogo siguen siendo válidos al normalizar', () => {
    for (const t of TIPOS_INGRESO) {
        const r = ImportarExportar.normalizarDatos([{ id: SERVICIO_INGRESOS_ID, nombre: 'Ingresos', categoria: '', facturas: [{ id: 'i', fecha: '2026-01-01', monto: 1, moneda: 'ars', pagada: true, fechaPago: '2026-01-01', tipo: t.id }] }]);
        assert.equal(r.servicios[0].facturas[0].tipo, t.id);
    }
});
