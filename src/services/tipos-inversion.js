import { normalizarBusqueda } from '../core/busqueda-texto.js';
import { crearCatalogoTipos } from './catalogo-tipos.js';

// ====================================================================
// TIPOS DE INVERSIÓN — catálogo único (sin DOM). Sumar un tipo (fondo común, bono…) es agregar una línea acá;
// las opciones de los selects se arman desde este catálogo, así que no hay nada más que tocar.
// Además, una inversión de tipo «Otra» puede llevar su propio nombre (`tipoNombre`, p. ej. «Bono CER»): no hay una lista que mantener,
// los nombres salen de las propias inversiones (se sugieren al cargar y alimentan el filtro de las estadísticas).
// ====================================================================
const catalogo = crearCatalogoTipos([
    { id: 'plazo-fijo', etiqueta: 'Plazo fijo', emoji: '🏦' },
    { id: 'plazo-fijo-uva', etiqueta: 'Plazo fijo UVA', emoji: '📈' },
    { id: 'otro', etiqueta: 'Otra', emoji: '💰' },
], 'otro');

export const TIPOS_INVERSION = catalogo.lista;
export const TIPO_INVERSION_POR_DEFECTO = 'plazo-fijo';
export const TIPO_INVERSION_OTRO = 'otro';

/** Datos del tipo de una inversión; lo que no es un tipo conocido (o falta) cuenta como «Otra». */
export const infoTipoInversion = catalogo.info;
export const esTipoInversion = catalogo.es;
export const etiquetaFiltroInversion = catalogo.etiqueta;

const PREFIJO_NOMBRE = 'otro:';   // los ítems del filtro que son un nombre propio llevan este prefijo + el nombre normalizado

/** Nombre propio de un tipo: sin espacios de más. */
export const limpiarTipoNombre = texto => String(texto ?? '').replace(/\s+/g, ' ').trim();
/** Identidad de un nombre: sin distinguir mayúsculas, acentos ni espacios de más («Bono CER» = «bono  cer»). */
const claveNombre = texto => normalizarBusqueda(limpiarTipoNombre(texto));

/** Nombre propio de una inversión «Otra» ('' si no es «Otra» o no lo tiene). */
export const nombrePropioInversion = inv => (catalogo.info(inv).id === 'otro' ? limpiarTipoNombre(inv?.tipoNombre) : '');

/** Datos del tipo para mostrar: el del catálogo y, si es «Otra» con nombre propio, ese nombre como etiqueta. */
export function datosTipoInversion(inv) {
    const base = catalogo.info(inv);
    const nombre = nombrePropioInversion(inv);
    return nombre ? { ...base, etiqueta: nombre } : base;
}

/** Nombres propios distintos de una lista de inversiones (una sola grafía por nombre: la primera que aparece), en orden alfabético. */
export function nombresTipoInversion(inversiones) {
    const vistos = new Map();
    for (const inv of inversiones) {
        const nombre = nombrePropioInversion(inv);
        if (nombre && !vistos.has(claveNombre(nombre))) vistos.set(claveNombre(nombre), nombre);
    }
    return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'es'));
}

/** Nombre listo para guardar: si ya existe con otra grafía de mayúsculas o acentos, se usa la existente; '' si quedó vacío. */
export function canonizarTipoNombre(inversiones, nombre) {
    const limpio = limpiarTipoNombre(nombre);
    if (!limpio) return '';
    return nombresTipoInversion(inversiones).find(n => claveNombre(n) === claveNombre(limpio)) ?? limpio;
}

/** Opciones del filtro «Tipo» de las estadísticas: los tipos del catálogo y un ítem por cada nombre propio que haya. */
export function tiposFiltroInversion(inversiones) {
    const nombres = nombresTipoInversion(inversiones);
    return [
        ...TIPOS_INVERSION.map(t => ({ id: t.id, etiqueta: t.id === 'otro' && nombres.length ? 'Otra (todas)' : t.etiqueta })),
        ...nombres.map(n => ({ id: PREFIJO_NOMBRE + claveNombre(n), etiqueta: n })),
    ];
}

/** Inversiones de la lista del tipo `tipo` (un id del catálogo o un nombre propio de `tiposFiltroInversion`); con '' (o un tipo que no existe) devuelve todas. */
export function filtrarPorTipoInversion(inversiones, tipo) {
    if (typeof tipo === 'string' && tipo.startsWith(PREFIJO_NOMBRE)) {
        const clave = tipo.slice(PREFIJO_NOMBRE.length);
        return inversiones.filter(i => nombrePropioInversion(i) !== '' && claveNombre(nombrePropioInversion(i)) === clave);
    }
    return catalogo.filtrar(inversiones, tipo);
}
