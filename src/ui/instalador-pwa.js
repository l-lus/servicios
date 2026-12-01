import { $, esPWAInstalada } from '../core/dom.js';
import { urlScriptConfiable } from '../core/html.js';
import { AvisoActualizacion } from './aviso-actualizacion.js';
import { IconosAnimados } from './iconos-animados.js';
import { ToastManager } from './toast.js';

// ====================================================================
// INSTALADOR PWA — instalación en dispositivo, registro del SW y búsqueda de versiones nuevas
// ====================================================================
let deferredPrompt = null;

// Llamado de atención (solo cuando el navegador permite instalar): al cargar el botón se prolonga con la etiqueta «Instalar» (con un rebote de
// la flecha) y a los pocos segundos se repliega y queda el ícono. Se corta si la persona se acerca al botón o lo toca; al pasar el cursor
// o enfocarlo la etiqueta vuelve a aparecer (CSS). Portado de ../horarios.
const ETIQUETA_VISIBLE_MS = 2000;
/** @type {ReturnType<typeof setTimeout> | null} */
let _timerEtiqueta = null;

function _ocultarEtiqueta() {
    if (_timerEtiqueta !== null) clearTimeout(_timerEtiqueta);
    _timerEtiqueta = null;
    $('btn-install')?.classList.remove('con-etiqueta');
}

function _mostrarEtiqueta() {
    const btn = $('btn-install');
    if (!btn) return;
    _ocultarEtiqueta();
    btn.classList.add('con-etiqueta');
    IconosAnimados.rebotarFlecha(btn);
    _timerEtiqueta = setTimeout(_ocultarEtiqueta, ETIQUETA_VISIBLE_MS);
}

function init() {
    if (esPWAInstalada()) return;   // el botón arranca oculto (.hidden en index.html)

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        const btn = $('btn-install');
        if (btn) {
            btn.classList.remove('hidden');
            _mostrarEtiqueta();
        }
    });

    window.addEventListener('appinstalled', () => {
        _ocultarEtiqueta();
        $('btn-install')?.classList.add('hidden');
        deferredPrompt = null;
        ToastManager.mostrarToast('¡App instalada con éxito!', 'success');
    });
}

async function instalarApp() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
}

function bindEventos() {
    $('btn-install')?.addEventListener('click', () => { _ocultarEtiqueta(); instalarApp(); });
    ['pointerenter', 'focus'].forEach(ev => $('btn-install')?.addEventListener(ev, _ocultarEtiqueta));
}

// Mínimo entre búsquedas de versión nueva al volver a la app (el navegador por sí solo revisa poco si la PWA queda abierta en segundo plano)
const BUSQUEDA_MIN_MS = 60 * 1000;
// Con la pestaña a la vista y sin recargar (típico en PC) tampoco hay otra revisión: se busca cada tanto
const BUSQUEDA_PERIODICA_MS = 15 * 60 * 1000;

let _actualizando = false;

function registrarServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker.addEventListener('message', (e) => {
        if (!_actualizando) return;
        const datos = e.data;
        if (datos?.tipo === 'sw-progreso') AvisoActualizacion.progreso(datos.progreso);
        else if (datos?.tipo === 'sw-error') AvisoActualizacion.error();
    });

    // Sigue a un worker nuevo hasta que queda activo. La descarga de archivos no ocurre dentro de su `install` (Chromium la limita
    // a 3 pedidos simultáneos ahí, ver sw.js) sino después: al quedar instalado (en espera) se le pide con 'sw-descargar',
    // y recién cuando termina se activa. Por eso "lista" es al activarse, no al instalarse.
    /** @param {ServiceWorkerRegistration} registration @param {ServiceWorker} worker @param {boolean} avisar */
    const _seguirVersionNueva = (registration, worker, avisar) => {
        if (avisar) {
            _actualizando = true;
            AvisoActualizacion.iniciar();
        }
        const pedirDescarga = () => worker.postMessage({ tipo: 'sw-descargar' });
        if (worker.state === 'installed') pedirDescarga();
        worker.addEventListener('statechange', () => {
            if (worker.state === 'installed') pedirDescarga();
            if (!avisar) return;
            if (worker.state === 'activated') { _actualizando = false; AvisoActualizacion.listo(); }
            // descartado: es un error salvo que lo haya reemplazado una versión todavía más nueva (esa tiene su propio seguimiento)
            else if (worker.state === 'redundant' && !registration.installing && !registration.waiting) { _actualizando = false; AvisoActualizacion.error(); }
        });
    };

    const _registrar = () => {
        navigator.serviceWorker.register(urlScriptConfiable('./sw.js'))
            .then(registration => {
                registration.addEventListener('updatefound', () => {
                    const nuevo = registration.installing;
                    if (!nuevo) return;
                    // sin versión activa es la primera instalación: se pide la descarga pero no hay nada que avisar
                    _seguirVersionNueva(registration, nuevo, !!registration.active);
                });
                // Quedó una versión en espera de una apertura anterior (la descarga se cortó o falló): se retoma
                if (registration.waiting) _seguirVersionNueva(registration, registration.waiting, !!registration.active);
                _buscarActualizacionAlVolver(registration);
            })
            .catch(err => console.error('Error registro SW:', err));
    };
    if (navigator.serviceWorker.controller || document.readyState === 'complete') _registrar();
    else window.addEventListener('load', _registrar);
}

function _buscarActualizacionAlVolver(registration) {
    let ultima = Date.now();
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - ultima < BUSQUEDA_MIN_MS) return;
        ultima = Date.now();
        registration.update().catch(() => { });
    });
    setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        ultima = Date.now();
        registration.update().catch(() => { });
    }, BUSQUEDA_PERIODICA_MS);
}

export const InstaladorPWA = { init, bindEventos, registrarServiceWorker };

