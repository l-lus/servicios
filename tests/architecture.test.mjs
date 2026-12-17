import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function walkJs(dir) {
    let results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results = results.concat(walkJs(fullPath));
        } else if (entry.name.endsWith('.js')) {
            results.push(fullPath.split(path.sep).join('/'));
        }
    }
    return results.sort();
}

const srcFiles = walkJs('src');

function buildDependencyGraph() {
    const graph = {};
    const rawImports = {};
    for (const file of srcFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const resolvedList = [];
        const rawList = [];
        const regex = /import\s+[\s\S]*?from\s+['"]([^'"]+)['"]/g;
        let match;
        while ((match = regex.exec(content)) !== null) {
            const spec = match[1];
            rawList.push(spec);
            const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
            resolvedList.push(resolved);
        }
        graph[file] = resolvedList;
        rawImports[file] = rawList;
    }
    return { graph, rawImports };
}

test('Arquitectura: Todos los imports relativos tienen extensión .js explícita y apuntan a archivos y exports existentes', () => {
    const { graph, rawImports } = buildDependencyGraph();
    for (const file of srcFiles) {
        for (const spec of rawImports[file]) {
            assert.ok(spec.startsWith('.'), `${file}: el import "${spec}" debe ser relativo`);
            assert.ok(spec.endsWith('.js'), `${file}: el import "${spec}" debe incluir extensión .js para funcionar en el navegador`);
        }
        for (const target of graph[file]) {
            assert.ok(fs.existsSync(target), `${file}: el archivo importado "${target}" no existe`);
        }
        const content = fs.readFileSync(file, 'utf8');
        for (const m of content.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/g)) {
            const names = m[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
            const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[2]));
            const tSrc = fs.readFileSync(target, 'utf8');
            const exports = new Set([
                ...[...tSrc.matchAll(/export\s+(?:const|let|var|function|class|async\s+function)\s+([A-Za-z0-9_$]+)/g)].map(x => x[1]),
                ...[...tSrc.matchAll(/export\s+\{([^}]+)\}/g)].flatMap(x => x[1].split(',').map(s => s.trim().split(/\s+as\s+/).pop().trim())),
            ]);
            for (const n of names) {
                assert.ok(exports.has(n), `${file}: "${n}" no está exportado por ${target}`);
            }
        }
    }
});

test('Arquitectura: Cero violaciones de capas (data <= core <= services <= ui <= main.js)', () => {
    const { graph } = buildDependencyGraph();
    const layerRank = {
        data: 0,
        core: 1,
        services: 2,
        ui: 3,
        'main.js': 4
    };
    const getLayer = (f) => f.split('/')[1];

    const violations = [];
    for (const [file, imports] of Object.entries(graph)) {
        const fromLayer = getLayer(file);
        for (const target of imports) {
            const toLayer = getLayer(target);
            if (layerRank[toLayer] > layerRank[fromLayer]) {
                violations.push(`${file} (${fromLayer}) -> ${target} (${toLayer})`);
            }
        }
    }
    assert.deepEqual(violations, [], `Se encontraron violaciones de capa:\n${violations.join('\n')}`);
});

test('Arquitectura: Grafo de módulos acíclico (cero dependencias circulares)', () => {
    const { graph } = buildDependencyGraph();
    const visited = new Set();
    const stack = [];
    const onStack = new Set();
    const cycles = [];

    function dfs(node) {
        visited.add(node);
        stack.push(node);
        onStack.add(node);
        for (const next of (graph[node] || [])) {
            if (!visited.has(next)) {
                dfs(next);
            } else if (onStack.has(next)) {
                const idx = stack.indexOf(next);
                cycles.push(stack.slice(idx).concat(next).join(' -> '));
            }
        }
        stack.pop();
        onStack.delete(node);
    }

    for (const file of srcFiles) {
        if (!visited.has(file)) dfs(file);
    }

    assert.deepEqual(cycles, [], `Se encontraron ciclos de dependencias:\n${cycles.join('\n')}`);
});

test('Service Worker (sw.js): Todos los módulos de src/ están en urlsToCache y todas las rutas existen', () => {
    const swContent = fs.readFileSync('sw.js', 'utf8');
    const match = swContent.match(/const\s+urlsToCache\s*=\s*\[([\s\S]*?)\];/);
    assert.ok(match, 'No se encontró urlsToCache en sw.js');

    const cachedPaths = [];
    const strRegex = /['"]([^'"]+)['"]/g;
    let m;
    while ((m = strRegex.exec(match[1])) !== null) {
        cachedPaths.push(m[1]);
    }

    for (const cached of cachedPaths) {
        if (cached === './') continue;
        const diskPath = cached.replace(/^\.\//, '');
        assert.ok(fs.existsSync(diskPath), `Ruta en sw.js urlsToCache no existe en disco: ${cached}`);
    }

    const cachedNormalized = new Set(cachedPaths.map(p => p.replace(/^\.\//, '')));
    const missingFromSw = srcFiles.filter(f => !cachedNormalized.has(f));
    assert.deepEqual(missingFromSw, [], `Módulos de src/ faltantes en sw.js urlsToCache:\n${missingFromSw.join('\n')}`);
});

test('Versión: APP_VERSION de constantes.js coincide con el prefijo de CACHE_NAME en sw.js', () => {
    const constantes = fs.readFileSync('src/core/constantes.js', 'utf8');
    const version = constantes.match(/APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    assert.ok(version, 'No se encontró APP_VERSION en src/core/constantes.js');
    const sw = fs.readFileSync('sw.js', 'utf8');
    const cache = sw.match(/CACHE_NAME\s*=\s*`\$\{CACHE_PREFIX\}([^`]+)`/)?.[1];
    assert.ok(cache, 'No se encontró CACHE_NAME en sw.js');
    assert.ok(cache.startsWith(`${version}.`), `CACHE_NAME "${cache}" debe empezar con "${version}."`);
});

test('Íconos: todo "#icon-..." usado en src/ e index.html existe en el sprite', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    const definidos = new Set([...html.matchAll(/<symbol id="(icon-[\w-]+)"/g)].map(m => m[1]));
    const faltantes = [];
    for (const archivo of [...srcFiles, 'index.html']) {
        const contenido = fs.readFileSync(archivo, 'utf8');
        for (const m of contenido.matchAll(/#(icon-[\w-]+)/g)) {
            if (!definidos.has(m[1])) faltantes.push(`${archivo}: #${m[1]}`);
        }
    }
    // un ícono inexistente se renderiza vacío (el botón queda sin dibujo)
    assert.deepEqual([...new Set(faltantes)], [], 'Íconos usados que no están definidos en el sprite');
});

test('CSP: index.html no usa estilos en línea (style-src \'self\' los bloquea)', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    assert.match(html, /style-src 'self'/, 'la política esperada es style-src \'self\'');
    const sinComentarios = html.replace(/<!--[\s\S]*?-->/g, '');
    assert.equal(/<style[\s>]/i.test(sinComentarios), false, 'hay un bloque <style> en index.html');
    const atributos = [...sinComentarios.matchAll(/\sstyle\s*=\s*"([^"]*)"/g)].map(m => m[1]);
    assert.deepEqual(atributos, [], 'hay atributos style="..." en index.html');
});

test('Capas: src/services no accede al DOM (document / $() / matchMedia / getComputedStyle / requestAnimationFrame)', () => {
    // Cualquier uso de document (también visibilityState, cookie, title…), las consultas de medios y esperar a un pintado son de la UI
    const reDom = /\bdocument\b|\bmatchMedia\b|getComputedStyle|requestAnimationFrame|(?<![\w.])\$\(/g;
    const violaciones = [];
    for (const file of srcFiles.filter(f => f.startsWith('src/services/'))) {
        const codigo = fs.readFileSync(file, 'utf8')
            .split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
        const usos = (codigo.match(reDom) || []).length;
        if (usos > 0) violaciones.push(`${file}: ${usos} usos`);
    }
    assert.deepEqual(violaciones, [], `Los servicios deben hablar con la UI vía notify/EventosApp/Formularios:\n${violaciones.join('\n')}`);
});

// tsc no lo detecta: en archivos JS con strict:false las propiedades de un objeto literal no se validan
function clavesDeObjetoExportado(content, inicio) {
    let i = inicio, depth = 1, nivel1 = '';
    while (depth && i < content.length) {
        const c = content[i];
        if ('{(['.includes(c)) { depth++; if (depth === 2) nivel1 += ' '; }
        else if ('})]'.includes(c)) depth--;
        else if (depth === 1) nivel1 += c;
        i++;
    }
    return new Set([...nivel1.matchAll(/(?:^|[,\n])\s*(?:async\s+)?(['"]?)([\w$]+)\1\s*(?=[:,\n]|\s*$)/g)].map(m => m[2]));
}

test('Módulos: cada Modulo.miembro y cada const { ... } = Modulo existen en el objeto exportado', () => {
    const archivos = [...srcFiles, ...fs.readdirSync('tests').map(f => `tests/${f}`)];
    const contenidos = Object.fromEntries(archivos.map(f => [f, fs.readFileSync(f, 'utf8')]));
    const exportados = {};
    for (const file of srcFiles) {
        for (const m of contenidos[file].matchAll(/export const (\w+) = (?:Object\.freeze\()?\{/g)) {
            exportados[m[1]] = { file, claves: clavesDeObjetoExportado(contenidos[file], m.index + m[0].length) };
        }
    }
    const problemas = [];
    for (const [file, content] of Object.entries(contenidos)) {
        for (const [nombre, { file: def, claves }] of Object.entries(exportados)) {
            if (file === def || !new RegExp(`import \\{[^}]*\\b${nombre}\\b[^}]*\\} from`).test(content)) continue;
            const aliases = [nombre, ...[...content.matchAll(new RegExp(`\\b${nombre} as (\\w+)`, 'g'))].map(m => m[1])];
            for (const alias of aliases) {
                for (const m of content.matchAll(new RegExp(`(?<![\\w$])${alias}\\.([\\w$]+)`, 'g'))) {
                    if (!claves.has(m[1])) problemas.push(`${file}: ${alias}.${m[1]}`);
                }
                for (const m of content.matchAll(new RegExp(`const \\{([^}]*)\\} = ${alias};`, 'g'))) {
                    for (const parte of m[1].split(',')) {
                        const clave = parte.trim().split(':')[0].trim();
                        if (clave && !claves.has(clave)) problemas.push(`${file}: { ${clave} } = ${alias}`);
                    }
                }
            }
        }
    }
    assert.deepEqual(problemas, [], `Miembros inexistentes:\n${problemas.join('\n')}`);
});

test('Service Worker (sw.js): todo recurso local que pide la app (index.html, url() de los CSS, íconos y fuentes) está precacheado', () => {
    const sw = fs.readFileSync('sw.js', 'utf8');
    const precache = new Set([...sw.split('];')[0].matchAll(/'\.\/([^']+)'/g)].map(m => m[1]));
    const pedidos = new Map();   // ruta → quién la pide
    const anotar = (ruta, origen) => { if (!pedidos.has(ruta)) pedidos.set(ruta, origen); };

    const html = fs.readFileSync('index.html', 'utf8');
    for (const m of html.matchAll(/(?:href|src)="\.\/([^"#?]+)"/g)) anotar(m[1], 'index.html');
    for (const css of fs.readdirSync('assets/styles').filter(f => f.endsWith('.css'))) {
        const ruta = `assets/styles/${css}`;
        for (const m of fs.readFileSync(ruta, 'utf8').matchAll(/url\(\s*['"]?([^'")]+)/g)) {
            if (/^(data:|#|https?:)/.test(m[1])) continue;
            anotar(path.posix.normalize(path.posix.join('assets/styles', m[1])), ruta);
        }
    }
    for (const archivo of [...srcFiles, 'sw.js']) {
        for (const m of fs.readFileSync(archivo, 'utf8').matchAll(/['"`]\.\/(assets\/[^'"`?#]+)/g)) anotar(m[1], archivo);
    }

    const faltan = [...pedidos].filter(([ruta]) => !precache.has(ruta)).map(([ruta, origen]) => `${ruta} (lo pide ${origen})`);
    assert.deepEqual(faltan, [], 'Agregalos a urlsToCache en sw.js para que funcionen sin conexión');
    assert.ok(pedidos.size >= 4, 'el test encontró los recursos (si no, revisar las expresiones)');
});

test('Capas: nadie usa window.app (el acoplamiento va por EventosApp / registrarAccionVolver)', () => {
    const violaciones = srcFiles.filter(f => /window\.app\b/.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(violaciones, []);
});

test('Capas: src/core no toca el DOM de la app (document.getElementById / querySelector)', () => {
    const re = /document\.(getElementById|querySelector|querySelectorAll)\b/;
    const permitidos = new Set(['src/core/dom.js', 'src/core/movimiento.js']);
    const violaciones = srcFiles.filter(f => f.startsWith('src/core/') && !permitidos.has(f) && re.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(violaciones, []);
});

test('HTML seguro: innerHTML, outerHTML= e insertAdjacentHTML solo dentro de core/html.js (montar)', () => {
    const SINK = /\.(innerHTML|outerHTML)\s*=(?!=)|insertAdjacentHTML\s*\(|\binnerHTML\s*:/;
    const violaciones = srcFiles
        .filter(f => f !== 'src/core/html.js')
        .flatMap(f => fs.readFileSync(f, 'utf8').split('\n')
            .map((l, i) => [l, i + 1])
            .filter(([l]) => SINK.test(l) && !l.trim().startsWith('//') && !l.trim().startsWith('*'))
            .map(([, n]) => `${f}:${n}`));
    assert.deepEqual(violaciones, [], 'Usá montar(el, html`...`) o replaceChildren() para limpiar');
});

test('CSP: sin comodines de red (cada origen externo se nombra) y sin encabezados que como <meta> no hacen nada', () => {
    const htmlIndex = fs.readFileSync('index.html', 'utf8');
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(htmlIndex)?.[1] ?? '';
    const directivas = csp.split(';').map(d => d.trim().split(/\s+/)).filter(d => d[0]);
    const comodines = directivas.filter(([, ...fuentes]) => fuentes.some(f => ['https:', 'http:', '*', "'unsafe-inline'", "'unsafe-eval'"].includes(f)));
    assert.deepEqual(comodines, [], 'una fuente como https: deja sacar datos hacia cualquier servidor (p. ej. con una imagen)');
    assert.deepEqual(directivas.find(d => d[0] === 'img-src'), ['img-src', "'self'", 'data:']);
    assert.deepEqual(directivas.find(d => d[0] === 'connect-src')?.slice(1).sort(),
        ["'self'", 'https://api.github.com', 'https://dolarapi.com', 'https://gist.githubusercontent.com']);
    assert.doesNotMatch(htmlIndex, /http-equiv="(X-Content-Type-Options|X-XSS-Protection|X-Frame-Options)"/i, 'los navegadores ignoran estos encabezados en un <meta>');
});

test('CSP: index.html exige Trusted Types con la única política de core/html.js', () => {
    const htmlIndex = fs.readFileSync('index.html', 'utf8');
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(htmlIndex)?.[1] ?? '';
    assert.match(csp, /require-trusted-types-for 'script'/);
    assert.match(csp, /trusted-types servicios;/);
    assert.match(fs.readFileSync('src/core/html.js', 'utf8'), /createPolicy\?\.\('servicios'/);
});

test('Arquitectura CSS: las 5 hojas de assets/styles/ se cargan en orden de cascada en index.html', () => {
    const esperado = ['tokens', 'base', 'vistas', 'menus-modales', 'utilidades-responsivo'].map(n => `assets/styles/${n}.css`);
    const enDisco = fs.readdirSync('assets/styles').filter(f => f.endsWith('.css')).map(f => `assets/styles/${f}`).sort();
    assert.deepEqual(enDisco, [...esperado].sort(), 'assets/styles/ debe tener exactamente las 5 capas');
    const html = fs.readFileSync('index.html', 'utf8');
    const links = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="\.\/([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(links, esperado, 'orden de cascada de las hojas CSS en index.html');
});

test('HTML seguro: ninguna plantilla usa crudo() con datos; solo constantes del código (lista blanca)', () => {
    // crudo() marca HTML como confiable sin escapar: solo para constantes fijas. Cada uso nuevo debe revisarse y agregarse acá.
    const permitidos = {
        'src/ui/vista-servicios.js': 1,       // ícono SVG de alerta de categoría (path fijo)
        'src/ui/tarjeta-fondos.js': 2,        // fondos SVG sanitizados de data/fondos.js
        'src/services/reporte-html.js': 1,    // hoja de estilos constante del reporte
    };
    const usos = Object.fromEntries(srcFiles
        .filter(f => f !== 'src/core/html.js')
        .map(f => [f, (fs.readFileSync(f, 'utf8').match(/(?<![\w$.])crudo\(/g) || []).length])
        .filter(([, n]) => n > 0));
    assert.deepEqual(usos, permitidos);
});

test('HTML seguro: no quedan escapes manuales (escaparHTML / escapeHtml) fuera de core/', () => {
    const violaciones = srcFiles
        .filter(f => !f.startsWith('src/core/'))
        .filter(f => /escaparHTML|escaparAtributoHTML|escapeHtml/.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(violaciones, [], 'Usá html`...`: escapa cada interpolación');
});

test('HTML seguro: no vuelve el saneador por lista negra (sanitizeString); el texto se limpia con limpiarTexto y se escapa al mostrarlo', () => {
    const violaciones = srcFiles.filter(f => /sanitizeString/.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(violaciones, [], 'Quitar símbolos de un texto no es seguridad y rompe datos válidos');
});

test('tema-inicial.js: sus listas (temas, énfasis y posiciones) coinciden con core/temas.js y core/posicion-header.js', async () => {
    const codigo = fs.readFileSync('src/core/tema-inicial.js', 'utf8');
    const listaTemas = JSON.parse(/var TEMAS_VALIDOS = (\[[^\]]*\]);/.exec(codigo)[1].replace(/'/g, '"'));
    const { TEMAS } = await import('../src/core/temas.js');
    const listaPos = JSON.parse(/var POSICIONES_HEADER_VALIDAS = (\[[^\]]*\]);/.exec(codigo)[1].replace(/'/g, '"'));
    const { POSICIONES_HEADER } = await import('../src/core/posicion-header.js');
    assert.deepEqual(listaPos, POSICIONES_HEADER.map(p => p.id));
    assert.deepEqual(listaTemas, TEMAS.map(t => t.id));
    const listaEnfasis = JSON.parse(/var ENFASIS_VALIDOS = (\[[^\]]*\]);/.exec(codigo)[1].replace(/'/g, '"'));
    const { ENFASIS } = await import('../src/core/temas.js');
    assert.deepEqual(listaEnfasis, ENFASIS.map(e => e.id));
});

test('tema-inicial.js: el estilo del calendario por defecto (sin atributos guardados) es el de EstiloCalendario, y lee la clave que EstiloCalendario escribe', async () => {
    const codigo = fs.readFileSync('src/core/tema-inicial.js', 'utf8');
    const { ATRIBUTOS_POR_DEFECTO } = await import('../src/core/estilo-calendario.js');
    const { STORAGE_KEYS } = await import('../src/core/constantes.js');
    const porDefecto = JSON.parse(/if \(!validos\) partes = (\[[^\]]*\]);/.exec(codigo)[1].replace(/'/g, '"'));
    assert.deepEqual(porDefecto, [ATRIBUTOS_POR_DEFECTO.estilo, ATRIBUTOS_POR_DEFECTO.familia, ATRIBUTOS_POR_DEFECTO.variante]);
    assert.ok(codigo.includes(`localStorage.getItem('${STORAGE_KEYS.CALENDARIO_ATRIBUTOS}')`));
});

test('Énfasis: la muestra de cada uno coincide con su --c-enfasis de tokens.css, y el bloque claro define lo mismo que el oscuro', async () => {
    const css = fs.readFileSync('assets/styles/tokens.css', 'utf8');
    const bloque = (selector) => {
        const i = css.indexOf(selector);
        assert.notEqual(i, -1, `tokens.css: no está el bloque ${selector}`);
        return css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
    };
    const valor = (cuerpo, variable) => new RegExp(`${variable}:\\s*([^;]+);`).exec(cuerpo)?.[1].trim();
    const { ENFASIS } = await import('../src/core/temas.js');
    const variables = (cuerpo) => [...cuerpo.matchAll(/(--[\w-]+):/g)].map(m => m[1]).sort();
    for (const { id, acento } of ENFASIS.filter(e => e.id !== 'predeterminado')) {
        const oscuro = bloque(`html[data-enfasis="${id}"] body,`);
        const claro = bloque(`html[data-enfasis="${id}"]:not(.dark-mode):not([data-theme="medianoche"]) body,`);
        assert.equal(acento, valor(oscuro, '--c-enfasis'), `acento de ${id}`);
        assert.deepEqual(variables(claro), variables(oscuro), `${id}: el bloque claro define las mismas variables que el oscuro`);
    }
    // el predeterminado sigue al acento del tema
    assert.equal(valor(bloque('\nbody {'), '--c-enfasis'), 'var(--c-active)');
});

test('Temas: cada tema tiene su bloque de variables en tokens.css', async () => {
    const css = fs.readFileSync('assets/styles/tokens.css', 'utf8');
    const { TEMAS } = await import('../src/core/temas.js');
    for (const { id } of TEMAS.filter(t => t.id !== 'light' && t.id !== 'dark')) {
        assert.match(css, new RegExp(`html\\[data-theme="${id}"\\] body`), `falta el tema ${id} en tokens.css`);
    }
});

test('Temas: el acento de la muestra coincide con --c-active del tema en tokens.css', async () => {
    const css = fs.readFileSync('assets/styles/tokens.css', 'utf8');
    const { TEMAS } = await import('../src/core/temas.js');
    const azul = /--c-blue:\s*([^;]+);/.exec(css)[1].trim();
    for (const { id, acento } of TEMAS) {
        const bloque = id === 'light' || id === 'dark' ? '' : (new RegExp(`html\\[data-theme="${id}"\\] body,[^{]*\\{([^}]*)\\}`).exec(css)?.[1] ?? '');
        const propio = /--c-active:\s*([^;]+);/.exec(bloque)?.[1].trim();
        assert.equal(acento, propio ?? azul, `acento de ${id}`);
    }
});

test('Popup del calendario: el CSS estiliza la clase que crea el JS y sus estados show/closing de ui/popups.js', () => {
    const css = fs.readFileSync('assets/styles/vistas.css', 'utf8');
    const clase = /className: '([\w-]+)'/.exec(fs.readFileSync('src/ui/calendario-vista.js', 'utf8'))[1];
    assert.match(css, new RegExp(`\\.${clase} \\{[^}]*position: fixed`), 'la clase del popup debe ser position: fixed');
    assert.match(css, new RegExp(`\\.${clase}\\.show \\{`));
    assert.match(css, new RegExp(`\\.${clase}\\.closing \\{`));
});

test('SVG de fondos: el sanitizador quita los atributos style (la CSP los bloquea) y los catálogos no los usan', async () => {
    assert.match(fs.readFileSync('src/ui/tarjeta-fondos.js', 'utf8'), /querySelectorAll\('\[style\]'\)\.forEach\(el => el\.removeAttribute\('style'\)\)/);
    const { FONDOS_SVG } = await import('../src/data/fondos.js');
    for (const f of FONDOS_SVG) assert.doesNotMatch(f.svg('#123456'), /\sstyle\s*=|<script|\bon\w+\s*=|href\s*=/i, `el fondo ${f.id} usa algo que el sanitizador quita`);
});

test('Errores: los servicios no lanzan por errores esperados, devuelven resultados (solo la validación de datos externos lanza, con mensaje legible)', () => {
    const conThrow = srcFiles
        .filter(a => a.startsWith('src/services/') && a !== 'src/services/importar-exportar.js')
        .filter(a => /\bthrow\b/.test(fs.readFileSync(a, 'utf8')));
    assert.deepEqual(conThrow, []);
    // importar-exportar: un único punto de lanzamiento (`fallar`, en normalizarDatos); quien importa captura y muestra el mensaje
    const lanzamientos = fs.readFileSync('src/services/importar-exportar.js', 'utf8').match(/\bthrow\b/g) ?? [];
    assert.equal(lanzamientos.length, 1);
});

test('DOM: la UI busca elementos con el helper $ de core/dom.js (sin document.getElementById ni $ redefinidos)', () => {
    const violaciones = srcFiles
        .filter(f => f.startsWith('src/ui/'))
        .filter(f => /document\.getElementById\(|^\s*const \$ = /m.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(violaciones, []);
});

test('Cifrado: el Gist solo se sube sellado con la frase y la frase no está en el respaldo ni en los logs', () => {
    const gist = fs.readFileSync('src/ui/gist-service.js', 'utf8');
    assert.match(gist, /RespaldoCifrado\.sellar\(/);
    assert.match(gist, /texto: sellado\.texto/, 'a escribir() solo le llega el texto sellado');
    assert.doesNotMatch(gist, /texto: (payload|respaldo)\b/, 'el Gist no debe subir el respaldo en claro');
    assert.match(gist, /exigirCifrado: this\.getPerfil\(\)\.gistCifrado === true/, 'un Gist que ya se vio cifrado no se acepta en claro');
    assert.match(fs.readFileSync('src/services/cliente-gist.js', 'utf8'), /RespaldoCifrado\.abrir\([^;]*\{ exigirCifrado \}/, 'el cliente pasa exigirCifrado al abrir');
    const sinComentarios = (f) => fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
    const filtran = srcFiles.filter(f => /console\.(log|warn|error|info)\([^)]*(FraseCifrado\.actual|FRASE_CIFRADO)/.test(sinComentarios(f)));
    assert.deepEqual(filtran, [], 'la frase no se escribe en logs');
    const respaldo = sinComentarios('src/services/importar-exportar.js');
    assert.doesNotMatch(respaldo, /FRASE_CIFRADO|GIST_TOKEN/);
});

test('Tokens: toda variable CSS usada está definida (en tokens.css o en la propia regla)', () => {
    const css = fs.readdirSync('assets/styles').filter(f => f.endsWith('.css')).map(f => fs.readFileSync(`assets/styles/${f}`, 'utf8')).join('\n');
    const definidas = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
    const usadas = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]));
    // Las asigna JS con style.setProperty (la CSP no admite style en línea)
    const dinamicas = new Set(['--barra-w', '--ctx-x', '--ctx-y', '--cal-n', '--cal-paso', '--i', '--recarga-progreso', '--vp-panel-h', '--columnas', '--giro-plus', '--flash-color', '--muestra-fondo', '--muestra-acento', '--header-alto']);
    const sinDefinir = [...usadas].filter(v => !definidas.has(v) && !dinamicas.has(v)).sort();
    assert.deepEqual(sinDefinir, [], 'Variables usadas sin definir');
});

test('Tokens: la fuente Inter está declarada, existe en disco y se precachea', () => {
    const tokens = fs.readFileSync('assets/styles/tokens.css', 'utf8');
    assert.match(tokens, /@font-face[^}]*font-family: 'Inter'/);
    assert.ok(fs.existsSync('assets/fonts/inter-latin.woff2'));
    assert.match(fs.readFileSync('sw.js', 'utf8'), /assets\/fonts\/inter-latin\.woff2/);
});

// ─── Tokens de diseño: lo que ya existe como token no se vuelve a escribir a mano ───
const CSS_DIR = 'assets/styles';
const cssSinTokens = () => fs.readdirSync(CSS_DIR)
    .filter(f => f.endsWith('.css') && f !== 'tokens.css')
    .map(f => ({ f, lineas: fs.readFileSync(`${CSS_DIR}/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, '')).split('\n') }));

function violacionesCss(regex, { permitir = () => false } = {}) {
    return cssSinTokens().flatMap(({ f, lineas }) => lineas
        .map((l, i) => [i + 1, l])
        .filter(([, l]) => regex.test(l) && !permitir(l))
        .map(([n, l]) => `${f}:${n}: ${l.trim()}`));
}

test('Tokens: z-index solo con var(--z-*) (la escala vive en tokens.css)', () => {
    assert.deepEqual(violacionesCss(/z-index:\s*-?\d/), []);
});

test('Tokens: sin colores ni sombras con valores fijos fuera de tokens.css (salvo las muestras de tema)', () => {
    const v = violacionesCss(/#[0-9a-fA-F]{3,8}\b|\brgba?\(/, { permitir: l => /^\s*--muestra-/.test(l) });
    assert.deepEqual(v, [], 'usar un token (--c-*, --text-*, --shadow-*, --overlay-*) o agregarlo a tokens.css');
});

test('Tokens: sin font-size, font-weight ni border-radius numéricos (salvo 50% y 0)', () => {
    const v = violacionesCss(/(font-size|font-weight):\s*[\d.]|border-radius:\s*(?!0\b|50%)[\d.]/);
    assert.deepEqual(v, []);
});

test('Tokens: sin fallbacks en var() de tokens definidos (un fallback distinto del token engaña)', () => {
    const tokens = fs.readFileSync(`${CSS_DIR}/tokens.css`, 'utf8');
    const definidos = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
    const v = violacionesCss(/var\(--[\w-]+\s*,/, { permitir: l => [...l.matchAll(/var\((--[\w-]+)\s*,/g)].every(m => !definidos.has(m[1])) });
    assert.deepEqual(v, []);
});

test('Tokens: todo token definido en tokens.css se usa (en CSS, JS o HTML) o es parte de una escala reservada', () => {
    const tokens = fs.readFileSync(`${CSS_DIR}/tokens.css`, 'utf8');
    const definidos = [...new Set([...tokens.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map(m => m[1]))];
    const todo = fs.readdirSync(CSS_DIR).filter(f => f.endsWith('.css')).map(f => fs.readFileSync(`${CSS_DIR}/${f}`, 'utf8')).join('\n')
        + srcFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n') + fs.readFileSync('index.html', 'utf8');
    // Escalas completas que se dejan definidas aunque hoy no se usen todos los escalones
    const reservados = new Set(['--fw-normal', '--radius-xl', '--icon-sm', '--icon-lg']);
    const sinUso = definidos.filter(t => !reservados.has(t) && !new RegExp(`${t}(?![\\w-])`).test(todo.replace(new RegExp(`^\\s*${t}\\s*:.*$`, 'gm'), '')));
    assert.deepEqual(sinUso, [], 'borrar el token o usarlo');
});

test('Tokens: espaciado (gap/padding/margin) con la escala --space-*; solo quedan hairlines de 1px, negativos y huecos de layout >= 2rem', () => {
    const v = violacionesCss(/(?:^|[{;])\s*(gap|row-gap|column-gap|padding|margin)[\w-]*:[^;]*(?<![\w.-])(?!1px\b)(0?\.\d+|[0-1](\.\d+)?)(rem|px)\b/,
        { permitir: l => /0\.875rem/.test(l) && /padding:/.test(l) });
    assert.deepEqual(v, [], 'usar var(--space-*) (xs, sm, md, lg…) o agregar el escalón a tokens.css');
});

test('Tokens: el tamaño de los íconos (svg / .icon*) sale de --icon-*; solo se admiten la caja del botón, el ícono grande del estado vacío y el punto de color de la ayuda', () => {
    const permitido = /^\.icon-btn \{|^\.btn-add|^\.empty-state svg|^\.ayuda-color|^\.stats-card-bg__layer svg/;
    const v = cssSinTokens().flatMap(({ f, lineas }) => {
        let sel = '';
        return lineas.flatMap((l, i) => {
            if (l.includes('{')) sel = l.trim();
            return /svg|icon|csd-arrow/.test(sel) && !permitido.test(sel) && /^\s*(width|height):\s*[\d.]+(px|rem|em)\s*;/.test(l)
                ? [`${f}:${i + 1}: ${sel} ${l.trim()}`] : [];
        });
    });
    assert.deepEqual(v, [], 'usar var(--icon-sm|base|mid|btn|md|lg)');
});

test('Tokens: el ancho máximo de los modales sale de --modal-w-*', () => {
    const v = cssSinTokens().flatMap(({ f, lineas }) => {
        let sel = '';
        return lineas.flatMap((l, i) => {
            if (l.includes('{')) sel = l.trim();
            return /modal-content|\.modal-lg/.test(sel) && /^\s*max-width:\s*[\d.]+(px|rem)/.test(l) ? [`${f}:${i + 1}: ${sel} ${l.trim()}`] : [];
        });
    });
    assert.deepEqual(v, [], 'usar var(--modal-w-sm|md|lg|xl)');
});

test('Ids: todo id que el código busca existe en index.html o lo crea el propio código', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    const fuentes = srcFiles.map(f => [f, fs.readFileSync(f, 'utf8')]);
    const codigo = fuentes.map(([, t]) => t).join('\n');

    const conocidos = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
    // Los que crea el código: id="..." en plantillas html`...`, el.id = '...' y { id: '...' } en createElement
    for (const m of codigo.matchAll(/\bid="([\w-]+)"|\.id\s*=\s*'([\w-]+)'|\bid:\s*'([\w-]+)'/g)) conocidos.add(m[1] ?? m[2] ?? m[3]);

    const buscados = [];
    for (const [archivo, texto] of fuentes) {
        const anotar = (id) => buscados.push({ id, archivo });
        for (const m of texto.matchAll(/(?:\$|getElementById)\('([\w-]+)'\)/g)) anotar(m[1]);
        for (const m of texto.matchAll(/querySelector(?:All)?\('([^']+)'\)/g)) for (const s of m[1].matchAll(/#([a-zA-Z][\w-]*)/g)) anotar(s[1]);
        for (const m of texto.matchAll(/(?<!classList\.\w+\()'(modal-[a-z][a-z-]*)'/g)) anotar(m[1]);   // 'modal-open' y similares son clases, no ids
    }
    assert.ok(buscados.length > 100, `Se detectaron pocos ids (${buscados.length}): ¿cambió la forma de buscarlos?`);
    const faltantes = [...new Set(buscados.filter(b => !conocidos.has(b.id)).map(b => `${b.archivo}: ${b.id}`))];
    assert.deepEqual(faltantes, [], `Ids que no existen:\n${faltantes.join('\n')}`);
});

test('Helpers: la vibración solo pasa por vibrar() (ui/gestos.js) y las consultas de puntero fino e instalación solo por core/dom.js', () => {
    const reglas = [
        { re: /navigator\.vibrate\(/, permitidos: ['src/ui/gestos.js'], que: 'navigator.vibrate (usar vibrar de ui/gestos.js)' },
        { re: /matchMedia\(\s*['"]\(hover: hover\)|display-mode: standalone/, permitidos: ['src/core/dom.js'], que: 'consulta de puntero o de PWA (usar esPunteroFino / esPWAInstalada de core/dom.js)' },
        { re: /\.id\s*!==?\s*(?:this\.app\.)?SERVICIO_(?:INGRESOS|INVERSIONES)_ID/, permitidos: ['src/services/estado-facturas.js', 'src/ui/estadisticas-service.js', 'src/services/resumen-mes.js', 'src/services/reporte-datos.js'], que: 'excluir un servicio especial a mano (usar serviciosReales / esServicioEspecial / sinInversiones de estado-facturas.js)' }
    ];
    const errores = reglas.flatMap(({ re, permitidos, que }) => srcFiles
        .filter(f => !permitidos.includes(f) && re.test(fs.readFileSync(f, 'utf8')))
        .map(f => `${f}: ${que}`));
    assert.deepEqual(errores, []);
});

test('UI: mostrar u ocultar se hace con .hidden, no con style.display (salvo los helpers genéricos de animación y la pantalla de carga)', () => {
    const permitidos = new Set(['src/ui/animaciones.js', 'src/core/tema-inicial.js']);
    const usos = srcFiles.filter(f => !permitidos.has(f)).flatMap(f => fs.readFileSync(f, 'utf8').split('\n')
        .map((l, i) => (/\.style\.display\s*=(?!=)/.test(l) ? `${f}:${i + 1}` : null)).filter(Boolean));
    assert.deepEqual(usos, []);
});

test('Imports: todo nombre importado se usa en el módulo (tsc no aplica noUnusedLocals a los imports de los .js)', () => {
    const errores = [];
    for (const file of srcFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const cuerpo = content.replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?/gm, '');
        for (const m of content.matchAll(/^import\s*\{([^}]*)\}\s*from/gm)) {
            for (const parte of m[1].split(',')) {
                const nombre = parte.trim().split(/\s+as\s+/).pop()?.trim();
                if (!nombre) continue;
                // cuenta el nombre suelto o tras un spread (...X), no como propiedad de otro objeto (a.X)
                const uso = new RegExp(`(?<![\\w$])(?<![^.]\\.)${nombre.replace(/\$/g, '\\$')}(?![\\w$])`);
                if (!uso.test(cuerpo)) errores.push(`${file}: ${nombre}`);
            }
        }
    }
    assert.deepEqual(errores, [], `Imports sin usar:\n${errores.join('\n')}`);
});

test('Cortes de ancho: los de CORTES_LAYOUT que no son solo del JS aparecen tal cual en algún @media de las hojas', async () => {
    const { CORTES_LAYOUT } = await import('../src/core/constantes.js');
    const css = fs.readdirSync('assets/styles').filter(f => f.endsWith('.css'))
        .map(f => fs.readFileSync(`assets/styles/${f}`, 'utf8')).join('\n');
    const consultas = new Set([...css.matchAll(/@media[^{]*?(\([^)]*\))/g)].map(m => m[1].replace(/\s+/g, ' ')));
    // ANCHO (3 columnas) es solo del JS: orden-tarjetas.js arma las columnas, el CSS no cambia en ese corte
    const faltan = Object.entries(CORTES_LAYOUT).filter(([k, v]) => k !== 'ANCHO' && !consultas.has(v)).map(([k, v]) => `${k} ${v}`);
    assert.deepEqual(faltan, [], 'Un corte del JS no coincide con el de las hojas: cambialo en los dos lados');
});

// Directiva de CLAUDE.md (portada de horarios): las animaciones nuevas usan solo `transform` y `opacity` (van al compositor y no repintan).
// Lo anterior a la regla queda anotado acá abajo: el test falla si aparece algo nuevo, y también si una excepción deja de hacer falta
// (así la lista solo se achica). La excepción de la regla, el alto de los contenedores, se anima desde JS (Animaciones._animarAlturaCambio)
// o con grid-template-rows en los desplegables (.collapsible, --transition-collapse).
const KEYFRAMES_HEREDADOS = ['calendario-hoy-flash', 'calendario-hoy-pulso', 'campo-flash-anim', 'campo-flash-color-anim', 'toastBarraIndeterminada'];
const TRANSICIONES_HEREDADAS = [
    'base.css .card-header-collapsible+.collapsible-content: padding',
    'base.css .header h1: margin-left',
    'base.css .header: width, top, padding, box-shadow',
    'base.css body: padding-bottom',
    'menus-modales.css .menu-ajustes: right',
    'menus-modales.css .vista-previa-circulo: box-shadow',
    'vistas.css #calendario-nav-botones button: filter',
    'vistas.css .anual-barra: width',
    'vistas.css .calendario-dia: box-shadow, padding',
    'vistas.css .resumen-monto .resumen-valor, .resumen-monto .resumen-valor-usd: filter',
    'vistas.css .resumen-monto.resumen-blur .resumen-valor, .resumen-monto.resumen-blur .resumen-valor-usd: filter',
    'vistas.css .resumen-progreso-barra: width',
    'vistas.css .search-container: padding',
    'vistas.css .servicios-actions: margin',
    'vistas.css .toast-progreso::-webkit-progress-value: width',
];

/** Las variables CSS de todas las hojas (nombre → valor), para resolver lo que una transición toma de ellas. */
function _variablesCss(hojas) {
    const vars = new Map();
    for (const css of hojas) for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) if (!vars.has(m[1])) vars.set(m[1], m[2]);
    return vars;
}
/** El valor con las var(--…) reemplazadas por su contenido (varias pasadas: una variable puede usar otra). */
function _resolverVariables(valor, vars) {
    let r = valor;
    for (let i = 0; i < 5 && /var\(--/.test(r); i++) r = r.replace(/var\((--[\w-]+)(?:\s*,[^)]*)?\)/g, (_, n) => vars.get(n) ?? '');
    return r;
}
/** El selector de la regla donde está la declaración que empieza en `pos`. */
function _selectorEn(css, pos) {
    const abre = css.lastIndexOf('{', pos);
    const antes = Math.max(css.lastIndexOf('}', abre), css.lastIndexOf('{', abre - 1), css.lastIndexOf(';', abre));
    return css.slice(antes + 1, abre).replace(/\s+/g, ' ').trim();
}

test('Animaciones (CSS): los @keyframes nuevos animan solo transform y opacity, y no se agregan transiciones de propiedades que repintan o recalculan el diseño', () => {
    const DIR = 'assets/styles';
    // `scale`, `translate` y `rotate` son las formas sueltas de transform: también van al compositor
    const PERMITIDAS_KEYFRAMES = new Set(['transform', 'opacity', 'scale', 'translate', 'rotate', 'transform-origin', 'animation-timing-function']);
    // Repintan (posición, tamaño, filtros, sombras, contornos, fondo) o recalculan el diseño (márgenes, rellenos, bordes, tipografía).
    // grid-template-rows no está: es el alto de los desplegables, la excepción de la regla.
    const PROHIBIDAS = /(?<![\w-])(top|left|right|bottom|inset|width|height|filter|box-shadow|outline(?:-[a-z]+)?|background-position|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|border(?:-[a-z]+)?-width|font-size|letter-spacing)(?![\w-])/g;

    const hojas = fs.readdirSync(DIR).filter(f => f.endsWith('.css')).sort()
        .map(hoja => ({ hoja, css: fs.readFileSync(`${DIR}/${hoja}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }));
    const vars = _variablesCss(hojas.map(h => h.css));

    const conOtrasPropiedades = [];
    const transiciones = [];
    for (const { hoja, css } of hojas) {
        for (const k of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)) {
            const otras = [...new Set([...k[2].matchAll(/([a-z-]+)\s*:/g)].map(m => m[1]))].filter(p => !PERMITIDAS_KEYFRAMES.has(p));
            if (otras.length) conOtrasPropiedades.push(k[1]);
        }
        for (const t of css.matchAll(/(?<![\w-])transition(?:-property)?\s*:\s*([^;}]+)/g)) {
            const props = [...new Set([..._resolverVariables(t[1], vars).matchAll(PROHIBIDAS)].map(m => m[1]))];
            if (props.length) transiciones.push(`${hoja} ${_selectorEn(css, t.index ?? 0)}: ${props.join(', ')}`);
        }
    }

    assert.deepEqual([...new Set(conOtrasPropiedades)].sort(), KEYFRAMES_HEREDADOS,
        'Un @keyframes nuevo anima algo que no es transform/opacity (usá una capa temporal que se mueva o se escale), o uno heredado ya se corrigió: en ese caso quitalo de KEYFRAMES_HEREDADOS');
    assert.deepEqual(transiciones.sort(), [...TRANSICIONES_HEREDADAS].sort(),
        'Cambió la lista de transiciones que animan propiedades que repintan o recalculan el diseño: si agregaste una, usá transform/opacity; si corregiste una, quitala de TRANSICIONES_HEREDADAS');
});
