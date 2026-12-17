import { $, delegado, esPunteroFino } from '../core/dom.js';
import { serviciosReales, SERVICIO_INVERSIONES_ID } from '../services/estado-facturas.js';
import { Inversiones } from '../services/inversiones.js';
import { datosTipoInversion } from '../services/tipos-inversion.js';
import { StorageHelper } from '../core/almacenamiento.js';
import { STORAGE_KEYS } from '../core/constantes.js';
import { EventosApp } from '../core/eventos.js';
import { Motion } from '../core/movimiento.js';
import { Preferencias } from '../core/preferencias.js';
import { html, montar } from '../core/html.js';
import { formatearMoneda, formatearFecha } from '../core/formato.js';
import { CalendarioVencimientos } from '../services/calendario-vencimientos.js';
import { EstadoApp } from '../services/estado-app.js';
import { Anim } from './animaciones.js';
import { registrarSwipe } from './gestos.js';
import { _crearPopupFlotante } from './popups.js';
import { VistaPrevia } from './vista-previa.js';

// ============================================================
// CALENDARIO — vista mensual de vencimientos (mismo diseño y animaciones que el calendario de Horarios)
// ============================================================
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const ETIQUETA_CLASE = { vencido: 'Vencida', urgente: 'Vence pronto', proximo: 'Próxima', lejano: 'Pendiente', pagado: 'Pagada', favor: 'Saldo a favor' };
const COLOR_PULSO_HOY = {
    vencido: 'var(--accent-red)',
    urgente: 'var(--accent-orange)',
    proximo: 'var(--accent-gold)',
    lejano: 'var(--accent-blue)',
    pagado: 'var(--accent-green)',
    favor: 'var(--accent-purple)'
};
const CIERRE_SELECTOR_INACTIVO_MS = 15000;

const importes = par => [par.ars !== 0 ? formatearMoneda(par.ars, 'ars') : '', par.usd !== 0 ? formatearMoneda(par.usd, 'usd') : ''].filter(Boolean).join(' · ') || '—';

export class CalendarioVista {
    constructor(app) {
        this.app = app;
        const hoy = new Date();
        this.visible = { anio: hoy.getFullYear(), mes: hoy.getMonth() };
        this.abierto = false;
        this._mes = null;
        this._selectorAbierto = false;
        this._selectorMesesProtegido = false;
        this._selectorMesesGuardTimer = undefined;
        this._selectorMesesIdleTimer = undefined;
        this._hoverTimer = undefined;
        this._leaveTimer = undefined;
        this._hoverPopup = null;
    }

    init() {
        this.abierto = StorageHelper.getBoolean(STORAGE_KEYS.CALENDARIO_ABIERTO, false);
        $('calendario-content').classList.toggle('collapsed', !this.abierto);
        $('calendario-chevron').classList.toggle('collapsed', !this.abierto);
        this.render();

        VistaPrevia.registrarPreparador('calendario', () => {
            const card = $('card-calendario');
            const estabaOculta = card?.classList.contains('card-oculta');
            const estabaCerrado = !this.abierto;
            if (estabaOculta) card.classList.remove('card-oculta');
            if (estabaCerrado) {
                this.abierto = true;
                $('calendario-content').classList.remove('collapsed');
                $('calendario-chevron').classList.remove('collapsed');
                this.render();
            }
            this._cerrarSelector();
            return () => {
                if (estabaCerrado) {
                    this.abierto = false;
                    $('calendario-content').classList.add('collapsed');
                    $('calendario-chevron').classList.add('collapsed');
                }
                if (estabaOculta) card?.classList.add('card-oculta');
            };
        });

        EventosApp.on('config:calendario-abierto', () => {
            const abierto = StorageHelper.getBoolean(STORAGE_KEYS.CALENDARIO_ABIERTO, false);
            if (abierto !== this.abierto) {
                this.abierto = abierto;
                $('calendario-content').classList.toggle('collapsed', !this.abierto);
                $('calendario-chevron').classList.toggle('collapsed', !this.abierto);
                if (this.abierto) this.render();
            }
        });
    }

    toggle() {
        this._cerrarHoverPopup();
        this.abierto = !this.abierto;
        StorageHelper.setItem(STORAGE_KEYS.CALENDARIO_ABIERTO, this.abierto);
        $('calendario-content').classList.toggle('collapsed', !this.abierto);
        $('calendario-chevron').classList.toggle('collapsed', !this.abierto);
        if (this.abierto) {
            this.render();
            Anim.scrollAlExpandir($('calendario-content').closest('.card'));
        }
    }

    // ── Navegación entre meses (con deslizamiento) ───────────
    navegar(delta) {
        this._cerrarHoverPopup();
        this._cerrarSelector();
        this.visible = CalendarioVencimientos.desplazarMes(this.visible, delta);
        Anim.slide($('calendario-grilla'), delta, () => this.render());
    }

    irAHoy() {
        this._cerrarHoverPopup();
        this._cerrarSelector();
        const hoy = new Date();
        const destino = { anio: hoy.getFullYear(), mes: hoy.getMonth() };
        const delta = Math.sign((destino.anio - this.visible.anio) * 12 + (destino.mes - this.visible.mes));
        const destacar = () => {
            const el = document.querySelector('#calendario-grilla .calendario-dia.hoy');
            if (!el) return;
            const celdaHoy = this._mes?.semanas.flat().find(c => c?.esHoy);
            const colorHoy = celdaHoy?.clase ? COLOR_PULSO_HOY[celdaHoy.clase] : null;
            Anim.flashElemento(el, colorHoy ? 'campo-flash-color' : 'campo-flash', colorHoy);
        };
        if (delta === 0) { destacar(); return; }
        this.visible = destino;
        Anim.slide($('calendario-grilla'), delta, () => this.render());
        setTimeout(destacar, Motion.reducido() ? 0 : 340);
    }

    // ── Selector de meses ────────────────────────────────────
    _reiniciarInactividadSelector() {
        clearTimeout(this._selectorMesesIdleTimer);
        if (!this._selectorAbierto) return;
        this._selectorMesesIdleTimer = setTimeout(() => this._cerrarSelector(), CIERRE_SELECTOR_INACTIVO_MS);
    }

    _cerrarSelector() {
        clearTimeout(this._selectorMesesGuardTimer);
        clearTimeout(this._selectorMesesIdleTimer);
        this._selectorMesesProtegido = false;
        if (!this._selectorAbierto) return;
        this._selectorAbierto = false;
        this._mostrarSelector(false);
        this._pintarTitulo();
    }

    _abrirSelector() {
        this._cerrarHoverPopup();
        if (this._selectorAbierto) { this._cerrarSelector(); return; }
        // Meses con facturas (más el que se está viendo), del más nuevo al más viejo y agrupados por año
        const claves = new Set(serviciosReales(EstadoApp.servicios).flatMap(s => s.facturas.map(f => f.fecha.slice(0, 7))));
        if (this._conInversiones()) EstadoApp.servicios.find(s => s.id === SERVICIO_INVERSIONES_ID)?.facturas.filter(i => !i.pagada).forEach(i => claves.add(i.fecha.slice(0, 7)));
        claves.add(`${this.visible.anio}-${String(this.visible.mes + 1).padStart(2, '0')}`);
        const porAnio = new Map();
        [...claves].sort().reverse().forEach(c => {
            const [a, m] = c.split('-');
            if (!porAnio.has(a)) porAnio.set(a, []);
            porAnio.get(a).push(Number(m) - 1);
        });
        const selector = $('calendario-selector-meses');
        montar(selector, html`${[...porAnio].map(([anio, meses]) => html`
            <div class="selector-meses-anio-header">${anio}</div>
            ${meses.map(m => html`<button type="button" class="btn-mes-calendario${Number(anio) === this.visible.anio && m === this.visible.mes ? ' activo' : ''}" data-anio="${anio}" data-mes="${m}">${MESES[m]}</button>`)}`)}`);
        this._selectorAbierto = true;
        this._selectorMesesProtegido = true;
        clearTimeout(this._selectorMesesGuardTimer);
        this._selectorMesesGuardTimer = setTimeout(() => { this._selectorMesesProtegido = false; }, 4000);
        this._reiniciarInactividadSelector();
        this._mostrarSelector(true);
        $('calendario-titulo').textContent = '‹ Volver';
    }

    /** El selector de meses reemplaza a la grilla y a los botones de navegación mientras está abierto. @param {boolean} abierto */
    _mostrarSelector(abierto) {
        $('calendario-selector-meses').classList.toggle('hidden', !abierto);
        $('calendario-grilla').classList.toggle('hidden', abierto);
        $('calendario-nav-botones').classList.toggle('hidden', abierto);
    }

    _pintarTitulo() {
        $('calendario-titulo').textContent = `${MESES[this.visible.mes]} ${this.visible.anio}`;
    }

    /** Las inversiones sin cobrar se muestran solo con la función activa. */
    _conInversiones() { return this.app.ui.inversionesHabilitado(); }

    /** Filas de un día (popup y detalle): facturas e inversiones; con las dos, cada grupo lleva su subtítulo. */
    _filasDia(celda) {
        const fila = ({ servicio, factura, clase }) => html`
                <button type="button" class="cal-item" data-servicio="${servicio.id}" data-factura="${factura.id}">
                    <span class="cal-item-punto dia-${clase}" aria-hidden="true"></span>
                    <span class="cal-item-info">
                        <span class="cal-item-nombre">${servicio.nombre}</span>
                        <span class="cal-item-estado">${ETIQUETA_CLASE[clase]}${factura.conCredito ? ' · con crédito' : ''}</span>
                    </span>
                    <span class="cal-item-monto">${formatearMoneda(factura.monto, factura.moneda || 'ars')}</span>
                </button>`;
        const filaInversion = ({ inversion, clase, texto }) => {
            const { etiqueta, emoji } = datosTipoInversion(inversion);
            const { montoFinal } = Inversiones.interes(inversion);
            const moneda = inversion.moneda || 'ars';
            return html`
                <button type="button" class="cal-item" data-inversion="${inversion.id}">
                    <span class="cal-item-punto cal-item-rombo dia-${clase}" aria-hidden="true"></span>
                    <span class="cal-item-info">
                        <span class="cal-item-nombre">${emoji} ${etiqueta}${inversion.entidad ? ` · ${inversion.entidad}` : ''}</span>
                        <span class="cal-item-estado">${texto} · ${montoFinal === null ? 'A calcular' : `A recibir ${formatearMoneda(montoFinal, moneda)}`}</span>
                    </span>
                    <span class="cal-item-monto">${formatearMoneda(inversion.monto, moneda)}</span>
                </button>`;
        };
        const ambas = celda.facturas.length > 0 && celda.inversiones.length > 0;
        return html`${ambas ? html`<div class="cal-seccion">Facturas</div>` : ''}${celda.facturas.map(fila)}${ambas ? html`<div class="cal-seccion">Inversiones</div>` : ''}${celda.inversiones.map(filaInversion)}`;
    }

    /** Texto para lectores de pantalla: «1 factura y 2 inversiones». */
    _describirDia(celda) {
        const partes = [];
        if (celda.facturas.length) partes.push(celda.facturas.length === 1 ? '1 factura' : `${celda.facturas.length} facturas`);
        if (celda.inversiones.length) partes.push(celda.inversiones.length === 1 ? '1 inversión' : `${celda.inversiones.length} inversiones`);
        return partes.join(' y ');
    }

    // ── Popup flotante en escritorio ─────────────────────────
    _cerrarHoverPopup() {
        clearTimeout(this._hoverTimer);
        clearTimeout(this._leaveTimer);
        if (this._hoverPopup) {
            this._hoverPopup.cerrar();
            this._hoverPopup = null;
        }
    }

    _mostrarHoverPopup(diaEl) {
        const fecha = diaEl.dataset.fecha;
        const celda = this._mes?.semanas.flat().find(c => c?.fecha === fecha);
        if (!celda || !(celda.facturas.length + celda.inversiones.length)) return;
        this._cerrarHoverPopup();
        const contenido = html`
            <div class="cal-popup-header">${formatearFecha(fecha)}</div>
            <div class="cal-popup-lista">${this._filasDia(celda)}</div>`;
        const { popup, cerrar } = _crearPopupFlotante({
            className: 'calendario-hover-popup',
            id: 'calendario-hover-popup',
            dataset: { fecha },
            html: contenido,
            event: { currentTarget: diaEl },
            selectorTrigger: '.calendario-dia[data-items]',
            esMismoTrigger: t => t === diaEl,
            alCerrar: () => { if (this._hoverPopup?.popup === popup) this._hoverPopup = null; }
        });
        this._hoverPopup = { popup, cerrar, fecha };
        popup.addEventListener('pointerenter', () => clearTimeout(this._leaveTimer));
        popup.addEventListener('pointerleave', () => {
            this._leaveTimer = setTimeout(() => this._cerrarHoverPopup(), 150);
        });
        popup.addEventListener('click', (e) => {
            const item = delegado(e, '.cal-item');
            if (!item) return;
            this._cerrarHoverPopup();
            if (item.dataset.inversion) this.app.inversion.abrirModalLista({ resaltar: item.dataset.inversion });
            else this.app.factura.abrirModalLista(item.dataset.servicio, { resaltar: item.dataset.factura });
        });
    }

    // ── Dibujo ───────────────────────────────────────────────
    /** Dibuja el mes visible. Se llama al cambiar de mes y cada vez que cambian los datos. */
    render() {
        const cont = $('calendario-grilla');
        if (!cont) return;
        if (!this._selectorAbierto) this._pintarTitulo();
        if (!this.abierto) return;
        const conInversiones = this._conInversiones();
        const mes = CalendarioVencimientos.construirMes(EstadoApp.servicios, this.visible, new Date(), { inversiones: conInversiones });
        $('cal-ley-inversion')?.classList.toggle('hidden', !conInversiones);
        this._mes = mes;

        const celdas = mes.semanas.flat();

        montar(cont, html`${DIAS.map(d => html`<div class="calendario-dia-nombre">${d}</div>`)}${celdas.map((c) => {
            if (!c) return html`<div class="calendario-dia vacio"></div>`;
            const clases = ['calendario-dia', c.clase ? `dia-${c.clase}` : 'dia-sin-factura'];
            if (c.esHoy) clases.push('hoy');
            const items = c.facturas.length + c.inversiones.length;   // lo que se puede abrir; data-n (solo facturas) es lo que pinta el día
            if (items) clases.push('cursor-pointer');
            return html`<div class="${clases.join(' ')}" data-fecha="${c.fecha}" ${items ? html`role="button" tabindex="0" data-items="${items}" ${c.facturas.length ? html`data-n="${c.facturas.length}"` : ''} aria-label="${c.dia}: ${this._describirDia(c)}"` : ''}><span class="calendario-dia-num">${c.dia}</span>${c.inversiones.length ? html`<span class="calendario-dia-inversion" aria-hidden="true"></span>` : ''}</div>`;
        })}`);

        const r = mes.resumen;
        const ri = r.inversiones;
        const textoInversiones = ri.pendientes > 0 ? html`<strong>${ri.pendientes}</strong> ${ri.pendientes === 1 ? 'inversión vence' : 'inversiones vencen'}${ri.vencidas > 0 ? html` (<span class="cal-alerta">${ri.vencidas} ${ri.vencidas === 1 ? 'vencida' : 'vencidas'}</span>)` : ''}` : '';
        montar($('calendario-resumen'), r.facturas === 0
            ? (ri.pendientes > 0 ? html`<span>${textoInversiones}</span>` : html`<span class="text-muted">Sin facturas este mes</span>`)
            : html`<span><strong>${r.facturas}</strong> ${r.facturas === 1 ? 'factura' : 'facturas'} · pendiente <strong>${importes(r.pendiente)}</strong>${r.vencidas > 0 ? html` · <span class="cal-alerta">${r.vencidas} ${r.vencidas === 1 ? 'vencida' : 'vencidas'}</span>` : ''}${ri.pendientes > 0 ? html` · ${textoInversiones}` : ''}</span>`);
    }

    /** Pop escalonado de los días con facturas (conservado por compatibilidad). */
    animarEntrada() {}

    /** Abre el detalle de un día. */
    abrirDia(fecha) {
        this._cerrarHoverPopup();
        const celda = this._mes?.semanas.flat().find(c => c?.fecha === fecha);
        if (!celda || !(celda.facturas.length + celda.inversiones.length)) return;
        $('calendario-dia-titulo').textContent = formatearFecha(fecha);
        montar($('calendario-dia-lista'), this._filasDia(celda));
        this.app.ui.abrirModal('modal-calendario-dia');
    }

    /** Desde el detalle del día: abre las facturas del servicio resaltando la elegida. */
    abrirFactura(servicioId, facturaId) {
        this.app.ui.cerrarModal('modal-calendario-dia');
        this.app.factura.abrirModalLista(servicioId, { resaltar: facturaId });
    }

    /** Desde el detalle del día: abre el registro de inversiones resaltando la elegida. */
    abrirInversion(inversionId) {
        this.app.ui.cerrarModal('modal-calendario-dia');
        this.app.inversion.abrirModalLista({ resaltar: inversionId });
    }

    bindEventos() {
        $('calendario-header').addEventListener('click', () => this.toggle());
        $('calendario-anterior').addEventListener('click', () => this.navegar(-1));
        $('calendario-siguiente').addEventListener('click', () => this.navegar(1));
        $('calendario-hoy').addEventListener('click', () => this.irAHoy());
        $('calendario-titulo').addEventListener('click', () => this._abrirSelector());
        const selectorMeses = $('calendario-selector-meses');
        ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach(ev => {
            selectorMeses.addEventListener(ev, () => this._reiniciarInactividadSelector(), { passive: true });
        });
        selectorMeses.addEventListener('click', (e) => {
            const btn = delegado(e, '.btn-mes-calendario');
            if (!btn) return;
            e.stopPropagation();
            const destino = { anio: Number(btn.dataset.anio), mes: Number(btn.dataset.mes) };
            const esMismoMes = destino.anio === this.visible.anio && destino.mes === this.visible.mes;
            if (esMismoMes && this._selectorMesesProtegido) {
                this._selectorMesesProtegido = false;
                return;
            }
            this._cerrarSelector();
            this.visible = destino;
            this.render();
        });
        const abrir = (e) => {
            const dia = delegado(e, '.calendario-dia[data-items]');
            if (dia) this.abrirDia(dia.dataset.fecha);
        };
        const grilla = $('calendario-grilla');
        grilla.addEventListener('click', abrir);
        grilla.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(e); } });
        grilla.addEventListener('wheel', (e) => {
            if (!e.altKey && !Preferencias.RUEDA_CALENDARIO.get()) return;
            if (e.deltaY === 0) return;
            e.preventDefault();
            this.navegar(e.deltaY > 0 ? 1 : -1);
        }, { passive: false });
        grilla.addEventListener('pointerover', (e) => {
            if (!esPunteroFino()) return;
            if (!Preferencias.HOVER_POPUP.get()) return;
            const dia = delegado(e, '.calendario-dia[data-items]');
            if (!dia) return;
            clearTimeout(this._leaveTimer);
            if (this._hoverPopup?.fecha === dia.dataset.fecha) return;
            clearTimeout(this._hoverTimer);
            this._hoverTimer = setTimeout(() => this._mostrarHoverPopup(dia), 160);
        });
        grilla.addEventListener('pointerout', (e) => {
            const dia = delegado(e, '.calendario-dia[data-items]');
            if (!dia || dia.contains(/** @type {Node | null} */ (e.relatedTarget))) return;
            clearTimeout(this._hoverTimer);
            this._leaveTimer = setTimeout(() => this._cerrarHoverPopup(), 150);
        });
        registrarSwipe(grilla.parentNode, dir => this.navegar(dir));
        $('calendario-dia-lista').addEventListener('click', (e) => {
            const item = delegado(e, '.cal-item');
            if (!item) return;
            if (item.dataset.inversion) this.abrirInversion(item.dataset.inversion);
            else this.abrirFactura(item.dataset.servicio, item.dataset.factura);
        });
        $('modal-calendario-dia-close').addEventListener('click', () => this.app.ui.cerrarModal('modal-calendario-dia'));
    }
}

