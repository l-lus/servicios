import test from 'node:test';
import assert from 'node:assert/strict';
import { vibrar } from '../src/ui/gestos.js';

/** @param {object} nav */
function conNavegador(nav, fn) {
    const previo = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
    try { fn(); } finally {
        if (previo) Object.defineProperty(globalThis, 'navigator', previo); else delete globalThis.navigator;
    }
}

test('vibrar: vibra solo si hay soporte y la persona ya tocó la página; un error del navegador no se propaga', () => {
    const llamadas = [];
    conNavegador({ vibrate: (p) => llamadas.push(p), userActivation: { hasBeenActive: true } }, () => vibrar(20));
    conNavegador({ vibrate: (p) => llamadas.push(p), userActivation: { hasBeenActive: false } }, () => vibrar(30));
    conNavegador({}, () => vibrar(40));
    conNavegador({ vibrate: () => { throw new Error('bloqueado'); } }, () => vibrar(50));
    assert.deepEqual(llamadas, [20]);
});
