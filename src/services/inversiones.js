import { parseDate, diasHasta, restaFechas } from '../core/fechas.js';
import { formatearFecha, formatearMoneda } from '../core/formato.js';
import { EstadoFacturas } from './estado-facturas.js';
import { filtrarPorTipoInversion } from './tipos-inversion.js';

// ====================================================================
// INVERSIONES — reglas de dominio puras (sin DOM). Cada inversión es un registro de `servicio.facturas` del servicio especial:
//   monto = capital invertido, fecha = vencimiento, pagada = cobrada (fechaPago = fecha de cobro),
//   inicio?, entidad?, montoFinal? (estimado a recibir; en un plazo fijo UVA no se conoce), montoCobrado? (lo realmente cobrado).
// Todas reciben `hoy` para poder probarse con una fecha fija.
// ====================================================================
/** Campos propios de una inversión dentro de su registro (además de monto, fecha, moneda, tipo, pagada y fechaPago); `tipoNombre` es el nombre propio de una inversión «Otra». Sincronización e importación los tratan como parte del registro. */
export const CAMPOS_INVERSION = Object.freeze(['inicio', 'entidad', 'montoFinal', 'montoCobrado', 'tipoNombre']);

const monedaDe = inv => (inv.moneda === 'usd' ? 'usd' : 'ars');
const dato = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const porMoneda = () => ({ ars: 0, usd: 0 });

/** Lo que se cobra (o se cobró) al final: lo cobrado si ya se cobró y se cargó, si no el estimado; null si no se sabe. */
const montoFinalDe = inv => (inv.pagada ? (dato(inv.montoCobrado) ?? dato(inv.montoFinal)) : dato(inv.montoFinal));

export const Inversiones = {
    /** Estado derivado (no se guarda): clase de color, texto y días hasta el vencimiento (null si está cobrada). */
    estado(inv, hoy = new Date()) {
        if (inv.pagada) return { clase: 'pagado', texto: `Cobrada ${inv.fechaPago ? formatearFecha(inv.fechaPago) : 'sin fecha'}`, dias: null };
        const { estado, claseEstado } = EstadoFacturas.estadoVencimiento(inv.fecha, hoy);
        return { clase: claseEstado, texto: claseEstado === 'vencido' ? 'Vencida, sin cobrar' : estado, dias: diasHasta(inv.fecha, hoy) };
    },

    /** Interés y rendimiento de una inversión; cada dato es null mientras no se pueda calcular (p. ej. UVA sin monto final). */
    interes(inv) {
        const montoFinal = montoFinalDe(inv);
        const interes = montoFinal === null ? null : montoFinal - inv.monto;
        const rendimiento = interes === null || !(inv.monto > 0) ? null : (interes / inv.monto) * 100;
        const dias = inv.inicio ? diasHasta(inv.fecha, parseDate(inv.inicio)) : 0;
        const plazoDias = dias > 0 ? dias : null;
        const tna = rendimiento !== null && plazoDias !== null ? (rendimiento * 365) / plazoDias : null;
        return { montoFinal, interes, rendimiento, plazoDias, tna };
    },

    /** Activas (sin cobrar, por vencimiento más próximo) y cobradas (la más reciente primero). */
    separar(servicio) {
        const activas = servicio.facturas.filter(f => !f.pagada).sort((a, b) => restaFechas(a.fecha, b.fecha));
        const cobradas = servicio.facturas.filter(f => f.pagada).sort((a, b) => restaFechas(b.fecha, a.fecha));
        return { activas, cobradas };
    },

    /** La inversión que representa al servicio en la lista: la vencida más antigua (pide atención), si no la próxima a vencer, si no la última cobrada. */
    proximaInversion(servicio, hoy = new Date()) {
        if (!servicio?.facturas?.length) return null;
        const { activas, cobradas } = Inversiones.separar(servicio);
        return activas.find(i => diasHasta(i.fecha, hoy) < 0) || activas[0] || cobradas[0] || null;
    },

    /** «A recibir» (o «Cobrado») con interés y rendimiento cuando se conoce el monto final; si no, «A calcular». */
    describirRecibir(inv) {
        const moneda = monedaDe(inv);
        const rotulo = inv.pagada ? 'Cobrado' : 'A recibir';
        const { montoFinal, interes, rendimiento } = Inversiones.interes(inv);
        if (montoFinal === null || interes === null || rendimiento === null) return `${rotulo}: ${inv.pagada ? 'sin dato' : 'A calcular'}`;
        const signo = interes >= 0 ? '+' : '';
        return `${rotulo}: ${formatearMoneda(montoFinal, moneda)} (${signo}${formatearMoneda(interes, moneda)} · ${signo}${rendimiento.toFixed(2)}%)`;
    },

    /**
     * Filas de resumen de un `analizar(...)` como { etiqueta, texto }: las muestran igual las estadísticas mensuales, anuales e individuales
     * (cada una las pinta con su propio marcado). Solo aparecen las monedas y los montos que tienen datos.
     * @param {ReturnType<typeof Inversiones.analizar>} r @param {{ etiquetaCantidad?: string }} [opciones]
     */
    filasResumen(r, { etiquetaCantidad = 'Inversiones' } = {}) {
        const filas = [{ etiqueta: etiquetaCantidad, texto: String(r.cantidad) }];
        const montos = (etiqueta, v, siempre = false) => {
            if (v.ars !== 0 || (siempre && v.usd === 0)) filas.push({ etiqueta, texto: formatearMoneda(v.ars, 'ars') });
            if (v.usd !== 0) filas.push({ etiqueta: `${etiqueta} USD`, texto: formatearMoneda(v.usd, 'usd') });
        };
        montos('Capital invertido', r.capital, true);
        montos('Interés cobrado', r.interesCobrado);
        montos('Interés por cobrar (estimado)', r.interesEstimado);
        for (const [moneda, sufijo] of /** @type {const} */ ([['ars', ''], ['usd', ' USD']])) {
            const pct = r.rendimiento[moneda];
            if (pct !== null) filas.push({ etiqueta: `Rendimiento promedio${sufijo}`, texto: `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%` });
        }
        if (r.sinEstimar > 0) filas.push({ etiqueta: 'Sin monto a recibir', texto: String(r.sinEstimar) });
        return filas;
    },

    /** Años en los que vence alguna inversión (de mayor a menor). */
    anios(servicio) {
        return [...new Set(servicio.facturas.map(i => parseDate(i.fecha).getFullYear()))].sort((a, b) => b - a);
    },

    /** Texto y clase de la fila del servicio en la lista: la inversión que lo representa, con su monto, vencimiento y estado. */
    estadoServicio(servicio, hoy = new Date()) {
        const inv = Inversiones.proximaInversion(servicio, hoy);
        if (!inv) return { estado: 'Sin inversiones', claseEstado: 'sin-facturas', montoTexto: '-', fechaTexto: '' };
        const { clase, texto } = Inversiones.estado(inv, hoy);
        return { estado: texto, claseEstado: clase, montoTexto: formatearMoneda(inv.monto, monedaDe(inv)), fechaTexto: formatearFecha(inv.fecha) };
    },

    /** Inversiones por rango de vencimiento ISO (ambos límites opcionales, inclusivos) y tipo ('' = todos), por fecha. No muta el servicio. */
    filtrar(servicio, { desde = '', hasta = '', tipo = '' } = {}) {
        let lista = [...servicio.facturas];
        if (desde) lista = lista.filter(i => i.fecha >= desde);
        if (hasta) lista = lista.filter(i => i.fecha <= hasta);
        return filtrarPorTipoInversion(lista, tipo).sort((a, b) => restaFechas(a.fecha, b.fecha));
    },

    /** Inversiones que vencen en el mes (0-11) y año dados, cobradas o no. */
    deMes(servicio, { mes, anio }) {
        return servicio.facturas.filter(i => { const f = parseDate(i.fecha); return f.getMonth() === mes && f.getFullYear() === anio; });
    },

    /** Inversiones que vencen en el año dado, cobradas o no. */
    deAnio(servicio, anio) {
        return servicio.facturas.filter(i => parseDate(i.fecha).getFullYear() === anio);
    },

    /**
     * Totales de una lista de inversiones, siempre por moneda: capital, interés cobrado (cobradas con monto conocido),
     * interés estimado por cobrar (sin cobrar y con monto a recibir), rendimiento ponderado por capital y cuántas no tienen monto final conocido.
     */
    analizar(inversiones) {
        const capital = porMoneda(), interesCobrado = porMoneda(), interesEstimado = porMoneda();
        const base = porMoneda(), ganancia = porMoneda();
        let sinEstimar = 0;
        for (const inv of inversiones) {
            const m = monedaDe(inv);
            capital[m] += inv.monto;
            const { interes } = Inversiones.interes(inv);
            if (interes === null) { sinEstimar++; continue; }
            (inv.pagada ? interesCobrado : interesEstimado)[m] += interes;
            base[m] += inv.monto;
            ganancia[m] += interes;
        }
        const pct = m => (base[m] > 0 ? (ganancia[m] / base[m]) * 100 : null);
        return { cantidad: inversiones.length, capital, interesCobrado, interesEstimado, rendimiento: { ars: pct('ars'), usd: pct('usd') }, sinEstimar };
    },

    /** Análisis de las inversiones de un servicio en [desde, hasta] (por vencimiento) y de un tipo. */
    analizarPeriodo(servicio, desde = '', hasta = '', tipo = '') {
        return Inversiones.analizar(Inversiones.filtrar(servicio, { desde, hasta, tipo }));
    },

    /** Cartera actual: lo que está en curso (sin cobrar) por moneda, cuántas hay, cuántas vencieron sin cobrar y el próximo vencimiento. */
    resumenCartera(servicio, hoy = new Date()) {
        const { activas } = Inversiones.separar(servicio);
        const vencidas = activas.filter(i => diasHasta(i.fecha, hoy) < 0);
        const proxima = activas.find(i => diasHasta(i.fecha, hoy) >= 0) || null;
        return { ...Inversiones.analizar(activas), cantidadActivas: activas.length, cantidadVencidas: vencidas.length, proximoVencimiento: proxima ? proxima.fecha : null };
    },
};
