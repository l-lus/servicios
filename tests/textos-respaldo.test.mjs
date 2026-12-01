import test from 'node:test';
import assert from 'node:assert/strict';
import { resumenCifrado, estadoGist } from '../src/services/textos-respaldo.js';
import { formatearFechaHora } from '../src/core/formato.js';

test('resumenCifrado: sin frase, corta (cuánto falta) y lista según «Recordar»', () => {
    assert.match(resumenCifrado('', true), /^Sin frase/);
    assert.match(resumenCifrado('   ', false), /^Sin frase/);
    assert.equal(resumenCifrado('corta', true), 'Faltan 15 caracteres (mínimo 20)');
    assert.equal(resumenCifrado('x'.repeat(19), true), 'Faltan 1 caracteres (mínimo 20)');
    assert.equal(resumenCifrado('una frase bastante larga de prueba', true), 'Lista · recordada en este navegador');
    assert.equal(resumenCifrado('una frase bastante larga de prueba', false), 'Lista · vale hasta cerrar la pestaña');
});

test('estadoGist: sin token, sin Gist todavía, sin sincronizar y con la última sincronización', () => {
    const id = 'a'.repeat(32);
    assert.match(estadoGist({ token: '' }), /^Sin configurar/);
    assert.match(estadoGist({ token: 't', gistId: '' }), /se crea al subir/);
    assert.match(estadoGist({ token: 't', gistId: 'no-es-id' }), /se crea al subir/);
    assert.match(estadoGist({ token: 't', gistId: id }), /sin sincronizar/);
    const iso = '2026-11-30T15:04:00.000Z';
    assert.equal(estadoGist({ token: 't', gistId: id, ultimaSync: iso }), `Última sincronización: ${formatearFechaHora(iso)}`);
});

test('formatearFechaHora: dd/mm/aaaa hh:mm y vacío si no es una fecha', () => {
    assert.match(formatearFechaHora(new Date(2026, 0, 5, 9, 7)), /^05\/01\/2026 09:07$/);
    assert.equal(formatearFechaHora('no es fecha'), '');
});
