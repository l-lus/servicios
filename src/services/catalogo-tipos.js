// ====================================================================
// CATÁLOGO DE TIPOS — fábrica común de los catálogos de tipos de un registro (ingresos, inversiones). Sin DOM.
// Cada catálogo es la fuente única de sus tipos: lista, pertenencia, datos de un registro, etiqueta y filtro.
// ====================================================================
/** @param {ReadonlyArray<{ id: string, etiqueta: string, emoji: string }>} tipos @param {string} [idPorDefecto] tipo que se asume cuando un registro no trae uno conocido (por defecto, el primero) */
export function crearCatalogoTipos(tipos, idPorDefecto = tipos[0].id) {
    const lista = Object.freeze(tipos.map(t => Object.freeze({ ...t })));
    const porDefecto = lista.find(t => t.id === idPorDefecto) || lista[0];
    const es = id => lista.some(t => t.id === id);
    const info = registro => lista.find(t => t.id === registro?.tipo) || porDefecto;
    return {
        lista,
        es,
        info,
        /** Etiqueta del tipo elegido como filtro, o '' si no hay filtro (todos). */
        etiqueta: id => lista.find(t => t.id === id)?.etiqueta || '',
        /** Registros del tipo `id`; con '' (o un tipo que no existe) devuelve todos. */
        filtrar: (registros, id) => (es(id) ? registros.filter(r => info(r).id === id) : registros),
    };
}
