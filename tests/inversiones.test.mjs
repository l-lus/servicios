import test from 'node:test';
import assert from 'node:assert/strict';
import { Inversiones, CAMPOS_INVERSION } from '../src/services/inversiones.js';
import { TIPOS_INVERSION, infoTipoInversion, esTipoInversion, filtrarPorTipoInversion, etiquetaFiltroInversion, datosTipoInversion, nombrePropioInversion, nombresTipoInversion, canonizarTipoNombre, tiposFiltroInversion, limpiarTipoNombre } from '../src/services/tipos-inversion.js';
import { crearCatalogoTipos } from '../src/services/catalogo-tipos.js';
import { SERVICIO_INVERSIONES_ID } from '../src/services/estado-facturas.js';
import { Sincronizacion } from '../src/services/sincronizacion.js';
import { ImportarExportar as IE } from '../src/services/importar-exportar.js';

const HOY = new Date(2026, 10, 15);   // domingo 15/11/2026
const inv = (id, fecha, extra = {}) => ({ id, monto: 100000, fecha, moneda: 'ars', pagada: false, fechaPago: null, tipo: 'plazo-fijo', ...extra });
const servicio = facturas => ({ id: SERVICIO_INVERSIONES_ID, nombre: 'Inversiones', categoria: '', facturas });

test('catálogo genérico: fallback al tipo por defecto y filtro', () => {
    const c = crearCatalogoTipos([{ id: 'a', etiqueta: 'A', emoji: '1' }, { id: 'b', etiqueta: 'B', emoji: '2' }], 'b');
    assert.equal(c.info({ tipo: 'a' }).id, 'a');
    assert.equal(c.info({ tipo: 'zzz' }).id, 'b');
    assert.equal(c.info({}).id, 'b');
    assert.equal(c.etiqueta('a'), 'A');
    assert.equal(c.etiqueta(''), '');
    assert.deepEqual(c.filtrar([{ tipo: 'a' }, { tipo: 'x' }], 'b'), [{ tipo: 'x' }], 'lo desconocido cuenta como el tipo por defecto');
    assert.equal(c.filtrar([{ tipo: 'a' }], '').length, 1);
});

test('tipos de inversión: plazo fijo, plazo fijo UVA y otra; lo desconocido es «Otra»', () => {
    assert.deepEqual(TIPOS_INVERSION.map(t => t.id), ['plazo-fijo', 'plazo-fijo-uva', 'otro']);
    assert.equal(infoTipoInversion({ tipo: 'plazo-fijo-uva' }).etiqueta, 'Plazo fijo UVA');
    assert.equal(infoTipoInversion({ tipo: 'bono-del-futuro' }).id, 'otro');
    assert.equal(esTipoInversion('plazo-fijo'), true);
    assert.equal(esTipoInversion('mensual'), false);
    assert.equal(etiquetaFiltroInversion('plazo-fijo'), 'Plazo fijo');
    const lista = [inv('a', '2026-12-01'), inv('b', '2026-12-02', { tipo: 'plazo-fijo-uva' })];
    assert.deepEqual(filtrarPorTipoInversion(lista, 'plazo-fijo-uva').map(i => i.id), ['b']);
    assert.equal(filtrarPorTipoInversion(lista, '').length, 2);
});

test('estado: mismos colores y textos que las facturas; vencida y cobrada tienen texto propio', () => {
    const e = (fecha, extra) => Inversiones.estado(inv('x', fecha, extra), HOY);
    assert.deepEqual(e('2026-11-15'), { clase: 'urgente', texto: 'Vence hoy', dias: 0 });
    assert.deepEqual(e('2026-11-16'), { clase: 'urgente', texto: 'Vence mañana', dias: 1 });
    assert.deepEqual(e('2026-11-19'), { clase: 'proximo', texto: 'Vence en 4 días', dias: 4 });
    assert.deepEqual(e('2026-12-15'), { clase: 'lejano', texto: 'Vence en 30 días', dias: 30 });
    assert.deepEqual(e('2026-11-10'), { clase: 'vencido', texto: 'Vencida, sin cobrar', dias: -5 });
    assert.deepEqual(e('2026-11-10', { pagada: true, fechaPago: '2026-11-12' }), { clase: 'pagado', texto: 'Cobrada 12/11/2026', dias: null });
    assert.equal(e('2026-11-10', { pagada: true }).texto, 'Cobrada sin fecha');
});

test('interés: estimado, real, rendimiento, plazo y TNA; sin monto final todo queda en null (UVA)', () => {
    const a = Inversiones.interes(inv('a', '2026-12-15', { inicio: '2026-11-15', montoFinal: 103000 }));
    assert.equal(a.montoFinal, 103000);
    assert.equal(a.interes, 3000);
    assert.equal(a.rendimiento, 3);
    assert.equal(a.plazoDias, 30);
    assert.ok(Math.abs(a.tna - 36.5) < 1e-9);

    const uva = Inversiones.interes(inv('u', '2027-02-15', { tipo: 'plazo-fijo-uva', inicio: '2026-11-15' }));
    assert.deepEqual([uva.montoFinal, uva.interes, uva.rendimiento, uva.tna], [null, null, null, null]);
    assert.equal(uva.plazoDias, 92);

    assert.equal(Inversiones.interes(inv('s', '2026-12-15', { montoFinal: 104000 })).plazoDias, null, 'sin inicio no hay plazo ni TNA');
    assert.equal(Inversiones.interes(inv('s', '2026-12-15', { montoFinal: 104000 })).tna, null);
    assert.equal(Inversiones.interes(inv('s', '2026-12-15', { inicio: '2026-12-20', montoFinal: 104000 })).plazoDias, null, 'inicio posterior: sin plazo');

    // cobrada: manda lo cobrado; si no se cargó, lo estimado; el interés puede ser negativo (un fondo)
    const cobrada = extra => Inversiones.interes(inv('c', '2026-11-10', { pagada: true, fechaPago: '2026-11-10', ...extra }));
    assert.equal(cobrada({ montoFinal: 103000, montoCobrado: 102500 }).interes, 2500);
    assert.equal(cobrada({ montoFinal: 103000 }).interes, 3000);
    assert.equal(cobrada({}).interes, null);
    assert.equal(cobrada({ montoCobrado: 99000 }).interes, -1000);
    // sin cobrar, un montoCobrado suelto no cuenta
    assert.equal(Inversiones.interes(inv('d', '2026-12-15', { montoCobrado: 1 })).interes, null);
});

test('separar y proximaInversion: activas por vencimiento, cobradas recientes primero; la vencida pide atención', () => {
    const s = servicio([
        inv('lejos', '2027-01-10'), inv('cerca', '2026-11-20'), inv('vencida', '2026-11-05'),
        inv('c1', '2026-09-01', { pagada: true, fechaPago: '2026-09-01' }), inv('c2', '2026-10-01', { pagada: true, fechaPago: '2026-10-01' }),
    ]);
    const { activas, cobradas } = Inversiones.separar(s);
    assert.deepEqual(activas.map(i => i.id), ['vencida', 'cerca', 'lejos']);
    assert.deepEqual(cobradas.map(i => i.id), ['c2', 'c1']);
    assert.equal(Inversiones.proximaInversion(s, HOY).id, 'vencida');
    assert.equal(Inversiones.proximaInversion(servicio(s.facturas.filter(i => i.id !== 'vencida')), HOY).id, 'cerca');
    assert.equal(Inversiones.proximaInversion(servicio(s.facturas.filter(i => i.pagada)), HOY).id, 'c2');
    assert.equal(Inversiones.proximaInversion(servicio([]), HOY), null);
    assert.equal(Inversiones.proximaInversion(null, HOY), null);
});

test('filtrar, deMes y deAnio: por vencimiento, tipo y sin mutar el servicio', () => {
    const s = servicio([inv('a', '2026-11-20'), inv('b', '2026-12-05', { tipo: 'plazo-fijo-uva' }), inv('c', '2027-01-05'), inv('d', '2026-11-02', { tipo: 'otro' })]);
    const antes = JSON.stringify(s);
    assert.deepEqual(Inversiones.filtrar(s).map(i => i.id), ['d', 'a', 'b', 'c'], 'ordenadas por vencimiento');
    assert.deepEqual(Inversiones.filtrar(s, { desde: '2026-11-20', hasta: '2026-12-05' }).map(i => i.id), ['a', 'b'], 'límites inclusivos');
    assert.deepEqual(Inversiones.filtrar(s, { tipo: 'plazo-fijo-uva' }).map(i => i.id), ['b']);
    assert.deepEqual(Inversiones.filtrar(s, { tipo: 'otro' }).map(i => i.id), ['d']);
    assert.deepEqual(Inversiones.deMes(s, { mes: 10, anio: 2026 }).map(i => i.id).sort(), ['a', 'd']);
    assert.deepEqual(Inversiones.deAnio(s, 2026).map(i => i.id).sort(), ['a', 'b', 'd']);
    assert.equal(JSON.stringify(s), antes);
});

test('analizar: capital por moneda, intereses cobrado y estimado, rendimiento ponderado y sin estimar', () => {
    const r = Inversiones.analizar([
        inv('a', '2026-11-20', { montoFinal: 103000 }),                                                       // estimada ARS +3000
        inv('u', '2026-12-20', { tipo: 'plazo-fijo-uva' }),                                                   // UVA sin monto final
        inv('c', '2026-10-20', { pagada: true, fechaPago: '2026-10-20', montoCobrado: 102000, monto: 50000 }),// cobrada ARS +52000: 50000→102000
        inv('d', '2026-10-25', { moneda: 'usd', monto: 1000, pagada: true, fechaPago: '2026-10-25', montoFinal: 1010 }),
    ]);
    assert.equal(r.cantidad, 4);
    assert.deepEqual(r.capital, { ars: 250000, usd: 1000 });
    assert.deepEqual(r.interesCobrado, { ars: 52000, usd: 10 });
    assert.deepEqual(r.interesEstimado, { ars: 3000, usd: 0 });
    assert.equal(r.sinEstimar, 1);
    assert.ok(Math.abs(r.rendimiento.ars - (55000 / 150000) * 100) < 1e-9, 'la UVA sin dato no entra en la base');
    assert.equal(r.rendimiento.usd, 1);
    assert.deepEqual(Inversiones.analizar([]).rendimiento, { ars: null, usd: null });
});

test('analizarPeriodo y resumenCartera', () => {
    const s = servicio([
        inv('vencida', '2026-11-05', { montoFinal: 101000 }),
        inv('prox', '2026-11-20', { monto: 200000, montoFinal: 206000 }),
        inv('uva', '2027-02-10', { tipo: 'plazo-fijo-uva' }),
        inv('cob', '2026-08-01', { pagada: true, fechaPago: '2026-08-01', montoCobrado: 105000 }),
    ]);
    const c = Inversiones.resumenCartera(s, HOY);
    assert.equal(c.cantidadActivas, 3);
    assert.equal(c.cantidadVencidas, 1);
    assert.equal(c.proximoVencimiento, '2026-11-20');
    assert.deepEqual(c.capital, { ars: 400000, usd: 0 }, 'solo lo que está en curso');
    assert.equal(c.interesEstimado.ars, 7000);
    assert.equal(c.sinEstimar, 1);

    const p = Inversiones.analizarPeriodo(s, '2026-08-01', '2026-11-30');
    assert.equal(p.cantidad, 3);
    assert.equal(Inversiones.analizarPeriodo(s, '', '', 'plazo-fijo-uva').cantidad, 1);
    assert.equal(Inversiones.resumenCartera(servicio([]), HOY).proximoVencimiento, null);
});

// ---- importar / exportar ----
const normalizar = facturas => IE.normalizarDatos([{ id: SERVICIO_INVERSIONES_ID, nombre: 'Inversiones', categoria: '', facturas }]).servicios[0].facturas;
const rota = (facturas, re) => assert.throws(() => normalizar(facturas), re);

test('importar: los tipos de inversión valen y los campos propios se validan y se conservan', () => {
    const [f] = normalizar([inv('a', '2026-12-15', { tipo: 'plazo-fijo-uva', inicio: '2026-11-15', entidad: '  Banco X ', montoFinal: 103000, montoCobrado: 0 })]);
    assert.equal(f.tipo, 'plazo-fijo-uva');
    assert.equal(f.inicio, '2026-11-15');
    assert.equal(f.entidad, 'Banco X');
    assert.equal(f.montoFinal, 103000);
    assert.equal(f.montoCobrado, 0);
    const [g] = normalizar([inv('b', '2026-12-15')]);
    assert.deepEqual(CAMPOS_INVERSION.filter(k => k in g), [], 'lo que no vino no se inventa');

    rota([inv('a', '2026-12-15', { inicio: 'ayer' })], /fecha de inicio inválida/);
    rota([inv('a', '2026-12-15', { montoFinal: -1 })], /monto a recibir inválido/);
    rota([inv('a', '2026-12-15', { montoFinal: '100' })], /monto a recibir inválido/);
    rota([inv('a', '2026-12-15', { montoCobrado: Infinity })], /monto cobrado inválido/);
    rota([inv('a', '2026-12-15', { entidad: 'x'.repeat(500) })], /entidad inválido/);
});

test('importar: un respaldo viejo (sin el servicio ni los campos) sigue cargando y los campos se descartan fuera de Inversiones', () => {
    const r = IE.normalizarDatos([{ id: 'luz', nombre: 'Luz', categoria: '', facturas: [{ id: 'f', monto: 5, fecha: '2026-11-10', pagada: false, fechaPago: null, montoFinal: 9, entidad: 'X', inicio: '2026-01-01' }] }]);
    assert.deepEqual(CAMPOS_INVERSION.filter(k => k in r.servicios[0].facturas[0]), []);
});

test('fusionar: un cambio solo en un campo de inversión (monto a recibir, cobrado, entidad) se detecta y gana lo más nuevo', () => {
    for (const [campo, valor] of [['montoFinal', 106000], ['montoCobrado', 106000], ['entidad', 'Banco Y'], ['inicio', '2026-11-01'], ['tipoNombre', 'Bono CER']]) {
        const local = [servicio([inv('a', '2026-12-15', { modificada: '2026-11-01T10:00:00.000Z' })])];
        const remoto = [servicio([inv('a', '2026-12-15', { modificada: '2026-11-02T10:00:00.000Z', [campo]: valor })])];
        IE.fusionarServicios(local, remoto);
        assert.equal(local[0].facturas[0][campo], valor, campo);
    }
});

// ---- sincronización ----
test('sellarCambios: editar solo un campo de inversión sella la modificación; las facturas de siempre no cambian de firma', () => {
    const dia = n => new Date(Date.UTC(2026, 10, n, 12, 0, 0));
    const s = servicio([]);
    let base = Sincronizacion.instantanea([s]);
    const guardar = n => { const r = Sincronizacion.sellarCambios(base, [s], [], dia(n)); base = r.base; };
    s.facturas.push(inv('v', '2026-12-15'));
    guardar(1);
    assert.equal(s.facturas[0].modificada, dia(1).toISOString());
    guardar(2);
    assert.equal(s.facturas[0].modificada, dia(1).toISOString(), 'sin cambios no se vuelve a sellar');
    const pasos = [['montoFinal', 103000], ['entidad', 'Banco X'], ['montoCobrado', 103500], ['inicio', '2026-11-01'], ['tipoNombre', 'Bono CER'], ['montoFinal', undefined]];
    pasos.forEach(([campo, valor], i) => {
        if (valor === undefined) delete s.facturas[0][campo]; else s.facturas[0][campo] = valor;
        guardar(3 + i);
        assert.equal(s.facturas[0].modificada, dia(3 + i).toISOString(), `${campo} = ${valor}`);
    });

    const luz = { id: 'luz', nombre: 'Luz', categoria: '', facturas: [{ id: 'f', monto: 5, fecha: '2026-11-10', pagada: false, fechaPago: null }] };
    const antes = Sincronizacion.instantanea([luz]).facturas.get('luz/f');
    assert.equal(antes, JSON.stringify([5, '2026-11-10', false, null, null, null, null]), 'la firma de una factura común es la de antes de las inversiones');
});

// ---- conteos de respaldo y combinación: las inversiones van aparte, ni servicio ni factura ----
test('contar, describirContenido y perdidasAlReemplazar cuentan las inversiones aparte', () => {
    const luz = { id: 'luz', nombre: 'Luz', categoria: '', facturas: [inv('l1', '2026-11-10'), inv('l2', '2026-12-10')] };
    const locales = [luz, servicio([inv('a', '2026-12-15'), inv('b', '2027-01-15')])];
    const remotos = [{ ...luz, facturas: [luz.facturas[0]] }, servicio([inv('a', '2026-12-15')])];
    assert.deepEqual(IE.contar(locales), { servicios: 1, facturas: 2, ingresos: 0, inversiones: 2 });
    assert.equal(IE.describirContenido(locales, []), '1 servicio, 2 facturas, 2 inversiones');
    assert.deepEqual(IE.perdidasAlReemplazar(locales, remotos), { servicios: 0, facturas: 1, ingresos: 0, inversiones: 1 });
});

test('fusionarServicios: las inversiones nuevas, actualizadas y eliminadas se cuentan aparte y el servicio especial no se borra', () => {
    const locales = [servicio([inv('a', '2026-12-15', { modificada: '2026-11-01T10:00:00.000Z' }), inv('b', '2027-01-15')])];
    const remotos = [servicio([inv('a', '2026-12-15', { modificada: '2026-11-02T10:00:00.000Z', montoFinal: 105000 }), inv('c', '2027-02-15')])];
    const diff = IE.fusionarServicios(locales, remotos);
    assert.equal(diff.inversionesAgregadas, 1);
    assert.equal(diff.inversionesActualizadas, 1);
    assert.equal(diff.facturasAgregadas + diff.facturasActualizadas + diff.serviciosAgregados, 0, 'no se cuentan como facturas ni servicios');
    assert.deepEqual(locales[0].facturas.map(i => i.id).sort(), ['a', 'b', 'c']);
    assert.equal(IE.hayCambios(diff), true);

    // lo borrado en otro dispositivo se elimina acá y el servicio de inversiones queda aunque se vacíe
    const borrados = [{ servicio: SERVICIO_INVERSIONES_ID, id: 'b', fecha: '2026-12-01T00:00:00.000Z' }, { servicio: SERVICIO_INVERSIONES_ID, id: 'a', fecha: '2026-12-01T00:00:00.000Z' }, { servicio: SERVICIO_INVERSIONES_ID, id: 'c', fecha: '2026-12-01T00:00:00.000Z' }];
    const d2 = IE.fusionarServicios(locales, [], borrados);
    assert.equal(d2.inversionesEliminadas, 3);
    assert.equal(d2.serviciosEliminados, 0);
    assert.equal(locales.length, 1, 'el servicio especial se conserva vacío');
});

test('compararRespaldo: lo que combinar agregaría incluye las inversiones nuevas', () => {
    const r = IE.compararRespaldo([servicio([inv('a', '2026-12-15')])], [servicio([inv('a', '2026-12-15'), inv('b', '2027-01-15')])], [], []);
    assert.match(JSON.stringify(r), /1 inversión nueva/);
});

// ---- textos y filas de resumen (las usan la lista, el detalle y las tres estadísticas) ----
test('describirRecibir: monto final con interés y rendimiento, o «A calcular» / «sin dato»', () => {
    assert.match(Inversiones.describirRecibir(inv('a', '2026-12-15', { montoFinal: 103000 })), /^A recibir: .*103\.000.*\(\+.*3\.000.* · \+3\.00%\)$/);
    assert.equal(Inversiones.describirRecibir(inv('u', '2027-02-15', { tipo: 'plazo-fijo-uva' })), 'A recibir: A calcular');
    assert.match(Inversiones.describirRecibir(inv('c', '2026-11-10', { pagada: true, montoCobrado: 99000 })), /^Cobrado: .*99\.000.* \(.*1\.000.* · -1\.00%\)$/);
    assert.equal(Inversiones.describirRecibir(inv('s', '2026-11-10', { pagada: true })), 'Cobrado: sin dato');
    assert.match(Inversiones.describirRecibir(inv('d', '2026-12-15', { moneda: 'usd', monto: 1000, montoFinal: 1010 })), /US\$|USD|\$/);
});

test('filasResumen: solo muestra lo que tiene datos y por moneda', () => {
    const r = Inversiones.analizar([
        inv('a', '2026-11-20', { montoFinal: 103000 }),
        inv('u', '2026-12-20', { tipo: 'plazo-fijo-uva' }),
        inv('d', '2026-10-25', { moneda: 'usd', monto: 1000, pagada: true, fechaPago: '2026-10-25', montoCobrado: 1010 }),
    ]);
    const filas = Inversiones.filasResumen(r, { etiquetaCantidad: 'Inversiones que vencen' });
    assert.deepEqual(filas.map(f => f.etiqueta), ['Inversiones que vencen', 'Capital invertido', 'Capital invertido USD', 'Interés cobrado USD', 'Interés por cobrar (estimado)', 'Rendimiento promedio', 'Rendimiento promedio USD', 'Sin monto a recibir']);
    assert.equal(filas[0].texto, '3');
    assert.equal(filas.find(f => f.etiqueta === 'Rendimiento promedio USD').texto, '+1.00%');
    assert.equal(filas.at(-1).texto, '1');

    // sin nada: al menos cantidad y capital en pesos (0), sin filas vacías
    assert.deepEqual(Inversiones.filasResumen(Inversiones.analizar([])).map(f => f.etiqueta), ['Inversiones', 'Capital invertido']);
});

test('anios y estadoServicio (la fila de la lista de servicios)', () => {
    const s = servicio([inv('a', '2026-12-15'), inv('b', '2027-03-01'), inv('c', '2026-01-10', { pagada: true, fechaPago: '2026-01-10' })]);
    assert.deepEqual(Inversiones.anios(s), [2027, 2026]);
    const e = Inversiones.estadoServicio(s, HOY);
    assert.equal(e.claseEstado, 'lejano');
    assert.equal(e.estado, 'Vence en 30 días');
    assert.match(e.montoTexto, /100\.000/);
    assert.equal(e.fechaTexto, '15/12/2026');
    assert.deepEqual(Inversiones.estadoServicio(servicio([]), HOY), { estado: 'Sin inversiones', claseEstado: 'sin-facturas', montoTexto: '-', fechaTexto: '' });
    assert.equal(Inversiones.estadoServicio(servicio([inv('v', '2026-11-01')]), HOY).estado, 'Vencida, sin cobrar');
});

// ---- «Otra» con nombre propio (tipoNombre): los nombres salen de las propias inversiones ----
const otra = (id, nombre, extra = {}) => inv(id, '2026-12-15', { tipo: 'otro', ...(nombre === undefined ? {} : { tipoNombre: nombre }), ...extra });

test('nombre propio: solo cuenta con «Otra», se limpia y se muestra como etiqueta', () => {
    assert.equal(limpiarTipoNombre('  Bono   CER '), 'Bono CER');
    assert.equal(nombrePropioInversion(otra('a', ' Bono  CER ')), 'Bono CER');
    assert.equal(nombrePropioInversion(inv('b', '2026-12-15', { tipo: 'plazo-fijo', tipoNombre: 'Bono CER' })), '', 'con otro tipo se ignora');
    assert.equal(nombrePropioInversion(otra('c')), '');
    assert.equal(datosTipoInversion(otra('a', 'Bono CER')).etiqueta, 'Bono CER');
    assert.equal(datosTipoInversion(otra('a', 'Bono CER')).id, 'otro');
    assert.equal(datosTipoInversion(otra('c')).etiqueta, 'Otra');
    assert.equal(datosTipoInversion(inv('d', '2026-12-15', { tipo: 'plazo-fijo-uva' })).etiqueta, 'Plazo fijo UVA');
    assert.equal(datosTipoInversion(inv('e', '2026-12-15', { tipo: 'raro', tipoNombre: 'X' })).etiqueta, 'X', 'un tipo desconocido cuenta como «Otra» y puede llevar nombre');
});

test('nombres, sugerencias y canonización: una sola grafía por nombre (sin distinguir mayúsculas ni acentos)', () => {
    const lista = [otra('a', 'Bono CER'), otra('b', 'bono  cer'), otra('c', 'Fondo Común'), otra('d', 'fondo comun'), otra('e'), inv('f', '2026-12-15')];
    assert.deepEqual(nombresTipoInversion(lista), ['Bono CER', 'Fondo Común']);
    assert.equal(canonizarTipoNombre(lista, 'BONO cer'), 'Bono CER');
    assert.equal(canonizarTipoNombre(lista, 'fondo COMUN'), 'Fondo Común');
    assert.equal(canonizarTipoNombre(lista, '  Caución '), 'Caución', 'uno nuevo se guarda tal cual, sin espacios de más');
    assert.equal(canonizarTipoNombre(lista, '   '), '');
    assert.deepEqual(nombresTipoInversion([]), []);
});

test('filtro: un ítem por nombre propio, «Otra (todas)» agrupa todas las «Otra» y los tipos fijos siguen igual', () => {
    const lista = [otra('a', 'Bono CER'), otra('b', 'bono cer'), otra('c', 'Fondo Común'), otra('d'), inv('e', '2026-12-15'), inv('f', '2026-12-15', { tipo: 'plazo-fijo-uva' })];
    const opciones = tiposFiltroInversion(lista);
    assert.deepEqual(opciones.map(o => o.etiqueta), ['Plazo fijo', 'Plazo fijo UVA', 'Otra (todas)', 'Bono CER', 'Fondo Común']);
    assert.deepEqual(filtrarPorTipoInversion(lista, opciones.find(o => o.etiqueta === 'Bono CER').id).map(i => i.id), ['a', 'b']);
    assert.deepEqual(filtrarPorTipoInversion(lista, opciones.find(o => o.etiqueta === 'Fondo Común').id).map(i => i.id), ['c']);
    assert.deepEqual(filtrarPorTipoInversion(lista, 'otro').map(i => i.id), ['a', 'b', 'c', 'd'], '«Otra (todas)»');
    assert.deepEqual(filtrarPorTipoInversion(lista, 'plazo-fijo').map(i => i.id), ['e']);
    assert.equal(filtrarPorTipoInversion(lista, '').length, 6);
    assert.equal(filtrarPorTipoInversion(lista, 'otro:inexistente').length, 0);
    assert.deepEqual(tiposFiltroInversion([inv('e', '2026-12-15')]).map(o => o.etiqueta), ['Plazo fijo', 'Plazo fijo UVA', 'Otra'], 'sin nombres propios, «Otra» a secas');
});

test('Inversiones.filtrar y analizarPeriodo aceptan el filtro por nombre propio', () => {
    const s = servicio([otra('a', 'Bono CER', { montoFinal: 110000 }), otra('b', 'Fondo Común'), inv('c', '2026-12-15')]);
    const id = tiposFiltroInversion(s.facturas).find(o => o.etiqueta === 'Bono CER').id;
    assert.deepEqual(Inversiones.filtrar(s, { tipo: id }).map(i => i.id), ['a']);
    const r = Inversiones.analizarPeriodo(s, '', '', id);
    assert.equal(r.cantidad, 1);
    assert.equal(r.interesEstimado.ars, 10000);
});

test('importar: el nombre propio se limpia, se valida y solo se acepta en inversiones', () => {
    const [f] = normalizar([otra('a', '  Bono   CER ')]);
    assert.equal(f.tipoNombre, 'Bono CER');
    const [g] = normalizar([otra('b')]);
    assert.equal('tipoNombre' in g, false);
    rota([otra('a', 'x'.repeat(500))], /nombre del tipo/);
    const r = IE.normalizarDatos([{ id: 'luz', nombre: 'Luz', categoria: '', facturas: [{ id: 'f', monto: 5, fecha: '2026-11-10', pagada: false, fechaPago: null, tipoNombre: 'X' }] }]);
    assert.equal('tipoNombre' in r.servicios[0].facturas[0], false);
});

// ---- calendario: inversiones sin cobrar, aparte del color del día ----
import { CalendarioVencimientos as Cal } from '../src/services/calendario-vencimientos.js';

test('calendario: con { inversiones: true } marca solo las sin cobrar, sin tocar color ni totales del día', () => {
    const luz = { id: 'luz', nombre: 'Luz', categoria: '', facturas: [{ id: 'f1', fecha: '2026-11-20', monto: 50, moneda: 'ars', pagada: false }] };
    const s = servicio([
        inv('mismo', '2026-11-20', { monto: 1000 }),                                                      // mismo día que una factura
        inv('uva', '2026-11-20', { tipo: 'plazo-fijo-uva' }),                                             // dos inversiones el mismo día
        inv('vencida', '2026-11-05'),                                                                     // venció sin cobrar
        inv('solo', '2026-11-28', { tipo: 'otro', tipoNombre: 'Bono CER' }),                              // día sin facturas
        inv('cobrada', '2026-11-25', { pagada: true, fechaPago: '2026-11-25' }),                          // no se muestra
        inv('otroMes', '2026-12-10'),                                                                     // otro mes
    ]);
    const celda = (m, dia) => m.semanas.flat().find(c => c?.dia === dia);
    const con = Cal.construirMes([luz, s], { anio: 2026, mes: 10 }, HOY, { inversiones: true });
    const sin = Cal.construirMes([luz, s], { anio: 2026, mes: 10 }, HOY);

    assert.deepEqual(celda(con, 20).inversiones.map(x => x.inversion.id).sort(), ['mismo', 'uva']);
    assert.equal(celda(con, 20).facturas.length, 1, 'la factura sigue en su día');
    assert.deepEqual([celda(con, 20).clase, celda(con, 20).total], [celda(sin, 20).clase, celda(sin, 20).total], 'color y total del día no cambian');
    assert.deepEqual(celda(con, 28).inversiones.map(x => x.inversion.id), ['solo']);
    assert.equal(celda(con, 28).clase, '', 'un día solo con inversiones no toma color de factura');
    assert.deepEqual(celda(con, 5).inversiones.map(x => [x.inversion.id, x.clase, x.texto]), [['vencida', 'vencido', 'Vencida, sin cobrar']]);
    assert.equal(celda(con, 25).inversiones.length, 0, 'las cobradas no se muestran');
    assert.deepEqual(con.resumen.inversiones, { pendientes: 4, vencidas: 1 });
    assert.deepEqual(con.resumen.total, sin.resumen.total);
    assert.deepEqual(con.resumen.pendiente, sin.resumen.pendiente);
    assert.equal(con.resumen.facturas, sin.resumen.facturas);
    assert.deepEqual(Cal.construirMes([luz, s], { anio: 2026, mes: 11 }, HOY, { inversiones: true }).resumen.inversiones, { pendientes: 1, vencidas: 0 });
});

test('calendario: sin la opción (o sin el servicio) no hay inversiones y las celdas siempre traen la lista', () => {
    const s = servicio([inv('a', '2026-11-20')]);
    const sin = Cal.construirMes([s], { anio: 2026, mes: 10 }, HOY);
    assert.deepEqual(sin.resumen.inversiones, { pendientes: 0, vencidas: 0 });
    assert.ok(sin.semanas.flat().filter(Boolean).every(c => Array.isArray(c.inversiones) && c.inversiones.length === 0));
    assert.deepEqual(Cal.construirMes([], { anio: 2026, mes: 10 }, HOY, { inversiones: true }).resumen.inversiones, { pendientes: 0, vencidas: 0 });
});
