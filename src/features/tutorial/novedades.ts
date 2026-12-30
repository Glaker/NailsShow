import type { TutorialDef } from './tipos';

/**
 * Tutoriales cortos de lo nuevo: uno por pantalla, para quien la usa (pedido
 * del 2026-12-29: cada función nueva sale con el suyo). Se abren solos la
 * primera vez que se entra. Al sumar algo a uno, cambiarle el `id`: así lo
 * vuelve a ver quien ya había visto el anterior.
 */
export const TUTORIAL_FACTURAR: TutorialDef = {
  id: 'novedades-facturar-2026-12-30-consumidor-final',
  titulo: 'Lo nuevo al facturar',
  roles: ['DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION'],
  abrirEn: '/despacho',
  botonEn: ['/despacho'],
  pasos: [
    {
      titulo: 'Qué hace cada comprobante',
      resumen: 'La X es la venta. La A, la B y el recibo son el pago.',
      pasos: [
        'Factura X: baja el stock y suma la deuda del cliente. A consumidor final no suma deuda.',
        'Factura A o B: baja la deuda. No mueve stock.',
        'Recibo: baja la deuda y sale en PDF, para darle al cliente.',
        'Si vendés solo con B, hacé también la X: si no, el stock no baja.',
      ],
    },
    {
      titulo: 'Pago sin pedido',
      resumen: 'Para el que paga de más, o paga antes de pedir.',
      pasos: [
        'En Despacho, arriba, tocá «Emitir factura» y elegí «Factura A, B o recibo».',
        'Tocá Athene, Nail Show o «Recibo», y elegí el cliente.',
        'Poné cuánto pagó: ves cuánto debía y cómo queda. Lo que sobra es saldo a favor.',
        'Nail Show, así, es solo un anticipo: si el cliente debe, facturalo desde el pedido o cargá un recibo.',
        'Si el pago es de un pedido, hacelo como siempre desde su fila.',
      ],
    },
    {
      titulo: 'Consumidor final',
      resumen: 'Paga en el momento: baja el stock y no suma deuda.',
      pasos: [
        'En la X, con o sin pedido, marcá «Consumidor final: paga en el momento». Sin pedido, el cliente puede quedar vacío.',
        'Con Athene podés marcar «Consumidor final (descuenta stock)»: salen la factura y la X juntas. Ninguna toca la cuenta del cliente.',
        'Si la X ya estaba hecha, sin pedido marcá «La X ya está hecha: falta solo la factura».',
        'Si el pedido salió entero como consumidor final, su factura A o B no baja deuda, y no lleva recibo.',
        'Las notas de crédito o débito siguen a su factura.',
        'Si ARCA rechaza la factura, el stock ya bajó: tocá «Emitir la factura» para reintentar.',
      ],
    },
    {
      titulo: 'Elegir el depósito',
      resumen: 'La mercadería puede salir de Fábrica, Berna o Calle 5.',
      pasos: [
        'Todas las facturas tienen «Sale del depósito», y sale impreso en la hoja.',
        'El stock baja de ese depósito con la X y con la de consumidor final. En la A o B de un pago es solo para que figure.',
        'En un pedido viene el depósito del pedido: cambialo si sale de otro. Lo reservado en otro depósito queda libre.',
        'La A, la B y el recibo de un pago no mueven stock: no lo piden.',
      ],
    },
    {
      titulo: 'Ver lo que emitiste',
      resumen: 'La factura, la X o el recibo aparecen apenas salen.',
      pasos: [
        'Para mandarlo: «Ver / imprimir» y después «Imprimir o guardar como PDF».',
        'Un recibo se vuelve a abrir desde la cuenta del cliente, en su renglón.',
      ],
    },
    {
      titulo: 'Cargar el comprobante de pago',
      resumen: 'Adjuntás la foto o el PDF y el sistema completa los datos.',
      pasos: [
        'En Despacho, arriba, tocá «Cargar comprobante» y elegí el archivo. Lo usan Ventas, Administración y las gerencias.',
        'Compará cada dato con el comprobante, que queda al lado. Lo que esté mal, corregilo.',
        'Elegí de qué cliente es: puede haber pagado desde la cuenta de otra persona.',
        'Tocá «Los datos están bien, seguir». Athene: factura por concepto. Nail Show: factura por lo que pagó. Pago Fácil: recibo.',
        'Revisá la factura o el recibo y confirmá. Hasta ahí no se emite nada.',
        'Si lo dejaste por la mitad, está en «Comprobantes de pago»: tocá «Seguir».',
      ],
    },
    {
      titulo: 'Nail Show: factura por lo que pagó',
      resumen: 'Desde «Cargar comprobante», sale por el pago y no por todo el pedido.',
      pasos: [
        'El concepto dice «PAGO A CUENTA DE MERCADERÍA, PEDIDO V-…».',
        'Si pagó justo el total, sale con los productos.',
        'Podés hacer una por cada pago. Lo que falta del pedido también va por importe.',
        'Los productos del pedido tienen que estar habilitados para Nail Show, como antes.',
      ],
    },
    {
      titulo: 'Cargar un recibo',
      resumen: 'Para cuando el cliente pagó y no se le hace factura.',
      pasos: [
        'En la fila del pedido tocá «Emitir factura» y elegí «Factura A, B o recibo».',
        'Al lado de Nail Show y Athene, tocá «Recibo».',
        'Poné cuánto pagó: ves cuánto debía y cuánto queda.',
        'Elegí el tipo de cobro: Transferencia (la más común, también a Pago Fácil), Depósito (efectivo depositado en el banco en nuestra cuenta) o Efectivo pesos.',
        'Si es un depósito, conviene hacerlo desde «Cargar comprobante», con la foto del papel.',
        'Tocá «Cargar recibo». El tipo de cobro sale impreso y se ve en la cuenta.',
        'Si el pago es de antes del saldo inicial, la app te pide confirmar que ese saldo no lo tenía descontado.',
        'Por un mismo pago va una sola cosa: recibo, cobro, o factura A o B.',
        'Si te equivocaste, Administración o Ventas lo anula en la cuenta del cliente.',
      ],
    },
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
        'Elegí «Factura A, B o recibo» y después Athene.',
        'Elegí la fecha: hoy o hasta 5 días atrás.',
        'Escribí cuánto pagó el cliente, con IVA: ese es el total. No se eligen productos.',
        'Si después paga otra parte, hacé otra igual por ese importe.',
      ],
    },
  ],
};

export const TUTORIAL_STOCK: TutorialDef = {
  id: 'novedades-stock-2026-12-29-reservado',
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
        'Al elegir un producto ves si tiene unidades reservadas, para qué pedido y cuántas quedan libres.',
        'Si uno no alcanza, sale «No alcanza» en rojo debajo de ese producto: bajá la cantidad o quitalo.',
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
  id: 'novedades-cuentas-proveedores-2026-12-30-editar',
  titulo: 'Facturas, ajustes y resumen bancario',
  roles: ['ADMINISTRACION', 'GERENCIA'],
  abrirEn: '/cuentas-proveedores',
  botonEn: ['/cuentas-proveedores'],
  pasos: [
    {
      titulo: 'Ordenar y editar',
      resumen: 'De la A a la Z, y el lápiz para cambiar los datos.',
      pasos: [
        'Arriba de la lista elegí «Mayor deuda» o «De la A a la Z». El Excel y el PDF salen en ese orden.',
        'Tocá el lápiz, al lado del nombre: cambiá nombre, CUIT, contacto o domicilio y guardá.',
      ],
    },
    {
      titulo: 'Eliminar un proveedor',
      resumen: 'El tacho, al lado del nombre. Solo si no tiene saldo.',
      pasos: [
        'Tocá el tacho y confirmá: deja de aparecer en las listas.',
        'Si tiene saldo, primero registrá el pago o hacé un ajuste hasta dejarlo en cero.',
        'Sus facturas y pagos quedan guardados. Se recupera en Catálogo, Proveedores, «Ver eliminados».',
      ],
    },
    {
      titulo: 'Listado en Excel o PDF',
      resumen: 'Todos los saldos, con el total. También está en las cuentas de clientes.',
      pasos: [
        'Tocá «Excel», arriba: se descarga el archivo.',
        'O tocá «PDF» y, en la ventana de impresión, elegí «Guardar como PDF».',
      ],
    },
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
    {
      titulo: 'Ajuste acreedor',
      resumen: 'Sube lo que le debemos. Corrige una orden de pago.',
      pasos: [
        'Ejemplo: cargaste un pago de $ 100.000 y se transfirieron $ 90.000.',
        'Tocá «Ajuste acreedor», elegí proveedor y empresa, y poné $ 10.000.',
        'Si querés, elegí el pago que corrige. Escribí el motivo.',
        'Mirá «Después del ajuste»: tiene que subir $ 10.000. Tocá «Guardar ajuste».',
      ],
    },
    {
      titulo: 'Ajuste deudor',
      resumen: 'Baja lo que le debemos. Corrige una factura de compra.',
      pasos: [
        'Ejemplo: la factura vino con $ 5.000 de más.',
        'Tocá «Ajuste deudor», elegí proveedor y empresa, y poné $ 5.000.',
        'Si querés, elegí la factura que corrige. Escribí el motivo y guardá.',
        'Si el proveedor mandó una nota de crédito, cargá la nota y no el ajuste.',
      ],
    },
    {
      titulo: 'Resumen bancario',
      resumen:
        'Lo que cobra el banco por la tarjeta: mantenimiento, intereses e impuestos.',
      pasos: [
        'Tocá «Resumen bancario» y elegí el banco, o «Nuevo proveedor» si no está.',
        'Con el PDF a la vista, copiá cada importe en su renglón. Podés adjuntar el PDF.',
        'Ejemplo: mantenimiento $ 10.000, IVA $ 2.100 y sellos $ 120 suman $ 12.220.',
        'Las compras hechas con la tarjeta no van acá: cargá la factura de cada proveedor.',
      ],
    },
    {
      titulo: 'Si te equivocaste',
      resumen: 'Nada se edita ni se borra: se anula y se carga de nuevo.',
      pasos: [
        'Abrí la cuenta del proveedor y tocá «Anular» en ese renglón.',
        'Escribí el motivo. El saldo vuelve a como estaba.',
      ],
    },
  ],
};
