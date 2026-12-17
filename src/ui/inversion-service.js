import { $, delegado, formulario } from '../core/dom.js';
import { html, montar } from '../core/html.js';
import { formatearMoneda, formatearFecha } from '../core/formato.js';
import { SecurityAndUtils } from '../core/seguridad.js';
import { EstadoApp } from '../services/estado-app.js';
import { SERVICIO_INVERSIONES_ID } from '../services/estado-facturas.js';
import { Inversiones, CAMPOS_INVERSION } from '../services/inversiones.js';
import { TIPOS_INVERSION, TIPO_INVERSION_POR_DEFECTO, TIPO_INVERSION_OTRO, infoTipoInversion, datosTipoInversion, nombrePropioInversion, nombresTipoInversion, canonizarTipoNombre } from '../services/tipos-inversion.js';

// ============================================================
// INVERSIÓN SERVICE — registro de inversiones: lista, alta, edición, cobro y baja.
// Es un servicio especial (como Ingresos) y no recibe `app`: recibe solo lo que usa.
// ============================================================
/**
 * @typedef {object} DepsInversion
 * @property {(mensaje: string, tipo?: string) => void} mostrarToast
 * @property {(mensaje: string) => void} toastConDeshacer
 * @property {(modalId: string) => void} abrirModal
 * @property {(modalId: string) => void} cerrarModal
 * @property {() => void} guardarDatos
 * @property {(accion: string) => void} guardarEstado   Para deshacer y rehacer.
 * @property {() => void} render                         Vuelve a pintar la lista de servicios.
 * @property {() => string} generarId
 * @property {() => string} obtenerFechaLocal
 * @property {(hiddenId: string, btnId: string, moneda: string) => void} setMonedaBtn
 * @property {(hiddenId: string, btnId: string) => void} toggleMoneda
 * @property {(monto: number) => boolean} validarMonto
 * @property {(fecha: string) => boolean} validarFecha
 * @property {(items: any[]) => { ano: string, items: any[] }[]} agruparPorAno
 * @property {(ano: string | number, items: any[], itemsHTML: any, etiqueta: string[], index: number) => any} generarGrupoAno
 * @property {(ano: string | null | undefined) => void} restaurarAnoExpandido
 * @property {(lista: Element | null, id: string | null) => void} resaltarItemLista
 * @property {(headerAno: Element) => void} alternarGrupoAno
 */

const ETIQUETA_GRUPO = ['inversión', 'inversiones'];
const MAX_MONTO = SecurityAndUtils.SECURITY_LIMITS.MAX_MONTO;

/** Opciones del select de tipo, armadas desde el catálogo (la única fuente de tipos). */
export const opcionesTipoInversion = () => html`${TIPOS_INVERSION.map(t => html`<option value="${t.id}">${t.etiqueta}</option>`)}`;

/** Pone o saca una clave opcional del registro: vacío es «no se cargó». */
function fijarOpcional(registro, clave, valor) {
    if (valor === null || valor === undefined || valor === '') delete registro[clave];
    else registro[clave] = valor;
}

const CAMPOS_COMPARADOS = ['monto', 'tipo', 'fecha', 'pagada', 'fechaPago', ...CAMPOS_INVERSION];
const hayCambios = (a, b) => (a.moneda || 'ars') !== (b.moneda || 'ars') || CAMPOS_COMPARADOS.some(k => (a[k] ?? null) !== (b[k] ?? null));

export class InversionService {
    /** @param {DepsInversion} deps */
    constructor(deps) {
        this.d = deps;
        this.actual = /** @type {string | null} */ (null);   // inversión que se está editando (null: alta)
        this.desdeMenu = false;                               // el alta/edición se abrió desde el menú +, no desde la lista
        this.anoExpandido = /** @type {string | null} */ (null);
    }

    get servicio() { return EstadoApp.servicios.find(s => s.id === SERVICIO_INVERSIONES_ID); }

    crearServicio() {
        /** @type {any} */
        const servicio = { id: SERVICIO_INVERSIONES_ID, nombre: 'Inversiones', categoria: '', facturas: [], activo: false };
        EstadoApp.servicios.push(servicio);
        this.d.guardarDatos();
        return servicio;
    }

    // ── Lista ─────────────────────────────────────────────────
    /** @param {{ resaltar?: string | null }} [opciones] */
    abrirModalLista({ resaltar = null } = {}) {
        const servicio = this.servicio ?? this.crearServicio();
        const lista = $('lista-inversiones-modal');
        montar(lista, servicio.facturas.length === 0
            ? html`<div class="empty-state"><p>No hay inversiones registradas</p></div>`
            : this._listaHTML(servicio));
        this.d.abrirModal('modal-inversiones-lista');
        if (this.anoExpandido) { this.d.restaurarAnoExpandido(this.anoExpandido); this.anoExpandido = null; }
        this.d.resaltarItemLista(lista, resaltar);
    }

    /** Activas primero (por vencimiento más próximo) y después las cobradas, agrupadas por año. */
    _listaHTML(servicio) {
        const hoy = new Date();
        const { activas, cobradas } = Inversiones.separar(servicio);
        const grupos = [];
        if (activas.length) grupos.push({ titulo: 'Activas', items: activas });
        this.d.agruparPorAno(cobradas).forEach(g => grupos.push({ titulo: g.ano, items: g.items }));
        return html`${grupos.map((g, i) => this.d.generarGrupoAno(g.titulo, g.items, g.items.map(inv => this._filaHTML(inv, hoy)), ETIQUETA_GRUPO, i))}`;
    }

    _filaHTML(inv, hoy) {
        const { etiqueta, emoji } = datosTipoInversion(inv);
        const moneda = inv.moneda === 'usd' ? 'usd' : 'ars';
        const { clase, texto } = Inversiones.estado(inv, hoy);
        return html`
                <div class="factura-item" data-id="${inv.id}">
                    <div class="factura-info" data-action="abrir-inversion" data-inversion-id="${inv.id}">
                        <div class="factura-monto">${formatearMoneda(inv.monto, moneda)}<span class="moneda-badge ${moneda}">${moneda.toUpperCase()}</span></div>
                        <div class="factura-fecha">${emoji} ${etiqueta}${inv.entidad ? ` · ${inv.entidad}` : ''} | Vence: ${formatearFecha(inv.fecha)}</div>
                        <div class="factura-fecha">${Inversiones.describirRecibir(inv)}</div>
                        <span class="inversion-estado estado-${clase}">${texto}</span>
                    </div>
                </div>`;
    }

    // ── Alta y edición ────────────────────────────────────────
    /** @param {string | null} [inversionId] null = alta */
    abrirModal(inversionId = null, desdeMenu = false) {
        if (inversionId) {
            const modal = $('modal-inversiones-lista');
            if (modal?.classList.contains('active')) {
                const item = document.querySelector(`.factura-item[data-id="${CSS.escape(inversionId)}"]`);
                this.anoExpandido = item?.closest('.facturas-grupo-ano')?.querySelector('.facturas-grupo-ano-texto')?.textContent || null;
            }
        }
        this.d.cerrarModal('modal-inversiones-lista');
        this.actual = inversionId;
        this.desdeMenu = desdeMenu;
        if (inversionId) {
            const inv = this.servicio?.facturas.find(f => f.id === inversionId);
            if (inv) this._llenarEdicion(inv);
            this._actualizarSugerencias();
            this.d.abrirModal('modal-editar-inversion');
        } else {
            formulario('form-inversion').reset();
            this.d.setMonedaBtn('inversion-moneda', 'btn-inversion-moneda', 'ars');
            this._fijarTipo('inversion-tipo', TIPO_INVERSION_POR_DEFECTO);
            this.alternarTipoNombre('inversion');
            $('inversion-inicio').value = this.d.obtenerFechaLocal();
            this._actualizarSugerencias();
            this.d.abrirModal('modal-agregar-inversion');
        }
    }

    /** El campo «¿Cuál?» (nombre propio del tipo) solo se muestra con el tipo «Otra». `prefijo`: 'inversion' (alta) o 'editar-inversion'. */
    alternarTipoNombre(prefijo) {
        $(`${prefijo}-tipo-nombre-grupo`).classList.toggle('hidden', $(`${prefijo}-tipo`).value !== TIPO_INVERSION_OTRO);
    }

    /** Sugerencias del campo «¿Cuál?»: los nombres que ya usaste en otras inversiones. */
    _actualizarSugerencias() {
        montar($('tipos-inversion-sugeridos'), html`${nombresTipoInversion(this.servicio?.facturas ?? []).map(n => html`<option value="${n}"></option>`)}`);
    }

    _fijarTipo(selectId, tipo) {
        $(selectId).value = tipo;
        $(`${selectId}-csd`)?._customSelect?.refresh();
    }

    _llenarEdicion(inv) {
        $('editar-inversion-monto').value = String(inv.monto);
        this.d.setMonedaBtn('editar-inversion-moneda', 'btn-editar-inversion-moneda', inv.moneda || 'ars');
        this._fijarTipo('editar-inversion-tipo', infoTipoInversion(inv).id);
        $('editar-inversion-tipo-nombre').value = nombrePropioInversion(inv);
        this.alternarTipoNombre('editar-inversion');
        $('editar-inversion-entidad').value = inv.entidad || '';
        $('editar-inversion-inicio').value = inv.inicio || '';
        $('editar-inversion-fecha').value = inv.fecha;
        $('editar-inversion-monto-final').value = inv.montoFinal ?? '';
        this._fijarCobro(!!inv.pagada, { fechaPago: inv.fechaPago || '', montoCobrado: inv.montoCobrado ?? null });
    }

    /** Estado del bloque Cobro: la fecha y el monto cobrado solo se editan si la inversión está cobrada. */
    _fijarCobro(cobrada, { fechaPago = '', montoCobrado = null } = {}) {
        const btn = $('btn-editar-inversion-toggle-cobrada');
        btn.classList.toggle('pagada', cobrada);
        btn.querySelector('use')?.setAttribute('href', cobrada ? '#icon-cancel' : '#icon-card');
        const fecha = $('editar-inversion-fecha-cobro'), cobrado = $('editar-inversion-monto-cobrado');
        fecha.disabled = cobrado.disabled = !cobrada;
        fecha.value = cobrada ? fechaPago : '';
        cobrado.value = cobrada && montoCobrado !== null ? String(montoCobrado) : '';
    }

    alternarCobro() {
        if ($('btn-editar-inversion-toggle-cobrada').classList.contains('pagada')) {
            this._fijarCobro(false);
            this.d.mostrarToast('Inversión sin cobrar', 'info');
        } else {
            this._fijarCobro(true, { fechaPago: this.d.obtenerFechaLocal() });
            this.d.mostrarToast('Inversión cobrada', 'success');
        }
    }

    /** Número de un campo opcional: null si está vacío, NaN si no es un monto válido. */
    _montoOpcional(id) {
        const texto = $(id).value.trim();
        if (texto === '') return null;
        const n = Number(texto);
        return Number.isFinite(n) && n >= 0 && n <= MAX_MONTO ? n : NaN;
    }

    guardar(e) {
        e.preventDefault();
        const esEditar = $('modal-editar-inversion').classList.contains('active');
        const p = esEditar ? 'editar-inversion' : 'inversion';
        const monto = parseFloat($(`${p}-monto`).value);
        const moneda = $(`${p}-moneda`).value;
        const tipo = $(`${p}-tipo`).value;
        const entidad = SecurityAndUtils.limpiarTexto($(`${p}-entidad`).value, SecurityAndUtils.SECURITY_LIMITS.MAX_NOMBRE_LENGTH);
        const inicio = $(`${p}-inicio`).value;
        const fecha = $(`${p}-fecha`).value;
        const montoFinal = this._montoOpcional(`${p}-monto-final`);
        const cobrada = esEditar && $('btn-editar-inversion-toggle-cobrada').classList.contains('pagada');
        const fechaCobro = cobrada ? $('editar-inversion-fecha-cobro').value : '';
        const montoCobrado = cobrada ? this._montoOpcional('editar-inversion-monto-cobrado') : null;

        if (!this.d.validarMonto(monto)) return;
        if (monto <= 0) { this.d.mostrarToast('El capital debe ser mayor a 0', 'error'); return; }
        if (!this.d.validarFecha(fecha)) return;
        if (inicio && inicio > fecha) { this.d.mostrarToast('El inicio no puede ser posterior al vencimiento', 'error'); return; }
        if (Number.isNaN(montoFinal)) { this.d.mostrarToast('El monto a recibir no es válido', 'error'); return; }
        if (cobrada && !fechaCobro) { this.d.mostrarToast('Indicá la fecha de cobro', 'error'); return; }
        if (Number.isNaN(montoCobrado)) { this.d.mostrarToast('El monto cobrado no es válido', 'error'); return; }

        const servicio = this.servicio ?? this.crearServicio();
        const anterior = this.actual ? servicio.facturas.find(f => f.id === this.actual) : null;
        // el nombre propio solo vale con «Otra»; si ya existe con otras mayúsculas o acentos (en otra inversión), se usa esa grafía
        const tipoNombre = tipo === TIPO_INVERSION_OTRO ? canonizarTipoNombre(servicio.facturas.filter(f => f !== anterior), $(`${p}-tipo-nombre`).value) : '';
        const registro = { ...(anterior ?? { id: this.d.generarId() }), monto, moneda, tipo, fecha, pagada: cobrada, fechaPago: cobrada ? fechaCobro : null };
        fijarOpcional(registro, 'inicio', inicio);
        fijarOpcional(registro, 'entidad', entidad);
        fijarOpcional(registro, 'tipoNombre', tipoNombre);
        fijarOpcional(registro, 'montoFinal', montoFinal);
        fijarOpcional(registro, 'montoCobrado', montoCobrado);

        if (anterior) {
            if (!hayCambios(anterior, registro)) {
                this.d.mostrarToast('Sin cambios', 'info');
                this.d.cerrarModal('modal-editar-inversion');
                if (!this.desdeMenu) this.abrirModalLista();
                return;
            }
            servicio.facturas[servicio.facturas.indexOf(anterior)] = registro;
        } else {
            servicio.facturas.push(registro);
        }
        this.d.guardarDatos();
        this.d.guardarEstado(anterior ? 'editar inversión' : 'agregar inversión');
        this.d.render();
        this.d.cerrarModal(esEditar ? 'modal-editar-inversion' : 'modal-agregar-inversion');
        if (!this.desdeMenu) this.abrirModalLista({ resaltar: registro.id });
        this.d.mostrarToast(anterior ? 'Inversión actualizada' : 'Inversión agregada', 'success');
    }

    eliminar() {
        const servicio = this.servicio;
        if (!servicio) return;
        servicio.facturas = servicio.facturas.filter(f => f.id !== this.actual);
        this.d.guardarDatos();
        this.d.guardarEstado('eliminar inversión');
        this.d.render();
        this.d.cerrarModal('modal-editar-inversion');
        if (!this.desdeMenu) this.abrirModalLista();
        this.d.toastConDeshacer('Inversión eliminada');
    }

    /** Conecta los controles de los tres modales (una sola vez, al iniciar la app). */
    enlazar() {
        $('form-inversion').addEventListener('submit', (e) => this.guardar(e));
        $('form-editar-inversion').addEventListener('submit', (e) => this.guardar(e));
        $('btn-eliminar-inversion').addEventListener('click', () => this.eliminar());
        $('btn-editar-inversion-toggle-cobrada').addEventListener('click', () => this.alternarCobro());
        $('btn-inversion-moneda').addEventListener('click', () => this.d.toggleMoneda('inversion-moneda', 'btn-inversion-moneda'));
        $('btn-editar-inversion-moneda').addEventListener('click', () => this.d.toggleMoneda('editar-inversion-moneda', 'btn-editar-inversion-moneda'));
        // Botón de fecha: pone hoy si el campo está vacío y lo limpia si no
        for (const campo of ['inversion-inicio', 'inversion-fecha', 'editar-inversion-inicio', 'editar-inversion-fecha', 'editar-inversion-fecha-cobro']) {
            $(`btn-${campo}-hoy`).addEventListener('click', () => {
                const input = $(campo);
                if (!input.disabled) input.value = input.value ? '' : this.d.obtenerFechaLocal();
            });
        }
        $('modal-inversion-close').addEventListener('click', () => {
            this.d.cerrarModal('modal-agregar-inversion');
            if (!this.desdeMenu) this.abrirModalLista();
        });
        $('modal-inversion-volver').addEventListener('click', () => {
            this.d.cerrarModal('modal-editar-inversion');
            if (!this.desdeMenu) this.abrirModalLista();
        });
        $('btn-modal-inversiones-nuevo').addEventListener('click', () => this.abrirModal(null));
        $('btn-cerrar-modal-inversiones-lista').addEventListener('click', () => this.d.cerrarModal('modal-inversiones-lista'));
        $('lista-inversiones-modal').addEventListener('click', (e) => {
            const headerAno = delegado(e, '[data-action="toggle-grupo-ano"]');
            if (headerAno) { this.d.alternarGrupoAno(headerAno); return; }
            const info = delegado(e, '[data-action="abrir-inversion"]');
            if (info) this.abrirModal(info.dataset.inversionId);
        });
    }
}
