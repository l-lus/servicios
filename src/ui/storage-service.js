import { preguntarMerge } from './resumen-merge.js';
import { EstadoApp } from '../services/estado-app.js';
import { StorageHelper } from '../core/almacenamiento.js';
import { STORAGE_KEYS } from '../core/constantes.js';
import { SecurityAndUtils } from '../core/seguridad.js';
import { ImportarExportar } from '../services/importar-exportar.js';
import { Sincronizacion } from '../services/sincronizacion.js';
import { esServicioEspecial } from '../services/estado-facturas.js';
import { ModalManager } from './gestor-modales.js';
import { RespaldoCifrado } from '../services/respaldo-cifrado.js';
import { FraseCifrado } from '../services/frase-cifrado.js';
import { FraseModal } from './frase-modal.js';

// ============================================================
// STORAGE SERVICE — persistencia, validación, import/export
// ============================================================
export class StorageService {
    constructor(app) {
        this.app = app;
        /** La instantánea de los datos al último guardado (ver Sincronizacion.sellarCambios). */
        this._base = Sincronizacion.instantanea([]);
    }

    // ── Getters de conveniencia ───────────────────────────────
    get servicios() { return EstadoApp.servicios; }
    set servicios(v) { EstadoApp.servicios = v; }
    get perfilActivo() { return EstadoApp.perfilActivo; }
    get borrados() { return EstadoApp.borrados; }
    set borrados(v) { EstadoApp.borrados = v; }
    get INGRESOS_ID() { return this.app.SERVICIO_INGRESOS_ID; }

    // ── Carga / guardado por perfil ───────────────────────────
    // Lo guardado se valida como cualquier dato de afuera (ImportarExportar.sanearGuardados). Si hubo que descartar algo, el texto original
    // queda en una clave de rescate (el próximo guardado pisa los datos) y se ofrece descargarlo.
    cargarDatosPerfilActivo() {
        try {
            const key = STORAGE_KEYS.DATOS_PERFIL(this.perfilActivo);
            const texto = StorageHelper.getItem(key);
            const crudo = StorageHelper.getObject(key, null);
            const { servicios, descartados } = ImportarExportar.sanearGuardados(crudo);
            this.servicios = servicios;
            this.borrados = Sincronizacion.sanearBorrados(StorageHelper.getObject(STORAGE_KEYS.BORRADOS(this.perfilActivo), []));
            this.adoptarEstado();
            const ilegible = !!texto && crudo === null;
            if (descartados > 0 || ilegible) this._avisarDatosDescartados(texto, ilegible ? 0 : descartados);
            this.app.historial_mgr.inicializarHistorial();
        } catch (error) {
            console.error('Error al cargar datos del perfil:', error);
            this.servicios = [];
            this.borrados = [];
            this.adoptarEstado();
            this.app.historial_mgr.inicializarHistorial();
        }
    }

    /** Lo que hay ahora pasa a ser la referencia para detectar cambios propios: lo que viene de afuera (combinar, reemplazar) ya trae sus fechas y no se vuelve a sellar. */
    adoptarEstado() {
        this._base = Sincronizacion.instantanea(this.servicios);
    }

    /** @param {string} texto lo guardado, tal cual estaba @param {number} descartados 0 = no se pudo leer nada */
    _avisarDatosDescartados(texto, descartados) {
        const perfil = this.perfilActivo;
        StorageHelper.setItem(STORAGE_KEYS.DATOS_RESCATE(perfil), texto, false, { silencioso: true });
        const que = descartados > 0
            ? `${this.app.utils.plural(descartados, 'elemento guardado no era válido y no se cargó', 'elementos guardados no eran válidos y no se cargaron')}`
            : 'Los datos guardados no se pudieron leer';
        this.app.ui.mostrarToast(`${que}. Se conservó una copia sin tocar`, 'warning', 15000, null,
            { label: 'Descargar copia', fn: () => this.app.utils.descargarBlob(texto, `servicios_rescate_${perfil}.json`, 'application/json') });
    }

    guardarDatosPerfilActivo() {
        try {
            // Fecha de modificación de lo cambiado y registro de lo borrado desde el último guardado
            const sellado = Sincronizacion.sellarCambios(this._base, this.servicios, this.borrados, new Date());
            this.borrados = sellado.borrados;
            this._base = sellado.base;
            const key = STORAGE_KEYS.DATOS_PERFIL(this.perfilActivo);
            const ok = StorageHelper.setItem(key, this.servicios);
            if (ok) StorageHelper.setItem(STORAGE_KEYS.BORRADOS(this.perfilActivo), this.borrados);
            // Auto-subida a Gist (si está habilitada)
            if (ok && this.app.gist) this.app.gist.subirAuto();
        } catch (error) {
            console.error('Error al guardar datos del perfil:', error);
            this.app.ui.mostrarToast('Error al guardar datos', 'error');
        }
    }

    guardarDatos() {
        try {
            this.guardarDatosPerfilActivo();
        } catch (error) {
            console.error('Error al guardar datos:', error);
            this.app.ui.mostrarToast('Error al guardar datos', 'error');
        }
    }

    // ── Espacio disponible ────────────────────────────────────
    verificarEspacioDisponible() {
        try {
            const tamaño = new Blob([JSON.stringify(this.servicios)]).size;
            const tamañoMB = tamaño / (1024 * 1024);
            return { tamaño: tamañoMB, tamañoBytes: tamaño, advertencia: tamañoMB > 3, critico: tamañoMB > 4.5 };
        } catch {
            return { tamaño: 0, tamañoBytes: 0, advertencia: false, critico: false };
        }
    }

    // La validación y normalización de datos externos vive en ImportarExportar (services/importar-exportar.js).

    // Archivo de exportación: versión de esquema + hash de integridad.
    async _construirExportacion() {
        return ImportarExportar.armarRespaldo(this.servicios, this.app.categoria.getCategorias(), new Date(), null, this.borrados);
    }

    // Verifica versión y hash de un archivo importado. Devuelve false si el
    // usuario decide no continuar.
    async _verificarArchivo(datos) {
        if (ImportarExportar.esVersionMasNueva(datos)) {
            const continuar = await ModalManager.confirmar(
                `El archivo es de una versión más nueva (${SecurityAndUtils.limpiarTexto(String(datos.version), 20)}). Puede haber incompatibilidades. ¿Continuar?`,
                'Continuar', '#icon-help', { titulo: 'Versión detectada' }
            );
            if (!continuar) return false;
        }
        await this.advertirIntegridad(datos, 'El archivo');
        return true;
    }

    // El hash detecta archivos editados a mano o dañados. No impide
    // restaurar (la validación de estructura ya protege los datos): solo
    // avisa para que el usuario revise lo importado.
    async advertirIntegridad(datos, origen) {
        if (await ImportarExportar.hashCoincide(datos)) return true;
        this.app.ui.mostrarToast(`${origen} fue modificado o está dañado (la verificación de integridad no coincide). Revisá los datos importados`, 'warning', 6000);
        return false;
    }

    // ── Exportar ──────────────────────────────────────────────
    /** Con `cifrar` el archivo se guarda como un sobre cifrado con la frase (en vez del JSON en claro). @param {{ rango?: { desde?: string, hasta?: string } | null, cifrar?: boolean }} [opciones] */
    async exportarDatos({ rango = null, cifrar = false } = {}) {
        try {
            let servicios = this.servicios, categorias = this.app.categoria.getCategorias();
            if (rango) ({ servicios, categorias } = ImportarExportar.recortarPorRango(servicios, categorias, rango.desde, rango.hasta));
            const datos = await ImportarExportar.armarRespaldo(servicios, categorias, new Date(), rango, rango ? [] : this.borrados);
            const sufijo = !rango ? this.app.utils.obtenerFechaLocal()
                : (rango.desde && rango.hasta ? `${rango.desde}_${rango.hasta}` : (rango.desde ? `desde_${rango.desde}` : `hasta_${rango.hasta}`));
            let contenido = JSON.stringify(datos, null, 2);
            let nombre = `servicios_${sufijo}.json`;
            if (cifrar) {
                const sellado = await RespaldoCifrado.sellar(datos, FraseCifrado.actual());
                if ('error' in sellado) { this.app.ui.mostrarToast(`No se pudo cifrar: ${sellado.error}`, 'error'); return; }
                contenido = sellado.texto;
                nombre = `servicios_${sufijo}.cifrado.json`;
            }
            this.app.utils.descargarBlob(contenido, nombre, 'application/json');
            this.app.ui.mostrarToast(`${rango ? 'Respaldo parcial exportado' : 'Datos exportados correctamente'}${cifrar ? ' (cifrado)' : ''}`, 'success');
        } catch (error) {
            console.error('Error al exportar:', error);
            this.app.ui.mostrarToast('Error al exportar datos', 'error');
        }
    }

    // ── Importar ──────────────────────────────────────────────
    importarDatos(modo = 'reemplazar') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json';

        input.addEventListener('change', (e) => {
            const file = /** @type {HTMLInputElement} */ (e.target).files?.[0];
            if (!file) return;
            const maxBytes = SecurityAndUtils.SECURITY_LIMITS.MAX_JSON_SIZE;
            if (file.size > maxBytes) {
                this.app.ui.mostrarToast(`Archivo demasiado grande (máx ${maxBytes / (1024 * 1024)}MB)`, 'error'); return;
            }
            if (!file.name.endsWith('.json')) {
                this.app.ui.mostrarToast('Solo se permiten archivos .json', 'error'); return;
            }
            const reader = new FileReader();
            reader.onload = async (event) => {
                try {
                    const crudo = await this._leerArchivo(/** @type {string} */ (reader.result));
                    if (!crudo) return;
                    if (!(await this._verificarArchivo(crudo))) return;
                    const datos = ImportarExportar.normalizarDatos(crudo.servicios, crudo.categorias, crudo.borrados);

                    const elegido = await preguntarMerge({
                        origen: file.name,
                        locales: this.servicios, categoriasLocales: this.app.categoria.getCategorias(),
                        remotos: datos.servicios, categoriasRemotas: datos.categorias, borrados: this.compararConRemoto(datos).borrados,
                        modoInicial: modo, rango: crudo.rango && typeof crudo.rango === 'object' ? crudo.rango : null,
                    });
                    if (elegido) this._aplicarImportacion(elegido, datos, crudo);
                } catch (error) {
                    console.error('Error al importar:', error);
                    this.app.ui.mostrarToast('Error al importar: ' + error.message, 'error');
                }
            };
            reader.onerror = () => this.app.ui.mostrarToast('Error al leer el archivo', 'error');
            reader.readAsText(file);
        });

        input.click();
    }

    /**
     * Texto de un archivo importado → respaldo. Un archivo cifrado se abre con la frase guardada; si falta o no lo abre, se pide la frase de ese archivo.
     * La pedida vale solo para ese archivo, salvo que se active «Recordar en este navegador»: ahí pasa a ser la de la app (viene activado si no había
     * ninguna, para no reemplazar sin querer la guardada). Devuelve null si la persona cancela; los errores de formato salen como Error con mensaje legible.
     * @param {string} texto
     */
    async _leerArchivo(texto) {
        const habiaFrase = FraseCifrado.disponible();
        const detalle = habiaFrase ? 'Reemplaza la frase guardada. Sin activar, se usa solo para este archivo.' : 'Sin activar, la frase se usa solo para este archivo.';
        /** @type {{ frase: string, recordar: boolean } | null} */
        let pedida = null;
        let abierto = await RespaldoCifrado.abrir(texto, FraseCifrado.actual());
        while ('error' in abierto && ['sin-frase', 'frase', 'descifrado'].includes(abierto.codigo)) {
            const motivo = abierto.codigo === 'sin-frase'
                ? 'El archivo está cifrado. Ingresá la frase con que se exportó.'
                : 'La frase no abre este archivo (es otra, o el archivo fue alterado). Probá con la frase correcta.';
            pedida = await FraseModal.pedir(motivo, { recordar: pedida?.recordar ?? !habiaFrase, detalle });
            if (!pedida) return null;
            abierto = await RespaldoCifrado.abrir(texto, pedida.frase);
        }
        if ('error' in abierto) throw new Error(abierto.error);
        if (abierto.cifrado && pedida?.recordar && !FraseCifrado.guardar(pedida.frase, true)) this.app.ui.mostrarToast('No se pudo guardar la frase en este navegador', 'warning');
        return abierto.datos;
    }

    // ── Merge helpers ─────────────────────────────────────────
    /** Qué traería lo remoto (`{ servicios, categorias, borrados }`) frente a lo que hay acá: ver ImportarExportar.compararConRemoto. */
    compararConRemoto(remoto) {
        return ImportarExportar.compararConRemoto({ servicios: this.servicios, categorias: this.app.categoria.getCategorias(), borrados: this.borrados }, remoto, new Date());
    }

    _aplicarImportacion(modo, datos, crudo = null) {
        const cats = Array.isArray(datos.categorias) ? datos.categorias : [];
        if (modo === 'combinar') {
            const { borrados } = this.compararConRemoto(datos);
            const cuenta = ImportarExportar.fusionarServicios(this.servicios, datos.servicios, borrados);
            const { serviciosAgregados, facturasAgregadas, facturasActualizadas, ingresosAgregados, inversionesAgregadas, inversionesActualizadas, facturasEliminadas, ingresosEliminados, inversionesEliminadas, serviciosEliminados } = cuenta;
            const categoriasAgregadas = this.app.gist.mergeCategorias(datos.categorias);
            this.borrados = borrados;
            // lo fusionado ya trae sus fechas: no se vuelve a sellar como cambio propio
            this.adoptarEstado();
            if (!ImportarExportar.hayCambios(cuenta) && !categoriasAgregadas) {
                this.app.ui.mostrarToast('No hay datos nuevos para agregar', 'info'); return;
            }
            const partes = [];
            if (serviciosAgregados > 0) partes.push(this.app.utils.plural(serviciosAgregados, 'servicio', 'servicios'));
            if (facturasAgregadas > 0) partes.push(this.app.utils.plural(facturasAgregadas, 'factura nueva', 'facturas nuevas'));
            if (facturasActualizadas > 0) partes.push(this.app.utils.plural(facturasActualizadas, 'actualizada', 'actualizadas'));
            if (ingresosAgregados > 0) partes.push(this.app.utils.plural(ingresosAgregados, 'ingreso nuevo', 'ingresos nuevos'));
            if (inversionesAgregadas > 0) partes.push(this.app.utils.plural(inversionesAgregadas, 'inversión nueva', 'inversiones nuevas'));
            if (inversionesActualizadas > 0) partes.push(this.app.utils.plural(inversionesActualizadas, 'inversión actualizada', 'inversiones actualizadas'));
            if (categoriasAgregadas > 0) partes.push(this.app.utils.plural(categoriasAgregadas, 'categoría', 'categorías'));
            if (facturasEliminadas > 0) partes.push(this.app.utils.plural(facturasEliminadas, 'factura eliminada', 'facturas eliminadas'));
            if (ingresosEliminados > 0) partes.push(this.app.utils.plural(ingresosEliminados, 'ingreso eliminado', 'ingresos eliminados'));
            if (inversionesEliminadas > 0) partes.push(this.app.utils.plural(inversionesEliminadas, 'inversión eliminada', 'inversiones eliminadas'));
            if (serviciosEliminados > 0) partes.push(this.app.utils.plural(serviciosEliminados, 'servicio eliminado', 'servicios eliminados'));
            this.app.utils.postGuardado('importar (combinar)');
            this.app.ui.mostrarToast(`Importado: ${partes.join(', ')}`, 'success');
        } else {
            this.servicios = datos.servicios;
            // queda igual que lo remoto: también su registro de borrados, y lo que se pierde acá no cuenta como borrado propio
            this.borrados = datos.borrados ?? [];
            this.adoptarEstado();
            this.app.categoria.saveCategorias(cats);
            if (crudo) ImportarExportar.aplicarConfigImportada(crudo);
            this.app.utils.postGuardado('importar (reemplazar)');
            const resumen = ImportarExportar.describirContenido(datos.servicios, cats);
            this.app.ui.mostrarToast(`Restaurados: ${resumen}`, 'success');
        }
    }

    async limpiarDatos(tipo = 'todo') {
        const mensajes = {
            todo: '¿Estás seguro de eliminar TODOS los datos? (servicios, facturas, ingresos, inversiones y categorías)',
            servicios: '¿Estás seguro de eliminar todos los servicios y sus facturas? Los ingresos, las inversiones y las categorías se conservarán.',
            facturas: '¿Estás seguro de eliminar todas las facturas de todos los servicios? Los servicios se conservarán vacíos.',
            ingresos: '¿Estás seguro de eliminar todos los ingresos registrados?',
            inversiones: '¿Estás seguro de eliminar todas las inversiones registradas?',
            categorias: '¿Estás seguro de eliminar todas las categorías?'
        };

        const toasts = {
            todo: 'Todos los datos han sido eliminados',
            servicios: 'Todos los servicios han sido eliminados',
            facturas: 'Todas las facturas han sido eliminadas',
            ingresos: 'Todos los ingresos han sido eliminados',
            inversiones: 'Todas las inversiones han sido eliminadas',
            categorias: 'Todas las categorías han sido eliminadas'
        };

        // Borrar todo ofrece, si hay algo que olvidar, sumar la frase de cifrado y la conexión con el Gist (desmarcado: no se pierde sin querer)
        const hayQueOlvidar = tipo === 'todo' && (FraseCifrado.actual() !== '' || !!this.app.gist?.hayConexion());
        const { confirmado, marcada: olvidarSecretos } = hayQueOlvidar
            ? await ModalManager.confirmarConCasilla(mensajes.todo, 'Borrar', '#icon-trash', {
                titulo: 'Eliminar datos',
                casilla: {
                    titulo: 'Olvidar también la frase y la conexión con el Gist',
                    detalle: 'Borra de este navegador la frase de cifrado y el token de GitHub, y desvincula este perfil de su Gist. El Gist no se borra.'
                }
            })
            : { confirmado: await ModalManager.confirmar(mensajes[tipo] || mensajes.todo, 'Borrar', '#icon-trash', { titulo: 'Eliminar datos' }), marcada: false };
        if (!confirmado) return;

        if (olvidarSecretos) {
            FraseCifrado.olvidar();
            this.app.gist?.olvidarConexion();   // antes de guardar: sin vínculo, el guardado no sube los datos vacíos al Gist
        }
        if (tipo === 'todo') {
            EstadoApp.servicios = [];
            this.app.categoria.saveCategorias([]);
        } else if (tipo === 'servicios') {
            // Eliminar todos los servicios excepto los especiales (ingresos, inversiones)
            EstadoApp.servicios = EstadoApp.servicios.filter(s => esServicioEspecial(s.id));
        } else if (tipo === 'facturas') {
            // Vaciar facturas de todos los servicios normales (no los especiales)
            EstadoApp.servicios = EstadoApp.servicios.map(s => {
                if (esServicioEspecial(s.id)) return s;
                return { ...s, facturas: [] };
            });
        } else if (tipo === 'ingresos' || tipo === 'inversiones') {
            // Vaciar el servicio especial correspondiente
            const servicioEspecial = EstadoApp.servicios.find(s => s.id === (tipo === 'ingresos' ? this.app.SERVICIO_INGRESOS_ID : this.app.SERVICIO_INVERSIONES_ID));
            if (servicioEspecial) {
                servicioEspecial.facturas = [];
            }
        } else if (tipo === 'categorias') {
            // Limpiar categorías y quitar la categoría asignada a los servicios
            this.app.categoria.saveCategorias([]);
            EstadoApp.servicios = EstadoApp.servicios.map(s => ({ ...s, categoria: '' }));
        }

        const etiquetas = { todo: 'todos los datos', servicios: 'servicios', facturas: 'facturas', ingresos: 'ingresos', inversiones: 'inversiones', categorias: 'categorías' };
        this.app._postGuardado(`borrar ${etiquetas[tipo] || etiquetas.todo}`);
        this.app.historial_mgr.actualizarBotones();
        // Deshacer devuelve los datos, no la frase ni la conexión
        this.app.toastConDeshacer(olvidarSecretos ? `${toasts.todo}, junto con la frase de cifrado y la conexión con el Gist` : (toasts[tipo] || toasts.todo));
    }
}
