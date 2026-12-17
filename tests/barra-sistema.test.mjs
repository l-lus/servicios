import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEMAS, TEMA_POR_DEFECTO } from '../src/core/temas.js';

const leer = ruta => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');
const indice = leer('index.html');
const fondoPorDefecto = TEMAS.find(t => t.id === TEMA_POR_DEFECTO).fondo.toLowerCase();

test('barras del sistema: la página se dibuja bajo la barra de navegación de Android (viewport-fit=cover)', () => {
    assert.match(indice, /<meta name="viewport"[^>]*viewport-fit=cover/);
});

test('barras del sistema: theme-color y el manifest arrancan con el fondo del tema por defecto', () => {
    assert.match(indice, new RegExp(`<meta name="theme-color" content="${fondoPorDefecto}"`, 'i'));
    const manifest = JSON.parse(leer('assets/manifest.json'));
    assert.equal(manifest.theme_color.toLowerCase(), fondoPorDefecto);
    assert.equal(manifest.background_color.toLowerCase(), fondoPorDefecto);
});

test('barras del sistema: el fondo del tema por defecto coincide con --bg-body de tokens.css', () => {
    const css = leer('assets/styles/tokens.css');
    const bloque = /html\.dark-mode body,[^{]*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    assert.match(bloque, new RegExp(`--bg-body:\\s*${fondoPorDefecto}\\s*;`, 'i'));
});

test('barras del sistema: lo fijo al pie suma la zona segura (toast, calculadora flotante)', () => {
    const css = leer('assets/styles/vistas.css');
    for (const selector of ['.toast', '.calculadora-flotante']) {
        const bloque = new RegExp(`\\n${selector.replace('.', '\\.')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
        assert.match(bloque, /bottom:\s*calc\([^)]*env\(safe-area-inset-bottom/, selector);
    }
});
