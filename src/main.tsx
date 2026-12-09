import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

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

const contenedor = document.getElementById('root');
if (!contenedor) {
  throw new Error('No se encontró el elemento #root en index.html');
}

createRoot(contenedor).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
