import { html, montar } from '../core/html.js';
import { EstadoApp } from '../services/estado-app.js';
import { Calculadora } from '../services/calculadora.js';
import { Inversiones } from '../services/inversiones.js';
import { TIPOS_INGRESO } from '../services/tipos-ingreso.js';
import { tiposFiltroInversion } from '../services/tipos-inversion.js';
import { Anim } from './animaciones.js';
import { $ } from '../core/dom.js';

// ============================================================
// CALCULADOR SERVICE — modo calculadora flotante + calculador
//                      de período + generación de reportes
// ============================================================
export class CalculadorService {
    constructor(app) {
        this.app = app;
        /** @type {{ titulo: string, firma: string } | null} */
        this._catalogoTipoActual = null;   // catálogo con el que se armó el campo «Tipo» (para no rearmarlo, y perder lo elegido, en cada cálculo)
    }

    // ── Getters de conveniencia ───────────────────────────────
    get servicios() { return EstadoApp.servicios; }
    get modoActivo() { return this.app.modoCalculadora; }
    set modoActivo(v) { this.app.modoCalculadora = v; }
    get tipo() { return this.app.modoCalculadoraTipo; }
    set tipo(v) { this.app.modoCalculadoraTipo = v; }
    get seleccionados() { return this.app.serviciosSeleccionados; }

    // ── Modo calculadora flotante ─────────────────────────────
    activarModo(silencioso = false) {
        this.modoActivo = true;
        this.seleccionados.clear();
        $('btn-agregar-servicio').classList.add('modo-calculadora');
        this.actualizar();
        this.app.vista.renderServicios();
        if (!silencioso) {
            const flotante = $('calculadora-flotante');
            flotante.classList.add('visible');
            flotante.onclick = () => {
                const arsVal = this.app._calcTotalARS ?? 0;
                const usdVal = this.app._calcTotalUSD ?? 0;
                const fmt = n => Number.isInteger(n) ? String(n) : n.toFixed(2);
                let texto = fmt(arsVal);
                if (usdVal > 0) texto += ` / ${fmt(usdVal)}`;
                navigator.clipboard.writeText(texto).then(() => {
                    const contador = $('calculadora-contador');
                    const original = contador.textContent;
                    contador.textContent = '✓ Copiado';
                    setTimeout(() => { contador.textContent = original; }, 1200);
                });
            };
        }
    }

    desactivarModo(silencioso = false) {
        this.modoActivo = false;
        this.tipo = 'pendientes';
        this.seleccionados.clear();
        $('btn-agregar-servicio').classList.remove('modo-calculadora');
        this.actualizar();
        this.app.vista.renderServicios();
        $('calculadora-flotante').classList.remove('visible');
        if (!silencioso) this.app.ui.mostrarToast('Calculadora Desactivada', 'info');
    }

    toggleServicio(servicioId) {
        if (!this.modoActivo) return;
        if (this.seleccionados.has(servicioId)) {
            this.seleccionados.delete(servicioId);
            if (this.seleccionados.size === 0) { this.desactivarModo(); return; }
        } else {
            this.seleccionados.add(servicioId);
        }
        this.actualizar();
        this.app.vista.renderServicios();
    }

    actualizar() {
        if (!this.modoActivo) return;
        const { totalARS, totalUSD, cantidad: contadorFacturas } = Calculadora.totalSeleccion(this.servicios, this.seleccionados, this.tipo);
        this.app._calcTotalARS = totalARS;
        this.app._calcTotalUSD = totalUSD;
        $('calculadora-total').textContent = this.app.utils.formatearMoneda(totalARS, 'ars');
        const elUSD = $('calculadora-total-usd');
        if (totalUSD > 0) { elUSD.textContent = this.app.utils.formatearMoneda(totalUSD, 'usd'); elUSD.classList.add('visible'); }
        else { elUSD.classList.remove('visible'); }
        $('calculadora-contador').textContent =
            `${contadorFacturas} ${contadorFacturas === 1 ? 'factura' : 'facturas'}`;
    }

    // ── Calculador de período ─────────────────────────────────
    /**
     * Muestra el campo «Tipo» solo en los servicios que tienen tipos (Ingresos e Inversiones). Las opciones de Inversiones salen de los datos:
     * los tipos del catálogo y un ítem por cada nombre propio que tenga alguna inversión «Otra».
     * Devuelve el tipo elegido ('' = todos, y siempre '' si el servicio no tiene tipos).
     */
    _sincronizarCampoTipo(servicioId) {
        const esIngresos = servicioId === this.app.SERVICIO_INGRESOS_ID;
        const esInversiones = servicioId === this.app.SERVICIO_INVERSIONES_ID;
        $('calculador-tipo-campo').classList.toggle('hidden', !esIngresos && !esInversiones);
        const select = $('calculador-tipo');
        if (!esIngresos && !esInversiones) return '';
        const titulo = esIngresos ? 'Tipo de ingreso' : 'Tipo de inversión';
        const tipos = esIngresos ? TIPOS_INGRESO : tiposFiltroInversion(this.servicios.find(s => s.id === servicioId)?.facturas ?? []);
        const firma = tipos.map(t => `${t.id}=${t.etiqueta}`).join('|');
        const actual = this._catalogoTipoActual;
        if (actual?.titulo !== titulo || actual.firma !== firma) {   // otro servicio con tipos, o cambiaron las opciones: se rearma y se conserva lo elegido si sigue existiendo
            const previo = actual?.titulo === titulo ? select.value : '';
            this._catalogoTipoActual = { titulo, firma };
            $('calculador-tipo-label').textContent = titulo;
            montar(select, html`<option value="">Todos</option>${tipos.map(t => html`<option value="${t.id}">${t.etiqueta}</option>`)}`);
            select.value = tipos.some(t => t.id === previo) ? previo : '';
            $('calculador-tipo-csd')?._customSelect?.refresh();
        }
        return select.value;
    }

    /** Resultados de Inversiones en el período: no son facturas (no hay «Monto Total» ni variación sino capital, interés y rendimiento). */
    _resultadosInversionesHTML(analisis) {
        return html`${Inversiones.filasResumen(analisis).map(f => html`<div class="calculador-resultado-item"><span class="calculador-resultado-label">${f.etiqueta}</span><span class="calculador-resultado-valor">${f.texto}</span></div>`)}`;
    }

    calcularPeriodo() {
        const selectServicio = $('calculador-servicio');
        const inputDesde = $('calculador-desde');
        const inputHasta = $('calculador-hasta');
        const resultadosContainer = $('calculador-resultados');
        if (!selectServicio || !inputDesde || !inputHasta || !resultadosContainer) return;

        const servicioId = selectServicio.value;
        const desde = inputDesde.value, hasta = inputHasta.value;
        const esInversiones = servicioId === this.app.SERVICIO_INVERSIONES_ID;
        const tipoIngreso = this._sincronizarCampoTipo(servicioId);   // el tipo elegido (de ingreso o de inversión)
        $('btn-reporte-estadisticas').classList.toggle('hidden', esInversiones);   // el reporte de inversiones queda para una próxima versión
        /** @type {string | null} */
        let variacionTexto = '0%';
        /** @type {string | null} */
        let variacionUSDTexto = null;
        let totalRegistros = 0;
        let _arsTotal = 0, _usdTotal = 0, _arsCount = 0, _usdCount = 0;

        const servicio = servicioId ? this.servicios.find(s => s.id === servicioId) : null;
        if (servicio) {
            ({ totalRegistros, variacionTexto, variacionUSDTexto, arsTotal: _arsTotal, usdTotal: _usdTotal, arsCount: _arsCount, usdCount: _usdCount } =
                Calculadora.analizarPeriodo(servicio, desde, hasta, tipoIngreso));
        }

        const analisisInversiones = esInversiones && servicio ? Inversiones.analizarPeriodo(servicio, desde, hasta, tipoIngreso) : null;
        const estadoCalculador = { servicioId, desde, hasta, tipoIngreso, totalRegistros, _arsTotal, _usdTotal, variacionTexto, variacionUSDTexto, inversiones: analisisInversiones ? JSON.stringify(analisisInversiones) : '' };
        const calculadorCambio = this.app.utils.objetosCambiaron(this.app.ultimoEstadoCalculador, estadoCalculador);
        const _hayARS = _arsTotal !== 0, _hayUSD = _usdTotal !== 0;
        const fmt = (m, mon) => this.app.utils.formatearMoneda(m, mon);
        const _montoHTML = _hayARS ? fmt(_arsTotal, 'ars') : _hayUSD ? fmt(_usdTotal, 'usd') : fmt(0, 'ars');
        const _montoUSDItem = _hayUSD ? html`<div class="calculador-resultado-item"><span class="calculador-resultado-label">Monto Total USD</span><span class="calculador-resultado-valor">${fmt(_usdTotal, 'usd')}</span></div>` : '';
        const _promARS = _arsCount > 0 ? _arsTotal / _arsCount : 0;
        const _promUSD = _usdCount > 0 ? _usdTotal / _usdCount : 0;
        const _promHTML = _hayARS ? fmt(_promARS, 'ars') : _hayUSD ? fmt(_promUSD, 'usd') : fmt(0, 'ars');
        const _promUSDItem = _hayUSD ? html`<div class="calculador-resultado-item"><span class="calculador-resultado-label">Monto Promedio USD</span><span class="calculador-resultado-valor">${fmt(_promUSD, 'usd')}</span></div>` : '';
        const _varUSDItem = variacionUSDTexto != null ? html`<div class="calculador-resultado-item"><span class="calculador-resultado-label">Variación USD</span><span class="calculador-resultado-valor">${variacionUSDTexto}</span></div>` : '';
        const generarResultadosHTML = (registros, variacion) => html`
<div class="calculador-resultado-item"><span class="calculador-resultado-label">Facturas</span><span class="calculador-resultado-valor">${registros}</span></div>
<div class="calculador-resultado-item"><span class="calculador-resultado-label">Monto Total</span><span class="calculador-resultado-valor">${_montoHTML}</span></div>
${_montoUSDItem}
<div class="calculador-resultado-item"><span class="calculador-resultado-label">Monto Promedio</span><span class="calculador-resultado-valor">${_promHTML}</span></div>
${_promUSDItem}
${variacion != null ? html`<div class="calculador-resultado-item"><span class="calculador-resultado-label">Variación</span><span class="calculador-resultado-valor">${variacion}</span></div>` : ''}
${_varUSDItem}`;
        const resultadosHTML = analisisInversiones ? this._resultadosInversionesHTML(analisisInversiones) : generarResultadosHTML(totalRegistros, variacionTexto);
        if (calculadorCambio) {
            Anim.morph(resultadosContainer, resultadosHTML, '.calculador-resultado-valor');
            this.app.ultimoEstadoCalculador = estadoCalculador;
        } else {
            montar(resultadosContainer, resultadosHTML);
        }
    }
}
