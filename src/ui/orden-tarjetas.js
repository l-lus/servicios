import { $, delegado, esEscritorio } from '../core/dom.js';
import { StorageHelper } from '../core/almacenamiento.js';
import { STORAGE_KEYS, CARDS, CORTES_LAYOUT } from '../core/constantes.js';
import { EventosApp } from '../core/eventos.js';
import {
    clavesDeLayout, leerLayout, columnasDesdeOrden, prepararColumnas, moverCard, tamanosDeColumnas,
} from '../services/orden-cards.js';
import { uiAnimarReubicacion, uiArrastreLargo, REUBICACION_MS } from './arrastre.js';
import { VistaPrevia, VENTANA_PERSONALIZAR_MS, AVISO_PERSONALIZAR_MS } from './vista-previa.js';
import { vibrar } from './gestos.js';

// ============================================================
// DISPOSICIÓN DE TARJETAS — visibilidad, columnas orgánicas en PC y orden propio en el celular
// ============================================================

const consultaEscritorio = window.matchMedia(CORTES_LAYOUT.ESCRITORIO);
const consultaAncho = window.matchMedia(CORTES_LAYOUT.ANCHO);
const modoColumnas = () => (!esEscritorio() ? 1 : consultaAncho.matches ? 3 : 2);
const maxColumnas = modoColumnas;

// la de atajos no tiene encabezado: se mantiene presionada la tarjeta entera
const SELECTOR_ENCABEZADOS = '#card-resumen, #card-estadisticas .card-header-collapsible, #card-calendario .card-header-collapsible, #card-servicios .card-header-collapsible, #card-atajos';
const SELECTOR_CARDS = '#card-resumen, #card-estadisticas, #card-calendario, #card-servicios, #card-atajos';
const NOMBRES_CARDS = Object.freeze({ resumen: 'Resumen', estadisticas: 'Estadísticas', calendario: 'Calendario', servicios: 'Servicios', atajos: 'Atajos' });

const PERSONALIZABLES = { 'card-resumen': 'resumen', 'card-calendario': 'calendario' };

const _elCard = (cual) => $('card-' + cual);
const _idDeCard = (el) => el.id.replace('card-', '');
const _esCard = (el) => el.id?.startsWith('card-');

export class OrdenTarjetas {
    constructor(app) {
        this.app = app;
        this._recienArrastrado = false;
    }

    // ── Estado guardado ──────────────────────────────────────
    esVisible(cual) { return StorageHelper.getBoolean(STORAGE_KEYS.CARD_VISIBLE(cual), true); }

    _tarjetasVisibles() {
        return new Set(CARDS.filter(c => this.esVisible(c)));
    }

    // Cada cantidad de columnas (1 celular, 2 y 3 en escritorio) tiene su propio orden y tamaños (ver clavesDeLayout / leerLayout en services/orden-cards.js)
    _leerLayout() {
        return leerLayout(modoColumnas(), (clave) => StorageHelper.getObject(clave, null));
    }

    obtenerOrden() {
        return this._leerLayout().orden;
    }

    guardarOrden(orden) {
        StorageHelper.setItem(clavesDeLayout(modoColumnas()).orden, orden);
    }

    guardarColumnas(columnas) {
        this.guardarOrden(columnas.flat());
        const claveTamanos = clavesDeLayout(modoColumnas()).columnas;
        if (claveTamanos) StorageHelper.setItem(claveTamanos, tamanosDeColumnas(columnas));
    }

    _columnasActuales() {
        const { orden, tamanos } = this._leerLayout();
        if (!esEscritorio()) return [orden];
        return prepararColumnas(columnasDesdeOrden(orden, tamanos), maxColumnas(), this._tarjetasVisibles());
    }

    _guardarColumnasActuales(columnas) {
        this.guardarColumnas(columnas);
    }

    // ── Aplicar al DOM ───────────────────────────────────────
    aplicarVisibilidad() {
        CARDS.forEach(cual => {
            const card = _elCard(cual);
            const visible = this.esVisible(cual);
            if (card) card.classList.toggle('card-oculta', !visible);
            const btn = $('btn-toggle-card-' + cual);
            if (btn) {
                btn.classList.toggle('btn-activo', visible);
                btn.setAttribute('aria-pressed', String(visible));
            }
        });
    }

    _contenedores() {
        return [document.querySelector('.sidebar-left'), document.querySelector('.main-content'), $('columna-centro')];
    }

    _actualizarColumnas() {
        const contenedores = this._contenedores();
        const hayTarjetaVisible = (c) => Array.from(c.children).some(el => _esCard(el) && !el.classList.contains('card-oculta'));
        let n = 1;
        contenedores.forEach((c, i) => {
            if (!c || i === 0) return;
            const vacia = !esEscritorio() || !hayTarjetaVisible(c);
            c.classList.toggle('columna-vacia', vacia);
            if (!vacia) n++;
        });
        document.querySelector('.main-grid')?.classList.toggle('cols-3', n === 3);
        const raiz = /** @type {HTMLElement | null} */ (document.querySelector('.container'));
        if (raiz) {
            raiz.dataset.columnas = String(n);
            raiz.style.setProperty('--columnas', String(n));
        }
    }

    /** @param {string[][] | null} [columnas] */
    /** @param {string[][] | null} [columnas] */
    aplicar(columnas = null) {
        const contenedores = this._contenedores();
        if (contenedores.some(c => !c)) return;
        if (this._listo) this._quitarEntrada();
        const cols = columnas ?? this._columnasActuales();
        cols.forEach((col, ci) => col.forEach(cual => {
            const card = _elCard(cual);
            if (!card) return;
            const destino = !esEscritorio() ? contenedores[0] : contenedores[Math.min(ci, contenedores.length - 1)];
            destino?.appendChild(card);
        }));
        this._actualizarColumnas();
        this.renderLista();
    }

    _quitarEntrada() {
        document.querySelectorAll('.card-fade-in').forEach(c => c.classList.remove('card-fade-in', 'delay-1', 'delay-2'));
    }

    obtenerCardsVisibles() {
        const cards = [];
        this._contenedores().forEach(col => {
            if (!col) return;
            Array.from(col.children).forEach(el => {
                if (_esCard(el) && !el.classList.contains('card-oculta')) cards.push(el);
            });
        });
        return cards;
    }

    // ── Lista en Ajustes ─────────────────────────────────────
    renderLista() {
        const etiqueta = $('label-orden-cards');
        if (etiqueta) etiqueta.textContent = `Tarjetas y posición (${!esEscritorio() ? 'celular' : modoColumnas() === 3 ? 'PC, 3 columnas' : 'PC, 2 columnas'})`;
        const lista = $('lista-orden-cards');
        if (!lista) return;
        const ordenDeseado = this.obtenerOrden();
        // Solo se mueve lo que cambia de lugar: volver a insertar un ítem que ya está en su posición reinicia sus transiciones (el interruptor saltaba sin animarse)
        let i = 0;
        ordenDeseado.forEach(cual => {
            const item = $('orden-item-' + cual);
            if (!item) return;
            if (lista.children[i] !== item) lista.insertBefore(item, lista.children[i] ?? null);
            i++;
        });
    }

    alternarVisibilidad(cual) {
        StorageHelper.setItem(STORAGE_KEYS.CARD_VISIBLE(cual), !this.esVisible(cual));
        this.aplicarVisibilidad();
        this.aplicar();
    }

    /** Oculta la tarjeta (las demás se reacomodan con la animación de reubicación) y avisa cómo volver a mostrarla; el aviso permite deshacerlo. @param {string} cual */
    ocultarConAviso(cual) {
        if (!CARDS.includes(cual) || !this.esVisible(cual)) return;
        const cambiar = (/** @type {boolean} */ visible) => uiAnimarReubicacion(() => this.obtenerCardsVisibles(), c => c.id, () => {
            StorageHelper.setItem(STORAGE_KEYS.CARD_VISIBLE(cual), visible);
            this.aplicarVisibilidad();
            this.aplicar();
        });
        cambiar(false);
        this.app.ui.mostrarToast(`Tarjeta «${NOMBRES_CARDS[cual] ?? cual}» oculta`, 'info', 6000,
            'para volver a mostrarla: Perfiles → Ajustes → Tarjetas y posición', { label: 'Deshacer', fn: () => cambiar(true) });
    }

    restablecer() {
        StorageHelper.removeItem(STORAGE_KEYS.ORDEN_CARDS);
        StorageHelper.removeItem(STORAGE_KEYS.ORDEN_CARDS_MOVIL);
        StorageHelper.removeItem(STORAGE_KEYS.COLUMNAS_CARDS);
        CARDS.forEach(c => StorageHelper.removeItem(STORAGE_KEYS.CARD_VISIBLE(c)));
        this.aplicarVisibilidad();
        this.aplicar();
    }

    // ── Arrastre en lista de Ajustes ─────────────────────────
    iniciarDragOrdenCards() {
        const lista = $('lista-orden-cards');
        if (!lista) return;

        let draggingEl = null;
        let dragClone = null;
        let startY = 0;
        let initialYOffset = 0;
        let dragTimer = null;
        const DRAG_DELAY = 150;

        const getCardFromItem = (el) => {
            const handle = el?.classList?.contains('drag-handle') ? el : el?.querySelector('.drag-handle');
            return handle?.dataset?.card;
        };

        const initDrag = (item, clientY) => {
            draggingEl = item;
            const rect = item.getBoundingClientRect();
            initialYOffset = clientY - rect.top;
            dragClone = item.cloneNode(true);
            dragClone.classList.add('drag-clone');
            Object.assign(dragClone.style, {
                top: `${rect.top}px`, left: `${rect.left}px`,
                width: `${rect.width}px`, height: `${rect.height}px`
            });
            document.body.appendChild(dragClone);
            draggingEl.classList.add('arrastrando');
            vibrar(30);
        };

        const moveDrag = (clientY) => {
            if (!dragClone || !draggingEl) return;
            const area = lista.getBoundingClientRect();
            const alto = dragClone.getBoundingClientRect().height;
            const top = Math.min(Math.max(clientY - initialYOffset, area.top), Math.max(area.top, area.bottom - alto));
            dragClone.style.top = `${top}px`;

            const target = [...lista.querySelectorAll('.orden-card-item')].find(item => {
                if (item === draggingEl) return false;
                const r = item.getBoundingClientRect();
                return clientY >= r.top && clientY <= r.bottom;
            });

            if (target) {
                const targetRect = target.getBoundingClientRect();
                const targetMiddle = targetRect.top + targetRect.height / 2;
                if (clientY < targetMiddle) lista.insertBefore(draggingEl, target);
                else lista.insertBefore(draggingEl, target.nextSibling);
            }
        };

        const endDrag = () => {
            clearTimeout(dragTimer);
            if (!draggingEl) return;
            if (dragClone) {
                dragClone.remove();
                dragClone = null;
            }
            draggingEl.classList.remove('arrastrando');

            const itemsDOM = Array.from(lista.querySelectorAll('.orden-card-item'));
            const nuevoOrden = itemsDOM.map(i => getCardFromItem(i)).filter(Boolean);
            this.guardarOrden(nuevoOrden);
            this.aplicar();

            draggingEl = null;
            this._recienArrastrado = true;
            setTimeout(() => { this._recienArrastrado = false; }, 50);
        };

        const bindStart = (eventType, getY, opts) => lista.addEventListener(eventType, (e) => {
            if (delegado(e, '.toggle-switch')) return;
            const item = delegado(e, '.drag-handle')?.closest('.orden-card-item');
            if (!item) return;
            startY = getY(e);
            dragTimer = setTimeout(() => initDrag(item, startY), DRAG_DELAY);
        }, opts);

        const bindMove = (target, eventType, getY, opts) => target.addEventListener(eventType, (e) => {
            if (!draggingEl) { if (Math.abs(getY(e) - startY) > 10) clearTimeout(dragTimer); return; }
            e.preventDefault();
            moveDrag(getY(e));
        }, opts);

        bindStart('touchstart', e => e.touches[0].clientY, { passive: true });
        bindStart('mousedown', e => e.clientY);
        bindMove(lista, 'touchmove', e => e.touches[0].clientY, { passive: false });
        bindMove(document, 'mousemove', e => e.clientY);
        lista.addEventListener('touchend', endDrag);
        lista.addEventListener('touchcancel', endDrag);
        document.addEventListener('mouseup', endDrag);
    }

    // ── Arrastre y teclado sobre las tarjetas ────────────────
    _evaluarNuevasColumnas(arrastrado, columnas, clientX, clientY) {
        const contenedores = this._contenedores();
        const zonas = [];
        contenedores.forEach((c, i) => {
            if (c && (i === 0 || !c.classList.contains('columna-vacia'))) zonas.push({ indice: i, el: c });
        });
        if (!zonas.length) return null;

        const opciones = { max: maxColumnas(), visibles: this._tarjetasVisibles(), exigirDosColumnas: esEscritorio() };
        const id = _idDeCard(arrastrado);

        const raiz = document.querySelector('.container');
        if (raiz && esEscritorio() && columnas.length < maxColumnas()) {
            const r = raiz.getBoundingClientRect();
            if (clientX > r.right - Math.min(100, r.width * 0.08)) return moverCard(columnas, id, columnas.length, null, opciones);
        }

        const distancia = (z) => { const r = z.el.getBoundingClientRect(); return clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0; };
        const zona = zonas.reduce((mejor, z) => (distancia(z) < distancia(mejor) ? z : mejor), zonas[0]);

        const antes = Array.from(zona.el.children)
            .filter(el => _esCard(el) && el !== arrastrado && !el.classList.contains('card-oculta'))
            .find(el => { const r = el.getBoundingClientRect(); return clientY < r.top + r.height / 2; });

        return moverCard(columnas, id, zona.indice, antes ? _idDeCard(antes) : null, opciones);
    }

    _columnasTrasTecla(id, tecla) {
        const columnas = this._columnasActuales();
        const visibles = this._tarjetasVisibles();
        const colActual = columnas.findIndex(c => c.includes(id));
        if (colActual === -1) return null;
        const enColumna = (i) => columnas[i].filter(c => visibles.has(c));
        const pos = enColumna(colActual).indexOf(id);
        const opciones = { max: maxColumnas(), visibles, exigirDosColumnas: esEscritorio() };

        const vertical = tecla === 'ArrowUp' || tecla === 'ArrowDown' || maxColumnas() === 1;
        const atras = tecla === 'ArrowLeft' || tecla === 'ArrowUp';

        if (vertical) {
            const propias = enColumna(colActual);
            if (atras ? pos <= 0 : pos >= propias.length - 1) return null;
            return moverCard(columnas, id, colActual, atras ? propias[pos - 1] : (propias[pos + 2] ?? null), opciones);
        }
        const destino = colActual + (atras ? -1 : 1);
        if (destino < 0) return null;
        return moverCard(columnas, id, destino, destino < columnas.length ? (enColumna(destino)[pos] ?? null) : null, opciones);
    }

    iniciarArrastre() {
        let columnasInicial = null;
        let columnasEnCurso = null;
        let deslizandoHasta = 0;

        const reubicar = (columnas, encima) => {
            columnasEnCurso = columnas;
            return uiAnimarReubicacion(
                () => this.obtenerCardsVisibles(),
                c => c.id,
                () => this.aplicar(columnas),
                { encima }
            );
        };

        uiArrastreLargo(document, {
            elegir: (e) => {
                if (VistaPrevia.activa()) return null;
                const el = e.target instanceof Element ? e.target : null;
                if (!el || el.closest('#btn-info-resumen')) return null;
                const header = el.closest(SELECTOR_ENCABEZADOS);
                return header ? header.closest(SELECTOR_CARDS) : null;
            },
            capturar: (card) => card.querySelector('.card-header-collapsible') || card,
            alEmpezar: (card) => {
                columnasInicial = this._columnasActuales();
                columnasEnCurso = columnasInicial;
                card.classList.add('reordenando');
                document.body.classList.add('tarjeta-arrastrando-activa');
                if (card.id in PERSONALIZABLES) {
                    this.app.ui.mostrarToast('Soltá para personalizar', 'info', AVISO_PERSONALIZAR_MS);
                }
            },
            alPrimerMovimiento: () => this.app.ui.cerrarToastActual?.(),
            alMover: (e, card) => {
                if (performance.now() < deslizandoHasta || !columnasEnCurso) return;
                const nuevas = this._evaluarNuevasColumnas(card, columnasEnCurso, e.clientX, e.clientY);
                if (!nuevas) return;
                if (reubicar(nuevas, card).length > 0) {
                    deslizandoHasta = performance.now() + REUBICACION_MS;
                }
            },
            alTerminar: (card, confirmar, { movido, duracion }) => {
                card.classList.remove('reordenando');
                document.body.classList.remove('tarjeta-arrastrando-activa');
                const destino = confirmar ? columnasEnCurso : columnasInicial;
                if (destino) {
                    const preparadas = esEscritorio()
                        ? prepararColumnas(destino, maxColumnas(), this._tarjetasVisibles())
                        : [destino.flat()];
                    uiAnimarReubicacion(
                        () => this.obtenerCardsVisibles(),
                        c => c.id,
                        () => this.aplicar(preparadas)
                    );
                    if (confirmar) this._guardarColumnasActuales(preparadas);
                } else {
                    this._actualizarColumnas();
                }
                columnasInicial = null;
                columnasEnCurso = null;
                if (confirmar && !movido && duracion <= VENTANA_PERSONALIZAR_MS && card.id in PERSONALIZABLES) {
                    this.app.ui.cerrarToastActual?.();
                    vibrar(20);
                    EventosApp.emit('tarjeta:personalizar', { tarjeta: PERSONALIZABLES[card.id] });
                }
            },
        });

        document.addEventListener('keydown', (e) => {
            if (!e.altKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
            if (VistaPrevia.activa()) return;
            const header = e.target instanceof Element ? delegado(e, SELECTOR_ENCABEZADOS) : null;
            const card = header?.closest(SELECTOR_CARDS);
            if (!card) return;
            const nuevas = this._columnasTrasTecla(_idDeCard(card), e.key);
            if (!nuevas) return;
            e.preventDefault();
            reubicar(nuevas, card);
            this._guardarColumnasActuales(nuevas);
            columnasEnCurso = null;
            /** @type {HTMLElement} */ (header ?? card).focus();
        });
    }

    // ── Inicio ───────────────────────────────────────────────
    init() {
        this.aplicarVisibilidad();
        this.aplicar();
        setTimeout(() => { this._listo = true; this._quitarEntrada(); }, 1500);
        consultaEscritorio.addEventListener('change', () => { this.aplicar(); });
        consultaAncho.addEventListener('change', () => { this.aplicar(); });
        EventosApp.on('config:tarjetas', () => {
            this.aplicarVisibilidad();
            this.aplicar();
            this.renderLista();
        });
    }

    bindEventos() {
        this.iniciarArrastre();
        this.iniciarDragOrdenCards();
        CARDS.forEach(cual => {
            $('btn-toggle-card-' + cual)?.addEventListener('click', () => {
                if (this._recienArrastrado) return;
                this.alternarVisibilidad(cual);
            });
        });
    }
}

