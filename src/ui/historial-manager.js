import { EstadoApp } from '../services/estado-app.js';
import { STORAGE_KEYS } from '../core/constantes.js';
import { PilaHistorial, clonar } from '../services/pila-historial.js';
import { IconosAnimados } from './iconos-animados.js';
import { $ } from '../core/dom.js';

// ============================================================
// HISTORIAL MANAGER — undo/redo: une la pila (services) con la app y los botones
// ============================================================
export class HistorialManager {
    constructor(app) {
        this.app = app;
        this._pila = new PilaHistorial({ clave: () => STORAGE_KEYS.HISTORIAL(EstadoApp.perfilActivo) });
    }

    _estadoActual() {
        return clonar({
            servicios: EstadoApp.servicios,
            categorias: this.app.categoria.getCategorias()
        });
    }

    inicializarHistorial() {
        this._pila.iniciar(this._estadoActual());
        this.actualizarBotones();
    }

    /** @param {string | null} [descripcion] */
    guardarEstado(descripcion = null) {
        this._pila.guardar(this._estadoActual(), descripcion);
        this.actualizarBotones();
    }

    deshacer() {
        const paso = this._pila.deshacer();
        if (!paso) return;
        IconosAnimados.girarIcono($('btn-undo'), -1);
        this._aplicarEstado(paso.estado);
        this.app.ui.mostrarToast('Deshecho', 'info', undefined, paso.descripcion);
    }

    rehacer() {
        const paso = this._pila.rehacer();
        if (!paso) return;
        IconosAnimados.girarIcono($('btn-redo'), 1);
        this._aplicarEstado(paso.estado);
        this.app.ui.mostrarToast('Rehecho', 'info', undefined, paso.descripcion);
    }

    puedeDeshacer() { return this._pila.puedeDeshacer(); }
    puedeRehacer() { return this._pila.puedeRehacer(); }
    indiceActual() { return this._pila.indiceActual(); }

    _aplicarEstado(estado) {
        EstadoApp.servicios = estado.servicios;
        this.app.categoria.saveCategorias(estado.categorias);
        this.app.storage.guardarDatos();
        this.app._marcarRenderAnimado();
        this.app.vista.renderServicios();
        this.app.ui.cerrarTodosLosModales();
        this._pila.persistir();
        this.actualizarBotones();
    }

    eliminarDePerfil(perfilId) {
        PilaHistorial.eliminarDePerfil(perfilId);
    }

    actualizarBotones() {
        const undo = $('btn-undo');
        const redo = $('btn-redo');
        if (undo) undo.disabled = !this.puedeDeshacer();
        if (redo) redo.disabled = !this.puedeRehacer();
    }
}
