import { $, $$, setColapsable } from '../core/dom.js';
import { EventosApp } from '../core/eventos.js';
import { ImportarExportar } from '../services/importar-exportar.js';
import { EstadoApp } from '../services/estado-app.js';
import { FraseCifrado } from '../services/frase-cifrado.js';
import { resumenCifrado, estadoGist } from '../services/textos-respaldo.js';
import { CampoFrase } from './campo-frase.js';
import { ModalManager } from './gestor-modales.js';
import { IconosAnimados } from './iconos-animados.js';
import { Anim } from './animaciones.js';
import { _revelarDesplegado } from './scroll.js';
import { alMantener } from './gestos.js';

// ====================================================================
// RESPALDO Y SINCRONIZACIÓN — el modal único de los respaldos (Ajustes → Respaldo y sincronización)
// ====================================================================
// Reúne los destinos (archivo y GitHub Gist) con sus acciones, y lo que antes se repetía en cada modal: la frase de cifrado (un solo campo)
// y la sincronización automática. La conexión del Gist y las opciones del archivo son desplegables bajo cada destino.
// Todo se guarda en vivo (la automática, «Recordar»), salvo la frase: se escribe y se aplica con «Aplicar». Descargar cifrado, Subir y Bajar
// aplican antes la frase escrita, y al salir con una sin aplicar se aplica si es válida (o se avisa que no se aplicó).
// Este módulo es el dueño del modal: la sincronización en sí (subir, bajar, automática, novedades) está en GistService.

const MODAL = 'modal-respaldo';
const URL_CREAR_TOKEN = 'https://github.com/settings/tokens/new?description=Servicios+sync&scopes=gist';

/** @typedef {'completo' | 'mes' | 'rango'} TipoRespaldo */
/**
 * @typedef {{
 *   gist: import('./gist-service.js').GistService,
 *   storage: { exportarDatos: (opciones: { rango?: { desde: string, hasta: string }, cifrar?: boolean }) => Promise<void>, importarDatos: (modo?: string) => void },
 *   categorias: () => string[],
 *   mostrarToast: (mensaje: string, tipo?: string, duracion?: number) => void
 * }} DependenciasRespaldo
 */

export class CentroRespaldo {
    /** @param {DependenciasRespaldo} deps */
    constructor({ gist, storage, categorias, mostrarToast }) {
        this.gist = gist;
        this.storage = storage;
        this.categorias = categorias;
        this.mostrarToast = mostrarToast;
        /** @type {TipoRespaldo} */
        this.tipo = 'completo';
        this.cifrar = false;
        this.campoFrase = new CampoFrase(
            { input: 'sync-frase', ojo: 'btn-sync-frase-ver', generar: 'btn-sync-frase-generar', recordar: 'btn-sync-recordar' },
            (mensaje, tipo, duracion) => this.mostrarToast(mensaje, tipo, duracion));
    }

    abierto() {
        return !!$(MODAL)?.classList.contains('show') || !!$(MODAL)?.classList.contains('active');
    }

    // ── Abrir y cerrar ────────────────────────────────────────
    /** @param {{ desplegar?: 'btn-local-respaldar' | 'btn-gist-configurar' | 'btn-sync-panel-cifrado' }} [opciones] un desplegable que ya se muestra abierto */
    abrir({ desplegar } = {}) {
        const hoy = new Date();
        $('respaldo-mes').value = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
        $('respaldo-desde').value = '';
        $('respaldo-hasta').value = '';
        this.seleccionarTipo('completo');
        // Con una frase guardada el archivo se cifra por defecto; se puede desactivar
        this._fijarCifrado(FraseCifrado.disponible());
        this.campoFrase.cargar();
        this._cargarConexion();
        ['btn-local-respaldar', 'btn-gist-configurar', 'btn-sync-panel-cifrado'].forEach(id => this._setPanel(id, id === desplegar, false));
        this.actualizar();
        ModalManager.abrirConPadre(MODAL, 'modal-config');
    }

    /** Volver: una frase escrita y no aplicada se aplica si es válida; si no, se avisa que quedó la anterior. */
    cerrar() {
        if (this.campoFrase.sinAplicar() && !this.campoFrase.confirmar({ avisar: false })) {
            this.mostrarToast('La frase escrita no se aplicó (mínimo 20 caracteres): quedó la anterior', 'warning', 5000);
        }
        ModalManager.cerrarConRetorno(MODAL);
    }

    // ── Estado de las filas ───────────────────────────────────
    /** Vuelve a pintar el estado del Gist, los botones, la automática y el resumen de la frase. */
    actualizar() {
        const perfil = this.gist.getPerfil();
        const token = this.gist.getToken();
        const estado = $('destino-gist-estado');
        if (estado) estado.textContent = estadoGist({ token, gistId: perfil.gistId, ultimaSync: perfil.gistLastSync });
        const ocupado = this.gist.ocupado();
        $('btn-gist-subir').disabled = ocupado || !token;
        $('btn-gist-bajar').disabled = ocupado || !token || !this.gist.esIdValido(perfil.gistId);
        const auto = $('btn-sync-auto');
        auto.disabled = !token;
        auto.classList.toggle('btn-activo', !!perfil.gistAuto);
        auto.setAttribute('aria-pressed', String(!!perfil.gistAuto));
        $('sync-auto-desc').textContent = token
            ? 'Sube al Gist al guardar y avisa de novedades al abrir la app.'
            : 'Necesita la conexión con el Gist (el token).';
        this._actualizarResumenCifrado();
    }

    _actualizarResumenCifrado() {
        const el = $('sync-cifrado-resumen');
        if (el) el.textContent = resumenCifrado(this.campoFrase.valor(), this.campoFrase.recordar());
    }

    /**
     * Abre o cierra un desplegable del modal (el botón tiene aria-controls). Al abrirlo con animación, si queda tapado abajo, el cuerpo
     * del modal baja hasta mostrarlo.
     * @param {string} btnId @param {boolean} abierto @param {boolean} [animar]
     */
    _setPanel(btnId, abierto, animar = true) {
        const btn = $(btnId);
        const panel = $(btn?.getAttribute('aria-controls') || '');
        if (!btn || !panel) return;
        const yaAbierto = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(abierto));
        setColapsable(panel, abierto, { animar });
        if (abierto && !yaAbierto && animar) _revelarDesplegado(panel, { ancla: btn });
    }

    /** @param {string} btnId */
    _alternarPanel(btnId) {
        this._setPanel(btnId, $(btnId)?.getAttribute('aria-expanded') !== 'true');
    }

    // ── Frase de cifrado ──────────────────────────────────────
    /** «Aplicar»: guarda la frase escrita (vacía la quita). */
    aplicarFrase() {
        const habia = FraseCifrado.actual() !== '';
        if (!this.campoFrase.confirmar()) { this._senalarFrase(); return false; }
        const hay = FraseCifrado.actual() !== '';
        this.mostrarToast(hay ? 'Frase de cifrado aplicada' : (habia ? 'Frase de cifrado quitada' : 'Sin frase de cifrado'), hay ? 'success' : 'info');
        this.actualizar();
        return true;
    }

    /** Abre el desplegable de la frase, lleva la vista al campo y lo destella (frase inválida o que falta). */
    _senalarFrase() {
        this._setPanel('btn-sync-panel-cifrado', true);
        const campo = $('sync-frase');
        setTimeout(() => {
            campo?.focus();
            Anim.flashElemento(campo, 'campo-flash');
        }, 350);
    }

    /** Antes de usar la frase (Descargar cifrado, Subir, Bajar): aplica la escrita si cambió. Devuelve false si lo escrito no sirve. */
    _aplicarEscrita() {
        if (!this.campoFrase.sinAplicar()) return true;
        if (this.campoFrase.confirmar()) { this.actualizar(); return true; }
        this._senalarFrase();
        return false;
    }

    /** «Recordar en este navegador» se guarda en vivo: una frase ya guardada pasa de la sesión al navegador (o al revés). */
    _alCambiarRecordar() {
        const guardada = FraseCifrado.actual();
        if (guardada && !this.campoFrase.sinAplicar() && !FraseCifrado.guardar(guardada, this.campoFrase.recordar())) {
            this.mostrarToast('No se pudo guardar la frase en este navegador', 'warning');
        }
        this._actualizarResumenCifrado();
    }

    // ── Archivo ───────────────────────────────────────────────
    /** @param {boolean} cifrar */
    _fijarCifrado(cifrar) {
        this.cifrar = cifrar;
        const btn = $('btn-respaldo-cifrar');
        btn.classList.toggle('btn-activo', cifrar);
        btn.setAttribute('aria-pressed', String(cifrar));
    }

    /** Rango elegido según el tipo ({ desde, hasta } vacíos para el respaldo completo); null si falta el mes. */
    _rango() {
        if (this.tipo === 'mes') return $('respaldo-mes').value ? ImportarExportar.rangoDeMes($('respaldo-mes').value) : null;
        if (this.tipo === 'rango') return { desde: $('respaldo-desde').value, hasta: $('respaldo-hasta').value };
        return { desde: '', hasta: '' };
    }

    /** @param {{ desde: string, hasta: string } | null} rango */
    _error(rango) {
        if (this.tipo === 'mes' && !rango) return 'Elegí un mes';
        if (this.tipo === 'rango' && rango) {
            if (!rango.desde && !rango.hasta) return 'Elegí al menos una fecha';
            if (rango.desde && rango.hasta && rango.desde > rango.hasta) return 'La fecha «Desde» es posterior a «Hasta»';
        }
        return '';
    }

    /** @param {TipoRespaldo} tipo */
    seleccionarTipo(tipo) {
        this.tipo = tipo;
        $$('#modal-respaldo .respaldo-tipo').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tipo === tipo)));
        $('respaldo-campos-mes').hidden = tipo !== 'mes';
        $('respaldo-campos-rango').hidden = tipo !== 'rango';
        this.actualizarContenido();
    }

    /** Qué incluiría el archivo con lo elegido (y si se puede descargar). */
    actualizarContenido() {
        const rango = this._rango();
        const error = this._error(rango);
        const texto = $('respaldo-contenido');
        const boton = $('btn-respaldo-exportar');
        if (error || !rango) { texto.textContent = error; boton.disabled = true; return; }
        const datos = ImportarExportar.recortarPorRango(EstadoApp.servicios, this.categorias(), rango.desde, rango.hasta);
        const hayAlgo = datos.servicios.length > 0;
        texto.textContent = hayAlgo
            ? `Incluye ${ImportarExportar.describirContenido(datos.servicios, datos.categorias)}`
            : 'No hay facturas para respaldar en este período';
        boton.disabled = !hayAlgo;
    }

    async exportar() {
        const rango = this._rango();
        if (!rango || this._error(rango)) return;
        if (this.cifrar) {
            if (!this._aplicarEscrita()) return;
            if (!FraseCifrado.disponible()) {
                this.mostrarToast('Escribí una frase de cifrado (o generá una) y aplicala para cifrar el archivo', 'error');
                this._senalarFrase();
                return;
            }
        }
        IconosAnimados.animarFlecha($('btn-local-respaldar'), 'subir');
        const parcial = this.tipo !== 'completo';
        await this.storage.exportarDatos({ ...(parcial ? { rango } : {}), cifrar: this.cifrar });
    }

    // ── Gist ──────────────────────────────────────────────────
    _cargarConexion() {
        const perfil = this.gist.getPerfil();
        $('gist-token').value = this.gist.getToken();
        $('gist-token').type = 'password';
        $('gist-id').value = perfil.gistId || '';
        $('btn-gist-ir').disabled = !this.gist.esIdValido(perfil.gistId);
    }

    /** Guarda el token y el Gist ID escritos. Devuelve false si el ID no tiene el formato de un Gist. @param {{ avisar?: boolean }} [opciones] */
    guardarConexion({ avisar = true } = {}) {
        const token = $('gist-token').value.trim();
        const gistId = $('gist-id').value.trim();
        if (gistId && !this.gist.esIdValido(gistId)) {
            this.mostrarToast('El Gist ID tiene un formato inválido', 'error');
            return false;
        }
        this.gist.guardarConexion({ token, gistId });
        if (avisar) {
            this.mostrarToast(token ? 'Conexión guardada' : 'Conexión quitada', 'success');
            this._setPanel('btn-gist-configurar', false);
        }
        this.actualizar();
        return true;
    }

    /** Antes de Subir o Bajar: lo escrito en la conexión y la frase se guardan (si cambió algo). */
    _prepararGist() {
        const cambioConexion = $('gist-token').value.trim() !== this.gist.getToken() || $('gist-id').value.trim() !== (this.gist.getPerfil().gistId || '');
        if (cambioConexion && !this.guardarConexion({ avisar: false })) return false;
        return this._aplicarEscrita();
    }

    subir() {
        if (!this._prepararGist()) return;
        IconosAnimados.animarFlecha($('btn-gist-subir'), 'subir');
        this.gist.subir();
    }

    bajar() {
        if (!this._prepararGist()) return;
        IconosAnimados.animarFlecha($('btn-gist-bajar'), 'bajar');
        this.gist.bajar();
    }

    _alternarAuto() {
        const activa = !this.gist.getPerfil().gistAuto;
        if (activa && !FraseCifrado.disponible()) {
            this.mostrarToast('La sincronización automática necesita la frase de cifrado: aplicá una primero', 'error');
            this._senalarFrase();
            return;
        }
        this.gist.setPerfil({ gistAuto: activa });
        this.mostrarToast(activa ? 'Sincronización automática activada' : 'Sincronización automática desactivada', activa ? 'success' : 'info');
        this.actualizar();
    }

    // ── Eventos ───────────────────────────────────────────────
    bindEventos() {
        this.campoFrase.vincular();
        ModalManager.registrarAccionVolver(MODAL, () => this.cerrar());
        $('btn-respaldo-volver').addEventListener('click', () => this.cerrar());

        // Archivo
        $('btn-local-respaldar').addEventListener('click', () => this._alternarPanel('btn-local-respaldar'));
        $('btn-local-restaurar').addEventListener('click', () => {
            IconosAnimados.animarFlecha($('btn-local-restaurar'), 'bajar');
            this.storage.importarDatos('combinar');
        });
        $$('#modal-respaldo .respaldo-tipo').forEach(b => {
            b.addEventListener('click', () => this.seleccionarTipo(/** @type {TipoRespaldo} */ (b.dataset.tipo)));
        });
        ['respaldo-mes', 'respaldo-desde', 'respaldo-hasta'].forEach(id => {
            $(id).addEventListener('input', () => this.actualizarContenido());
            $(id).addEventListener('change', () => this.actualizarContenido());
        });
        $('btn-respaldo-cifrar').addEventListener('click', () => this._fijarCifrado(!this.cifrar));
        $('btn-respaldo-exportar').addEventListener('click', () => this.exportar());

        // Gist
        $('btn-gist-subir').addEventListener('click', () => this.subir());
        $('btn-gist-bajar').addEventListener('click', () => this.bajar());
        $('btn-gist-configurar').addEventListener('click', () => this._alternarPanel('btn-gist-configurar'));
        $('btn-gist-guardar').addEventListener('click', () => this.guardarConexion());
        $('gist-token-eye').addEventListener('click', () => {
            const inp = $('gist-token');
            inp.type = inp.type === 'password' ? 'text' : 'password';
        });
        $('btn-gist-crear-token').addEventListener('click', () => window.open(URL_CREAR_TOKEN, '_blank', 'noopener'));
        $('gist-id').addEventListener('input', () => { $('btn-gist-ir').disabled = !this.gist.esIdValido($('gist-id').value.trim()); });
        $('btn-gist-ir').addEventListener('click', () => {
            const id = $('gist-id').value.trim();
            if (this.gist.esIdValido(id)) window.open(`https://gist.github.com/${id}`, '_blank', 'noopener');
        });

        // Cifrado y automática
        $('btn-sync-panel-cifrado').addEventListener('click', () => this._alternarPanel('btn-sync-panel-cifrado'));
        $('sync-frase').addEventListener('input', () => this._actualizarResumenCifrado());
        $('btn-sync-frase-generar').addEventListener('click', () => this._actualizarResumenCifrado());
        $('btn-sync-frase-aplicar').addEventListener('click', () => this.aplicarFrase());
        $('sync-frase').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.aplicarFrase(); });
        $('btn-sync-recordar').addEventListener('click', () => this._alCambiarRecordar());
        $('btn-sync-auto').addEventListener('click', () => this._alternarAuto());

        // Atajo: mantener presionado Respaldar o Restaurar de la barra de la lista abre este modal (el clic al soltar no sincroniza)
        alMantener($('btn-hist-respaldar'), () => this.abrir());
        alMantener($('btn-hist-restaurar'), () => this.abrir());

        // El Gist cambió (subida, bajada, ocupado): si el modal está a la vista, se repinta
        EventosApp.on('gist:estado', () => { if (this.abierto()) this.actualizar(); });
    }
}
