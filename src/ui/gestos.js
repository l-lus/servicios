// ============================================================
// GESTOS TÁCTILES (Swipe con bloqueo direccional)
// ============================================================
export function registrarSwipe(el, callback, { minX = 50, maxY = 80, ignoreInputs = false } = {}) {
    if (!el || el.dataset.swipeInit) return;
    el.dataset.swipeInit = '1';
    let _x = null, _y = null;
    let _direccionBloqueada = null;

    el.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        if (ignoreInputs && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '')) return;
        _x = e.touches[0].clientX;
        _y = e.touches[0].clientY;
        _direccionBloqueada = null;
    }, { passive: true });

    el.addEventListener('touchmove', e => {
        if (_x === null || _y === null) return;

        const dx = Math.abs(e.touches[0].clientX - _x);
        const dy = Math.abs(e.touches[0].clientY - _y);

        if (!_direccionBloqueada && (dx > 5 || dy > 5)) {
            _direccionBloqueada = dx > dy ? 'x' : 'y';
        }

        if (_direccionBloqueada === 'x' && e.cancelable) {
            e.preventDefault();
        }
    }, { passive: false });

    el.addEventListener('touchend', e => {
        if (_x === null || _direccionBloqueada === 'y') {
            _x = null; _y = null;
            return;
        }

        const dx = e.changedTouches[0].clientX - _x;
        const dy = e.changedTouches[0].clientY - _y;
        _x = null; _y = null;

        if (Math.abs(dy) > maxY) return;
        if (Math.abs(dx) < minX) return;

        callback(dx < 0 ? 1 : -1);
    }, { passive: true });
}

/**
 * Vibración corta de confirmación (opcional: sin soporte, o antes de que la persona toque la página, no hace nada y no avisa).
 * @param {number | number[]} patron
 */
export function vibrar(patron) {
    if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;   // el navegador la bloquearía con un aviso en la consola
    try { navigator.vibrate(patron); } catch (_) { /* algunos navegadores la bloquean */ }
}

const MANTENER_MS = 500;
const MANTENER_TOLERANCIA_PX = 10;

/**
 * Mantener presionado (clic o dedo) un botón dispara `accion`; el clic que sigue al soltar se descarta, así el botón no hace además lo suyo.
 * Moverse más que la tolerancia cancela. Se registra una sola vez por botón (el clic normal puede cambiar después, ej. con `onclick`).
 * @param {HTMLElement | null} btn @param {() => void} accion
 */
export function alMantener(btn, accion) {
    if (!btn) return;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let timer = null;
    let x0 = 0, y0 = 0, disparado = false;
    const cancelar = () => { if (timer) clearTimeout(timer); timer = null; };
    btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        disparado = false;
        x0 = e.clientX; y0 = e.clientY;
        cancelar();
        timer = setTimeout(() => {
            timer = null;
            disparado = true;
            vibrar(15);
            accion();
        }, MANTENER_MS);
    }, { passive: true });
    btn.addEventListener('pointermove', (e) => {
        if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > MANTENER_TOLERANCIA_PX) cancelar();
    }, { passive: true });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => btn.addEventListener(t, cancelar, { passive: true }));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());   // el menú del mantener en el celular
    // En captura, antes que el clic normal: si ya se disparó la acción, ese clic no hace nada más
    btn.addEventListener('click', (e) => {
        if (!disparado) return;
        disparado = false;
        e.stopImmediatePropagation();
        e.preventDefault();
    }, true);
}
