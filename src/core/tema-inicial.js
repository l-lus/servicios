// Anti-clickjacking: GitHub Pages no permite enviar el header
// frame-ancestors / X-Frame-Options, y como <meta> los navegadores los ignoran.
if (window.top !== window.self) {
    document.documentElement.style.display = 'none';
    try { /** @type {Window} */ (window.top).location = window.self.location.href; } catch (e) { /* sin acceso al almacenamiento o a window.top: se usan los valores por defecto */ }
}

// Listas válidas (copias de TEMAS y ENFASIS en core/temas.js y de POSICIONES_HEADER en core/posicion-header.js: este
// script clásico no puede importar módulos; tests/architecture.test.mjs verifica que coincidan). Un valor guardado
// que no esté en la lista se trata como el valor por defecto, igual que hacen esos módulos.
var TEMAS_VALIDOS = ['light', 'dark', 'medianoche', 'pink', 'green', 'blue', 'lilac', 'crema'];
var ENFASIS_VALIDOS = ['predeterminado', 'lima', 'naranja', 'neutro', 'violeta', 'azul', 'rosa', 'turquesa'];
var POSICIONES_HEADER_VALIDAS = ['top', 'bottom', 'left', 'right'];

(function () {
    var html = document.documentElement;
    // Suprimir transiciones ANTES del primer paint
    html.classList.add('no-transition');
    try {
        var tema = localStorage.getItem('gestion_servicios_theme') || '';
        if (TEMAS_VALIDOS.indexOf(tema) === -1) tema = 'dark';
        if (tema === 'dark') html.classList.add('dark-mode');
        else if (tema !== 'light') html.setAttribute('data-theme', tema);
    } catch (e) { /* sin acceso al almacenamiento: se usan los valores por defecto */ }
    // Restaurar transiciones después del primer frame pintado
    requestAnimationFrame(function () {
        requestAnimationFrame(function () {
            html.classList.remove('no-transition');
        });
    });
}());

// Énfasis de color (ver GestorTemas): el CSS solo mira <html data-enfasis>. Es del perfil activo ('enfasis_<perfil>'); sin valor guardado
// (o inválido, o 'predeterminado') no se pone nada.
(function () {
    try {
        var perfil = localStorage.getItem('gestion_servicios_perfil_activo') || 'default';
        var e = localStorage.getItem('enfasis_' + perfil);
        if (e !== null && e !== 'predeterminado' && ENFASIS_VALIDOS.indexOf(e) !== -1) document.documentElement.setAttribute('data-enfasis', e);
    } catch (err) { /* sin acceso al almacenamiento: se usan los valores por defecto */ }
}());

// Estilo de los días del calendario: EstiloCalendario deja guardados los tres atributos ya resueltos ("estilo familia variante"), así este
// script no repite sus catálogos ni sus conversiones. Sin nada guardado (o con algo que no tiene forma de ids), el de por defecto: Redondeado + Relleno
// (ATRIBUTOS_POR_DEFECTO; un test verifica que coincidan).
(function () {
    try {
        var partes = (localStorage.getItem('calendario-atributos') || '').split(' ');
        var validos = partes.length === 3 && partes.every(function (p) { return /^[a-z][a-z-]{0,29}$/.test(p); });
        if (!validos) partes = ['redondeado', 'aro', 'legacy'];
        document.documentElement.setAttribute('data-estilo-calendario', partes[0]);
        document.documentElement.setAttribute('data-familia-calendario', partes[1]);
        document.documentElement.setAttribute('data-variante-calendario', partes[2]);
    } catch (err) { /* sin acceso al almacenamiento: se usan los valores por defecto */ }
}());

// Posición del encabezado (ver PosicionHeader): el CSS solo mira <html data-header-pos>. PC y móvil guardan la suya (mismo corte que el CSS: 768px);
// en móvil solo valen arriba y abajo. Sin valor guardado (o inválido para ese modo) queda arriba.
(function () {
    try {
        var escritorio = window.matchMedia('(min-width: 768px)').matches;
        var p = localStorage.getItem(escritorio ? 'posicion-header' : 'posicion-header-movil') || 'top';
        if (POSICIONES_HEADER_VALIDAS.indexOf(p) === -1 || (!escritorio && (p === 'left' || p === 'right'))) p = 'top';
        document.documentElement.setAttribute('data-header-pos', p);
    } catch (err) { /* sin acceso al almacenamiento: se usan los valores por defecto */ }
}());

// Reducir animaciones: 'on' | 'off' | 'auto' (sin valor = auto, sigue al sistema).
// Misma regla que Motion en app.js; el CSS solo mira <html data-motion>.
(function () {
    try {
        var m = localStorage.getItem('gestion_servicios_reducir_animaciones');
        var reducir = m === 'on' || (m !== 'off' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        document.documentElement.setAttribute('data-motion', reducir ? 'reduce' : 'full');
    } catch (e) { /* sin acceso al almacenamiento: se usan los valores por defecto */ }
}());

// Pantalla de carga: oculta el HTML estático (CSS: html.cargando) hasta que main.js lo quita al terminar de iniciar la UI.
// Red de seguridad: si el módulo falla o tarda demasiado, se muestra la página igual.
(function () {
    var html = document.documentElement;
    html.classList.add('cargando');
    setTimeout(function () { html.classList.remove('cargando'); }, 8000);
}());
