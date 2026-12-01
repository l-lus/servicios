import { STORAGE_KEYS } from './constantes.js';
import { catalogoCiclico, opcionGuardada } from './catalogo.js';

// ====================================================================
// ESTILO DE LOS DÍAS DEL CALENDARIO
// ====================================================================
// Cómo se dibuja cada día con facturas: el CSS solo mira <html data-estilo-calendario="...">; 'legacy' es el estilo original (círculo relleno).
// tema-inicial.js lo aplica antes de que cargue la app, igual que el tema y data-motion.
// El orden del ciclo agrupa los estilos por parecido, de más a menos peso visual: primero los de relleno (el original y sus variantes con aro),
// luego los de aro (del grueso al fino con brillo) y al final los que solo marcan con una barra o un punto
export const ESTILOS_CALENDARIO = Object.freeze([
    { id: 'legacy', label: 'Legacy' },
    { id: 'relleno-aro', label: 'Relleno con aro' },
    { id: 'cuadrado-aro', label: 'Cuadrado con aro' },
    { id: 'aro-grueso', label: 'Aro grueso' },
    { id: 'contorno-brillo', label: 'Contorno con brillo' },
    { id: 'subrayado', label: 'Subrayado' },
    { id: 'punto', label: 'Punto' }
]);

const _estilos = catalogoCiclico(ESTILOS_CALENDARIO, { desconocidoEsPorDefecto: true });
const _guardado = opcionGuardada(STORAGE_KEYS.ESTILO_CALENDARIO, _estilos);

/** Estilo que sigue al `id` en el ciclo (vuelve al primero al terminar; un id desconocido cuenta como el estilo por defecto). */
export const siguienteEstilo = _estilos.siguiente;
export const etiquetaEstilo = _estilos.etiqueta;
export const esEstiloValido = _estilos.esValido;

const actual = () => _guardado.get();

function _aplicar() {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-estilo-calendario', actual());
}

function setEstilo(id) {
    if (_guardado.set(id)) _aplicar();   // el CSS lo anima solo (transiciones en .calendario-dia): sin bloquear ni esperar, cada toque cuenta
}

export const EstiloCalendario = {
    init: _aplicar,
    siguiente: () => setEstilo(siguienteEstilo(actual())),
    actual,
    setEstilo,
    etiqueta: () => etiquetaEstilo(actual())
};
