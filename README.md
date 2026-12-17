# Servicios
Página para llevar el registro de facturas a pagar (PWA, sin build, ES Modules nativos).

- `./iniciar.sh` (Linux/Mac), `iniciar.ps1` o `iniciar.bat` (Windows): sirve la app en http://127.0.0.1:8002 sin caché (`./iniciar.sh 8060 0.0.0.0` para otro puerto o la red local).
- `npm test` valida la arquitectura (capas, ciclos, precache del Service Worker, CSP/Trusted Types, tokens CSS, IDs del DOM y servidor de desarrollo) y las reglas de dominio.
- `npm run release` sube la versión y regenera el precache.
- `npm run e2e` recorre la app en Firefox headless y falla ante errores de consola.
- `npm run publicar [-- <carpeta>]` copia lo commiteado, sin comentarios de JS, CSS y HTML, al repo de producción (por defecto `../servicios-production`), corre el e2e sobre la copia y, si pasa, hace el commit allá («Consolidacion dd-mm-aa (versión)»). El push queda a mano.
- Arquitectura y plan de migración: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).
- Avisos push de vencimientos (diseño pendiente): [docs/PUSH-VENCIMIENTOS.md](docs/PUSH-VENCIMIENTOS.md).
- Pendientes de seguridad, arquitectura y escalabilidad: [docs/PENDIENTES.md](docs/PENDIENTES.md).

## Funciones
Servicios y facturas con estados por vencimiento, calendario personalizable (con las inversiones sin cobrar marcadas aparte; estilo y variante del marcado de días: Redondeado, Cuadrado, Cápsula o Mínimo con 5 o 2 variantes, popup flotante al pasar el mouse en PC y cambio de mes con rueda), resumen del mes con fondos ilustrados SVG y vista previa en vivo (resumen, calendario y tema en un mismo panel, con flechas, deslizamiento y rueda), estadísticas (mensual, individual —con filtro por tipo en Ingresos e Inversiones— y anual), calculadora, tarjeta de atajos rápidos (hasta 20, por perfil), categorías, perfiles, ingresos, inversiones (vencimientos de plazos fijos, UVA incluidos), reportes (HTML/texto), respaldo y sincronización en un solo modal (archivo: todo, mes o rango, con preferencias visuales incluidas salvo el tema, que es de cada dispositivo, y cifrado opcional; GitHub Gist siempre cifrado con una frase —AES-GCM, PBKDF2—; una sola frase de cifrado y la sincronización automática; mantener presionados los botones rápidos de respaldar o restaurar lo abre) con resumen previo al restaurar (lo borrado en otro dispositivo se elimina al combinar, con confirmación), borrar datos (todo o por tipo; al borrar todo se puede olvidar también la frase y la conexión con el Gist), 8 temas y 8 énfasis de color (por perfil, viajan en el respaldo), encabezado reubicable (arriba, abajo o a un costado), disposición orgánica de 2 o 3 columnas en PC (cada una con su propio orden) y orden propio en móvil, y ayuda con buscador. Funciona sin conexión.
