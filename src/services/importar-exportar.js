import { SecurityAndUtils } from '../core/seguridad.js';
import { plural } from '../core/formato.js';
import { esFechaISO, esInstanteISO } from '../core/fechas.js';
import { STORAGE_KEYS, CARDS, FONDO_CARD_POR_DEFECTO } from '../core/constantes.js';
import { StorageHelper } from '../core/almacenamiento.js';
import { Preferencias } from '../core/preferencias.js';
import { Motion, esModoMovimientoValido } from '../core/movimiento.js';
import { EstiloCalendario, esEstiloValido as esEstiloCalendarioValido, esVarianteValida, ESTILOS_CALENDARIO_ANTERIORES } from '../core/estilo-calendario.js';
import { PosicionHeader, posicionesPermitidas } from '../core/posicion-header.js';
import { EstiloTarjeta, esEstiloValido as esEstiloTarjetaValido } from '../core/estilo-tarjeta.js';
import { FONDOS_SVG } from '../data/fondos.js';
import { esEnfasisValido, normalizarEnfasis } from '../core/temas.js';
import { EventosApp } from '../core/eventos.js';
import { normalizarOrdenCards, leerLayout, columnasDesdeOrden, tamanosDeColumnas, esTamanosColumnasValidos, sumarTarjetasNuevas } from './orden-cards.js';
import { SERVICIO_INGRESOS_ID, SERVICIO_INVERSIONES_ID, serviciosReales, tipoServicioEspecial } from './estado-facturas.js';
import { TIPOS_INGRESO } from './tipos-ingreso.js';
import { TIPOS_INVERSION, limpiarTipoNombre } from './tipos-inversion.js';
import { CAMPOS_INVERSION } from './inversiones.js';
import { ATAJOS_POR_DEFECTO, MAX_ATAJOS } from './atajos.js';
import { Sincronizacion, claveBorrado } from './sincronizacion.js';

// ====================================================================
// IMPORTAR / EXPORTAR — validación, respaldo, fusión y comparación (sin DOM)
// Un solo camino para archivo local y Gist: normalizar → verificar → fusionar/reemplazar.
// ====================================================================
const mismaCategoria = (a, b) => a.toLowerCase() === b.toLowerCase();
const cambioFactura = (a, b) => a.monto !== b.monto || a.fecha !== b.fecha || a.pagada !== b.pagada || a.fechaPago !== b.fechaPago || CAMPOS_INVERSION.some(k => (a[k] ?? null) !== (b[k] ?? null));

const CLAVE_TARJETAS_VISIBLES = 'tarjetasVisibles';
const MAX_ITEMS_LISTA_UI = 64;
const MAX_LARGO_ID_UI = 40;
const _esListaDeIds = (v) => Array.isArray(v) && v.length <= MAX_ITEMS_LISTA_UI && v.every(x => typeof x === 'string' && x.length > 0 && x.length <= MAX_LARGO_ID_UI);
const _esMapaDeBooleanos = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= MAX_ITEMS_LISTA_UI && Object.values(v).every(x => typeof x === 'boolean');

const _leer = (clave) => StorageHelper.getObject(clave, null);
// Sin orden propio para celular o para 3 columnas se usa el de 2 columnas (con sus tamaños): ver leerLayout
const _ordenActual = () => leerLayout(2, _leer).orden;
const _ordenMovilActual = () => leerLayout(1, _leer).orden;
const _orden3Actual = () => leerLayout(3, _leer).orden;
// Tamaños de las columnas de escritorio (sin tamaños guardados, el reparto por defecto)
const _tamanosActuales = (modo) => { const { orden, tamanos } = leerLayout(modo, _leer); return tamanosDeColumnas(columnasDesdeOrden(orden, tamanos)); };
const _columnasActuales = () => _tamanosActuales(2);
const _columnas3Actuales = () => _tamanosActuales(3);
// Un respaldo de antes de una tarjeta nueva trae tamaños sin ella: se le suma a su columna, como al leer el diseño guardado
const _tamanosConNuevas = (ordenRespaldo, tamanos) => _esListaDeIds(ordenRespaldo) ? sumarTarjetasNuevas(ordenRespaldo, normalizarOrdenCards(ordenRespaldo), tamanos) : tamanos;
function _atajosActuales() {
    const guardado = StorageHelper.getObject(STORAGE_KEYS.ATAJOS, null, true);
    return Array.isArray(guardado) ? guardado.filter(id => typeof id === 'string') : [...ATAJOS_POR_DEFECTO];
}
const _atajosSaneados = (/** @type {string[]} */ lista) => [...new Set(lista)].slice(0, MAX_ATAJOS);
const _visiblesActuales = () => Object.fromEntries(CARDS.map(c => [c, StorageHelper.getBoolean(STORAGE_KEYS.CARD_VISIBLE(c), true)]));

/** @param {any} pref @param {string} etiqueta @param {any} [alAplicar] */
const _opcion = (pref, etiqueta, alAplicar = null) => ({
    clave: pref.clave,
    etiqueta,
    esValido: (v) => typeof v === 'boolean',
    actual: pref.get,
    aplicar: (v) => { pref.set(v); alAplicar?.(v); },
});

/** @param {string} clave @param {string} etiqueta @param {() => string[]} actual @param {any} [alAplicar] */
const _ordenDeTarjetas = (clave, etiqueta, actual, alAplicar = null) => ({
    clave,
    etiqueta,
    tarjetas: true,
    esValido: _esListaDeIds,
    actual,
    distinto: (v) => normalizarOrdenCards(v).join() !== actual().join(),
    aplicar: (v, data) => { StorageHelper.setItem(clave, normalizarOrdenCards(v)); alAplicar?.(data); },
});

/**
 * Configuración que viaja en un respaldo. Cada campo sabe validarse, leerse, aplicarse y decir si cambió.
 * Lo que un archivo no trae (o trae inválido) no se toca: los respaldos viejos no incluyen todo.
 * @type {any[]}
 */
export const CONFIG_RESPALDO = [
    {
        clave: STORAGE_KEYS.REDUCIR_ANIMACIONES,
        etiqueta: 'animaciones',
        esValido: esModoMovimientoValido,
        actual: () => Motion.modo(),
        aplicar: (v) => Motion.setModo(v),
    },
    {
        clave: STORAGE_KEYS.ESTILO_TARJETA,
        etiqueta: 'estilo de la tarjeta de resumen',
        esValido: esEstiloTarjetaValido,
        actual: EstiloTarjeta.actual,
        aplicar: (v) => EstiloTarjeta.setEstilo(v),
    },
    {
        clave: STORAGE_KEYS.ESTILO_CALENDARIO,
        etiqueta: 'estilo del calendario',
        // un respaldo de antes trae uno de los estilos de una sola pieza (ej. 'cuadrado-aro'): se convierte a estilo + variante
        esValido: esEstiloCalendarioValido,
        actual: EstiloCalendario.actual,
        distinto: (v) => (ESTILOS_CALENDARIO_ANTERIORES[v]?.[0] ?? v) !== EstiloCalendario.actual(),
        aplicar: (v) => EstiloCalendario.setEstilo(v),
    },
    // la variante de cada familia de estilos (Redondeado/Cuadrado/Cápsula y Mínimo)
    ...[['aro', STORAGE_KEYS.ESTILO_CALENDARIO_VARIANTE_ARO, 'variante del calendario (Redondeado, Cuadrado y Cápsula)'],
        ['minimo', STORAGE_KEYS.ESTILO_CALENDARIO_VARIANTE_MINIMO, 'variante del calendario (Mínimo)']].map(([familia, clave, etiqueta]) => ({
        clave,
        etiqueta,
        esValido: (/** @type {unknown} */ v) => esVarianteValida(familia, v),
        actual: () => EstiloCalendario.variantes()[familia],
        aplicar: (/** @type {string} */ v) => EstiloCalendario.setVariante(familia, v),
    })),
    {
        clave: STORAGE_KEYS.POSICION_HEADER,
        etiqueta: 'posición del encabezado (PC)',
        esValido: (v) => posicionesPermitidas(true).includes(v),
        actual: () => PosicionHeader.guardada(true),
        aplicar: (v) => PosicionHeader.fijar(true, v),
    },
    {
        clave: STORAGE_KEYS.POSICION_HEADER_MOVIL,
        etiqueta: 'posición del encabezado (móvil)',
        esValido: (v) => posicionesPermitidas(false).includes(v),
        actual: () => PosicionHeader.guardada(false),
        aplicar: (v) => PosicionHeader.fijar(false, v),
    },
    _opcion(Preferencias.HOVER_POPUP, 'popup del calendario (PC)', () => EventosApp.emit('config:hover-popup')),
    _opcion(Preferencias.RUEDA_CALENDARIO, 'rueda del calendario (PC)', () => EventosApp.emit('config:rueda-calendario')),
    _opcion(Preferencias.BLUR_MONTOS, 'privacidad de montos', () => EventosApp.emit('config:blur')),
    _opcion(Preferencias.INGRESOS_HABILITADO, 'registrar ingresos', () => EventosApp.emit('config:ingresos')),
    _opcion(Preferencias.INVERSIONES_HABILITADO, 'registrar inversiones', () => EventosApp.emit('config:inversiones')),
    _opcion(Preferencias.CALENDARIO_ABIERTO, 'calendario desplegado', () => EventosApp.emit('config:calendario-abierto')),
    {
        clave: STORAGE_KEYS.FONDO_CARD,
        etiqueta: 'fondo de la tarjeta de resumen',
        esValido: (v) => v === 'ninguno' || FONDOS_SVG.some(f => f.id === v),
        actual: () => StorageHelper.getItem(STORAGE_KEYS.FONDO_CARD, FONDO_CARD_POR_DEFECTO, true),
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.FONDO_CARD, v, true); EventosApp.emit('config:fondo-card'); },
    },
    // Los atajos son del perfil. Sin lista guardada se ven (y se exportan) los de por defecto; los ids que esta versión no conoce se descartan al leerlos (ver ui/atajos.js)
    {
        clave: STORAGE_KEYS.ATAJOS,
        etiqueta: 'atajos',
        esValido: _esListaDeIds,
        actual: _atajosActuales,
        distinto: (v) => _atajosSaneados(v).join() !== _atajosActuales().join(),
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.ATAJOS, _atajosSaneados(v), true); EventosApp.emit('config:atajos'); },
    },
    {
        clave: STORAGE_KEYS.ENFASIS,
        etiqueta: 'énfasis de color',
        esValido: esEnfasisValido,
        actual: () => normalizarEnfasis(StorageHelper.getItem(STORAGE_KEYS.ENFASIS, null, true)),
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.ENFASIS, v, true); EventosApp.emit('config:enfasis'); },
    },
    _ordenDeTarjetas(STORAGE_KEYS.ORDEN_CARDS, 'orden de tarjetas', _ordenActual, (data) => {
        if (!Array.isArray(data[STORAGE_KEYS.COLUMNAS_CARDS])) StorageHelper.removeItem(STORAGE_KEYS.COLUMNAS_CARDS);
    }),
    _ordenDeTarjetas(STORAGE_KEYS.ORDEN_CARDS_MOVIL, 'orden de tarjetas (móvil)', _ordenMovilActual),
    _ordenDeTarjetas(STORAGE_KEYS.ORDEN_CARDS_3, 'orden de tarjetas (3 columnas)', _orden3Actual, (data) => {
        if (!Array.isArray(data[STORAGE_KEYS.COLUMNAS_CARDS_3])) StorageHelper.removeItem(STORAGE_KEYS.COLUMNAS_CARDS_3);
    }),
    {
        clave: STORAGE_KEYS.COLUMNAS_CARDS,
        etiqueta: 'columnas de tarjetas',
        tarjetas: true,
        esValido: (v) => esTamanosColumnasValidos(v),
        actual: _columnasActuales,
        distinto: (v, data) => /** @type {number[]} */ (_tamanosConNuevas(data?.[STORAGE_KEYS.ORDEN_CARDS], v)).join() !== _columnasActuales().join(),
        aplicar: (v, data) => StorageHelper.setItem(STORAGE_KEYS.COLUMNAS_CARDS, _tamanosConNuevas(data?.[STORAGE_KEYS.ORDEN_CARDS], v)),
    },
    {
        clave: STORAGE_KEYS.COLUMNAS_CARDS_3,
        etiqueta: 'columnas de tarjetas (3 columnas)',
        tarjetas: true,
        esValido: (v) => esTamanosColumnasValidos(v),
        actual: _columnas3Actuales,
        distinto: (v, data) => /** @type {number[]} */ (_tamanosConNuevas(data?.[STORAGE_KEYS.ORDEN_CARDS_3], v)).join() !== _columnas3Actuales().join(),
        aplicar: (v, data) => StorageHelper.setItem(STORAGE_KEYS.COLUMNAS_CARDS_3, _tamanosConNuevas(data?.[STORAGE_KEYS.ORDEN_CARDS_3], v)),
    },
    {
        clave: CLAVE_TARJETAS_VISIBLES,
        etiqueta: 'tarjetas visibles',
        tarjetas: true,
        esValido: _esMapaDeBooleanos,
        actual: _visiblesActuales,
        distinto: (v) => {
            const actuales = _visiblesActuales();
            return CARDS.some(c => typeof v[c] === 'boolean' && v[c] !== actuales[c]);
        },
        aplicar: (v) => CARDS.forEach(c => {
            if (typeof v[c] === 'boolean') StorageHelper.setItem(STORAGE_KEYS.CARD_VISIBLE(c), v[c]);
        }),
    },
    {
        clave: STORAGE_KEYS.ORDEN,
        etiqueta: 'orden de servicios',
        esValido: (v) => ['nombre', 'vencimiento', 'monto-desc', 'monto-asc'].includes(v),
        actual: () => StorageHelper.getItem(STORAGE_KEYS.ORDEN) || 'nombre',
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.ORDEN, v); EventosApp.emit('config:vista-servicios'); },
    },
    {
        clave: STORAGE_KEYS.CAT_AGRUPACION,
        etiqueta: 'agrupación por categorías',
        esValido: (v) => v === 'on' || v === 'off' || typeof v === 'boolean',
        actual: () => StorageHelper.getItem(STORAGE_KEYS.CAT_AGRUPACION) || 'off',
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.CAT_AGRUPACION, typeof v === 'boolean' ? (v ? 'on' : 'off') : v); EventosApp.emit('config:vista-servicios'); },
    },
    {
        clave: STORAGE_KEYS.VISTA_ESTADOS,
        etiqueta: 'vista por estados',
        esValido: (v) => v === 'true' || v === 'false' || typeof v === 'boolean',
        actual: () => StorageHelper.getItem(STORAGE_KEYS.VISTA_ESTADOS) || 'false',
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.VISTA_ESTADOS, String(v)); EventosApp.emit('config:vista-servicios'); },
    },
    {
        clave: STORAGE_KEYS.SERVICIOS_COLLAPSE,
        etiqueta: 'estado de la tarjeta de servicios',
        esValido: (v) => ['expanded', 'semi-collapsed', 'collapsed'].includes(v),
        actual: () => StorageHelper.getItem(STORAGE_KEYS.SERVICIOS_COLLAPSE) || 'semi-collapsed',
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.SERVICIOS_COLLAPSE, v); EventosApp.emit('config:vista-servicios'); },
    },
    {
        clave: STORAGE_KEYS.ESTADISTICAS_TIPO,
        etiqueta: 'tipo de estadística',
        esValido: (v) => ['mensual', 'individual', 'anual'].includes(v),
        actual: () => StorageHelper.getItem(STORAGE_KEYS.ESTADISTICAS_TIPO) || 'mensual',
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.ESTADISTICAS_TIPO, v); EventosApp.emit('config:estadisticas'); },
    },
    {
        clave: STORAGE_KEYS.ESTADISTICAS_COLAPSADAS,
        etiqueta: 'estadísticas colapsadas',
        esValido: (v) => v === 'true' || v === 'false' || typeof v === 'boolean',
        actual: () => StorageHelper.getItem(STORAGE_KEYS.ESTADISTICAS_COLAPSADAS) || 'false',
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.ESTADISTICAS_COLAPSADAS, String(v)); EventosApp.emit('config:estadisticas'); },
    },
    {
        clave: STORAGE_KEYS.RESUMEN_MOSTRAR_PAGADO,
        etiqueta: 'resumen mostrar pagado',
        esValido: (v) => v === 'true' || v === 'false' || typeof v === 'boolean',
        actual: () => StorageHelper.getItem(STORAGE_KEYS.RESUMEN_MOSTRAR_PAGADO) || 'false',
        aplicar: (v) => { StorageHelper.setItem(STORAGE_KEYS.RESUMEN_MOSTRAR_PAGADO, String(v)); EventosApp.emit('config:resumen'); },
    },
];

export const ImportarExportar = {
    obtenerConfigExportable() {
        return Object.fromEntries(CONFIG_RESPALDO.map(c => [c.clave, c.actual()]));
    },

    validarCamposConfigImport(data) {
        if (!data || typeof data !== 'object') return false;
        return CONFIG_RESPALDO.every(c => data[c.clave] === undefined || c.esValido(data[c.clave]));
    },

    aplicarConfigImportada(data) {
        if (!data || typeof data !== 'object') return;
        const aplicados = CONFIG_RESPALDO.filter(c => c.esValido(data[c.clave]));
        aplicados.forEach(c => c.aplicar(data[c.clave], data));
        if (aplicados.some(c => c.tarjetas)) EventosApp.emit('config:tarjetas');
    },

    calcularCambiosConfigImport(data) {
        const cambios = [];
        if (!data || typeof data !== 'object') return cambios;
        CONFIG_RESPALDO.forEach(c => {
            const v = data[c.clave];
            if (c.esValido(v) && (c.distinto ? c.distinto(v, data) : v !== c.actual())) cambios.push(c.etiqueta);
        });
        return cambios;
    },

    // ── Validación y normalización de datos externos ──────────
    // Todo lo que entra desde un archivo o un Gist pasa por acá: valida tipos, formatos y rangos,
    // y reconstruye cada objeto solo con los campos conocidos (descarta propiedades extra en vez de
    // rechazar el archivo, para no romper backups viejos). Lanza Error con un mensaje legible.
    normalizarDatos(servicios, categorias = [], borrados = undefined) {
        const L = SecurityAndUtils.SECURITY_LIMITS;
        const R = SecurityAndUtils.REGEX_PATTERNS;
        const TIPOS = ['mensual', 'bimestral', 'semestral', 'anual', ...TIPOS_INGRESO.map(t => t.id), ...TIPOS_INVERSION.map(t => t.id)];
        const MONEDAS = ['ars', 'usd'];
        const esObjeto = o => o !== null && typeof o === 'object' && !Array.isArray(o);
        const fallar = msg => { throw new Error(msg); };
        const textoOpcional = (v, max, donde) => {
            if (v === undefined || v === null || v === '') return '';
            if (typeof v !== 'string' || v.length > max) fallar(`${donde} inválido`);
            return v;
        };

        if (!Array.isArray(servicios)) fallar('Formato inválido: falta "servicios"');
        if (servicios.length > L.MAX_SERVICIOS) fallar(`Máximo ${L.MAX_SERVICIOS} servicios`);
        if (categorias !== undefined && categorias !== null && !Array.isArray(categorias)) fallar('Formato inválido: "categorias" no es una lista');

        const idsServicios = new Set();
        const serviciosOk = servicios.map((s, i) => {
            const donde = `servicio ${i + 1}`;
            if (!esObjeto(s)) fallar(`${donde}: formato inválido`);
            if (typeof s.id !== 'string' || !R.ID.test(s.id)) fallar(`${donde}: id inválido`);
            if (idsServicios.has(s.id)) fallar(`${donde}: id duplicado`);
            idsServicios.add(s.id);
            if (typeof s.nombre !== 'string' || s.nombre.length > L.MAX_NOMBRE_LENGTH) fallar(`${donde}: nombre inválido`);
            const nombre = SecurityAndUtils.limpiarTexto(s.nombre, L.MAX_NOMBRE_LENGTH);
            if (!nombre) fallar(`${donde}: nombre inválido`);
            if (!Array.isArray(s.facturas)) fallar(`${donde}: facturas no es una lista`);
            if (s.facturas.length > L.MAX_FACTURAS_POR_SERVICIO) fallar(`${donde}: máximo ${L.MAX_FACTURAS_POR_SERVICIO} facturas`);

            const idsFacturas = new Set();
            const facturas = s.facturas.map((f, j) => {
                const dondeF = `factura ${j + 1} de "${s.nombre}"`;
                if (!esObjeto(f)) fallar(`${dondeF}: formato inválido`);
                if (typeof f.id !== 'string' || !R.ID.test(f.id)) fallar(`${dondeF}: id inválido`);
                if (idsFacturas.has(f.id)) fallar(`${dondeF}: id duplicado`);
                idsFacturas.add(f.id);
                if (typeof f.monto !== 'number' || !Number.isFinite(f.monto) || Math.abs(f.monto) > L.MAX_MONTO) fallar(`${dondeF}: monto inválido`);
                if (!esFechaISO(f.fecha)) fallar(`${dondeF}: fecha inválida`);
                if (typeof f.pagada !== 'boolean') fallar(`${dondeF}: estado de pago inválido`);
                if (f.fechaPago != null && !esFechaISO(f.fechaPago)) fallar(`${dondeF}: fecha de pago inválida`);
                if (f.tipo !== undefined && !TIPOS.includes(f.tipo)) fallar(`${dondeF}: tipo inválido`);
                if (f.moneda !== undefined && f.moneda !== null && !MONEDAS.includes(f.moneda)) fallar(`${dondeF}: moneda inválida`);
                if (f.conCredito !== undefined && typeof f.conCredito !== 'boolean') fallar(`${dondeF}: crédito inválido`);
                if (f.modificada !== undefined && !esInstanteISO(f.modificada)) fallar(`${dondeF}: fecha de modificación inválida`);

                const limpia = { id: f.id, monto: f.monto, fecha: f.fecha, pagada: f.pagada, fechaPago: f.fechaPago ?? null };
                if (f.tipo !== undefined) limpia.tipo = f.tipo;
                if (f.moneda) limpia.moneda = f.moneda;
                if (f.conCredito !== undefined) limpia.conCredito = f.conCredito;
                if (f.modificada !== undefined) limpia.modificada = f.modificada;
                if (s.id === SERVICIO_INVERSIONES_ID) {   // los campos de una inversión solo se aceptan en su servicio; en cualquier otro se descartan
                    if (f.inicio != null && !esFechaISO(f.inicio)) fallar(`${dondeF}: fecha de inicio inválida`);
                    for (const [campo, etiqueta] of [['montoFinal', 'monto a recibir'], ['montoCobrado', 'monto cobrado']]) {
                        const v = f[campo];
                        if (v == null) continue;
                        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > L.MAX_MONTO) fallar(`${dondeF}: ${etiqueta} inválido`);
                        limpia[campo] = v;
                    }
                    if (f.inicio != null) limpia.inicio = f.inicio;
                    const entidad = SecurityAndUtils.limpiarTexto(textoOpcional(f.entidad, L.MAX_NOMBRE_LENGTH, `${dondeF}: entidad`), L.MAX_NOMBRE_LENGTH);
                    if (entidad) limpia.entidad = entidad;
                    const tipoNombre = limpiarTipoNombre(SecurityAndUtils.limpiarTexto(textoOpcional(f.tipoNombre, L.MAX_NOMBRE_LENGTH, `${dondeF}: nombre del tipo`), L.MAX_NOMBRE_LENGTH));
                    if (tipoNombre) limpia.tipoNombre = tipoNombre;
                }
                return limpia;
            });

            // nombre y categoría pasan por la misma limpieza que la lista de categorías: así una categoría importada sigue coincidiendo con la de sus servicios
            const categoria = SecurityAndUtils.limpiarTexto(textoOpcional(s.categoria, L.MAX_NOMBRE_LENGTH, `${donde}: categoría`), L.MAX_NOMBRE_LENGTH);
            /** @type {any} */
            const limpio = { id: s.id, nombre, categoria, facturas };
            if (s.activo !== undefined) {
                if (typeof s.activo !== 'boolean') fallar(`${donde}: activo inválido`);
                limpio.activo = s.activo;
            }
            return limpio;
        });

        const categoriasOk = ImportarExportar.normalizarCategorias(categorias || []);
        if (categoriasOk.length > L.MAX_CATEGORIAS) fallar(`Máximo ${L.MAX_CATEGORIAS} categorías`);
        // el registro de borrados no rechaza el archivo: lo inválido se descarta (ver Sincronizacion.sanearBorrados)
        return { servicios: serviciosOk, categorias: categoriasOk, borrados: Sincronizacion.sanearBorrados(borrados) };
    },

    /**
     * Lo guardado en este navegador se valida igual que un respaldo (otra página del mismo origen o una versión vieja pudieron dejarlo mal), pero sin
     * rechazar todo por un elemento malo: se cargan los servicios y facturas válidos y se cuenta lo que quedó afuera. No lanza.
     * @param {unknown} crudo lo leído del almacenamiento (null si no había nada)
     * @returns {{ servicios: any[], descartados: number }}
     */
    sanearGuardados(crudo) {
        if (crudo === null || crudo === undefined) return { servicios: [], descartados: 0 };
        if (!Array.isArray(crudo)) return { servicios: [], descartados: 1 };
        try { return { servicios: ImportarExportar.normalizarDatos(crudo).servicios, descartados: 0 }; } catch { /* hay algo inválido: se revisa de a uno */ }
        const uno = (s) => { try { return ImportarExportar.normalizarDatos([s]).servicios[0]; } catch { return null; } };
        const ids = new Set();
        const servicios = [];
        let descartados = 0;
        crudo.forEach(s => {
            let limpio = uno(s);
            if (!limpio && s && typeof s === 'object' && Array.isArray(s.facturas)) {
                // el servicio no pasa entero: se rescatan sus facturas válidas (sin repetir id)
                const vistas = new Set();
                const buenas = s.facturas.filter(f => {
                    if (!uno({ ...s, facturas: [f] }) || vistas.has(f.id)) return false;
                    vistas.add(f.id);
                    return true;
                });
                limpio = uno({ ...s, facturas: buenas });
                if (limpio) descartados += s.facturas.length - buenas.length;
            }
            if (!limpio || ids.has(limpio.id)) { descartados++; return; }
            ids.add(limpio.id);
            servicios.push(limpio);
        });
        return { servicios, descartados };
    },

    // Categorías: solo strings, limpias (ver limpiarTexto), sin vacías ni duplicadas
    // (sin distinguir mayúsculas).
    normalizarCategorias(categorias) {
        const L = SecurityAndUtils.SECURITY_LIMITS;
        const vistas = new Set();
        return categorias
            .filter(c => typeof c === 'string')
            .map(c => SecurityAndUtils.limpiarTexto(c, L.MAX_NOMBRE_LENGTH))
            .filter(c => {
                const clave = c.toLowerCase();
                if (!c || vistas.has(clave)) return false;
                vistas.add(clave);
                return true;
            });
    },

    // ── Respaldo ──────────────────────────────────────────────
    /** Archivo de exportación: versión de esquema + hash de integridad + configuración actual. */
    /** @param {any} servicios @param {any} categorias @param {Date} [ahora] @param {{ desde?: string, hasta?: string } | null} [rango] @param {import('./sincronizacion.js').Borrado[]} [borrados] el registro de borrados (un respaldo parcial no lo lleva) */
    async armarRespaldo(servicios, categorias, ahora = new Date(), rango = null, borrados = []) {
        const contenido = { servicios, categorias, ...(borrados.length ? { borrados } : {}) };
        return {
            version: SecurityAndUtils.SECURITY_LIMITS.SCHEMA_VERSION,
            fecha: ahora.toISOString(),
            hash: await SecurityAndUtils.calcularHashSHA256(contenido),
            ...ImportarExportar.obtenerConfigExportable(),
            // Respaldo parcial: queda fuera del hash (que solo cubre los datos) y sirve para avisar al restaurarlo
            ...(rango ? { rango: { desde: rango.desde || '', hasta: rango.hasta || '' } } : {}),
            ...contenido
        };
    },

    /** Primer y último día de un mes 'YYYY-MM' como fechas ISO. */
    rangoDeMes(mes) {
        const [anio, m] = mes.split('-').map(Number);
        const ultimo = new Date(anio, m, 0).getDate();
        const mm = String(m).padStart(2, '0');
        return { desde: `${anio}-${mm}-01`, hasta: `${anio}-${mm}-${String(ultimo).padStart(2, '0')}` };
    },

    /**
     * Copia de los datos con solo las facturas cuya fecha está en [desde, hasta] (ISO, '' = sin límite).
     * Los servicios sin facturas en el rango no se incluyen, y las categorías se limitan a las que usan los servicios incluidos.
     */
    recortarPorRango(servicios, categorias, desde = '', hasta = '') {
        const enRango = f => (!desde || f.fecha >= desde) && (!hasta || f.fecha <= hasta);
        const incluidos = servicios
            .map(s => ({ ...s, facturas: s.facturas.filter(enRango).map(f => ({ ...f })) }))
            .filter(s => s.facturas.length > 0);
        const usadas = new Set(incluidos.map(s => (s.categoria || '').toLowerCase()).filter(Boolean));
        return { servicios: incluidos, categorias: categorias.filter(c => usadas.has(c.toLowerCase())) };
    },

    /** Cantidades de un conjunto de servicios: { servicios, facturas, ingresos, inversiones } (los ingresos y las inversiones no cuentan como servicio ni como factura). */
    contar(servicios) {
        const normales = serviciosReales(servicios);
        return {
            servicios: normales.length,
            facturas: normales.reduce((a, s) => a + s.facturas.length, 0),
            ingresos: servicios.find(s => s.id === SERVICIO_INGRESOS_ID)?.facturas.length || 0,
            inversiones: servicios.find(s => s.id === SERVICIO_INVERSIONES_ID)?.facturas.length || 0,
        };
    },

    /** Lo que hay en `locales` y no en `remotos`, o sea lo que se pierde al reemplazar: { servicios, facturas, ingresos, inversiones }. */
    perdidasAlReemplazar(locales, remotos) {
        let servicios = 0, facturas = 0, ingresos = 0, inversiones = 0;
        locales.forEach(local => {
            const remoto = remotos.find(r => r.id === local.id);
            const especial = tipoServicioEspecial(local.id);
            if (!remoto && !especial) servicios++;
            const idsRemotos = new Set((remoto?.facturas || []).map(f => f.id));
            const perdidas = local.facturas.filter(f => !idsRemotos.has(f.id)).length;
            if (especial === 'ingresos') ingresos += perdidas;
            else if (especial === 'inversiones') inversiones += perdidas;
            else facturas += perdidas;
        });
        return { servicios, facturas, ingresos, inversiones };
    },

    /**
     * Guarda de la subida automática: lo local se compara con lo que ya hay en el Gist por el tamaño de su contenido (servicios y categorías, normalizados igual
     * en los dos lados; solo eso, sin hash ni configuración del respaldo). Si lo local pesa menos que `umbral` de lo remoto, una subida automática lo pisaría
     * con mucho menos datos (p. ej. tras borrar por error o abrir la app vacía): no es `segura`. La subida manual no usa esta guarda.
     * @param {any[]} locales @param {string[]} categoriasLocales @param {any[]} remotos @param {string[]} categoriasRemotas @param {number} [umbral]
     * @returns {{ segura: boolean, local: number, remoto: number }}
     */
    subidaAutomaticaSegura(locales, categoriasLocales, remotos, categoriasRemotas, umbral = 0.75) {
        const tamano = (servicios, categorias) => {
            try {
                const datos = ImportarExportar.normalizarDatos(servicios, categorias);
                return JSON.stringify({ servicios: datos.servicios, categorias: datos.categorias }).length;
            } catch {
                return JSON.stringify({ servicios, categorias }).length;
            }
        };
        const local = tamano(locales, categoriasLocales);
        const remoto = tamano(remotos, categoriasRemotas);
        return { segura: local >= remoto * umbral, local, remoto };
    },

    /** true si el respaldo declara una versión de esquema más nueva que la soportada. */
    esVersionMasNueva(datos) {
        const actual = SecurityAndUtils.SECURITY_LIMITS.SCHEMA_VERSION;
        const version = datos.version === '1.0' ? 1 : Number(datos.version);
        return datos.version !== undefined && (!Number.isFinite(version) || version > actual);
    },

    /** true si el hash coincide o no hay hash (versión 1); false si el archivo fue modificado o está dañado. */
    async hashCoincide(datos) {
        if (datos.hash === undefined) return true;
        const conBorrados = Array.isArray(datos.borrados) && datos.borrados.length > 0;
        const hash = await SecurityAndUtils.calcularHashSHA256({ servicios: datos.servicios, categorias: datos.categorias, ...(conBorrados ? { borrados: datos.borrados } : {}) });
        return hash === datos.hash;
    },

    // ── Fusión ────────────────────────────────────────────────
    /**
     * Fusiona `remotos` dentro de `locales` (MUTA `locales`) y cuenta lo agregado, actualizado y eliminado.
     * - Una factura en los dos lados se reemplaza por la remota si esta tiene `modificada` más nueva (sin `modificada` en ninguna: si cambió, gana la remota).
     * - `borrados` (el registro de los dos lados, ya unido): una factura anterior a su borrado no se agrega y, si está en `locales`, se elimina;
     *   un servicio borrado que se queda sin facturas también. Una factura modificada después del borrado se conserva.
     */
    fusionarServicios(locales, remotos, borrados = []) {
        const cuenta = { serviciosAgregados: 0, facturasAgregadas: 0, facturasActualizadas: 0, ingresosAgregados: 0, inversionesAgregadas: 0, inversionesActualizadas: 0, facturasEliminadas: 0, ingresosEliminados: 0, inversionesEliminadas: 0, serviciosEliminados: 0 };
        const idx = Sincronizacion.indice(borrados);
        Sincronizacion.sinBorrados(remotos, borrados).forEach(servicioRemoto => {
            const especial = tipoServicioEspecial(servicioRemoto.id);
            const servicioLocal = locales.find(s => s.id === servicioRemoto.id);
            if (!servicioLocal) {
                locales.push(servicioRemoto);
                if (especial === 'ingresos') cuenta.ingresosAgregados += servicioRemoto.facturas.length;
                else if (especial === 'inversiones') cuenta.inversionesAgregadas += servicioRemoto.facturas.length;
                else { cuenta.serviciosAgregados++; cuenta.facturasAgregadas += servicioRemoto.facturas.length; }
            } else {
                servicioRemoto.facturas.forEach(f => {
                    const idxLocal = servicioLocal.facturas.findIndex(fl => fl.id === f.id);
                    if (idxLocal === -1) {
                        servicioLocal.facturas.push(f);
                        if (especial === 'ingresos') cuenta.ingresosAgregados++;
                        else if (especial === 'inversiones') cuenta.inversionesAgregadas++;
                        else cuenta.facturasAgregadas++;
                        return;
                    }
                    const local = servicioLocal.facturas[idxLocal];
                    // con fecha en alguno de los dos lados gana la más nueva; sin fecha en ninguno, la remota
                    const remotaGana = (local.modificada || f.modificada) ? (f.modificada || '') > (local.modificada || '') : true;
                    if (remotaGana && cambioFactura(local, f)) {
                        servicioLocal.facturas[idxLocal] = f;
                        if (!especial) cuenta.facturasActualizadas++;
                        else if (especial === 'inversiones') cuenta.inversionesActualizadas++;
                    }
                });
            }
        });
        // lo borrado en otro dispositivo que acá sigue estando (aunque lo remoto ya no lo traiga)
        for (let i = locales.length - 1; i >= 0; i--) {
            const servicio = locales[i];
            const especial = tipoServicioEspecial(servicio.id);
            const vivas = servicio.facturas.filter(f => !Sincronizacion.estaMuerta(idx, servicio.id, f));
            const eliminadas = servicio.facturas.length - vivas.length;
            if (eliminadas) {
                servicio.facturas = vivas;
                if (especial === 'ingresos') cuenta.ingresosEliminados += eliminadas;
                else if (especial === 'inversiones') cuenta.inversionesEliminadas += eliminadas;
                else cuenta.facturasEliminadas += eliminadas;
            }
            if (!especial && !vivas.length && idx.has(claveBorrado(servicio.id))) {
                locales.splice(i, 1);
                cuenta.serviciosEliminados++;
            }
        }
        return cuenta;
    },

    /** Lo que cambiaría fusionar `remotos` en `locales`, sin tocar `locales`. */
    simularFusion(locales, remotos, borrados = []) {
        return ImportarExportar.fusionarServicios(JSON.parse(JSON.stringify(locales)), JSON.parse(JSON.stringify(remotos)), borrados);
    },

    /** ¿La cuenta de una fusión (o de su simulación) tiene algo distinto de cero? */
    hayCambios(diff) {
        return Object.values(diff).some(n => n > 0);
    },

    /**
     * Qué traería lo remoto frente a lo local: unión de los borrados de los dos lados (la que se guarda al combinar), la simulación de la fusión,
     * las categorías nuevas y lo que se perdería al reemplazar. `hayNovedades` = combinar cambiaría algo acá.
     * @param {{ servicios: any[], categorias: string[], borrados: import('./sincronizacion.js').Borrado[] }} local
     * @param {{ servicios: any[], categorias: string[], borrados?: import('./sincronizacion.js').Borrado[] }} remoto @param {Date} ahora
     */
    compararConRemoto(local, remoto, ahora) {
        const borrados = Sincronizacion.unirBorrados(local.borrados, remoto.borrados, ahora);
        const diff = ImportarExportar.simularFusion(local.servicios, remoto.servicios, borrados);
        const categoriasNuevas = ImportarExportar.categoriasNuevas(local.categorias, remoto.categorias).length;
        const perdidas = ImportarExportar.perdidasAlReemplazar(local.servicios, remoto.servicios);
        return { borrados, diff, categoriasNuevas, perdidas, hayNovedades: ImportarExportar.hayCambios(diff) || categoriasNuevas > 0 };
    },

    categoriasNuevas(actuales, remotas) {
        return (remotas || []).filter(c => !actuales.some(ca => mismaCategoria(ca, c)));
    },

    /** Lista de categorías resultante de combinar (ordenada) y cuántas se agregaron. */
    fusionarCategorias(actuales, remotas) {
        const nuevas = ImportarExportar.categoriasNuevas(actuales, Array.isArray(remotas) ? remotas : []);
        if (nuevas.length === 0) return { lista: actuales, agregadas: 0 };
        return { lista: [...actuales, ...nuevas].sort((a, b) => a.localeCompare(b)), agregadas: nuevas.length };
    },

    // ── Textos ────────────────────────────────────────────────
    /** '3 servicios, 10 facturas, 2 ingresos, 1 categoría' (omite lo que es cero). */
    describirContenido(servicios, categorias) {
        const normales = serviciosReales(servicios);
        const facturas = normales.reduce((a, s) => a + s.facturas.length, 0);
        const { ingresos, inversiones } = ImportarExportar.contar(servicios);
        const partes = [plural(normales.length, 'servicio', 'servicios')];
        if (facturas > 0) partes.push(plural(facturas, 'factura', 'facturas'));
        if (ingresos > 0) partes.push(plural(ingresos, 'ingreso', 'ingresos'));
        if (inversiones > 0) partes.push(plural(inversiones, 'inversión', 'inversiones'));
        if (categorias.length > 0) partes.push(plural(categorias.length, 'categoría', 'categorías'));
        return partes.join(', ');
    },

    /** Resume qué haría Combinar y qué haría Reemplazar al aplicar `remotos` sobre `locales`. */
    compararRespaldo(locales, remotos, categoriasActuales, categoriasRemotas, borrados = []) {
        // lo que combinar agregaría no incluye lo que un borrado deja muerto
        const vivos = Sincronizacion.sinBorrados(remotos, borrados);
        const idsLocales = new Set(locales.map(s => s.id));
        const soloEnRemoto = serviciosReales(vivos).filter(s => !idsLocales.has(s.id));
        const enAmbos = serviciosReales(vivos).filter(s => idsLocales.has(s.id));

        let facturasNuevas = 0;
        enAmbos.forEach(sRem => {
            const sLoc = locales.find(s => s.id === sRem.id);
            const idsLoc = new Set(sLoc.facturas.map(f => f.id));
            sRem.facturas.forEach(f => {
                if (!idsLoc.has(f.id)) facturasNuevas++;
            });
        });
        // registros de un servicio especial (ingresos, inversiones) que lo remoto trae y lo local no tiene
        const nuevosDe = id => {
            const idsLoc = new Set((locales.find(s => s.id === id)?.facturas || []).map(f => f.id));
            return (vivos.find(s => s.id === id)?.facturas || []).filter(f => !idsLoc.has(f.id)).length;
        };
        const ingresosNuevos = nuevosDe(SERVICIO_INGRESOS_ID);
        const inversionesNuevas = nuevosDe(SERVICIO_INVERSIONES_ID);
        const catsNuevas = ImportarExportar.categoriasNuevas(categoriasActuales, categoriasRemotas);
        const facturasEnNuevos = soloEnRemoto.reduce((a, s) => a + s.facturas.length, 0);

        const agregar = [];
        if (soloEnRemoto.length > 0) agregar.push(plural(soloEnRemoto.length, 'servicio nuevo', 'servicios nuevos'));
        if (facturasEnNuevos > 0) agregar.push(plural(facturasEnNuevos, 'factura nueva', 'facturas nuevas'));
        if (facturasNuevas > 0) agregar.push(plural(facturasNuevas, 'factura nueva en servicios existentes', 'facturas nuevas en servicios existentes'));
        if (ingresosNuevos > 0) agregar.push(plural(ingresosNuevos, 'ingreso nuevo', 'ingresos nuevos'));
        if (inversionesNuevas > 0) agregar.push(plural(inversionesNuevas, 'inversión nueva', 'inversiones nuevas'));
        if (catsNuevas.length > 0) agregar.push(plural(catsNuevas.length, 'categoría nueva', 'categorías nuevas'));

        const sim = ImportarExportar.simularFusion(locales, remotos, borrados);
        const eliminar = [];
        if (sim.serviciosEliminados > 0) eliminar.push(plural(sim.serviciosEliminados, 'servicio', 'servicios'));
        if (sim.facturasEliminadas > 0) eliminar.push(plural(sim.facturasEliminadas, 'factura', 'facturas'));
        if (sim.ingresosEliminados > 0) eliminar.push(plural(sim.ingresosEliminados, 'ingreso', 'ingresos'));
        if (sim.inversionesEliminadas > 0) eliminar.push(plural(sim.inversionesEliminadas, 'inversión', 'inversiones'));

        const partes = [];
        if (agregar.length > 0) partes.push(`Agrega ${agregar.join(', ')}`);
        if (sim.facturasActualizadas > 0) partes.push(sim.facturasActualizadas === 1 ? 'Se actualiza 1 factura' : `Se actualizan ${sim.facturasActualizadas} facturas`);
        if (sim.inversionesActualizadas > 0) partes.push(sim.inversionesActualizadas === 1 ? 'Se actualiza 1 inversión' : `Se actualizan ${sim.inversionesActualizadas} inversiones`);
        if (eliminar.length > 0) partes.push(`Elimina ${eliminar.join(', ')} (borrados en el otro dispositivo)`);

        const contenido = ImportarExportar.describirContenido(remotos, categoriasRemotas);
        const hayAlgo = serviciosReales(remotos).length > 0 || categoriasRemotas.length > 0 || !!remotos.find(s => s.id === SERVICIO_INGRESOS_ID)?.facturas.length;
        return {
            combinar: partes.length > 0 ? partes.join('. ') : 'No modifica nada',
            reemplazar: hayAlgo ? `Carga ${contenido}` : 'No modifica nada',
        };
    },
};
