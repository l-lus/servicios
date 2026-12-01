// Publica la versión actual (lo commiteado) en el repo de producción: copia los archivos sin los comentarios de JS, CSS y HTML, corre la prueba
// de humo (el e2e de Firefox) sobre esa copia y, si pasa, hace el commit allá. El push queda a mano. Portado de ../horarios.
// El código fuente no cambia: los comentarios quedan en este repo y solo se sacan de lo que baja cada usuario.
// Uso: npm run publicar [-- <carpeta del repo de producción>]   (por defecto ../servicios-production)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { jsSinComentarios, cssSinComentarios, htmlSinComentarios } from './sin-comentarios.mjs';

const destino = path.resolve(process.argv[2] ?? '../servicios-production');
const git = (args, cwd = '.') => execFileSync('git', args, { cwd, encoding: 'utf8' });

if (git(['status', '--porcelain']).trim()) {
    console.error('Hay cambios sin commitear: se publica solo lo commiteado. Commitealos (o descartalos) y volvé a correrlo.');
    process.exit(1);
}
if (!fs.existsSync(path.join(destino, '.git'))) {
    console.error(`${destino} no es un repo de git (¿el de producción?). Indicá la carpeta: npm run publicar -- <carpeta>`);
    process.exit(1);
}
// el commit de la publicación lleva solo lo que se copia: si allá quedó algo a medias, se corta antes de tocar nada
if (git(['status', '--porcelain'], destino).trim()) {
    console.error(`El repo de producción (${destino}) tiene cambios sin commitear: commitealos o descartalos y volvé a correrlo.`);
    process.exit(1);
}
// sin navegador la prueba de humo no se puede correr, y una prueba salteada no es una prueba pasada: no se publica
if (typeof WebSocket === 'undefined') {
    console.error('Hace falta Node 22 o superior (WebSocket global) para la prueba de humo, así que no se publica.');
    process.exit(1);
}
if (spawnSync('firefox', ['--version']).status !== 0) {
    console.error('No se encontró Firefox para la prueba de humo (scripts/e2e/navegador.mjs), así que no se publica.');
    process.exit(1);
}

// Todo lo versionado menos lo que es solo de este repo (tsconfig.json tampoco: sin los comentarios JSDoc no hay tipos que revisar,
// y el editor marcaría cientos de errores que no son de la app; el chequeo de tipos se hace acá, sobre el código con comentarios)
const NO_SE_PUBLICA = (f) => f.startsWith('.github/') || f === '.gitignore' || f === 'tsconfig.json';
const archivos = git(['ls-files']).split('\n').filter(f => f && !NO_SE_PUBLICA(f));

// Lo que corre en el navegador (los tests, scripts y docs se copian tal cual)
const esJsPublicado = (f) => f === 'sw.js' || (f.startsWith('src/') && f.endsWith('.js'));
const esCssPublicado = (f) => f.startsWith('assets/') && f.endsWith('.css');
const esHtmlPublicado = (f) => !f.includes('/') && f.endsWith('.html');

const gzip = (b) => zlib.gzipSync(b, { level: 9 }).length;
const totales = { antes: 0, despues: 0, antesGz: 0, despuesGz: 0 };

for (const archivo of archivos) {
    const original = fs.readFileSync(archivo);
    let salida = original;
    if (esJsPublicado(archivo)) salida = Buffer.from(jsSinComentarios(original.toString('utf8'), archivo));
    else if (esCssPublicado(archivo)) salida = Buffer.from(cssSinComentarios(original.toString('utf8')));
    else if (esHtmlPublicado(archivo)) salida = Buffer.from(htmlSinComentarios(original.toString('utf8')));
    if (esJsPublicado(archivo) || esCssPublicado(archivo) || esHtmlPublicado(archivo)) {
        totales.antes += original.length; totales.despues += salida.length;
        totales.antesGz += gzip(original); totales.despuesGz += gzip(salida);
    }
    const ruta = path.join(destino, archivo);
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta, salida);
}

// Lo que ya no existe en esta versión se borra también en producción (solo archivos que git tiene registrados allá)
const publicados = new Set(archivos);
const borrados = git(['ls-files'], destino).split('\n').filter(f => f && !publicados.has(f));
borrados.forEach(f => fs.rmSync(path.join(destino, f)));

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const version = (fs.readFileSync('sw.js', 'utf8').match(/CACHE_NAME\s*=\s*`\$\{CACHE_PREFIX\}([^`]+)`/) ?? [])[1] ?? '?';
console.log(`Copiados ${archivos.length} archivos a ${destino}${borrados.length ? `, borrados ${borrados.length} que ya no existen (${borrados.join(', ')})` : ''}`);
console.log(`Versión ${version}. JS, CSS y HTML sin comentarios: ${kb(totales.antes)} → ${kb(totales.despues)} (comprimido ${kb(totales.antesGz)} → ${kb(totales.despuesGz)})`);

// Prueba de humo sobre la copia: el recorrido de npm run e2e sirviendo la carpeta de producción (falla ante errores de consola)
console.log('\nPrueba de humo sobre la copia...');
const humo = spawnSync(process.execPath, ['scripts/e2e/navegador.mjs', destino, 'scripts/e2e/flujos.mjs'], { encoding: 'utf8' });
if (humo.status !== 0) {
    console.error((humo.stdout ?? '').split('\n').slice(-15).join('\n'));
    console.error(`\nLa prueba de humo falló: no se hizo el commit. Los archivos copiados quedaron en ${destino} para revisarlos (git -C ${destino} checkout . && git -C ${destino} clean -fd los descarta).`);
    process.exit(1);
}
console.log('Prueba de humo: sin errores.');

// Commit en producción; el push queda a mano
git(['add', '-A'], destino);
if (!git(['status', '--porcelain'], destino).trim()) {
    console.log('\nProducción ya tenía esta versión: no hay nada que commitear.');
    process.exit(0);
}
const hoy = new Date();
const dos = (n) => String(n).padStart(2, '0');
const mensaje = `Consolidacion ${dos(hoy.getDate())}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getFullYear() % 100)} (${version})`;
git(['commit', '-q', '-m', mensaje], destino);
const hash = git(['log', '-1', '--format=%h'], destino).trim();
console.log(`\nCommit ${hash} en producción: «${mensaje}». Falta el push:\n  git -C ${destino} push origin main`);
