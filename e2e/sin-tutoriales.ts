import type { Page } from '@playwright/test';

/** Los tutoriales se abren solos la primera vez y taparían la pantalla que se prueba. */
export const sinTutoriales = (page: Page) =>
  page.addInitScript(() => {
    const leer = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) {
      return k.startsWith('nailshow.tutorial.') ? '1' : leer.call(this, k);
    };
  });
