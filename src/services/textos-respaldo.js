import { evaluarFrase, FRASE_MIN } from '../core/cifrado.js';
import { formatearFechaHora } from '../core/formato.js';
import { esIdDeGist } from './gestor-perfiles.js';

// ====================================================================
// TEXTOS DE RESPALDO Y SINCRONIZACIÓN — qué dice cada fila del modal según el estado (puro, sin DOM)
// ====================================================================

/**
 * Resumen de la fila «Frase de cifrado» según lo escrito en el campo y el interruptor «Recordar».
 * @param {string} escrita @param {boolean} recordar
 */
export function resumenCifrado(escrita, recordar) {
    const evaluada = evaluarFrase(escrita);
    if (!evaluada.frase) return 'Sin frase · el Gist no sube y los archivos salen en claro';
    if (!evaluada.ok) return `Faltan ${Math.max(1, FRASE_MIN - evaluada.frase.length)} caracteres (mínimo ${FRASE_MIN})`;
    return recordar ? 'Lista · recordada en este navegador' : 'Lista · vale hasta cerrar la pestaña';
}

/**
 * Estado del destino GitHub Gist (la descripción bajo su nombre).
 * @param {{ token: string, gistId?: string, ultimaSync?: string }} conexion
 */
export function estadoGist({ token, gistId, ultimaSync }) {
    if (!token) return 'Sin configurar · cargá el token en Conexión';
    if (!esIdDeGist(gistId)) return 'Conectado · el Gist se crea al subir';
    const cuando = ultimaSync ? formatearFechaHora(ultimaSync) : '';
    return cuando ? `Última sincronización: ${cuando}` : 'Conectado · sin sincronizar todavía';
}
