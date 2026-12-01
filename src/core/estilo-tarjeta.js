import { STORAGE_KEYS } from './constantes.js';
import { catalogoCiclico, opcionGuardada } from './catalogo.js';

// ====================================================================
// ESTILO DE LA TARJETA DE RESUMEN
// ====================================================================
// Infraestructura de estilos de la tarjeta principal (#card-resumen).
// Por ahora solo incluye el estilo base ('clasica'); nuevos diseños se agregan a ESTILOS_TARJETA.
export const ESTILOS_TARJETA = Object.freeze([
    { id: 'clasica', label: 'Clásica' },
]);

const _estilos = catalogoCiclico(ESTILOS_TARJETA, { desconocidoEsPorDefecto: true });
const _guardado = opcionGuardada(STORAGE_KEYS.ESTILO_TARJETA, _estilos);

/** Estilo que sigue al `id` en el ciclo (vuelve al primero al terminar; un id desconocido cuenta como el primero). */
export const siguienteEstilo = _estilos.siguiente;
export const etiquetaEstilo = _estilos.etiqueta;
export const esEstiloValido = _estilos.esValido;

const actual = () => _guardado.get();

function _aplicar() {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-estilo-tarjeta', actual());
}

function setEstilo(id) {
    if (_guardado.set(id)) _aplicar();
}

export const EstiloTarjeta = {
    init: _aplicar,
    actual,
    setEstilo,
    siguiente: () => setEstilo(siguienteEstilo(actual())),
    etiqueta: () => etiquetaEstilo(actual()),
};
