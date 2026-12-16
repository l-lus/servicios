import { crearCatalogoTipos } from './catalogo-tipos.js';

// ====================================================================
// TIPOS DE INVERSIÓN — catálogo único (sin DOM). Sumar un tipo (fondo común, bono…) es agregar una línea acá;
// las opciones de los selects se arman desde este catálogo, así que no hay nada más que tocar.
// ====================================================================
const catalogo = crearCatalogoTipos([
    { id: 'plazo-fijo', etiqueta: 'Plazo fijo', emoji: '🏦' },
    { id: 'plazo-fijo-uva', etiqueta: 'Plazo fijo UVA', emoji: '📈' },
    { id: 'otro', etiqueta: 'Otra', emoji: '💰' },
], 'otro');

export const TIPOS_INVERSION = catalogo.lista;
export const TIPO_INVERSION_POR_DEFECTO = 'plazo-fijo';

/** Datos del tipo de una inversión; lo que no es un tipo conocido (o falta) cuenta como «Otra». */
export const infoTipoInversion = catalogo.info;
export const esTipoInversion = catalogo.es;
export const etiquetaFiltroInversion = catalogo.etiqueta;
/** Inversiones de la lista que son del tipo `tipo`; con '' (o un tipo que no existe) devuelve todas. */
export const filtrarPorTipoInversion = catalogo.filtrar;
