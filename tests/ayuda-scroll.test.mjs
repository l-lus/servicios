import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = ruta => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');

test('ayuda: el índice usa el scrollbar estándar de la app (custom-scroll), igual que el texto', () => {
    const indice = /<nav class="([^"]*)" id="ayuda-indice"/.exec(leer('index.html'))?.[1] ?? '';
    assert.match(indice, /\bcustom-scroll\b/);
    assert.match(leer('index.html'), /class="[^"]*ayuda-cuerpo[^"]*custom-scroll[^"]*"/);
});

test('ayuda: el CSS del índice no vuelve a poner un overflow propio (daría el scrollbar nativo)', () => {
    const css = leer('assets/styles/menus-modales.css');
    const bloques = [...css.matchAll(/\.ayuda-indice\s*\{([^}]*)\}/g)].map(m => m[1]);
    assert.ok(bloques.length > 0);
    for (const b of bloques) assert.doesNotMatch(b, /overflow/);
});
