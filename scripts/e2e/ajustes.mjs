// Header → Perfiles → Ajustes → cada opción: navegación con retorno, toggles que no cierran, perfiles (crear/editar/eliminar) y vista móvil.
export default async (b) => {
    const v = async (e) => (await b.eval(e)).value;
    const click = async (sel) => { await b.eval(`document.querySelector(${JSON.stringify(sel)})?.click(); true`); await b.sleep(550); };
    const abiertos = () => v(`[...document.querySelectorAll('.modal.show,.modal.active')].map(m=>m.id).join(',')||'(ninguno)'`);
    await b.eval(`localStorage.clear(); localStorage.setItem('bienvenida-vista','true'); localStorage.setItem('gestion_servicios_datos_default', JSON.stringify([{id:'a',nombre:'Luz',categoria:'',facturas:[{id:'f',monto:100,fecha:'2026-11-20',pagada:false,fechaPago:null}]}])); true`);
    await b.setViewport(1000, 900); await b.ir(b.url); await b.sleep(1300);
    console.log('header:', await v(`document.getElementById('nombre-perfil-header').textContent`));
    await click('#header-profile-btn'); console.log('perfiles:', await abiertos(), '| items:', await v(`document.querySelectorAll('.btn-perfil-select').length`));
    await b.shot('/tmp/aj_perfiles.png');
    await click('#btn-perfiles-ajustes'); console.log('ajustes:', await abiertos());
    await b.shot('/tmp/aj_config_pc.png');
    console.log('indicadores:', await v(`['animaciones-indicator','dolar-hora'].map(i=>i+'='+document.getElementById(i).textContent).join(' ')`));
    await click('#menu-toggle-blur'); console.log('privacidad (sigue abierto):', await abiertos(), await v(`document.getElementById('menu-toggle-blur').classList.contains('btn-activo')`));
    await click('#menu-toggle-ingresos'); console.log('ingresos:', await v(`document.getElementById('menu-toggle-ingresos').classList.contains('btn-activo')`), '|', await abiertos());
    await click('#menu-personalizar'); console.log('personalizar paneles abre Tema:', await v(`document.getElementById('vista-previa-panel').classList.contains('show')`));
    console.log('tema: grupos de círculos:', await v(`document.querySelectorAll('#vista-previa-filas .vista-previa-circulos-seccion').length`), '| filas de círculos (celular):', await v(`(()=>{ const c=[...document.querySelectorAll('.vista-previa-circulos')][0]; const centros=new Set([...c.children].map(b=>{ const r=b.getBoundingClientRect(); return Math.round((r.top+r.bottom)/2) })); return centros.size })()`), '| sin solaparse:', await v(`(()=>{ const r=[...document.querySelectorAll('.vista-previa-circulo')].map(b=>b.getBoundingClientRect()); return r.every((a,i)=>r.every((b,j)=>i===j||a.right<=b.left+0.5||b.right<=a.left+0.5||a.bottom<=b.top+0.5||b.bottom<=a.top+0.5)) })()`));
    // énfasis: segundo grupo de círculos; elegir uno pone <html data-enfasis>, pinta los interruptores y se guarda en el perfil
    const enfasis = () => v(`document.documentElement.getAttribute('data-enfasis') || '-'`);
    const colorToggle = () => v(`getComputedStyle(document.body).getPropertyValue('--c-enfasis').trim()`);
    console.log('énfasis: títulos:', await v(`[...document.querySelectorAll('.vista-previa-circulos-titulo')].map(t=>t.textContent).join(' / ')`), '| inicial:', await enfasis(), '| --c-enfasis:', await colorToggle());
    await click('.vista-previa-circulos-seccion:nth-child(2) .vista-previa-circulo[title="Turquesa"]');
    console.log('elegir turquesa →', await enfasis(), '| --c-enfasis:', await colorToggle(), '| guardado:', await v(`localStorage.getItem('enfasis_default')`), '| marcado:', await v(`document.querySelector('.vista-previa-circulos-seccion:nth-child(2) .vista-previa-circulo.activo')?.title`));
    await b.shot('/tmp/claude-e2e-enfasis.png');
    await click('#vista-previa-filas button'); await click('#vista-previa-listo'); console.log('volver de tema →', await abiertos());
    console.log('botón principal con énfasis:', await v(`getComputedStyle(document.getElementById('btn-agregar-servicio')).backgroundColor`));
    await click('#menu-limpiar'); console.log('borrar:', await abiertos());
    await click('#menu-borrar-categorias'); await b.sleep(300); console.log('confirmar borrar categorías:', await abiertos());
    await click('#modal-confirmar-cancel'); console.log('cancelar confirmación →', await abiertos());
    await click('#btn-cerrar-borrar'); console.log('volver de borrar →', await abiertos());
    await click('#btn-toggle-card-calendario'); console.log('toggle card calendario:', await v(`document.getElementById('btn-toggle-card-calendario').classList.contains('btn-activo')`)); await click('#btn-toggle-card-calendario');
    await click('#menu-categorias'); console.log('categorías:', await abiertos()); await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true`); await b.sleep(500); console.log('Esc en categorías →', await abiertos());
    await click('#menu-respaldo'); console.log('respaldo y sincronización:', await abiertos()); await click('#btn-respaldo-volver'); console.log('volver →', await abiertos());
    await click('#btn-ayuda-config'); console.log('ayuda desde ajustes:', await abiertos()); await click('#modal-ayuda-close'); console.log('cerrar ayuda →', await abiertos());
    await click('#theme-toggle-config'); console.log('toggle tema → data-theme:', await v(`document.documentElement.getAttribute('data-theme')||'-'`), 'dark:', await v(`document.documentElement.classList.contains('dark-mode')`));
    await click('#btn-cerrar-config'); console.log('cerrar ajustes → vuelve a:', await abiertos());
    // perfiles: desplegar panel con botón flotante, crear, editar, eliminar
    await click('#btn-toggle-agregar-perfil');
    await b.eval(`(()=>{const i=document.getElementById('perfil-nuevo-nombre'); i.value='Negocio'; return true})()`); await click('#btn-crear-perfil-inline');
    console.log('crear perfil → items:', await v(`document.querySelectorAll('.btn-perfil-select').length`));
    await click('.btn-perfil-select:not(.activo) [data-action="editar-perfil"]'); console.log('editar:', await abiertos(), '| eliminar visible:', await v(`!document.getElementById('btn-eliminar-perfil-editor').hidden`));
    await b.eval(`(()=>{const i=document.getElementById('perfil-nombre'); i.value='Negocio 2'; return true})()`); await b.eval(`document.getElementById('form-perfil').requestSubmit(); true`); await b.sleep(500);
    console.log('guardar → vuelve a:', await abiertos(), '|', await v(`[...document.querySelectorAll('.btn-perfil-nombre')].map(n=>n.textContent).join()`));
    await click('.btn-perfil-select:not(.activo) [data-action="editar-perfil"]'); await click('#btn-eliminar-perfil-editor'); await click('#modal-confirmar-ok'); await b.sleep(400);
    console.log('eliminar →', await abiertos(), '| perfiles:', await v(`document.querySelectorAll('.btn-perfil-select').length`));
    await click('.btn-perfil-select.activo'); console.log('tocar el activo (no cambia) →', await abiertos());
    await click('#btn-cerrar-modal-perfiles');
    await b.setViewport(420, 900); await b.sleep(400); await click('#header-profile-btn'); await click('#btn-perfiles-ajustes'); await b.shot('/tmp/aj_config_movil.png'); console.log('móvil:', await abiertos());

    // botón Instalar: cuando el navegador ofrece instalar aparece con la etiqueta «Instalar» (una píldora) y a los 2 s queda el ícono
    await b.eval(`(()=>{ const e=new Event('beforeinstallprompt'); e.prompt=()=>{}; e.userChoice=Promise.resolve({}); window.dispatchEvent(e); return true })()`); await b.sleep(400);
    const etiqueta = () => v(`(()=>{ const btn=document.getElementById('btn-install'); return !btn.classList.contains('hidden') + ' | etiqueta ' + btn.classList.contains('con-etiqueta') + ' | texto visible ' + (getComputedStyle(btn.querySelector('.install-etiqueta-texto')).opacity === '1') + ' | ancho de la píldora ' + Math.round(btn.querySelector('.install-etiqueta').getBoundingClientRect().width) })()`);
    console.log('instalar visible:', await etiqueta());
    await b.shot('/tmp/claude-e2e-instalar.png');
    await b.sleep(2300);
    console.log('a los 2 s:', await etiqueta());
};
