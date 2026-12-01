// Tarjeta de atajos: botones por defecto, acciones, selector (agregar, quitar, contador), ocultar con aviso y deshacer, y que la lista sea del perfil.
export default async (b) => {
    const v = async (e) => (await b.eval(e)).value;
    const click = async (sel) => { await b.eval(`document.querySelector(${JSON.stringify(sel)})?.click(); true`); await b.sleep(500); };
    const abiertos = () => v(`[...document.querySelectorAll('.modal.show,.modal.active')].map(m=>m.id).join(',') || '-'`);
    const botones = () => v(`[...document.querySelectorAll('#atajos-botones button')].map(b=>b.dataset.atajo+(b.disabled?'(off)':'')+(b.classList.contains('atajo-inactivo')?'(~)':'')).join(' ')`);
    await b.eval(`localStorage.clear(); localStorage.setItem('bienvenida-vista','true'); true`); await b.ir(b.url); await b.sleep(1500);
    console.log('tarjeta visible:', await v(`!document.getElementById('card-atajos').classList.contains('card-oculta')`), '| botones:', await botones());
    console.log('títulos:', await v(`[...document.querySelectorAll('#atajos-botones button')].map(b=>b.title).join(' / ')`));
    await b.eval(`document.getElementById('card-atajos').scrollIntoView(); true`); await b.sleep(300);
    await b.shot('/tmp/claude-e2e-atajos-movil.png');
    // acciones
    await click('#atajo-nueva-factura'); console.log('nueva factura →', await abiertos()); await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true`); await b.sleep(500);
    await click('#atajo-ayuda'); console.log('ayuda →', await abiertos()); await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true`); await b.sleep(500);
    await click('#atajo-respaldo'); console.log('respaldo →', await abiertos()); await click('#btn-respaldo-volver'); console.log('volver →', await abiertos());
    // selector
    await click('#btn-atajos-agregar');
    console.log('selector:', await abiertos(), '| contador:', await v(`document.getElementById('atajos-contador').textContent`), '| filas:', await v(`document.querySelectorAll('#lista-atajos-opciones button').length`), '| activas:', await v(`[...document.querySelectorAll('#lista-atajos-opciones button.btn-activo')].map(b=>b.dataset.atajo).join(',')`));
    await click('#lista-atajos-opciones button[data-atajo="deshacer"]');
    await click('#lista-atajos-opciones button[data-atajo="ayuda"]');
    console.log('agregar deshacer y quitar ayuda → contador:', await v(`document.getElementById('atajos-contador').textContent`), '| tarjeta:', await botones(), '| guardado:', await v(`localStorage.getItem('atajos-rapidos_default')`));
    await click('#btn-atajos-listo'); console.log('listo →', await abiertos());
    // ocultar desde el selector y deshacer desde el aviso
    await click('#btn-atajos-agregar'); await click('#btn-atajos-ocultar'); await b.sleep(600);
    console.log('ocultar → oculta:', await v(`document.getElementById('card-atajos').classList.contains('card-oculta')`), '| aviso:', await v(`document.getElementById('toast').innerText.replace(/\\s+/g,' ')`));
    await b.eval(`document.querySelector('#toast button, #toast .toast-accion')?.click(); true`); await b.sleep(600);
    console.log('deshacer → visible:', await v(`!document.getElementById('card-atajos').classList.contains('card-oculta')`));
    // en Ajustes → Tarjetas y posición
    console.log('fila en Ajustes:', await v(`!!document.getElementById('btn-toggle-card-atajos')`));
    await b.setViewport(1280, 900); await b.sleep(800);
    await b.eval(`document.getElementById('card-atajos').scrollIntoView(); true`); await b.sleep(300);
    console.log('PC → columna:', await v(`document.getElementById('card-atajos').parentElement.className`));
    await b.shot('/tmp/claude-e2e-atajos-pc.png');
};
