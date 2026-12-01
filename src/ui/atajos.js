import { $, delegado } from '../core/dom.js';
import { STORAGE_KEYS } from '../core/constantes.js';
import { StorageHelper } from '../core/almacenamiento.js';
import { EventosApp } from '../core/eventos.js';
import { Motion } from '../core/movimiento.js';
import { html, montar } from '../core/html.js';
import { MAX_ATAJOS, normalizarAtajos, alternarAtajo } from '../services/atajos.js';
import { Anim } from './animaciones.js';
import { ModalManager } from './gestor-modales.js';
import { IconosAnimados } from './iconos-animados.js';
import { Personalizacion } from './personalizacion.js';

// ====================================================================
// TARJETA DE ATAJOS (botones que el usuario elige, hasta MAX_ATAJOS; la lista es de cada perfil). Portado de ../horarios
// ====================================================================
// Muchas acciones ya existen como botones de otras partes (aunque estén ocultas o colapsadas): se las dispara desde acá para que haya un
// solo camino. Subir y Bajar usan los botones de respaldar y restaurar de la lista, que van al Gist o al archivo.

/**
 * Lo que la tarjeta necesita de la app (no recibe `app` entero).
 * @typedef {{
 *   abrirFactura: () => void, abrirServicio: () => void, abrirIngreso: () => void, ingresosHabilitados: () => boolean,
 *   abrirRespaldo: () => void, gistVinculado: () => boolean, gistConectado: () => boolean,
 *   abrirAyuda: () => void, abrirAjustes: () => void, alternarPrivacidad: () => void, privacidadActiva: () => boolean,
 *   ocultarTarjeta: () => void, mostrarToast: (mensaje: string, tipo?: string) => void
 * }} DependenciasAtajos
 */
/** @typedef {{ icono?: string, flecha?: { base: 'nube' | 'bandeja', sentido: 'subir' | 'bajar' }, titulo: string, desactivado?: boolean, inactivo?: boolean }} EstadoAtajo */
/** @typedef {{ id: string, nombre: string, descripcion: string, estado: () => EstadoAtajo, accion: (btn: HTMLElement) => void }} DefAtajo */

const _ETIQUETAS_ANIMACIONES = { auto: 'Auto', on: 'Sí', off: 'No' };

/** @type {DependenciasAtajos | null} */
let _deps = null;
const deps = () => /** @type {DependenciasAtajos} */ (_deps);

/** Ícono de Subir y Bajar: la nube (con Gist) o la bandeja (archivo), con la flecha que se anima al tocar. Igual que en la lista. @param {'subir' | 'bajar'} tipo @returns {EstadoAtajo} */
function _flechaRespaldo(tipo) {
    if (deps().gistVinculado()) return { flecha: { base: 'nube', sentido: tipo }, titulo: tipo === 'subir' ? 'Subir al Gist' : 'Bajar del Gist' };
    return tipo === 'subir' ? { flecha: { base: 'bandeja', sentido: 'subir' }, titulo: 'Respaldar' } : { flecha: { base: 'bandeja', sentido: 'bajar' }, titulo: 'Restaurar de un archivo' };
}

/** @param {string} id */
const _desactivado = (id) => !!$(id)?.disabled;

/**
 * Catálogo de atajos. `estado()` devuelve lo que cambia con la situación (ícono, título, desactivado, inactivo); `accion(btn)` lo que hace.
 * El orden de este arreglo es el de la lista del selector.
 * @type {ReadonlyArray<DefAtajo>}
 */
const CATALOGO = [
    {
        id: 'nueva-factura', nombre: 'Nueva factura', descripcion: 'Carga una factura de cualquier servicio',
        estado: () => ({ icono: '#icon-card', titulo: 'Nueva factura' }),
        accion: () => deps().abrirFactura()
    },
    {
        id: 'nuevo-servicio', nombre: 'Nuevo servicio', descripcion: 'Agrega un servicio a la lista',
        estado: () => ({ icono: '#icon-briefcase', titulo: 'Nuevo servicio' }),
        accion: () => deps().abrirServicio()
    },
    {
        id: 'nuevo-ingreso', nombre: 'Nuevo ingreso', descripcion: 'Registra un cobro (con Registrar ingresos activado en Ajustes)',
        estado: () => deps().ingresosHabilitados()
            ? { icono: '#icon-dollar', titulo: 'Nuevo ingreso' }
            : { icono: '#icon-dollar', titulo: 'Nuevo ingreso (activá Registrar ingresos en Ajustes)', desactivado: true },
        accion: () => deps().abrirIngreso()
    },
    {
        id: 'bajar', nombre: 'Bajar / Restaurar', descripcion: 'Baja del Gist; sin Gist, restaura desde un archivo',
        estado: () => _flechaRespaldo('bajar'),
        accion: (btn) => { IconosAnimados.animarFlecha(btn, 'bajar'); $('btn-hist-restaurar')?.click(); }
    },
    {
        id: 'subir', nombre: 'Subir / Respaldar', descripcion: 'Sube al Gist; sin Gist, abre el respaldo en archivo',
        estado: () => _flechaRespaldo('subir'),
        accion: (btn) => { IconosAnimados.animarFlecha(btn, 'subir'); $('btn-hist-respaldar')?.click(); }
    },
    {
        id: 'deshacer', nombre: 'Deshacer', descripcion: 'Deshace el último cambio',
        estado: () => ({ icono: '#icon-undo', titulo: 'Deshacer (Ctrl+Z)', desactivado: _desactivado('btn-undo') }),
        accion: (btn) => { IconosAnimados.girarIcono(btn, -1); $('btn-undo')?.click(); }
    },
    {
        id: 'rehacer', nombre: 'Rehacer', descripcion: 'Vuelve a aplicar el cambio deshecho',
        estado: () => ({ icono: '#icon-redo', titulo: 'Rehacer (Ctrl+Y)', desactivado: _desactivado('btn-redo') }),
        accion: (btn) => { IconosAnimados.girarIcono(btn, 1); $('btn-redo')?.click(); }
    },
    {
        id: 'personalizar', nombre: 'Personalizar', descripcion: 'Tema y énfasis, tarjeta de resumen y calendario, en vivo',
        estado: () => ({ icono: '#icon-magic', titulo: 'Personalizar' }),
        accion: () => Personalizacion.abrir('tema')
    },
    {
        id: 'respaldo', nombre: 'Respaldo y sincronización', descripcion: 'Archivo, GitHub Gist, cifrado y sincronización automática',
        // atenuado mientras no hay conexión con el Gist
        estado: () => deps().gistConectado()
            ? { icono: '#icon-cloud-sync', titulo: 'Respaldo y sincronización' }
            : { icono: '#icon-cloud-sync', titulo: 'Respaldo y sincronización (sin Gist configurado)', inactivo: true },
        accion: () => deps().abrirRespaldo()
    },
    {
        id: 'privacidad', nombre: 'Privacidad', descripcion: 'Desenfoca o muestra los montos del resumen',
        estado: () => ({ icono: '#icon-eye', titulo: deps().privacidadActiva() ? 'Privacidad: activada' : 'Privacidad: desactivada', inactivo: !deps().privacidadActiva() }),
        accion: () => deps().alternarPrivacidad()
    },
    {
        id: 'ayuda', nombre: 'Ayuda', descripcion: 'Abre la ayuda con buscador',
        estado: () => ({ icono: '#icon-help', titulo: 'Ayuda' }),
        accion: () => deps().abrirAyuda()
    },
    {
        id: 'ajustes', nombre: 'Ajustes', descripcion: 'Abre los ajustes de la app',
        estado: () => ({ icono: '#icon-settings', titulo: 'Ajustes' }),
        accion: () => deps().abrirAjustes()
    },
    {
        id: 'animaciones', nombre: 'Reducir animaciones', descripcion: 'Alterna entre Auto, Sí y No',
        estado: () => ({ icono: '#icon-activity', titulo: `Reducir animaciones: ${_ETIQUETAS_ANIMACIONES[Motion.modo()]}` }),
        accion: () => { Motion.siguienteModo(); deps().mostrarToast(`Reducir animaciones: ${_ETIQUETAS_ANIMACIONES[Motion.modo()]}`, 'info'); }
    },
];

const _IDS = CATALOGO.map(a => a.id);
/** @param {string | undefined} id */
const _porId = (id) => CATALOGO.find(a => a.id === id);

function obtenerAtajos() {
    return normalizarAtajos(StorageHelper.getObject(STORAGE_KEYS.ATAJOS, null, true), _IDS);
}

/** @param {string[]} lista */
function _guardar(lista) {
    StorageHelper.setItem(STORAGE_KEYS.ATAJOS, lista, true);
}

const _SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Pone el ícono en el `<svg>` del botón: uno simple, o el de respaldo con su flecha (ver IconosAnimados.ponerIconoFlecha).
 * Si es el mismo que ya tiene no lo toca: rearmarlo cortaría la animación de la flecha o del giro recién empezada.
 * @param {Element} btn @param {EstadoAtajo} est
 */
function _ponerIcono(btn, est) {
    const svg = /** @type {SVGElement | null} */ (btn.querySelector('svg'));
    if (!svg) return;
    const clave = est.flecha ? `${est.flecha.base}-${est.flecha.sentido}` : (est.icono ?? '');
    if (svg.dataset.icono === clave) return;
    svg.dataset.icono = clave;
    if (est.flecha) { IconosAnimados.ponerIconoFlecha(btn, est.flecha.base, est.flecha.sentido); return; }
    const use = document.createElementNS(_SVG_NS, 'use');
    use.setAttribute('href', est.icono ?? '');
    svg.replaceChildren(use);
}

/** @param {HTMLButtonElement} btn @param {DefAtajo} def */
function _aplicarEstado(btn, def) {
    const est = def.estado();
    btn.title = est.titulo;
    btn.setAttribute('aria-label', est.titulo);
    btn.disabled = !!est.desactivado;
    btn.classList.toggle('atajo-inactivo', !!est.inactivo);
    _ponerIcono(btn, est);
}

/** Actualiza ícono, título y estado de los botones ya dibujados (sin recrearlos, para no perder el foco del teclado). */
function actualizarEstados() {
    if (!_deps) return;
    document.querySelectorAll('#atajos-botones button[data-atajo]').forEach(btn => {
        const def = _porId(/** @type {HTMLElement} */ (btn).dataset.atajo);
        if (def) _aplicarEstado(/** @type {HTMLButtonElement} */ (btn), def);
    });
}

function _dibujar() {
    const grilla = $('atajos-botones');
    if (!grilla) return;
    const defs = obtenerAtajos().flatMap(id => _porId(id) ?? []);
    montar(grilla, html`${defs.map(def => html`<button class="atajo-btn" id="atajo-${def.id}" data-atajo="${def.id}" type="button"><svg class="icon"></svg></button>`)}`);
    actualizarEstados();
}

/** Agregar o quitar un atajo puede sumar o quitar una fila: el alto de la tarjeta se anima. Al arrancar la app, no. */
function renderizar(animar = true) {
    if (animar) Anim.alturaCambio($('card-atajos'), _dibujar);
    else _dibujar();
}

/** Con la lista ya dibujada solo se actualiza el estado de cada fila (no se vuelve a armar), para que los interruptores se animen al cambiar. */
function _sincronizarSelector() {
    const elegidos = obtenerAtajos();
    const llena = elegidos.length >= MAX_ATAJOS;
    document.querySelectorAll('#lista-atajos-opciones button[data-atajo]').forEach(btn => {
        const activo = elegidos.includes(/** @type {HTMLElement} */ (btn).dataset.atajo ?? '');
        btn.classList.toggle('btn-activo', activo);
        btn.setAttribute('aria-pressed', String(activo));
        /** @type {HTMLButtonElement} */ (btn).disabled = !activo && llena;
    });
    const contador = $('atajos-contador');
    if (contador) contador.textContent = `${elegidos.length}/${MAX_ATAJOS}`;
}

function _renderizarSelector() {
    const lista = $('lista-atajos-opciones');
    if (!lista) return;
    montar(lista, html`${CATALOGO.map(def => html`<button type="button" data-atajo="${def.id}" aria-pressed="false">
            <svg class="icon"></svg>
            <span class="settings-list-text"><span>${def.nombre}</span><span class="settings-list-desc">${def.descripcion}</span></span>
            <span class="toggle-switch" aria-hidden="true"></span>
        </button>`)}`);
    // el ícono de cada fila (los de respaldo, con su flecha), como en la tarjeta
    lista.querySelectorAll('button[data-atajo]').forEach(btn => {
        const def = _porId(/** @type {HTMLElement} */ (btn).dataset.atajo);
        if (def) _ponerIcono(btn, def.estado());
    });
    _sincronizarSelector();
}

function abrirSelector() {
    _renderizarSelector();
    ModalManager.abrirConPadre('modal-atajos');
}

function cerrarSelector() {
    ModalManager.cerrarConRetorno('modal-atajos');
}

/** @param {string} id */
function _alternarDesdeSelector(id) {
    const { lista, lleno } = alternarAtajo(obtenerAtajos(), id);
    if (lleno) { deps().mostrarToast(`Máximo ${MAX_ATAJOS} atajos`, 'error'); return; }
    _guardar(lista);
    _sincronizarSelector();
    renderizar();
}

/** @param {DependenciasAtajos} dependencias */
function iniciar(dependencias) {
    _deps = dependencias;
    renderizar(false);
    $('atajos-botones')?.addEventListener('click', (e) => {
        const btn = delegado(e, 'button[data-atajo]');
        const def = _porId(btn?.dataset.atajo);
        if (!btn || !def || btn.disabled) return;
        def.accion(btn);
        actualizarEstados();
    });
    $('btn-atajos-agregar')?.addEventListener('click', () => abrirSelector());
    $('lista-atajos-opciones')?.addEventListener('click', (e) => {
        const btn = delegado(e, 'button[data-atajo]');
        if (btn) _alternarDesdeSelector(btn.dataset.atajo ?? '');
    });
    $('btn-atajos-listo')?.addEventListener('click', () => cerrarSelector());
    // Ocultar desde el selector: se cierra el modal y se oculta la tarjeta con el aviso de siempre (cómo volver a mostrarla y deshacer)
    $('btn-atajos-ocultar')?.addEventListener('click', () => { cerrarSelector(); deps().ocultarTarjeta(); });
    ModalManager.registrarAccionVolver('modal-atajos', cerrarSelector);

    // Lo que cambia solo se refleja sin volver a dibujar la tarjeta: deshacer y rehacer disponibles (sus botones), el Gist,
    // y lo que se cambia en un modal (ingresos, privacidad)
    const observador = new MutationObserver(actualizarEstados);
    ['btn-undo', 'btn-redo'].forEach(id => { const el = $(id); if (el) observador.observe(el, { attributes: true, attributeFilter: ['disabled'] }); });
    EventosApp.on('gist:estado', actualizarEstados);
    EventosApp.on('modal:cerrado', actualizarEstados);
    EventosApp.on('config:atajos', () => renderizar());   // al restaurar un respaldo o cambiar de perfil
}

export const Atajos = { iniciar, renderizar, actualizarEstados, obtenerAtajos };
