# Arquitectura — Servicios

**Modelo:** el proyecto *horarios* (capas `data → core → services → ui → main.js`, grafo acíclico verificado por tests, sin build).

## Principios
1. **Sin build:** ES Modules nativos (`<script type="module" src="src/main.js">`).
2. **Capas con dependencias solo hacia abajo** (`data` < `core` < `services` < `ui` < `main.js`), verificado por `tests/architecture.test.mjs`. Sin ciclos.
3. **`services/` no toca el DOM**; habla con la UI por `EventosApp` (bus), puertos de formulario y callbacks `notify`.
4. **Offline-first:** todo archivo de `src/` y `assets/` va en `urlsToCache` de `sw.js` (lo regenera `npm run release`).
5. `core/` no conoce a la app: lo que necesita se inyecta (`StorageHelper.setProfileKeyResolver`).

## Estructura actual
```
index.html  sw.js  package.json  tsconfig.json  scripts/{release.mjs,servidor.py,publicar.mjs,sin-comentarios.mjs,e2e/}  tests/  docs/
assets/{manifest.json, icons/, fonts/, styles/{tokens,base,vistas,menus-modales,utilidades-responsivo}.css}
src/main.js
src/data/   fondos (catálogo de ilustraciones SVG para la tarjeta de resumen)
src/core/   secretos (la frase de cifrado: solo en la sesión o, con «recordar», en el navegador), cifrado (sobre AES-GCM con frase: PBKDF2-SHA-256 y sal propia de cada destino; sin DOM, `crypto` inyectable), dom ($, $$, formulario, selectPorId, delegado, valorDe, alClic; consultas `esEscritorio`, `esPunteroFino` y `esPWAInstalada`), catalogo (`siguienteEnCiclo`, `catalogoCiclico` y `opcionGuardada`: el ciclo, la etiqueta, la validación y la lectura cacheada de toda opción que se recorre con un botón —estilos, temas, posición, modo de animación, fondos—), temas (TEMAS y ENFASIS: el énfasis es de cada perfil, `<html data-enfasis>` y `--c-enfasis` en tokens.css), estilo-calendario, estilo-tarjeta, posicion-header (PosicionHeader: arriba/abajo/izquierda/derecha), preferencias, recarga,
            busqueda-texto, fechas (`esFechaISO` valida las fechas que vienen de afuera), formato (`formatearFechaHora` para «dd/mm/aaaa hh:mm»), html, constantes, eventos (EventosApp),
            seguridad (SecurityAndUtils: límites, `limpiarTexto` para texto de afuera —sin lista negra de símbolos: el escape lo hace `html`—, ids y hash), almacenamiento (StorageHelper), movimiento (Movimiento),
            debounce, tema-inicial (script clásico anti-parpadeo y pantalla de carga)
src/ui/     campo-frase, frase-modal (la frase de cifrado: campo común y modal al importar), calendario-vista, vista-previa, atajos (Atajos: la tarjeta de atajos rápidos y su selector; recibe solo las acciones que dispara), personalizacion (Personalizacion: las tres vistas previas —tarjeta de resumen, calendario, tema y énfasis—; recibe solo `alCambiar`), header-posicion (reubicar el encabezado arrastrándolo), transicion-layout (desliza encabezado y tarjetas al cruzar un corte de ancho), tarjeta-fondos, popups, iconos-animados, recarga-gesto,
            orden-tarjetas, arrastre, bienvenida-modal, reporte-modal, centro-respaldo (CentroRespaldo: el modal único de Respaldo y sincronización —archivo, Gist, frase y automática—; recibe solo gist, storage, categorías y el aviso), scroll (`_revelarDesplegado`: un desplegable recién abierto que queda tapado se lleva a la vista),
            resumen-merge, ayuda-buscador, gestor-temas, aviso-actualizacion, animaciones (Anim), gestos (`registrarSwipe`, `vibrar`: toda vibración pasa por ahí; `alMantener`: mantener presionado un botón dispara otra acción y descarta el clic al soltar),
            toast, gestor-modales (ModalManager/BackNav; `confirmar` y `confirmarConCasilla`, que suma una casilla opcional a la confirmación), custom-select, instalador-pwa,
            gestion-servicios (orquestador), vista-servicios, listeners-app, servicio-service y:
            factura-service, ingreso-service, menu-contextual, categoria-service, estadisticas-service,
            ui-manager, utils-service, perfil-service, calculador-service, gist-service (GistService: subir, bajar, automática y novedades; avisa con 'gist:estado'),
            historial-manager, storage-service
src/services/  atajos (normalizarAtajos, alternarAtajo: la lista de atajos de cada perfil; puro), textos-respaldo (qué dice cada fila de Respaldo y sincronización: `resumenCifrado`, `estadoGist`; puro), frase-cifrado (FraseCifrado: la frase de la app; al cambiarla u olvidarla descarta la clave derivada en memoria), respaldo-cifrado (RespaldoCifrado: sellar y abrir el respaldo cifrado; sin lanzar),
               sincronizacion (Sincronizacion: `modificada` por factura y registro de borrados `{servicio, id, fecha}`; `sellarCambios` los deduce comparando con la última instantánea, así que cubre borrar, «Limpiar datos» y deshacer sin hooks; `sinBorrados`/`estaMuerta` los aplican; los borrados vencen a los 90 días; puro)
               cliente-gist (ClienteGist: descargar, leer y escribir el Gist con `fetch` inyectado; `evaluarSubidaAutomatica` decide si la subida automática puede pisar el Gist; sin lanzar), calendario-vencimientos, resumen-anual, reporte-datos, reporte-html, orden-cards (`sumarTarjetasNuevas`: una tarjeta nueva entra en la columna de la anterior sin desarmar el diseño guardado; todos puros)
               estado-facturas (EstadoFacturas: estado, última factura, filtro y orden)
               catalogo-tipos (`crearCatalogoTipos`: fábrica de catálogos de tipos —lista, pertenencia, datos de un registro, etiqueta y filtro—)
               tipos-ingreso (`TIPOS_INGRESO`: catálogo único de tipos de ingreso —id, etiqueta, emoji—; `infoTipoIngreso`, `filtrarPorTipoIngreso`, `etiquetaFiltroIngreso`; la lista de ingresos, el importador, el filtro de estadísticas individuales y los reportes lo usan; un tipo nuevo se suma ahí y en los `<option>` de los formularios de ingreso)
               tipos-inversion (`TIPOS_INVERSION`: catálogo único de tipos de inversión; las opciones de los selects se arman por JS desde él, así que un tipo nuevo es una línea)
               inversiones (`Inversiones`: estado, interés, rendimiento y TNA, separar activas y cobradas, filtrar, resúmenes por período y filas de resumen compartidas; `CAMPOS_INVERSION`)
               resumen-mes (ResumenMes: resumen, borde, detalle y estadísticas mensuales)
               importar-exportar (ImportarExportar: validación, respaldo con preferencias CONFIG_RESPALDO, hash, fusión —gana la `modificada` más nueva y aplica los borrados— y comparación con lo remoto: `compararConRemoto`)
               — puros: reciben `hoy` y los datos; probados en tests/*.test.mjs sin DOM
```

## Diagnóstico inicial (antes de migrar)
- `app.js` de 6.545 líneas en un IIFE; 13 clases que recibían `app` y lo usaban ~430 veces (`this.app.*`).
- `GestionServicios`: ~100 métodos, casi la mitad pasamanos (`foo(){ this.x.foo() }`).
- Dominio mezclado con DOM (`obtenerEstadoFactura` devolvía HTML), 30 `innerHTML` con escape manual, sin tests/tipos/CI.

## Plan
| Fase | Contenido | Estado |
|---|---|---|
| 1 | Módulos ES, `package.json`, tests de arquitectura, `release`, CI | ✅ |
| 2 | Extraer `core/` y utilidades genéricas de `ui/`; quitar `window.app` | ✅ |
| 3 | Dominio en `services/` sin DOM + tests: `EstadoFacturas`, `ResumenMes`, `ImportarExportar`, `Calculadora`, `ReportesTexto`, `GestorPerfiles`, `PilaHistorial` y el store `EstadoApp` | ✅ |
| 4 | `GestionServicios` (2.146 → 493 líneas): 75 pasamanos eliminados; vistas en `VistaServicios`, `ListenersApp`, `ServicioService` | ✅ |
| 5 | Hecho: `core/html.js` (`html```, `montar`, Trusted Types en la CSP), import/restore único (`ImportarExportar` + `CONFIG_RESPALDO`), CSS en 5 capas, versión dinámica, e2e en Firefox, `tsconfig.json`, `servidor.py` endurecido. Aviso de actualización con progreso (`aviso-actualizacion.js`, `instalador-pwa.js`, `sw.js` como en *horarios*). Todas las plantillas usan `html`` (escape automático; `crudo()` solo en lista blanca con test). Push de vencimientos: ver [PUSH-VENCIMIENTOS.md](PUSH-VENCIMIENTOS.md) | 🔶 |

## Funciones tomadas de Horarios
Aviso de actualización con progreso · ayuda con buscador · búsqueda sin acentos · 8 temas de color y 8 énfasis (por perfil) · calendario de vencimientos con estilo y variante de los días (`data-estilo/familia/variante-calendario`; los ids de una sola pieza de antes se convierten al cargar y al restaurar), popup flotante al pasar el mouse y cambio de mes con rueda ·
vista previa en vivo (`VistaPrevia`, con vistas resumen ⇄ calendario ⇄ tema registradas con `registrarVista`/`definirOrden`; el tema se elige con círculos —uno o más grupos con título, en una sola fila en el celular— y sin velo) · fondos ilustrados SVG y estructura de estilo para la tarjeta de resumen · header flotante tipo píldora al hacer scroll en PC (solo arriba) · encabezado reubicable (mantener y arrastrar a un borde: arriba, abajo y, en PC, a los costados; mantener y soltar sin mover abre la personalización del tema) · animación de cambio de layout móvil ⇄ escritorio · pantalla de carga inicial (`html.cargando`) y gesto de recarga con fundido (`RecargaGesto`) ·
íconos animados (`IconosAnimados`) y llamado de atención de instalación PWA · modal de perfiles con alta colapsable flotante ·
reportes HTML · respaldo por rango, preferencias (`CONFIG_RESPALDO`) y resumen previo al merge · estadísticas anuales · bienvenida · disposición orgánica de 2 o 3 columnas en PC y orden independiente en móvil ·
tokens de diseño (Inter, escalas de texto/espacio/radios, colores). Pendiente: [avisos push](PUSH-VENCIMIENTOS.md).

## Tipos
`npm run typecheck` ejecuta `tsc` (`checkJs`, `strictNullChecks`, `noImplicitReturns`, `noUnusedLocals`, ver `tsconfig.json`) sobre todo `src/`, sin emitir nada, y corre también en el CI. Convenciones que mantienen el chequeo en cero:
- Elementos del DOM: `$` (campo), `$$` (lista), `formulario`, `selectPorId`, `delegado` (delegación de eventos) y `valorDe` (valor del campo de un evento), todos de `core/dom.js`. Nada de `document.getElementById` ni `e.target.closest` sueltos en `ui/` (lo vigila un test).
- Fechas: `restaFechas` y `diasHasta` de `core/fechas.js` en lugar de restar `Date`.
- Dominio: `Servicio` y `Factura` (typedefs en `services/estado-app.js`).
- Parámetros con valor por defecto `null`: anotarlos con `@param` para que no se infiera `null` como único tipo.

## Verificación
- `npm run typecheck`: tipos con `tsc` (sin errores).
- `npm test`: arquitectura (capas —services sin `document`, `matchMedia`, `getComputedStyle` ni `requestAnimationFrame`—, ciclos, imports sin usar, precache, CSP/Trusted Types, CSS, cortes de `CORTES_LAYOUT` iguales a los `@media`, `.hidden` en lugar de `style.display`, IDs del DOM), service worker (instalación, limpieza de cachés propias, modo sin conexión; `tests/service-worker.test.mjs` ejecuta `sw.js` en un contexto simulado), servidor de desarrollo y dominio sin DOM.
- `npm run e2e`: Firefox headless por WebDriver BiDi; recorre menús, modales, altas, búsqueda, orden, calculadora y undo/redo y falla (sale con código 1) si el guion se corta o hay errores o avisos en la consola. Sirve para comparar contra otra versión (`node scripts/e2e/navegador.mjs <carpeta> scripts/e2e/flujos.mjs` y `diff`).
- `npm run publicar [-- <carpeta>]`: copia lo commiteado al repo de producción (por defecto `../servicios-production`) sin los comentarios de JS (con el compilador de TypeScript), CSS y HTML (`scripts/sin-comentarios.mjs`, con test), sin `tsconfig.json` ni `.github/`; borra allá lo que ya no existe, corre el e2e de Firefox sobre la copia y, si pasa, commitea. No publica con cambios sin commitear (acá o allá) ni sin navegador.

## Dónde poner código nuevo
- Catálogos estáticos sin lógica → `src/data/`.
- Función pura sin dominio ni DOM → `src/core/`.
- Regla de negocio, cálculo, API externa → `src/services/` (sin `document`).
- DOM, modales, eventos → `src/ui/`.
- Todo `.js` nuevo: import con extensión `.js` y `npm run release`.
- **Un commit local por cada cambio / punto tocado**: cada ajuste, funcionalidad o corrección lleva su propio commit individual (sin `git push`) tras correr `npm run release` y `npm test`.

## Inversiones (servicio especial)

- Es un servicio especial más, como Ingresos (`SERVICIO_INVERSIONES_ID`, nombre «Inversiones»): cada inversión es un registro de `servicio.facturas`, así que sincronización, respaldo, importación, deshacer y borrado por tipo la tratan sin código aparte. Campos: `monto` = capital, `fecha` = **vencimiento**, `pagada` = cobrada (`fechaPago` = fecha de cobro), `tipo` (catálogo `tipos-inversion`), `moneda`, y opcionales `inicio`, `entidad`, `tipoNombre` (nombre propio de una inversión «Otra», p. ej. «Bono CER»: no hay lista, los nombres salen de las propias inversiones y alimentan las sugerencias y el filtro de estadísticas; se compara sin distinguir mayúsculas ni acentos y se canoniza a la grafía ya existente), `montoFinal` (estimado a recibir; vacío en un plazo fijo UVA, se muestra «A calcular») y `montoCobrado` (lo realmente cobrado). El estado (activa, vencida, cobrada) se deriva siempre, nunca se guarda.
- Un servicio especial **no es un servicio de facturas**: `estado-facturas.js` exporta `esServicioEspecial`, `tipoServicioEspecial`, `serviciosReales` (sin Ingresos ni Inversiones) y `sinInversiones` (para los recorridos que cuentan Ingresos). Un vencimiento de inversión activo es «no pagado»: si se leyera como factura ensuciaría pendientes, colores y calendario. Nadie compara a mano contra `SERVICIO_INGRESOS_ID`/`SERVICIO_INVERSIONES_ID` (lo vigila `architecture.test.mjs`); `servicios-especiales.test.mjs` prueba que con inversiones cargadas nada de lo existente cambia.
- Sincronización e importación: `sincronizacion.firma` y `importar-exportar.cambioFactura` incluyen `CAMPOS_INVERSION`; sin eso, editar solo el monto a recibir, el cobrado o la entidad no se sellaría como modificación ni se fusionaría entre dispositivos. La firma suma esos campos solo si el registro tiene alguno, para que la de las facturas de siempre no cambie. El importador acepta esos campos únicamente en el servicio de inversiones. Los conteos (`contar`, `perdidasAlReemplazar`, `fusionarServicios`, `compararRespaldo`) llevan las inversiones aparte, igual que los ingresos.
- UI: `InversionService` (`ui/inversion-service.js`) no recibe `app`: recibe un objeto con lo que usa, y conecta sus propios eventos con `enlazar()`. El ítem de la lista y el modal de registros siguen el patrón de Ingresos; no hay tarjeta propia. Se activa con la preferencia `INVERSIONES_HABILITADO` (viaja en el respaldo). Las estadísticas mensual, anual e individual muestran un bloque aparte armado con `Inversiones.filasResumen`; el campo «Tipo» de las individuales se rearma según el servicio (ingreso o inversión). No se seleccionan en la calculadora flotante ni entran en el resumen del mes. En el calendario, `construirMes(..., { inversiones: true })` suma a cada celda las inversiones **sin cobrar** (`celda.inversiones`) y cuenta `resumen.inversiones`; no cambian `clase` (el color del día es el de su factura más urgente) ni los totales. La vista las marca con un rombo propio (`.calendario-dia-inversion`, arriba a la izquierda; la esquina derecha es del puntito de varias facturas) y usa `data-items` (todo lo abrible) aparte de `data-n` (solo facturas, lo que pinta los estilos): así los cuatro estilos y sus variantes no se tocan y un día solo con inversiones es clickeable sin pintarse como factura. Popup y detalle del día comparten `_filasDia`: con facturas e inversiones juntas, cada grupo lleva su subtítulo.

## Cifrado y secretos
Lo que sale de la app (Gist y archivos exportados) puede llevar montos de facturas, ingresos (recibos de sueldo) e inversiones, así que se cifra:
- **Gist: cifrado obligatorio.** `GistService` (UI: modal, avisos y datos del perfil; la API y las decisiones están en `services/cliente-gist.js`) solo sube el texto que devuelve `RespaldoCifrado.sellar` (sobre AES-GCM-256, clave PBKDF2-SHA-256 con 600 000 iteraciones de la frase, sal propia de cada Gist, IV nuevo en cada subida). Sin frase válida no se sube nada. Un Gist viejo en claro se lee igual (con el hash de siempre) y se reescribe cifrado al subir; sus revisiones anteriores siguen en el historial de GitHub (se avisa). Antes de pisar un Gist se comprueba que la frase lo abra: a mano se pide confirmación y la subida automática se frena. Un Gist que ya se subió o se bajó cifrado (`gistCifrado` del perfil, que se reinicia al cambiar de Gist) no se acepta en claro (`RespaldoCifrado.abrir` con `exigirCifrado`, error `sin-cifrar`): si no, quien pudiera escribirlo esquivaría la autenticación reemplazando el sobre por un JSON plano.
- **Archivo local: cifrado opcional** («Cifrar con la frase» en Respaldar, activado por defecto si hay una frase guardada). Al importar, `RespaldoCifrado.abrir` distingue sobre y JSON en claro; con la frase guardada o, si falta o no abre, con la que se pide en `FraseModal` (vale solo para ese archivo).
- **La frase** (`services/frase-cifrado.js`, `core/secretos.js`) vive en `sessionStorage` y solo se guarda en este navegador si se activa «Recordar». Nunca va en el respaldo, en un log ni en un mensaje (lo vigila un test). `ui/campo-frase.js` da el comportamiento común a los dos campos de frase: el único de Respaldo y sincronización (para el Gist y el archivo) y el del modal que la pide al importar.
- AES-GCM autentica el sobre: en un archivo o Gist cifrado ya no hace falta el hash. Frase equivocada y contenido alterado dan el mismo error.
- El token del Gist sigue siendo una credencial (no se puede cifrar): queda en `localStorage`, protegido por la CSP.

## Datos guardados en el navegador
`localStorage` es un dato de afuera más: en GitHub Pages el origen (`usuario.github.io`) se comparte con las otras apps de la cuenta, que pueden leer y escribir las mismas claves. Por eso lo guardado se valida al cargar, igual que un respaldo:
- **Servicios y facturas:** `ImportarExportar.sanearGuardados` (usa `normalizarDatos`, pero conserva lo válido y cuenta lo descartado en vez de rechazar todo). Si descarta algo, `StorageService` deja el texto original en `STORAGE_KEYS.DATOS_RESCATE(perfil)` y ofrece descargarlo, porque el próximo guardado pisa los datos.
- **Perfiles y perfil activo:** `GestorPerfiles.sanear` rearma cada perfil con sus campos conocidos (el resultado es un `Object.create(null)`: sus claves son datos) y `GestorPerfiles.activoValido` solo acepta un perfil activo que exista. `esIdDeGist` (mismo módulo) es la única validación del id de un Gist.
- **Categorías y grupos colapsados:** `CategoriaService.getCategorias` pasa lo guardado por `ImportarExportar.normalizarCategorias`; los grupos colapsados (claves = nombres de categorías) se cargan y copian con `SecurityAndUtils.diccionarioDeBanderas`, un diccionario sin prototipo que se guarda como lista de claves.
- **Historial de deshacer:** `PilaHistorial` valida cada entrada con `normalizarDatos`; con una inválida se descarta entero (es prescindible).

## Sincronización: modificaciones y borrados
Combinar solo agregaba, así que una factura borrada en un dispositivo reaparecía al sincronizar otro. Ahora (`services/sincronizacion.js`):
- Cada factura lleva `modificada` (instante ISO, validado con `esInstanteISO`). Si está en los dos lados gana la más nueva; sin fecha en ninguno (datos de antes) gana la remota, como siempre.
- Cada perfil guarda un registro de borrados `{ servicio, id, fecha }` (`id: null` = servicio entero) en `STORAGE_KEYS.BORRADOS(perfil)`, que viaja en el respaldo y el Gist (entra al hash solo si no está vacío). Vence a los 90 días y tiene tope (`MAX_BORRADOS`).
- Nadie anota nada a mano: `StorageService.guardarDatosPerfilActivo` llama a `Sincronizacion.sellarCambios`, que compara con la instantánea del último guardado (`_base`), sella lo nuevo o cambiado y anota lo que falta. Por eso cubre borrar, «Limpiar datos», deshacer y rehacer. Lo que entra de afuera (combinar, reemplazar, cargar) llama a `adoptarEstado()` para no sellarse como cambio propio.
- Combinar elimina lo anterior a un borrado y conserva lo modificado después. Nada se elimina sin confirmar: el aviso de novedades del Gist y el resumen previo (`Elimina N facturas…`) lo muestran antes de aplicar.
- **La subida automática no pisa lo que no se combinó:** antes de subir lee el Gist (`evaluarSubidaAutomatica`, en `services/cliente-gist.js`); si trae algo que acá falta (registros, versiones más nuevas, borrados) espera y muestra el aviso de novedades —una vez por sesión—, y sigue cuando se combina. Si no hay nada que combinar, sube sumando los borrados que el Gist ya tenía (si no, un tercer dispositivo desactualizado los perdería). La subida manual sigue siendo un «reemplazar» explícito (aunque también conserva esos borrados).
- Un dispositivo que estuvo más de 90 días sin sincronizar puede revivir lo que se borró mientras tanto. Las fechas son las del reloj de cada dispositivo.

## Contrato de errores
Los servicios no lanzan excepciones por casos esperados (datos vacíos, fechas repetidas…): devuelven un resultado que la UI interpreta. La única excepción es la validación de datos externos (`ImportarExportar.normalizarDatos`, por medio de `fallar`), que lanza un `Error` con mensaje legible y lo captura quien importa. Lo vigila `tests/architecture.test.mjs`.

## Navegación de ajustes
Header (perfil) → modal Perfiles → modal Ajustes → cada opción. `ModalManager.abrirConPadre/cerrarConRetorno` (y `alternar`) recuerdan el modal padre: cerrar un hijo vuelve al anterior, como en Horarios. `UIManager.abrirModal/cerrarModal` aplican esa regla cuando Ajustes está abierto.

## Disposición de tarjetas
PC: 2 o 3 columnas orgánicas. Cada cantidad de columnas (1 celular, 2 y 3 en PC) tiene su propio orden y tamaños (`clavesDeLayout`/`leerLayout` en `services/orden-cards.js`; sin orden propio, el celular y las 3 columnas parten del de 2). `COLUMNAS_CARDS` y `COLUMNAS_CARDS_3` guardan los tamaños; arrastrar una tarjeta al borde derecho en pantallas `>= 1100px` abre la tercera columna y cualquier columna vacía se cierra sola). Celular: una lista independiente (`ORDEN_CARDS_MOVIL`); la lista de Ajustes indica de qué diseño se trata («PC, 2 columnas», «PC, 3 columnas» o «celular»). Lógica pura en `services/orden-cards.js`; UI en `ui/orden-tarjetas.js`.

## Tokens de diseño (CSS)
Todo valor visual sale de `assets/styles/tokens.css`; lo vigilan los tests `Tokens:` de `tests/architecture.test.mjs`.
- Apilado: `--z-*` (locales: fondo < sobre < sticky < animando < elevado; globales: header < vista-previa < popup < agregar-overlay < agregar < ajustes < modal < menu < calc < toast). Nada de `z-index` numérico.
- Color y sombra: `--c-*`, `--c-*-soft` (fondos de badges), `--text-*`, `--shadow-*`, `--overlay-*`, `--toggle-track-off`. Nada de `#hex` ni `rgba()` fuera de `tokens.css` (salvo `--muestra-*` de las vistas previas de tema).
- Espacio: `--space-*` en gap/padding/margin (solo se admiten hairlines de 1px, negativos y huecos de layout ≥ 2rem). Tipografía: `--text-*`, `--fw-*`, `--lh-*`; radios: `--radius-*` (`50%` para círculos).
- Barras del sistema (Android): `theme-color` (lo mantiene `GestorTemas` con `--bg-body`) solo pinta la barra de estado de arriba. La de navegación de abajo (botones o gestos) toma el fondo de la página únicamente si esta se dibuja debajo, por eso el viewport lleva `viewport-fit=cover`; a cambio, todo lo fijo al pie suma `env(safe-area-inset-bottom)` (encabezado inferior, vista previa, toast, calculadora flotante). Un elemento fijo nuevo pegado al borde de abajo debe hacer lo mismo. `tests/barra-sistema.test.mjs` fija esto y que `theme-color` y el manifest coincidan con el fondo del tema por defecto.
- Íconos: `--icon-sm|base|mid|btn` (rem) y `--icon-md|lg` (em, acompañan al texto); el tamaño de un `svg`/`.icon*` nunca va en px (excepciones: caja del `.icon-btn`, ícono grande del estado vacío, `.stats-card-bg__layer svg`).
- Anchos de modal: `--modal-w-sm|md|lg|xl` (420 / 500 / 600 / 800px). Puntos de corte: 768px y 1024px (`@media` no admite `var()`, por eso se repiten literales: no inventar otros).
- Tiempos y curvas: `--dur-*`, `--ease-*`, `--transition-*`.
- Sin fallbacks en `var(--token, …)` para tokens definidos. Un token sin uso se borra (salvo escalas reservadas: `--fw-normal`, `--radius-xl`, `--icon-sm`, `--icon-lg`).
- Token nuevo: se define en `tokens.css` (y se redefine en cada tema si cambia con él) y se usa en el mismo cambio.
