import { crearCatalogoTipos } from './catalogo-tipos.js';

// ====================================================================
// TIPOS DE INGRESO — catálogo único (sin DOM). Para sumar un tipo nuevo alcanza con agregarlo acá
// (y su <option> en los formularios de ingreso de index.html); el importador, la lista y el filtro lo toman de este catálogo.
// ====================================================================
const catalogo = crearCatalogoTipos([
    { id: 'regular', etiqueta: 'Regular', emoji: '💵' },
    { id: 'complementario', etiqueta: 'Complementario', emoji: '💼' },
    { id: 'transferencia', etiqueta: 'Transferencia', emoji: '🔄' },
]);

export const TIPOS_INGRESO = catalogo.lista;
export const TIPO_INGRESO_REGULAR = 'regular';

/** Datos del tipo de un ingreso; lo que no es un tipo conocido (o falta) cuenta como Regular. */
export const infoTipoIngreso = catalogo.info;
export const esTipoIngreso = catalogo.es;
export const etiquetaFiltroIngreso = catalogo.etiqueta;
/** Ingresos de la lista que son del tipo `tipo`; con '' (o un tipo que no existe) devuelve todos. */
export const filtrarPorTipoIngreso = catalogo.filtrar;
