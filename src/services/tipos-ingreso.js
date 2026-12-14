// ====================================================================
// TIPOS DE INGRESO — catálogo único (sin DOM). Para sumar un tipo nuevo alcanza con agregarlo acá
// (y su <option> en los formularios de index.html); el importador, la lista y el filtro lo toman de este catálogo.
// ====================================================================
export const TIPOS_INGRESO = Object.freeze([
    { id: 'regular', etiqueta: 'Regular', emoji: '💵' },
    { id: 'complementario', etiqueta: 'Complementario', emoji: '💼' },
    { id: 'transferencia', etiqueta: 'Transferencia', emoji: '🔄' },
]);

export const TIPO_INGRESO_REGULAR = 'regular';

/** Datos del tipo de un ingreso; lo que no es un tipo conocido (o falta) cuenta como Regular. */
export function infoTipoIngreso(ingreso) {
    return TIPOS_INGRESO.find(t => t.id === ingreso?.tipo) || TIPOS_INGRESO[0];
}

/** ¿Es un tipo del catálogo? */
export const esTipoIngreso = id => TIPOS_INGRESO.some(t => t.id === id);

/** Etiqueta del tipo elegido como filtro, o '' si no hay filtro (todos). */
export const etiquetaFiltroIngreso = tipo => TIPOS_INGRESO.find(t => t.id === tipo)?.etiqueta || '';

/** Ingresos de la lista que son del tipo `tipo`; con '' (o un tipo que no existe) devuelve todos. */
export function filtrarPorTipoIngreso(ingresos, tipo) {
    if (!esTipoIngreso(tipo)) return ingresos;
    return ingresos.filter(i => infoTipoIngreso(i).id === tipo);
}
