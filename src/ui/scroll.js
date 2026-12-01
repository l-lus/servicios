import { Movimiento } from '../core/movimiento.js';

// ====================================================================
// SCROLL — llevar a la vista un desplegable recién abierto (portado de ../horarios)
// ====================================================================

const _MARGEN_DESPLEGADO_PX = 12;
const _ESPERA_MAX_DESPLIEGUE_MS = 700;   // por si el transitionend no llega (pestaña en segundo plano, transición cortada)

/** Espera a que el desplegable (`.collapsible`) termine de abrirse: el fin de su transición de alto, o un tope por las dudas. @param {HTMLElement} panel */
function _finDeDespliegue(panel) {
    return new Promise(/** @param {(v?: any) => void} resolve */ resolve => {
        let listo = false;
        const fin = () => {
            if (listo) return;
            listo = true;
            panel.removeEventListener('transitionend', alTerminar);
            resolve();
        };
        /** @param {TransitionEvent} e */
        const alTerminar = (e) => { if (e.target === panel && e.propertyName === 'grid-template-rows') fin(); };
        panel.addEventListener('transitionend', alTerminar);
        setTimeout(fin, Movimiento.reducido() ? 0 : _ESPERA_MAX_DESPLIEGUE_MS);
    });
}

/** Lo que se ve de `el`: la ventana recortada por cada contenedor con scroll que lo rodea. @param {Element} el */
function _areaVisible(el) {
    let top = 0;
    let bottom = window.innerHeight;
    for (let a = el.parentElement; a; a = a.parentElement) {
        const oy = getComputedStyle(a).overflowY;
        if (oy !== 'auto' && oy !== 'scroll') continue;
        const r = a.getBoundingClientRect();
        top = Math.max(top, r.top);
        bottom = Math.min(bottom, r.bottom);
    }
    return { top, bottom };
}

/** El contenedor que hay que desplazar para mover `el`: el primero con scroll (y algo para desplazar) que lo rodea, o la ventana. @param {Element} el */
function _desplazableDe(el) {
    for (let a = el.parentElement; a; a = a.parentElement) {
        const oy = getComputedStyle(a).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && a.scrollHeight > a.clientHeight) return a;
    }
    return window;
}

/**
 * Un desplegable recién abierto (`.collapsible`): cuando termina de abrirse, si quedó cortado abajo, se desplaza lo mínimo para mostrarlo,
 * sin llevar el botón que lo abrió (`ancla`) por encima del borde superior: si no entra entero, se ve su comienzo junto al botón.
 * @param {HTMLElement | null} panel
 * @param {{ ancla?: HTMLElement | null }} [opciones]
 */
export async function _revelarDesplegado(panel, { ancla = null } = {}) {
    if (!panel) return;
    await _finDeDespliegue(panel);
    if (!panel.classList.contains('expanded')) return;   // se volvió a cerrar mientras se abría
    const r = panel.getBoundingClientRect();
    const area = _areaVisible(panel);
    const falta = r.bottom + _MARGEN_DESPLEGADO_PX - area.bottom;
    if (falta <= 0) return;
    const tope = (ancla ?? panel).getBoundingClientRect().top - _MARGEN_DESPLEGADO_PX - area.top;
    const desplazar = Math.min(falta, Math.max(0, tope));
    if (desplazar > 0) _desplazableDe(panel).scrollBy({ top: desplazar, behavior: Movimiento.scrollBehavior() });
}
