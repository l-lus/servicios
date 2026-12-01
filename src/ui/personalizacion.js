import { EstiloCalendario } from '../core/estilo-calendario.js';
import { EstiloTarjeta } from '../core/estilo-tarjeta.js';
import { TEMAS, ENFASIS } from '../core/temas.js';
import { GestorTemas } from './gestor-temas.js';
import { ModalManager } from './gestor-modales.js';
import { TarjetaFondos } from './tarjeta-fondos.js';
import { VistaPrevia } from './vista-previa.js';

// ====================================================================
// PERSONALIZACIÓN (tarjeta de resumen, días del calendario, tema y énfasis, en vivo)
// ====================================================================
// Tres vistas previas integradas en un panel abajo de la página: Tarjeta de resumen, Calendario y Tema (desde el panel se pasa de una a otra).
// Se abren desde Ajustes, desde el botón de la varita del selector de perfiles o manteniendo y soltando una tarjeta o el encabezado.
// Este módulo no conoce Ajustes: quien abre una vista indica de qué modal viene (`desdeModal`), que se oculta mientras dura la vista previa
// y se reabre al terminar. Lo que cambia se avisa con `alCambiar` (los indicadores de Ajustes). Portado de ../horarios (ui/personalizacion.js).

/** @typedef {'resumen' | 'calendario' | 'tema'} VistaPersonalizacion */
/** @typedef {import('./vista-previa.js').ConfigVistaPrevia} ConfigVistaPrevia */

let _alCambiar = () => { };

/** Cómo se vuelve de la vista previa: con `desdeModal` ese modal (Ajustes, Perfiles) se oculta al abrir, conservando su entrada del historial, y se reabre al cerrar. @param {string | null} desdeModal */
function _ciclo(desdeModal) {
    return {
        antes: desdeModal ? () => ModalManager.cerrar(desdeModal, null, { sinHistorial: true }) : undefined,
        alCerrar: () => {
            _alCambiar();
            if (desdeModal) ModalManager.abrir(desdeModal, null, { sinHistorial: true });
        }
    };
}

/** Aplica un cambio y avisa (los indicadores de Ajustes). @param {() => void} fn */
const _cambiar = (fn) => () => { fn(); _alCambiar(); };

/** @param {string | null} desdeModal @returns {ConfigVistaPrevia} */
function _configResumen(desdeModal) {
    return {
        id: 'resumen',
        titulo: 'Tarjeta de resumen',
        idObjetivo: 'card-resumen',
        ..._ciclo(desdeModal),
        filas: [
            {
                etiqueta: 'Fondo ilustrado',
                descripcion: 'Ilustración decorativa de la tarjeta',
                icono: '#icon-sparkle',
                valor: () => TarjetaFondos._getLabelFondo(TarjetaFondos.getFondoCard()),
                alTocar: _cambiar(() => TarjetaFondos.toggleFondoCard())
            },
            {
                etiqueta: 'Estilo de tarjeta',
                descripcion: 'Diseño de la tarjeta principal',
                icono: '#icon-eye',
                valor: () => EstiloTarjeta.etiqueta(),
                alTocar: _cambiar(() => EstiloTarjeta.siguiente())
            }
        ]
    };
}

/** @param {string | null} desdeModal @returns {ConfigVistaPrevia} */
function _configCalendario(desdeModal) {
    return {
        id: 'calendario',
        titulo: 'Calendario',
        idObjetivo: 'card-calendario',
        ..._ciclo(desdeModal),
        // la variante arriba y el estilo al final: el panel crece hacia arriba y Estilo no cambia de lugar
        filas: [
            {
                etiqueta: 'Variante',
                descripcion: 'Relleno, aro o marca de cada día con vencimientos',
                valor: () => EstiloCalendario.etiquetaVariante(),
                alTocar: _cambiar(() => EstiloCalendario.siguienteVariante())
            },
            {
                etiqueta: 'Estilo de los días',
                descripcion: 'La forma: redondeado, cuadrado, cápsula o mínimo',
                icono: '#icon-calendar',
                valor: () => EstiloCalendario.etiqueta(),
                alTocar: _cambiar(() => EstiloCalendario.siguiente())
            }
        ]
    };
}

/** El tema no tiene tarjeta ni filas: se ve toda la página y se elige con círculos (color de fondo y énfasis). @param {string | null} desdeModal @returns {ConfigVistaPrevia} */
function _configTema(desdeModal) {
    return {
        id: 'tema',
        titulo: 'Tema de color',
        sinVelo: true,
        ..._ciclo(desdeModal),
        filas: [],
        circulos: [{
            titulo: 'Color de fondo',
            opciones: TEMAS,
            actual: () => GestorTemas.actual(),
            alElegir: (id) => { GestorTemas.elegirTema(id); _alCambiar(); }
        }, {
            titulo: 'Énfasis',
            opciones: ENFASIS,
            actual: () => GestorTemas.enfasisGuardado(),
            alElegir: (id) => GestorTemas.elegirEnfasis(id)
        }]
    };
}

const _VISTAS = { resumen: _configResumen, calendario: _configCalendario, tema: _configTema };

/**
 * Registra las tres vistas (integradas: desde el panel se pasa de una a otra, ver VistaPrevia.cambiar).
 * @param {{ alCambiar: () => void }} opciones qué hacer cuando cambia algo (los indicadores de Ajustes)
 */
function iniciar({ alCambiar }) {
    _alCambiar = alCambiar;
    VistaPrevia.registrarVista('resumen', () => _configResumen(null));
    VistaPrevia.registrarVista('calendario', () => _configCalendario(null));
    VistaPrevia.registrarVista('tema', () => _configTema(null));
    VistaPrevia.definirOrden(['resumen', 'calendario', 'tema']);
}

/** Abre una vista previa. @param {VistaPersonalizacion} vista @param {{ desdeModal?: string | null }} [opciones] */
function abrir(vista, { desdeModal = null } = {}) {
    VistaPrevia.abrir(_VISTAS[vista](desdeModal));
}

export const Personalizacion = { iniciar, abrir };
