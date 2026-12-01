import { catalogoCiclico } from './catalogo.js';

// ====================================================================
// TEMAS — catálogo de temas de color (sin DOM)
// ====================================================================
// `fondo`, `tarjeta`, `texto` y `acento` son solo para dibujar la muestra del selector (`acento` = --c-active del tema); los colores reales están en assets/styles/tokens.css.
// 'light' no lleva atributo y 'dark' usa la clase dark-mode; los demás se aplican con <html data-theme="id">.
// src/core/tema-inicial.js (script clásico, no puede importar) tiene una copia de los ids: tests/architecture.test.mjs verifica que coincidan.
export const TEMAS = Object.freeze([
    { id: 'light', etiqueta: 'Claro', fondo: '#ffffff', tarjeta: '#f0f4f9', texto: '#1f1f1f', acento: 'rgba(76, 114, 172, 0.8)' },
    { id: 'dark', etiqueta: 'Oscuro', fondo: '#131314', tarjeta: '#1e1f20', texto: '#e3e3e3', acento: 'rgba(76, 114, 172, 0.8)' },
    { id: 'medianoche', etiqueta: 'Medianoche', fondo: '#0b1120', tarjeta: '#131c2e', texto: '#e2e8f0', acento: 'rgba(8, 145, 178, 0.9)' },
    { id: 'pink', etiqueta: 'Rosa', fondo: '#fdf1f6', tarjeta: '#ffffff', texto: '#4a2c39', acento: 'rgba(194, 85, 127, 0.9)' },
    { id: 'green', etiqueta: 'Verde', fondo: '#f0f8f2', tarjeta: '#ffffff', texto: '#24402c', acento: 'rgba(63, 143, 99, 0.9)' },
    { id: 'blue', etiqueta: 'Azul', fondo: '#eef4fc', tarjeta: '#ffffff', texto: '#223449', acento: 'rgba(76, 114, 172, 0.8)' },
    { id: 'lilac', etiqueta: 'Lila', fondo: '#f6f3fc', tarjeta: '#ffffff', texto: '#3a2e4f', acento: 'rgba(124, 92, 191, 0.9)' },
    { id: 'crema', etiqueta: 'Crema', fondo: '#fbf6ee', tarjeta: '#ffffff', texto: '#423223', acento: 'rgba(176, 106, 50, 0.9)' },
]);

export const TEMA_POR_DEFECTO = 'dark';

const _temas = catalogoCiclico(TEMAS.map(t => ({ id: t.id, label: t.etiqueta })), { porDefecto: TEMA_POR_DEFECTO, desconocidoEsPorDefecto: true });

/** Id válido (o el tema por defecto si el valor guardado no existe o está corrupto). */
export const normalizarTema = _temas.normalizar;
export const etiquetaTema = _temas.etiqueta;
/** El tema que sigue en el ciclo (uno desconocido cuenta como el tema por defecto). */
export const siguienteTema = _temas.siguiente;

// ====================================================================
// ÉNFASIS DE COLOR — se combinan con cualquier tema (<html data-enfasis="id">, ver el final de tokens.css); 'predeterminado' no pone nada
// ====================================================================
// Es de cada perfil (como el fondo de la tarjeta) y viaja en el respaldo. Solo cambia --c-enfasis (y el texto sobre él), que usan los
// interruptores, los botones principales de los modales, el botón + flotante, el botón y el badge del perfil y las opciones elegidas de los modales.
// Para la muestra del selector: `acento` es el --c-enfasis tal como vale en los temas oscuros (un test lo compara con tokens.css) y `fondo` sigue al
// tema puesto. src/core/tema-inicial.js tiene una copia de los ids (un test verifica que coincidan).
const FONDO_MUESTRA_ENFASIS = 'var(--bg-body)';
export const ENFASIS = Object.freeze([
    { id: 'predeterminado', etiqueta: 'Predeterminado', fondo: FONDO_MUESTRA_ENFASIS, acento: 'var(--c-active)' },
    { id: 'lima', etiqueta: 'Lima', fondo: FONDO_MUESTRA_ENFASIS, acento: '#9ab85a' },
    { id: 'naranja', etiqueta: 'Naranja', fondo: FONDO_MUESTRA_ENFASIS, acento: '#d9935f' },
    { id: 'neutro', etiqueta: 'Neutro', fondo: FONDO_MUESTRA_ENFASIS, acento: '#d4d4d8' },
    { id: 'violeta', etiqueta: 'Violeta', fondo: FONDO_MUESTRA_ENFASIS, acento: '#8c84d4' },
    { id: 'azul', etiqueta: 'Azul', fondo: FONDO_MUESTRA_ENFASIS, acento: '#5b88cc' },
    { id: 'rosa', etiqueta: 'Rosa', fondo: FONDO_MUESTRA_ENFASIS, acento: '#d4829f' },
    { id: 'turquesa', etiqueta: 'Turquesa', fondo: FONDO_MUESTRA_ENFASIS, acento: '#5fb4c4' },
]);

export const ENFASIS_POR_DEFECTO = 'predeterminado';

const _enfasis = catalogoCiclico(ENFASIS.map(e => ({ id: e.id, label: e.etiqueta })), { porDefecto: ENFASIS_POR_DEFECTO });
/** ¿Es un énfasis conocido? (para lo guardado y lo que llega de un respaldo) */
export const esEnfasisValido = _enfasis.esValido;
/** Id válido (o el predeterminado si lo guardado no existe o está corrupto). */
export const normalizarEnfasis = _enfasis.normalizar;
