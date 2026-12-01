import { $, setColapsable } from '../core/dom.js';
import { html, montar } from '../core/html.js';
import { EstadoApp } from '../services/estado-app.js';
import { StorageHelper } from '../core/almacenamiento.js';
import { STORAGE_KEYS, FONDO_CARD_POR_DEFECTO } from '../core/constantes.js';
import { GestorPerfiles } from '../services/gestor-perfiles.js';
import { Anim } from './animaciones.js';
import { ModalManager } from './gestor-modales.js';
import { TarjetaFondos } from './tarjeta-fondos.js';
import { EventosApp } from '../core/eventos.js';

// ============================================================
// PERFIL SERVICE — gestión de perfiles de usuario
// ============================================================
export class PerfilService {
    constructor(app) {
        this.app = app;
        this._giroPlus = 0;
    }

    // ── Getters de conveniencia ───────────────────────────────
    get perfiles() { return EstadoApp.perfiles; }
    set perfiles(v) { EstadoApp.perfiles = v; }
    get perfilActivo() { return EstadoApp.perfilActivo; }
    set perfilActivo(v) { EstadoApp.perfilActivo = v; }

    // ── Persistencia ──────────────────────────────────────────
    cargar() {
        return GestorPerfiles.cargar();
    }

    guardar() {
        if (!GestorPerfiles.guardar(this.perfiles)) this.app.ui.mostrarToast('Error al guardar perfiles', 'error');
    }

    // ── Cambio de perfil activo ───────────────────────────────
    cambiar(perfilId) {
        if (perfilId === this.perfilActivo || !Object.hasOwn(this.perfiles, perfilId)) return;
        this.app.storage.guardarDatosPerfilActivo();
        this.perfilActivo = perfilId;
        StorageHelper.setItem(STORAGE_KEYS.PERFIL_ACTIVO, perfilId);
        TarjetaFondos.setFondoCard(StorageHelper.getItem(STORAGE_KEYS.FONDO_CARD, FONDO_CARD_POR_DEFECTO, true));
        EventosApp.emit('config:enfasis');   // el énfasis y los atajos son de cada perfil
        EventosApp.emit('config:atajos');
        this.app.storage.cargarDatosPerfilActivo();
        this.app._estadisticaCategoriaActiva = null;
        this.app.ultimoEstadoEstadisticas = null;
        this.app.vista.renderServicios();
        this.app.ui.cerrarModal('modal-selector-perfiles');
        this.app.ui.mostrarToast(`Cambiado a perfil: ${this.perfiles[perfilId].nombre}`, 'success');
    }

    // ── UI — modal lista ──────────────────────────────────────
    togglePanelAgregar(forzar) {
        const panel = $('perfil-agregar-panel');
        const btn = $('btn-toggle-agregar-perfil');
        if (!panel || !btn) return;
        const antes = panel.classList.contains('expanded');
        const abierto = forzar !== undefined ? forzar : !antes;
        if (abierto !== antes) {
            this._giroPlus += 45;
            btn.style.setProperty('--giro-plus', `${this._giroPlus}deg`);
        }
        setColapsable(panel, abierto);
        btn.setAttribute('aria-expanded', String(abierto));
        if (abierto) {
            const input = $('perfil-nuevo-nombre');
            if (input && !input.disabled) setTimeout(() => input.focus(), 80);
        }
    }

    abrirModal() {
        this.togglePanelAgregar(false);
        this.renderLista();
        ModalManager.abrir('modal-selector-perfiles');
    }

    renderLista() {
        const lista = $('perfiles-lista');
        const perfilesArray = Object.values(this.perfiles);
        const inputNuevo = $('perfil-nuevo-nombre');
        const maxAlcanzado = !GestorPerfiles.puedeCrear(this.perfiles);
        if (inputNuevo) {
            inputNuevo.disabled = maxAlcanzado;
            inputNuevo.placeholder = maxAlcanzado ? 'Máximo 4 perfiles' : 'Nombre del perfil...';
        }
        const btnToggle = $('btn-toggle-agregar-perfil');
        if (btnToggle) {
            btnToggle.disabled = maxAlcanzado;
            if (maxAlcanzado) this.togglePanelAgregar(false);
        }
        montar(lista, html`${perfilesArray.map(perfil => {
            const esActivo = perfil.id === this.perfilActivo;
            const cantidadServicios = GestorPerfiles.cantidadServicios(perfil.id);
            return html`
<div class="btn-perfil-select ${esActivo ? 'activo' : ''}" role="button" tabindex="0" data-action="cambiar-perfil" data-perfil-id="${perfil.id}">
    <span class="btn-perfil-info">
        <span class="btn-perfil-nombre">${perfil.nombre}</span>
        <span class="perfil-stats">${this.app.utils.plural(cantidadServicios, 'servicio', 'servicios')}</span>
    </span>
    ${esActivo ? html`<span class="btn-perfil-estado">Activo</span>` : ''}
    <button type="button" class="icon-btn" data-action="editar-perfil" data-perfil-id="${perfil.id}" title="Editar perfil" aria-label="Editar perfil ${perfil.nombre}">
        <svg class="icon"><use href="#icon-edit" /></svg>
    </button>
</div>`;
        })}`);
    }

    crearInline() {
        const input = $('perfil-nuevo-nombre');
        const nombre = input.value.trim();
        const error = GestorPerfiles.validarNombre(this.perfiles, nombre);
        if (error === 'vacio') { this.app.ui.mostrarToast('Ingresá un nombre', 'error'); return; }
        if (error === 'duplicado') { this.app.ui.mostrarToast('Ya existe un perfil con ese nombre', 'error'); return; }
        if (!GestorPerfiles.puedeCrear(this.perfiles)) { this.app.ui.mostrarToast('Máximo 4 perfiles permitidos', 'error'); return; }
        GestorPerfiles.crear(this.perfiles, nombre);
        input.value = '';
        this.app.ui.mostrarToast('Perfil creado', 'success');
        const lista = $('perfiles-lista');
        Anim.alturaCambio(lista, () => this.renderLista());
        this.togglePanelAgregar(false);
    }

    // ── UI — modal editar ─────────────────────────────────────
    abrirModalEditar(perfilId) {
        if (!Object.hasOwn(this.perfiles, perfilId)) return;
        this.app.perfilEditando = perfilId;
        const perfil = this.perfiles[perfilId];
        $('perfil-nombre').value = perfil.nombre;
        $('btn-eliminar-perfil-editor').hidden = perfilId === 'default';
        ModalManager.abrirConPadre('modal-editar-perfil', 'modal-selector-perfiles');
    }

    cancelarEditar() {
        ModalManager.cerrarConRetorno('modal-editar-perfil');
        this.renderLista();
    }

    guardarEdicion(e) {
        e.preventDefault();
        const nombre = $('perfil-nombre').value.trim();
        const error = GestorPerfiles.validarNombre(this.perfiles, nombre, this.app.perfilEditando);
        if (error === 'vacio') { this.app.ui.mostrarToast('El nombre es requerido', 'error'); return; }
        if (error === 'duplicado') { this.app.ui.mostrarToast('Ya existe un perfil con ese nombre', 'error'); return; }
        if (this.app.perfilEditando) {
            GestorPerfiles.renombrar(this.perfiles, this.app.perfilEditando, nombre);
            if (this.app.perfilEditando === this.perfilActivo) this.app.vista.renderServicios();
            this.app.ui.mostrarToast('Perfil actualizado', 'success');
        } else {
            if (!GestorPerfiles.puedeCrear(this.perfiles)) { this.app.ui.mostrarToast('Máximo 4 perfiles permitidos', 'error'); return; }
            GestorPerfiles.crear(this.perfiles, nombre);
            this.app.ui.mostrarToast('Perfil creado', 'success');
        }
        ModalManager.cerrarConRetorno('modal-editar-perfil');
        this.renderLista();
    }

    async eliminar(perfilId) {
        if (perfilId === 'default') {
            this.app.ui.mostrarToast('No puedes eliminar el perfil principal', 'error'); return;
        }
        const perfil = this.perfiles[perfilId];
        const confirmado = await ModalManager.confirmar(
            `¿Eliminar el perfil "${perfil.nombre}"? Todos sus datos se perderán.`,
            'Eliminar',
            '#icon-trash',
            { titulo: 'Eliminar perfil' }
        );
        if (!confirmado) return;
        ModalManager.cerrarConRetorno('modal-editar-perfil');
        if (perfilId === this.perfilActivo) this.cambiar('default');
        GestorPerfiles.eliminar(this.perfiles, perfilId);
        this.app.historial_mgr.eliminarDePerfil(perfilId);
        this.app.ui.mostrarToast('Perfil eliminado', 'success');
        this.renderLista();
    }
}

