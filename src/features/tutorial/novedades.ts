import type { TutorialDef } from './tipos';

/**
 * Tutoriales cortos de lo nuevo: uno por pantalla, para quien la usa (pedido
 * del 2026-12-29: cada función nueva sale con el suyo). Se abren solos la
 * primera vez que se entra. Al sumar algo a uno, cambiarle el `id`: así lo
 * vuelve a ver quien ya había visto el anterior.
 */
export const TUTORIAL_FACTURAR: TutorialDef = {
  id: 'novedades-facturar-2026-12-29',
  titulo: 'Lo nuevo al facturar',
  roles: ['DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION'],
  abrirEn: '/despacho',
  botonEn: ['/despacho'],
  pasos: [
    {
      titulo: 'Cambiar descuentos en la X',
      resumen: 'Si el descuento cambió después del pedido, se corrige al facturar.',
      pasos: [
        'En la fila del pedido tocá «Emitir factura» y elegí «Factura X».',
        'Corregí el «% Bonif.» de cada producto que tenga un descuento propio.',
        'Abajo, corregí la «Bonificación general %». El total cambia en el momento.',
        'Tocá «Emitir y descontar stock». El pedido queda como estaba.',
      ],
    },
    {
      titulo: 'La hoja de la X',
      resumen: 'Sale como la de Holistor, siempre a nombre de Virginia Arleo.',
      pasos: [
        'Dice de qué depósito salió la mercadería.',
        'El descuento de cada producto va en su renglón; el general, al pie.',
      ],
    },
    {
      titulo: 'Si ya se sacó a mano',
      resumen: 'La X baja el stock. Si alguien ya lo sacó a mano, bajaría dos veces.',
      pasos: [
        'Al facturar, un cartel muestra lo que ya salió a mano de esos productos.',
        'Si es la misma mercadería, tocá «Es de esta factura: anular salida».',
        'Si era para otra venta, seguí sin tocar nada.',
      ],
    },
    {
      titulo: 'Factura A o B de Athene',
      resumen: 'Sale con un solo concepto: «PRODUCTOS DE BELLEZA PARA UÑAS».',
      pasos: [
        'Elegí «Factura A o B» y después Athene.',
        'Elegí la fecha: hoy o hasta 5 días atrás.',
        'El importe es el total de los productos y cantidades que elijas.',
      ],
    },
  ],
};

export const TUTORIAL_STOCK: TutorialDef = {
  id: 'novedades-stock-2026-12-29',
  titulo: 'Lo nuevo en el stock por depósito',
  roles: ['GERENCIA_PRODUCCION', 'GERENCIA', 'ADMINISTRACION', 'VENTAS'],
  abrirEn: '/stock',
  botonEn: ['/stock'],
  pasos: [
    {
      titulo: 'Los que están en negativo',
      resumen:
        'Ahora se ven en rojo. Antes no aparecían y parecía que lo cargado se perdía.',
      pasos: [
        'Un número en rojo quiere decir que salió más de lo que había cargado.',
        'Contá lo que hay y tocá «Salió más de lo cargado: contar».',
        'Poné las unidades que contaste: el stock queda en ese número.',
      ],
    },
    {
      titulo: 'Cargar una entrada o salida',
      resumen: 'Al guardar, un aviso dice cuánto quedó de cada producto.',
      pasos: [
        'Si lo mismo se cargó hace un rato, te pregunta antes de guardarlo otra vez.',
        'Si es la misma mercadería, tocá «Cancelar»: ya está guardada.',
      ],
    },
    {
      titulo: 'Anular algo mal cargado',
      resumen: 'Lo que se cargó a mano se puede deshacer. No se borra: queda anotado.',
      pasos: [
        'En el producto tocá «Movimientos».',
        'En el que está mal, tocá «Anular», escribí por qué y confirmá.',
        'Si el stock quedaría en negativo no te deja: contá el producto.',
      ],
    },
  ],
};

export const TUTORIAL_AVISOS: TutorialDef = {
  id: 'novedades-campanita-2026-12-29',
  titulo: 'La campanita de avisos',
  roles: ['VENTAS', 'GERENCIA_PRODUCCION', 'DESPACHO'],
  abrirEn: '/',
  botonEn: [],
  pasos: [
    {
      titulo: 'Para qué sirve',
      resumen: 'Avisa cuando en Berna queda poco de lo que más se vende.',
      pasos: [
        'Está arriba a la derecha. El número es lo que todavía no leíste.',
        'Mira los 30 productos con más salida y avisa si alcanza para menos de 15 días.',
      ],
    },
    {
      titulo: 'Qué dice cada aviso',
      resumen: 'Cuánto queda en Berna y qué se puede hacer.',
      pasos: [
        'Si hay en fábrica, dice cuánto puede mandar.',
        'Si no hay, dice que hay que producir, o comprar si es de reventa.',
        'Se cierra solo cuando llega mercadería para 20 días.',
      ],
    },
  ],
};

export const TUTORIAL_FACTURA_PROVEEDOR: TutorialDef = {
  id: 'novedades-factura-proveedor-2026-12-29',
  titulo: 'Cargar la factura de un proveedor',
  roles: ['ADMINISTRACION', 'GERENCIA'],
  abrirEn: '/cuentas-proveedores',
  botonEn: ['/cuentas-proveedores'],
  pasos: [
    {
      titulo: 'Elegir el proveedor',
      resumen: 'Se carga la factura de cualquiera, haya o no una recepción.',
      pasos: [
        'Tocá «Cargar factura», arriba.',
        'Elegí el proveedor, o «Nuevo proveedor» si no está.',
      ],
    },
    {
      titulo: 'Revisar lo sugerido',
      resumen: 'Se completa con lo de la última factura de ese proveedor.',
      pasos: [
        'Mirá el tipo, punto de venta, empresa, concepto, vencimiento y alícuota: podés cambiarlos.',
        'El número y los importes los ponés vos. El IVA se calcula con la alícuota.',
        'Tocá «Cargar»: se suma a lo que le debemos.',
      ],
    },
  ],
};
