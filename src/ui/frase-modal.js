import { $ } from '../core/dom.js';
import { ModalManager } from './gestor-modales.js';
import { CampoFrase } from './campo-frase.js';

// ============================================================
// PEDIR LA FRASE — al importar un archivo cifrado que no abre con la frase guardada
// ============================================================
// Devuelve la frase escrita y cómo quedó «Recordar en este navegador». Qué se hace con ellas lo decide quien la pide
// (al importar: sin «Recordar» vale solo para ese archivo; con «Recordar» pasa a ser la frase de la app).
const ID_MODAL = 'modal-frase';
/** @type {((valor: { frase: string, recordar: boolean } | null) => void) | null} */
let _resolver = null;

const _campo = new CampoFrase({ input: 'frase-importar', ojo: 'frase-importar-eye' }, () => { });

const _recordar = () => !!$('btn-frase-recordar')?.classList.contains('btn-activo');

/** @param {boolean} activo */
function _marcarRecordar(activo) {
    const btn = $('btn-frase-recordar');
    btn?.classList.toggle('btn-activo', activo);
    btn?.setAttribute('aria-pressed', String(activo));
}

/** @param {{ frase: string, recordar: boolean } | null} resultado */
function _cerrar(resultado) {
    const resolver = _resolver;
    _resolver = null;
    ModalManager.cerrarConRetorno(ID_MODAL);
    $('frase-importar').value = '';   // la frase no queda escrita en el campo
    if (resolver) resolver(resultado);
}

/**
 * Abre el modal y devuelve la frase escrita y el estado de «Recordar», o null si se cancela.
 * @param {string} motivo qué se le explica a la persona (por ejemplo «La frase guardada no abre este archivo»)
 * @param {{ recordar: boolean, detalle: string }} opciones estado inicial del interruptor y qué pasa según se lo active o no
 * @returns {Promise<{ frase: string, recordar: boolean } | null>}
 */
function pedir(motivo, { recordar, detalle }) {
    return new Promise((resolve) => {
        _resolver = resolve;
        $('modal-frase-motivo').textContent = motivo;
        $('frase-recordar-desc').textContent = detalle;
        _marcarRecordar(recordar);
        $('frase-importar').value = '';
        $('frase-importar').type = 'password';
        ModalManager.abrirConPadre(ID_MODAL);   // sobre el modal que esté a la vista
        setTimeout(() => $('frase-importar')?.focus(), 150);
    });
}

function bindEventos() {
    _campo.vincular();
    $('btn-frase-recordar')?.addEventListener('click', () => _marcarRecordar(!_recordar()));
    $('btn-frase-aceptar')?.addEventListener('click', () => {
        if ($('frase-importar').value.trim()) _cerrar({ frase: $('frase-importar').value, recordar: _recordar() });
    });
    $('btn-frase-cancelar')?.addEventListener('click', () => _cerrar(null));
    $('frase-importar')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-frase-aceptar')?.click(); });
}

export const FraseModal = { pedir, bindEventos };
