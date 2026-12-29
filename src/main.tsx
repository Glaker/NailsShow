import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

/*
 * Hojas de estilo de Mantine. El orden importa: `@mantine/core` primero, porque
 * los demás paquetes dependen de sus variables CSS.
 */
import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/notifications/styles.css';

/* Estilos propios al final: fondo de página, movimiento e impresión del rótulo. */
import './app/global.css';

import { App } from './app/App';

// Sin esto, un DateInput lee «10/12/2026» escrito a mano como 12 de octubre.
dayjs.extend(customParseFormat);

/*
 * Después de un deploy, una pestaña abierta pide pedazos de la versión anterior
 * que ya no están (p. ej. el lector de PDF al cargar una factura). Se recarga
 * una vez para traer la versión nueva; la marca evita recargar en bucle.
 */
window.addEventListener('vite:preloadError', (e) => {
  if (sessionStorage.getItem('recargo-por-version')) return;
  sessionStorage.setItem('recargo-por-version', '1');
  e.preventDefault();
  window.location.reload();
});
window.addEventListener('load', () => {
  setTimeout(() => sessionStorage.removeItem('recargo-por-version'), 10_000);
});

/*
 * Una pestaña abierta varios días sigue con el código del día que se abrió
 * (pedido del 2026-12-14: la recepción seguía con el insumo trabado tres días
 * después de publicado el cambio). Al volver a la pestaña y cada 10 minutos se
 * compara el script de index.html con el cargado; si cambió, se avisa. No se
 * recarga sola: se perdería un formulario a medio llenar.
 */
const scriptDe = (html: string) => /\/assets\/index-[\w-]+\.js/.exec(html)?.[0];
const cargado = scriptDe(document.documentElement.innerHTML);
async function revisarVersion() {
  if (!cargado || document.visibilityState !== 'visible') return;
  try {
    const r = await fetch('/', { cache: 'no-store' });
    if (!r.ok) return;
    const nuevo = scriptDe(await r.text());
    if (!nuevo || nuevo === cargado) return;
    notifications.show({
      id: 'version-nueva',
      title: 'Hay una versión nueva del sistema',
      message: (
        <Button mt="xs" size="md" onClick={() => window.location.reload()}>
          Actualizar ahora
        </Button>
      ),
      autoClose: false,
    });
  } catch {
    // Sin red no hay nada que avisar.
  }
}
setInterval(() => void revisarVersion(), 10 * 60_000);
document.addEventListener('visibilitychange', () => void revisarVersion());

const contenedor = document.getElementById('root');
if (!contenedor) {
  throw new Error('No se encontró el elemento #root en index.html');
}

createRoot(contenedor).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
