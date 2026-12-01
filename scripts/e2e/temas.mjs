// Temas: Personalizar paneles abre la vista de Tema; los círculos cambian el tema (variables CSS), se conserva al recargar y un valor corrupto vuelve al oscuro.
export default async (b) => {
    const v = async (e) => (await b.eval(e)).value;
    const click = async (sel) => { await b.eval(`document.querySelector(${JSON.stringify(sel)})?.click(); true`); await b.sleep(450); };
    const tema = () => v(`(document.documentElement.getAttribute('data-theme') || (document.documentElement.classList.contains('dark-mode') ? 'dark' : 'light')) + ' | fondo ' + getComputedStyle(document.body).getPropertyValue('--bg-body').trim()`);
    console.log('tema inicial:', await tema());
    await click('#header-profile-btn'); await click('#btn-perfiles-ajustes'); await click('#menu-personalizar');
    console.log('vista:', await v(`document.getElementById('vista-previa-titulo-texto').textContent`), '| muestras:', await v(`document.querySelectorAll('.vista-previa-circulos-seccion:first-child .vista-previa-circulo').length`));
    for (const t of ['Medianoche', 'Rosa', 'Claro', 'Crema']) {
        await click(`.vista-previa-circulos-seccion:first-child .vista-previa-circulo[title="${t}"]`);
        console.log(t, '→', await tema());
    }
    await b.shot('/tmp/temas1.png');
    await click('.vista-previa-circulos-seccion:first-child .vista-previa-circulo[title="Lila"]'); await click('#vista-previa-listo');
    await b.ir(b.url); await b.sleep(1200);
    console.log('tras recargar:', await tema());
    await b.eval(`localStorage.setItem('gestion_servicios_theme','basura'); true`); await b.ir(b.url); await b.sleep(1000);
    console.log('valor corrupto →', await tema());
};
