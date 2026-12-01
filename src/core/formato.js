import { parseDate } from './fechas.js';

// ====================================================================
// FORMATO — monedas y fechas para mostrar (es-AR), sin DOM
// ====================================================================
export function formatearMoneda(monto, moneda = 'ars') {
    const decimales = (Number.isInteger(monto) || monto % 1 === 0) ? 0 : 2;
    if (moneda === 'usd') {
        return 'u$s ' + new Intl.NumberFormat('es-AR', {
            minimumFractionDigits: decimales, maximumFractionDigits: decimales
        }).format(monto);
    }
    return new Intl.NumberFormat('es-AR', {
        style: 'currency', currency: 'ARS',
        minimumFractionDigits: decimales, maximumFractionDigits: decimales
    }).format(monto);
}

export function formatearFecha(fecha) {
    return parseDate(fecha).toLocaleDateString('es-AR', {
        day: '2-digit', month: '2-digit', year: 'numeric'
    });
}

/** Un instante (ISO o Date) como «dd/mm/aaaa hh:mm» en es-AR; '' si no es una fecha válida. @param {string | Date} instante */
export function formatearFechaHora(instante) {
    const d = instante instanceof Date ? instante : new Date(instante);
    if (Number.isNaN(d.getTime())) return '';
    const fecha = d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${fecha} ${hora}`;
}

/** '1 factura' / '3 facturas'. */
export function plural(n, singular, plural) {
    return `${n} ${n !== 1 ? plural : singular}`;
}
