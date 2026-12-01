import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

const almacen = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) }; };
globalThis.sessionStorage = almacen();
globalThis.localStorage = almacen();

const { FraseCifrado } = await import('../src/services/frase-cifrado.js');
const { cifrar } = await import('../src/core/cifrado.js');

/** Un crypto que cuenta cuántas veces se deriva la clave. */
function criptoQueCuenta() {
    const cuenta = { derivaciones: 0 };
    const subtle = webcrypto.subtle;
    const cripto = {
        getRandomValues: (a) => webcrypto.getRandomValues(a),
        subtle: {
            importKey: (...a) => subtle.importKey(...a),
            encrypt: (...a) => subtle.encrypt(...a),
            decrypt: (...a) => subtle.decrypt(...a),
            deriveKey: (...a) => { cuenta.derivaciones++; return subtle.deriveKey(...a); }
        }
    };
    return { cripto: /** @type {any} */ (cripto), cuenta };
}

const FRASE = 'una frase de prueba bastante larga';
const SAL = Buffer.alloc(16, 7).toString('base64');

test('FraseCifrado: guardar, recordar y olvidar', () => {
    assert.equal(FraseCifrado.guardar(FRASE), true);
    assert.equal(FraseCifrado.actual(), FRASE);
    assert.equal(FraseCifrado.disponible(), true);
    assert.equal(FraseCifrado.recordada(), false);
    FraseCifrado.guardar(FRASE, true);
    assert.equal(FraseCifrado.recordada(), true);
    FraseCifrado.olvidar();
    assert.equal(FraseCifrado.actual(), '');
    assert.equal(FraseCifrado.disponible(), false);
});

test('FraseCifrado: olvidar o cambiar la frase descarta la clave derivada en memoria (la misma frase la reutiliza)', async () => {
    const { cripto, cuenta } = criptoQueCuenta();
    FraseCifrado.guardar(FRASE);
    await cifrar('a', FRASE, { sal: SAL, cripto });
    await cifrar('b', FRASE, { sal: SAL, cripto });
    assert.equal(cuenta.derivaciones, 1, 'misma frase y sal: se reutiliza');
    FraseCifrado.guardar(FRASE, true);
    await cifrar('c', FRASE, { sal: SAL, cripto });
    assert.equal(cuenta.derivaciones, 1, 'recordar la misma frase no la descarta');
    FraseCifrado.olvidar();
    await cifrar('d', FRASE, { sal: SAL, cripto });
    assert.equal(cuenta.derivaciones, 2, 'al olvidarla se descartó');
    FraseCifrado.guardar('otra frase distinta y bien larga');
    await cifrar('e', FRASE, { sal: SAL, cripto });
    assert.equal(cuenta.derivaciones, 3, 'al cambiarla se descartó');
});
