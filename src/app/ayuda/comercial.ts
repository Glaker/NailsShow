import type { MapaAyuda } from './tipos';

const NADA_SE_BORRA =
  'Nada se borra: si algo se cargó mal, se corrige con otro registro que lo anula.';

const EMITIR_X_PEDIDO =
  '«Emitir factura», en la fila del pedido: elegí «Factura X» si sale mercadería (suma la deuda y baja el stock), o «Factura A, B o recibo» si el cliente pagó (baja la deuda y no mueve stock). En la X, si algo no sale o sale menos, cambiá la cantidad en «Facturar». Si el descuento cambió, corregí el «% Bonif.» de cada producto y la «Bonificación general %». Para sumar un producto, cambiar uno por otro o mandar un regalo sin cobrar (el ícono de regalo): «Agregar, cambiar o regalar productos». Con la X el stock baja por lo que dice la X y el pedido queda despachado. En «Sale del depósito» viene el del pedido; si sale de otro, lo reservado queda libre. Si paga en el momento, marcá «Consumidor final: paga en el momento»: baja el stock y no suma deuda; si el pedido salió entero así, su A o B no baja deuda y no lleva recibo.';
const CAMBIO_CLIENTE =
  'Si la empresa no puede facturar algún producto del pedido, en la A o B aparece una opción por el mismo importe, que podés cambiar: «Consultar al cliente» la guarda. Si dice que no, «Rechazado por el cliente» y sale otra; con «Confirmado por el cliente» se habilita la factura. Lo confirmado es lo que se entrega y baja del stock con la X; el pedido queda como lo pidió.';
const EMITIR_X_SIN_PEDIDO =
  '«Emitir factura» (arriba), para una X sin pedido: elegí «Factura X», el canal y el cliente (del padrón o escrito), agregá los productos con cantidad, precio con IVA y su bonificación, poné la «Bonificación general %» si hay, y tocá «Emitir y descontar stock». En «Sale del depósito» elegís Fábrica, Berna o Calle 5; viene Berna. Con «Consumidor final: paga en el momento» no suma deuda y el cliente puede quedar vacío.';
const CARGAR_PDF =
  'Si la factura ya está hecha afuera: «Cargar factura» (arriba) o «Cargar PDF» en la fila del pedido. Elegí el PDF y el canal.';
const VER_Y_ANULAR =
  'En «Facturas cargadas»: «Ver / imprimir» abre las X hechas en la app: dicen de qué depósito salió, y el descuento del pedido va al pie, aparte del de cada producto. «Anular» deshace una factura.';
const EMITIR_DESDE_PEDIDO =
  'En el pedido, sección «Factura», «Emitir factura»: elegí «Factura X» si sale mercadería, o «Factura A, B o recibo» si el cliente pagó, y corregí las cantidades.';
const RECIBO =
  'Recibo: en «Factura A, B o recibo» tocá la pestaña «Recibo», poné cuánto pagó el cliente, elegí el tipo de cobro y tocá «Cargar recibo». Los tipos son Transferencia (la más común, también a Pago Fácil), Depósito (efectivo depositado en el banco en nuestra cuenta; conviene hacerlo desde «Cargar comprobante», con la foto del papel) y Efectivo pesos; sale impreso y se ve en la cuenta. Si el pago es anterior al saldo inicial, marcá que ese saldo no lo tenía descontado. Baja la deuda y sale en PDF para el cliente («Ver / imprimir»); no mueve stock ni Tesorería. No cargues un recibo y además una A o B (o un cobro) por el mismo pago.';

const PAGO_SIN_PEDIDO =
  'Pago que no es de un pedido (el cliente paga de más o antes de pedir): «Emitir factura», arriba, «Factura A, B o recibo». Elegí Athene, Nail Show o «Recibo», el cliente y cuánto pagó. Baja su deuda o le deja saldo a favor. Nail Show lo factura como anticipo, así que solo si el cliente no debe nada. Venta de mostrador por Athene: marcá «Consumidor final (descuenta stock)», elegí depósito y productos, y sale la factura y baja el stock sin tocar la cuenta del cliente. Si la X ya está hecha, marcá «La X ya está hecha: falta solo la factura». En toda A o B elegís «Sale del depósito», que va impreso en la hoja.';

const COMPROBANTE =
  '«Cargar comprobante», arriba: adjuntá la captura, el PDF o la foto del ticket con que pagó el cliente. El sistema lee los datos y vos los comparás y corregís: en qué cuenta entró, de qué cliente es (puede haber pagado otra persona), el pedido, el importe y la fecha. Si entró en Athene sigue con la factura por concepto; en Nail Show, con la factura por lo que pagó («PAGO A CUENTA DE MERCADERÍA, PEDIDO V-…»; con los productos si pagó justo el total; una por cada pago, y lo que falta del pedido también va por importe. Los productos tienen que estar habilitados para Nail Show); en Pago Fácil, con el recibo. No se emite nada hasta que lo confirmás. En «Comprobantes de pago» quedan todos, y con «Seguir» terminás el que quedó a medias.';

const NOTAS =
  '«Nota de crédito o débito»: elegí por qué. Crédito: devolvió mercadería útil (vuelve al stock), fallada (no vuelve) o ajuste de precio. Débito: intereses, diferencia de precio, cheque rechazado o gastos, o flete.';
const CORREGIR =
  '«Corregir» sirve si la factura salió mal: la anula y abre una nueva con los mismos productos.';
const REMITO =
  '«Remito» abre el remito con el cliente y los productos ya cargados: revisalo y emitilo.';

export const AYUDA_COMERCIAL: MapaAyuda = {
  '/ventas': {
    queEs:
      'Los pedidos mayoristas, uno por fila: cliente, fecha, forma de pago, factura, descuento, lo que falta, estado del pago, destino, importe con descuento y stock en Calle 5. Al abrir un pedido se ven sus productos; desde ahí se envía a Calle 5 y a Producción, y después se factura y se despacha.',
    porRol: {
      VENTAS: [
        'Arriba filtrás por «Abiertos» (sin entregar y no cancelados), «Entregados» o «Todos». Empieza en «Abiertos».',
        'Buscá por cliente, número, destino, observación o forma de pago.',
        'Tocá «Nuevo pedido» para cargar uno, o una fila para abrirlo.',
        'Verde: entregado y pago. Naranja: falta stock en Calle 5, hay unidades a producir o queda algo por armar. Sin color: al día o borrador.',
        '«Faltantes» dice qué falta: lo que no hay en Calle 5, las unidades a producir (con el número del pedido de producción) o «por armar». Un borrador dice «sin enviar».',
        'En la columna «Pago» cambiás el estado del pago sin abrir el pedido: se guarda apenas elegís.',
        '«Stock» dice si en Calle 5 «hay ✓», si «falta», si ya está «entregado», si está «a revisar» (Calle 5 todavía no lo miró) o si es un «borrador» sin enviar.',
        '«Fact.» muestra el tipo y el número de factura; con el mouse encima, el número completo con punto de venta.',
      ],
      ADMINISTRACION: [
        'Buscá un pedido por cliente, número, destino, observación o forma de pago.',
        'Arriba filtrás por «Abiertos» (sin entregar y no cancelados), «Entregados» o «Todos».',
        'Tocá una fila para abrir el pedido. «Facturar y ver el despacho» lleva a la factura.',
        'En la columna «Pago» cambiás el estado del pago: se guarda apenas elegís.',
        '«Fact.» muestra el tipo y el número de factura.',
        'Verde: entregado y pago. Naranja: falta stock, hay que producir o está sin armar; la columna «Faltantes» dice qué es.',
        'Con «Nuevo pedido» cargás uno.',
      ],
      GERENCIA: [
        'Filtrá con «Abiertos», «Entregados» o «Todos», o buscá por cliente, número o destino.',
        'Tocá una fila para abrir el pedido.',
        'Verde: entregado y pago. Naranja: falta stock en Calle 5, producción o armado; la columna «Faltantes» dice qué es.',
        '«Stock» muestra «hay ✓», «falta», «a revisar», «entregado» o «borrador».',
        'Podés cargar un pedido con «Nuevo pedido» y cambiar el estado de pago desde la columna «Pago».',
        '«Fact.» muestra el número de factura.',
      ],
    },
    aTener: [
      'Un pedido «borrador» no llegó a Calle 5: nadie lo arma hasta que se envíe.',
      'Un pedido enviado no se borra.',
      'Cambiar el estado de «Pago» desde la lista es inmediato: no pide confirmación.',
    ],
  },

  '/ventas/:id': {
    queEs:
      'Un pedido mayorista: la lista de precios con una columna para escribir cantidades. Arriba van los datos del pedido (cliente, entrega, forma de pago, descuento, destino, observación); abajo, los productos con su precio y lo disponible; en el pie, el total, el descuento y el total con descuento, que se calculan solos.',
    porRol: {
      VENTAS: [
        'Escribí el cliente y elegilo del padrón. Si no está, podés cargarlo igual, pero para facturar hay que darlo de alta en Clientes.',
        'Completá «Entrega», «Forma de pago», «Destino (envío o retiro)» (nombre, DNI, domicilio o «retira en el local») y, si hace falta, «Observación».',
        'En «Descuento del pedido» elegí «Por monto» (lo calcula la escala según el total; al pasar un escalón se aplica a todo el pedido) o «Fijo», con el porcentaje de 0 a 100.',
        'En la tabla escribí la cantidad de cada producto. Buscá por código o nombre; «Solo lo pedido» muestra únicamente lo cargado. Los productos en pack se cargan en packs, y si no llegás al mínimo el campo marca «mín.».',
        'La última columna es lo disponible en el depósito elegido: verde alcanza, naranja alcanza a medias, rojo no hay.',
        'El lápiz junto al unitario final pone otro precio a mano (con IVA): escribilo y tocá «Usar». «Volver a la lista» lo deshace.',
        'En el pie, «Te faltan $X para el N %» dice cuánto falta para el próximo escalón; «Ver escala» los muestra todos.',
        '«Guardar borrador» guarda sin avisar a nadie; alcanza con el cliente.',
        'En «Sale de» elegís el depósito. Por defecto es Fábrica para BELLA CENTRAL (y sus locales), CESAR CUEVA (TAURO) y YESSICA FRANCHESCA CONTRERAS DUQUE, y Berna para el resto. La columna de stock muestra lo libre en ese depósito.',
        'Con el pedido completo, tocá «Pedir fecha a Producción» (necesita cliente y al menos un producto). Queda «Esperando fecha»: Gerencia de Producción reserva lo que hay y pone fecha a lo que hay que producir. Si reserva todo, el pedido queda aprobado solo, para hoy.',
        '«Descartar pedido» lo cancela con un motivo y libera lo reservado. Queda en el historial.',
        'Cuando Producción propone la fecha, pasa a «Fecha propuesta»: arriba ves el día, quién lo propuso, su nota y los productos que demoran más.',
        'Hasta aprobarlo podés corregir y tocar «Guardar cambios». Si cambiás productos o cantidades, Producción tiene que reconfirmar la fecha; si cambiás precio, descuento o forma de pago, no.',
        'Si la fecha te sirve, tocá «Aprobar». Decidí cuántas unidades de cada producto salen de ese depósito (te sugiere lo disponible); lo que falta va a Producción. Confirmá con «Aprobar».',
        'Al aprobar se reserva lo que sale del depósito, queda la fecha que comprometió Producción y se registra el importe que cuenta en las estadísticas. Ya no se edita: «Facturar y ver el despacho» lleva a la factura y a la entrega.',
      ],
      ADMINISTRACION: [
        'Podés cargar o completar un pedido: cliente, entrega, forma de pago, destino, observación y descuento («Por monto» o «Fijo»).',
        'Escribí la cantidad de cada producto; el total se calcula solo en el pie. La última columna es lo disponible en el depósito elegido.',
        '«Guardar borrador» lo guarda sin enviarlo (necesita el cliente). «Pedir fecha a Producción» lo manda a Gerencia de Producción para que ponga la fecha.',
        'Con la fecha propuesta, tocá «Aprobar» y decidí cuánto sale del depósito; lo que falta va a Producción. Confirmá con «Aprobar».',
        'Con el pedido aprobado, «Facturar y ver el despacho» lleva a la factura y a la entrega. Un pedido aprobado no se edita.',
      ],
      GERENCIA: [
        'Podés cargar un pedido o revisar uno: cliente, entrega, forma de pago, destino, descuento, cantidades y precios.',
        'El lápiz junto al unitario final pone un precio a mano; «Volver a la lista» lo deshace.',
        '«Guardar borrador» lo guarda sin avisar a nadie. «Pedir fecha a Producción» lo manda a Gerencia de Producción para que ponga la fecha.',
        'Aprobar el pedido es de Ventas: no tenés el botón «Aprobar».',
        'Con el pedido aprobado, «Facturar y ver el despacho» lleva a la factura y a la entrega. Un pedido aprobado no se edita.',
      ],
    },
    aTener: [
      'Después de «Aprobar», el pedido no se cambia.',
      'Un pedido cuenta en las estadísticas de ventas desde que se aprueba, con el importe de ese momento. Los aprobados antes de este circuito no cuentan.',
      'Si cambia la lista de precios, los pedidos ya cargados conservan el suyo.',
      'El sistema no reparte lo disponible entre clientes: lo decidís vos al «Aprobar».',
      'Para facturar, el cliente tiene que estar dado de alta en Clientes.',
    ],
  },

  '/despacho': {
    queEs:
      'Acá se registra lo que salió de verdad. La factura X suma la deuda (salvo a consumidor final) y baja el stock; la A y la B bajan la deuda y no mueven stock; el recibo solo baja la deuda. Una J o una C cargada también baja el stock. La factura X se puede emitir desde la app: se numera 00101-…, no va a ARCA y dice «Documento no válido como factura». «Para despachar» lista los pedidos que Ventas aprobó; «Pedidos despachados», los que ya salieron; «Facturas cargadas», todas las facturas.',
    porRol: {
      DESPACHO: [
        EMITIR_X_PEDIDO,
        RECIBO,
        PAGO_SIN_PEDIDO,
        EMITIR_X_SIN_PEDIDO,
        CARGAR_PDF + ' El PDF se lee en tu dispositivo y no se guarda.',
        'Si un producto queda en negativo, contá cuántos hay de verdad y cargalo ahí mismo: el stock queda como lo contaste.',
        '«Despachado» cierra el pedido y libera lo reservado, pero no baja stock: el stock baja con la factura X.',
        VER_Y_ANULAR,
        NOTAS,
        CORREGIR,
        REMITO,
      ],
      VENTAS: [
        EMITIR_X_PEDIDO,
        RECIBO,
        PAGO_SIN_PEDIDO,
        COMPROBANTE,
        EMITIR_X_SIN_PEDIDO,
        CARGAR_PDF,
        'El stock que ves al reservar es orientativo: el real baja con la factura.',
        VER_Y_ANULAR,
        NOTAS,
        CORREGIR,
        REMITO,
      ],
      ADMINISTRACION: [
        EMITIR_X_PEDIDO,
        RECIBO,
        PAGO_SIN_PEDIDO,
        COMPROBANTE,
        EMITIR_X_SIN_PEDIDO,
        CARGAR_PDF,
        VER_Y_ANULAR,
        NOTAS,
        CORREGIR,
        REMITO,
      ],
      GERENCIA_PRODUCCION: [
        EMITIR_X_PEDIDO,
        RECIBO,
        PAGO_SIN_PEDIDO,
        COMPROBANTE,
        EMITIR_X_SIN_PEDIDO,
        CARGAR_PDF,
        'Si un producto queda en negativo, cargá el conteo ahí mismo.',
        VER_Y_ANULAR,
        NOTAS,
        CORREGIR,
        REMITO,
      ],
      GERENCIA: [
        EMITIR_X_PEDIDO,
        RECIBO,
        PAGO_SIN_PEDIDO,
        COMPROBANTE,
        EMITIR_X_SIN_PEDIDO,
        CARGAR_PDF,
        VER_Y_ANULAR,
        NOTAS,
        CORREGIR,
        REMITO,
      ],
    },
    aTener: [
      'La X baja el stock: revisá las cantidades antes. Si solo cargás una A o una B, el stock no se mueve: la mercadería sale con la X.',
      'Una factura no se carga dos veces: letra y número no se repiten en el mismo emisor.',
      'Los códigos que no están en el catálogo quedan anotados pero no mueven stock.',
      'Una factura X con notas de crédito o de débito no se anula: primero anulá las notas.',
    ],
  },
  '/armado': {
    queEs:
      'Los pedidos que hay que preparar y el stock del local. «Pedidos a armar» tiene una tarjeta por pedido que Ventas envió y todavía no salió completo: cliente, destino, fecha de entrega y, por producto, cuánto armar y cuánto hay. «Stock de Calle 5» sirve para contar, registrar lo que entra o sacar lo fallado. Lo que se confirma acá descuenta el stock y deja registrado el lote de cada unidad.',
    porRol: {
      ENCARGADA_STOCK: [
        'En «Pedidos a armar» cada tarjeta es un pedido. «En C5» es cuánto hay de cada producto: verde si alcanza, naranja si no.',
        'Si el stock alcanza, tocá «Hay»: Ventas lo ve en su lista como «hay ✓».',
        'Si no alcanza, tocá «Falta», escribí qué falta (por ejemplo «del 101 hay 12, no 20») y tocá «Avisar a Ventas». La nota es obligatoria.',
        'Cuando el pedido sale, tocá «Enviado». Se abre una ventana con lo pedido y lo que sale de cada producto.',
        'Si sale todo, dejá «Va completo». Si no, elegí «Va con faltantes» y escribí en «Sale» cuántas unidades salen de cada producto.',
        'Si sale distinto de lo pedido, escribí el motivo (fallado, no hay, lo pidió el cliente): es obligatorio.',
        'Tocá «Enviado» para confirmar (o «Volver» para salir sin hacer nada): se descuenta el stock y queda el lote de cada unidad.',
        'En «Stock de Calle 5»: «Contar», «Entró», «Salida sin pedido» y «Sacar fallado». Los pedidos se despachan siempre desde «Pedidos a armar».',
      ],
      GERENCIA: [
        'Ves una tarjeta por pedido, con lo que hay que armar y cuánto hay en Calle 5.',
        'Tocá «Hay» si alcanza el stock, o «Falta» (escribí qué falta y «Avisar a Ventas»).',
        'Tocá «Enviado» y elegí «Va completo» o «Va con faltantes» (con cuántas unidades salen de cada producto). Si sale distinto de lo pedido, escribí el motivo.',
        'Al confirmar se descuenta el stock y queda el lote de cada unidad.',
        'En «Stock de Calle 5» ves el stock, las reservas y los últimos movimientos, y podés contar, registrar entradas, salidas sin pedido y fallados.',
      ],
    },
    aTener: [
      '«Enviado» descuenta el stock y no se deshace: revisá las cantidades antes.',
      'Lo que no sale queda pendiente en el pedido hasta que salga.',
      NADA_SE_BORRA,
    ],
  },

  '/stock?vista=depositos': {
    queEs:
      'El stock de producto terminado de Fábrica, Calle 5 y Berna: tocá un depósito para ver el suyo. «Enviar a otro depósito» mueve mercadería entre los tres. Lo que sigue describe Calle 5, el local; Fábrica y Berna funcionan igual, sin la parte de pedidos. Arriba están «Unidades en el local» y «Productos con stock»; después, la tabla con las unidades de cada producto (y las retenidas por lote sin liberar), y las pestañas «Pedidos a despachar», «Por producto» y «Reservas». «Movimientos», en cada producto, abre su historial: de dónde vino cada ingreso, adónde fue cada egreso, el lote, el motivo y quién lo registró. Nada de eso se borra.',
    porRol: {
      VENTAS: [
        'Las unidades «retenidas: lote sin liberar» todavía no se pueden vender.',
        '«Contar» deja un producto en lo que hay de verdad: elegí el producto, escribí las «Unidades contadas» y tocá «Registrar conteo». La diferencia queda registrada como ajuste.',
        '«Entró» registra mercadería que llega: elegí motivo (devolución, por ejemplo), producto, cantidad y lote del envase, y tocá «Registrar».',
        '«Salida sin pedido» es para mostrador, ajuste o descarte: elegí motivo, producto, cantidad y lote. Los pedidos mayoristas se despachan desde «Pedidos a despachar».',
        '«Sacar fallado» saca el producto como descarte. Los ajustes y descartes piden una observación.',
        'En «Pedidos a despachar» están los enviados que no salieron completos: tocá «Despachar», revisá lo que sale de cada producto y confirmá con «Despachar completo» o «Despachar con faltantes». No podés sacar más de lo que hay para ese cliente.',
        'En «Por producto» ves lo que hay en Calle 5, lo reservado, lo libre, lo que piden los pedidos abiertos, lo que está en producción y lo que falta producir. Reservá con «Reservar» (para un pedido) o «Reservar para un cliente sin pedido».',
        'En «Reservas» ves lo reservado y cuánto ya salió. «Liberar», con un motivo (mínimo 3 letras), deja libre lo que no salió.',
      ],
      ADMINISTRACION: [
        '«Contar» deja un producto en lo que hay de verdad; «Entró» y «Salida sin pedido» registran movimientos con motivo, producto, cantidad y lote. «Sacar fallado» y los ajustes piden observación.',
        'En «Pedidos a despachar» tocá «Despachar» para sacar un pedido entero o con faltantes.',
        'En «Por producto» reservás con «Reservar» y, si falta producir, usás «Mandar a producir lo que falta»: revisá las cantidades y tocá «Enviar a producción».',
        'En «Reservas», «Liberar» suelta lo reservado, con un motivo.',
      ],
      GERENCIA: [
        'Ves el stock del local, lo reservado para cada cliente y lo que falta producir.',
        '«Contar», «Entró», «Salida sin pedido» y «Sacar fallado» registran movimientos: elegí producto, cantidad y lote.',
        'Los ajustes, descartes y fallados piden una observación.',
        'Despachás en «Pedidos a despachar» («Despachar»), reservás en «Por producto» y liberás, con motivo, en «Reservas».',
      ],
      GERENCIA_PRODUCCION: [
        'Ves el stock del local y lo que piden los pedidos abiertos.',
        'En «Por producto», si falta producir, tocá «Mandar a producir lo que falta», ajustá las cantidades y tocá «Enviar a producción»: crea el pedido de producción para Calle 5.',
        '«Contar», «Entró», «Salida sin pedido» y «Sacar fallado» registran movimientos. Los ajustes y fallados piden observación.',
        'En «Pedidos a despachar» tocá «Despachar» y en «Reservas», «Liberar» (con motivo).',
      ],
    },
    aTener: [
      'Un movimiento no se borra: se corrige con otro.',
      'La cantidad va siempre en positivo: el signo sale del motivo.',
      'El lote permite ubicar la mercadería si hay un retiro del mercado.',
    ],
  },

  '/facturas': {
    queEs:
      'Las facturas emitidas, con su estado y el CAE. Arriba están los contadores «Autorizadas» (con el total), «Rechazadas» y «Pendientes». Las facturas se emiten desde el pedido; acá se hace la nota de crédito de una factura de Holistor. En «Emisores» están los que pueden facturar, con su punto de venta.',
    porRol: {
      VENTAS: [
        'En el total de «Autorizadas», las notas de crédito restan.',
        'Filtrá con «Todas», «Autorizadas», «Rechazadas» o «Pendientes».',
        'Tocá el número de pedido para abrirlo.',
        '«CAE / motivo» muestra el CAE si está autorizada. Si está «Rechazada», el motivo que dio ARCA. Si está «Pendiente», dice «En curso» y se reintenta desde el pedido.',
        'Las facturas de la app se emiten y se anulan desde el pedido.',
        EMITIR_DESDE_PEDIDO,
        'Para una factura hecha en Holistor: «Nota de crédito sobre factura de Holistor». Copiá tipo, punto de venta, número y fecha, elegí el cliente, poné el importe y el motivo, y tocá «Verificar y emitir».',
      ],
      ADMINISTRACION: [
        'Filtrá con «Todas», «Autorizadas», «Rechazadas» o «Pendientes».',
        '«CAE / motivo» muestra el CAE o el motivo del rechazo.',
        'Para emitir, reintentar una pendiente o anular con nota de crédito, abrí el pedido (tocá su número).',
        EMITIR_DESDE_PEDIDO,
        'Para una factura hecha en Holistor: «Nota de crédito sobre factura de Holistor». Copiá tipo, punto de venta, número y fecha, elegí el cliente, poné el importe (todo o una parte) y el motivo, y tocá «Verificar y emitir».',
        'Las notas de crédito aparecen aparte y restan del total autorizado.',
      ],
      GERENCIA: [
        'Ves el total autorizado (las notas de crédito restan), cuántas facturas fueron rechazadas y cuántas están pendientes.',
        'Filtrá por estado con los botones de arriba.',
        'Tocá el pedido de una factura para ver su detalle.',
        'En una rechazada, «CAE / motivo» muestra el motivo que dio ARCA.',
        EMITIR_DESDE_PEDIDO,
      ],
      GERENCIA_PRODUCCION: [
        'Para emitir, reintentar o anular con nota de crédito, abrí el pedido (tocá su número).',
        EMITIR_DESDE_PEDIDO,
      ],
    },
    aTener: [
      '«Emisores»: los datos que se imprimen, el punto de venta de cada canal y el tope del monotributo. Los cambia Gerencia o el Administrador del sistema. Un emisor nuevo queda «Sin activar» hasta que se lo active; en producción, recién cuando su certificado está cargado.',
      '«A nombre de» se elige en cada factura. Si el cliente ya pagó, se sugiere el emisor de la cuenta donde entró la plata (se define en Tesorería, al editar la cuenta). Si elegís otro, avisa pero no lo impide.',
      '«Fecha de la factura»: es la de hoy y se puede elegir hasta 5 días atrás, pero no antes que la última factura del mismo tipo y punto de venta.',
      'A nombre de Athene, la hoja lleva un solo concepto, «PRODUCTOS DE BELLEZA PARA UÑAS», por el total. El importe lo escribís vos: es lo que pagó el cliente. No se eligen productos, y se puede hacer una por cada pago.',
      '«Ver / imprimir» abre la hoja con el QR de ARCA para imprimirla o guardarla como PDF. Solo en las autorizadas, con los datos del día en que se emitió.',
      'Antes de emitir, completá domicilio, localidad y provincia en «Clientes», y la forma de pago del pedido: después no se pueden agregar.',
      'La nota de crédito sobre una factura de Holistor se verifica en ARCA: si la factura no existe, no está autorizada, es de otro cliente o el importe la supera, no se emite. Resta en la cuenta del cliente si la factura es anterior al saldo inicial o está cargada en la app. Si quedó «En curso», tocá «Reintentar» en su fila.',
      'Una factura autorizada no se edita ni se borra: se anula en el pedido con «Anular con nota de crédito» y se vuelve a facturar.',
      CAMBIO_CLIENTE,
      'Si después de la A o B se entregó otra cosa, el pedido avisa «La factura no coincide con lo entregado» y ofrece la nota de crédito por la diferencia.',
      'La A o la B de un pedido de venta baja la deuda del cliente cuando ARCA la autoriza, y no mueve stock: eso lo hace la factura X.',
      'En el pedido: «Anular» acredita la factura entera y el cliente vuelve a deber ese importe; «Corregir» hace eso y abre una nueva; «Nota de crédito o débito» cambia solo una parte.',
      'Una nota de crédito por mercadería fallada o por ajuste de precio no mueve stock.',
      'Si aparece el aviso de «homologación», son pruebas contra ARCA, sin validez fiscal.',
    ],
  },

  '/clientes': {
    queEs:
      'El padrón de clientes: nombre, condición frente al IVA, documento y si le corresponde factura A o B. Los desactivados se ven atenuados, con la marca «Inactivo».',
    porRol: {
      VENTAS: [
        'Buscá por nombre o documento.',
        'Tocá «Nuevo cliente» y completá razón social o nombre, condición frente al IVA, tipo de documento (CUIT, CUIL, DNI o «Sin identificar») y número. Domicilio y correo son opcionales.',
        'El cuadro azul avisa qué factura le corresponde («Se le va a emitir Factura A» o «B»). Tocá «Dar de alta».',
        'Responsable Inscripto y Monotributo necesitan CUIT válido, de 11 dígitos. «Sin identificar» solo vale para Consumidor Final.',
        'Para corregir uno, tocá su fila, cambiá los datos y tocá «Guardar».',
        'Si ya no compra, abrilo y destildá «Activo».',
      ],
      ADMINISTRACION: [
        'Buscá por nombre o documento.',
        '«Nuevo cliente»: razón social, condición frente al IVA, documento y número (domicilio y correo son opcionales). Confirmá con «Dar de alta».',
        'Tocá una fila para editarlo y confirmá con «Guardar».',
        'Cargá con cuidado la condición frente al IVA: decide si se le factura A o B. El CUIT tiene que ser válido, de 11 dígitos.',
        'Si ya no opera, abrilo y destildá «Activo».',
      ],
      GERENCIA: [
        'Buscá por nombre o documento.',
        'Da de alta con «Nuevo cliente» y «Dar de alta», o corregí uno tocando su fila y «Guardar».',
        'El cuadro azul dice qué factura le corresponde según su condición de IVA.',
        'Para dar de baja a uno, abrilo y destildá «Activo».',
      ],
    },
    aTener: [
      'Un cliente nunca se borra: se desactiva y su historia queda.',
      'Con el documento o la condición de IVA mal cargados, la factura puede salir con el tipo equivocado.',
      'A un Monotributo se le factura A: ARCA no acepta Factura B.',
    ],
  },

  '/precios': {
    queEs:
      'Los precios de lista (con IVA incluido) y los descuentos que toman los pedidos nuevos. Tiene tres pestañas: «Precios de lista» (precio con IVA, neto y desde cuándo rige), «Descuentos por cliente» y «Escala por monto» (el descuento según el total del pedido mayorista).',
    porRol: {
      VENTAS: [
        'En «Precios de lista» buscá por nombre o código. «Sin precio» muestra solo los que faltan, con la cantidad entre paréntesis.',
        'Tocá «Cambiar» (o «Poner precio» si no tiene), escribí el «Nuevo precio de lista (con IVA)», mayor a cero, un motivo si querés («Aumento de septiembre») y tocá «Guardar precio».',
        'En «Descuentos por cliente» elegí cliente, producto (vacío es general), porcentaje (0 lo quita) y motivo, y tocá «Guardar». El descuento de un producto gana sobre el general.',
        'En «Escala por monto» tocá «Cambiar los cortes». En «Escala nueva» cargá «Desde» (el monto; el primero en $0) y «Descuento» de cada escalón; «Agregar escalón» suma otro. Indicá «Rige desde» y tocá «Guardar escala».',
      ],
      ADMINISTRACION: [
        'En «Precios de lista» tocá «Cambiar» o «Poner precio», escribí el precio con IVA y un motivo si querés, y tocá «Guardar precio».',
        'En «Descuentos por cliente» elegí cliente, producto (vacío es general), porcentaje (0 lo quita) y motivo, y tocá «Guardar».',
        'En «Escala por monto», «Cambiar los cortes» ajusta los escalones: el primero en $0, sin montos repetidos y con porcentajes de 0 a 100. Elegí «Rige desde» y tocá «Guardar escala».',
        '«Sin precio» muestra los productos que faltan.',
      ],
      GERENCIA: [
        'En «Precios de lista» tocá «Cambiar» o «Poner precio», escribí el precio con IVA y, si podés, el motivo. Confirmá con «Guardar precio».',
        '«Sin precio» muestra los productos que faltan.',
        'En «Descuentos por cliente» fijás un descuento por cliente (general o por producto) y en «Escala por monto» cambiás los escalones con «Cambiar los cortes».',
      ],
    },
    aTener: [
      'El precio anterior queda en el historial.',
      'Los pedidos ya cargados conservan el precio con el que se cargaron.',
      'Una escala nueva no cambia los pedidos ya enviados.',
    ],
  },

  '/administracion': {
    queEs:
      'Lo que hay que resolver hoy en Administración, por prioridad. Arriba hay ocho cuadros con importes y cantidades: tocá uno para ir a donde se resuelve. Abajo están las facturas por cargar, el flujo de fondos, las ventas por cliente, las compras por proveedor y los accesos a las demás pantallas.',
    porRol: {
      ADMINISTRACION: [
        'Tocá un cuadro para ir a donde se resuelve: «Pagos vencidos» (Cuentas de proveedores), «Solicitudes por aprobar» (Solicitudes de pago), «Facturas por cargar», «Diferencias con proveedores», «Cajas y bancos propios» (Tesorería), «IVA del mes» (Reportes), «A cobrar» (Cuentas de clientes) y «Próximos 7 días» (Reportes).',
        'El aviso rojo «Tenés N facturas por cargar» lista las recepciones que entraron sin comprobante. Siguen ahí hasta que cargues la factura.',
        'Tocá «Cargar factura»: se abre «Cargar comprobante» con la recepción ya vinculada.',
        'Elegí el tipo (Factura A, B o C, nota de crédito, o «Sin factura») y completá punto de venta, número, fecha, vencimiento del pago e importes (neto, IVA y otros en facturas A; total en el resto). Tocá «Cargar»: queda el IVA crédito y la deuda con el proveedor.',
        'Si vino sin factura, elegí «Sin factura»: esa compra no da crédito fiscal.',
        'Más abajo están el flujo de fondos, «Ventas por cliente», «Compras por proveedor» y los accesos a las demás pantallas.',
      ],
      GERENCIA: [
        'Ves pagos vencidos, solicitudes por aprobar, facturas por cargar, diferencias con proveedores, cajas y bancos propios, IVA del mes, lo que hay para cobrar y los vencimientos de los próximos 7 días.',
        'Tocá un cuadro para ir a la pantalla donde se resuelve (por ejemplo, «Solicitudes por aprobar» lleva a Solicitudes de pago).',
        'El aviso «Tenés N facturas por cargar» lista recepciones sin comprobante. Las carga Administración con «Cargar factura»; vos también podés.',
        'Los gráficos muestran el flujo de fondos y los volúmenes por cliente y proveedor.',
        'Los botones de abajo llevan a las demás pantallas.',
      ],
    },
    aTener: [
      'Una factura de proveedor no se edita: se anula desde la cuenta del proveedor y se carga de nuevo.',
      'Las compras «Sin factura» no dan crédito fiscal de IVA.',
      'No incluye stock valorizado (está en Costos) ni sueldos (están en Recibos de sueldo). Monotributos y comercio exterior esperan definición.',
    ],
  },

  '/tesoreria': {
    queEs:
      'Las cajas, los bancos, las billeteras y las cuentas de terceros. Cada tarjeta muestra el saldo y la última conciliación (en naranja si pasaron más de 30 días o nunca se hizo); debajo están los movimientos de la cuenta elegida. Los pagos a proveedores y los cobros de clientes se registran solos; acá va lo demás.',
    porRol: {
      ADMINISTRACION: [
        'Tocá una tarjeta para ver los movimientos de esa cuenta. Arriba está el total en cuentas propias.',
        '«Nueva cuenta»: escribí el nombre y elegí el tipo (caja, banco o billetera); en banco o billetera podés sumar el banco y el N° / CBU / alias. Marcá «Es de un tercero» si no es de Nail Show (el titular es obligatorio). Tocá «Crear».',
        '«Ingreso o egreso»: elegí «Sale plata» o «Entra plata», el importe, la fecha, el concepto (obligatorio), a quién o de quién y el comprobante, y tocá «Registrar». Los pagos a proveedores y los cobros a clientes se cargan desde su cuenta corriente.',
        '«Transferir» mueve plata entre dos cuentas: elegí «De», «A», el importe y el concepto.',
        '«Conciliar» compara el saldo con el real (extracto del banco o arqueo de caja): elegí el día, escribí el saldo real, explicá la diferencia si hay (obligatorio) y tocá «Registrar conciliación».',
        '«Editar cuenta» cambia nombre, banco, número o titular, o la desactiva: deja de aparecer para pagar y cobrar, y su historia queda.',
        'Para deshacer un movimiento tocá «Anular» (o «Anular transferencia», que revierte las dos cuentas) y escribí el motivo (mínimo 3 letras). Se registra el movimiento inverso. Los automáticos de pagos y cobros no se anulan acá.',
      ],
      GERENCIA: [
        'Ves el saldo de cada cuenta, el total en cuentas propias y los movimientos de la que elijas.',
        'Podés usar «Nueva cuenta», «Ingreso o egreso» (concepto e importe obligatorios), «Transferir» y «Conciliar» (si hay diferencia, hay que explicarla).',
        'Para corregir un movimiento usá «Anular», con un motivo; las transferencias, con «Anular transferencia».',
        'Los pagos y cobros generan su movimiento solos («automático»): no los cargues dos veces.',
      ],
    },
    aTener: [
      'Un movimiento no se edita ni se borra: se anula con motivo.',
      'Los pagos a proveedores y los cobros de clientes se anulan desde sus cuentas corrientes.',
    ],
  },

  '/cuentas-proveedores': {
    queEs:
      'Lo que le debemos a cada proveedor en cada empresa (Nail Show, Athene y Virginia, que es la X), y aparte lo que hay a nuestro favor; vencido, próximo vencimiento y si la cuenta coincide con lo que él informa. Al abrir uno se ve un gráfico por empresa, sus facturas (aumentan la deuda), sus pagos (la bajan) y el saldo corrido.',
    porRol: {
      ADMINISTRACION: [
        'Tocá un proveedor, o usá «Ir a un proveedor», para ver su cuenta; filtrá por período con «Desde» y «Hasta».',
        'El lápiz, al lado del nombre, cambia el nombre, el CUIT y los demás datos del proveedor. «Ordenar» pone la lista por mayor deuda o de la A a la Z. El tacho elimina un proveedor que no tenga saldo: no aparece más en las listas y sus movimientos quedan guardados. Se recupera en Catálogo, Proveedores, «Ver eliminados». «Excel» y «PDF», arriba, sacan el listado de saldos.',
        '«Nuevo proveedor» da de alta uno. Queda «sin dictamen» hasta que Dirección Técnica lo apruebe, pero igual podés pagarle y cargarle comprobantes.',
        '«Cargar factura», arriba (también en el inicio de Administración), carga la de cualquier proveedor: elegilo, o dalo de alta con «Nuevo proveedor». Al elegirlo se sugieren tipo, punto de venta, empresa, concepto, vencimiento y alícuota de su última factura: revisalos. El número y los importes van siempre a mano o desde el QR.',
        '«Cargar comprobante», dentro de la cuenta de un proveedor: elegí el tipo (Factura A, B o C, nota de crédito A, B o C, o «Sin factura») y a nombre de quién está (Nail Show, Athene o Virginia), completá punto de venta, número, fecha, «Vence el pago», «Concepto / observación» e importes (neto, alícuota, IVA y otros en facturas A; total en el resto) y tocá «Cargar». Una nota de crédito pide la factura que corrige («Corrige la factura»). «Adjuntar factura (PDF o foto)» lee el QR de ARCA y completa tipo, empresa, punto de venta, número, fecha y total (en un PDF también intenta el neto y el IVA): revisá los datos antes de cargar. Después se ve en la cuenta con «Ver documento».',
        '«Registrar pago»: elegí de quién es la deuda (Nail Show, Athene o Virginia), de qué cuenta sale («Sale de»), el medio, el importe y la referencia, y en «¿Qué cancela?» a qué comprobantes se imputa, sin pasarte de lo que debe cada uno ni del importe del pago. Lo que no imputás queda a cuenta.',
        '«Ajuste acreedor» sube lo que le debemos: corrige una orden de pago (se pagó de menos, o no se pagó). «Ajuste deudor» lo baja: corrige una factura de compra que estaba de más. Los dos piden empresa, fecha, importe y motivo; el pago o la factura que corrigen es opcional. Antes de guardar se ve cómo queda el saldo. No mueven plata, stock ni IVA.',
        '«Resumen bancario», arriba: lo que cobra el banco por la tarjeta corporativa. Elegí el banco (o dalo de alta con «Nuevo proveedor»), a nombre de quién está la tarjeta, fecha, vencimiento y número, y copiá del PDF mantenimiento, intereses, percepciones, sellos y otros. Suma a lo que le debemos al banco y su IVA cuenta como el de una factura A.',
        'Tocá un saldo para ver cuánto es de cada empresa y de dónde sale. Tocá una empresa para ver solo lo suyo. «Saldo inicial» es lo que se le debía al empezar un día y reemplaza a todo lo anterior.',
        '«Conciliar» compara el saldo de la app con el que informa el proveedor, empresa por empresa: elegí el día, escribí cada saldo informado (o tocá «Coincide»), mirá el total, explicá la diferencia si hay (obligatorio) y tocá «Registrar». La empresa que dejes vacía no se concilia.',
        '«Anular», en cada comprobante o pago, pide un motivo. Anular un pago revierte el egreso de la caja o banco y la deuda vuelve; un comprobante con pagos, notas de crédito o ajustes vigentes exige anular esos primero. Un ajuste también se anula ahí.',
      ],
      GERENCIA: [
        'Elegí un proveedor para ver su cuenta; filtrá por período con «Desde» y «Hasta».',
        '«Cargar factura», arriba, carga la factura del proveedor que elijas y sugiere los datos de su última factura.',
        'Podés usar «Registrar pago», «Cargar comprobante», «Conciliar» y «Saldo inicial». Tocá el saldo para ver de dónde sale.',
        '«Ajuste acreedor» sube lo que le debemos (corrige un pago) y «Ajuste deudor» lo baja (corrige una factura). «Resumen bancario» carga lo que cobra el banco por la tarjeta.',
        '«Anular» deja sin efecto un pago, un comprobante o un ajuste, con un motivo (mínimo 3 letras).',
        '«Historial» muestra quién cambió cada movimiento y cuándo.',
        'El lápiz, al lado del nombre, cambia el nombre, el CUIT y los demás datos del proveedor. «Ordenar» pone la lista por mayor deuda o de la A a la Z. El tacho elimina un proveedor que no tenga saldo: no aparece más en las listas y sus movimientos quedan guardados. Se recupera en Catálogo, Proveedores, «Ver eliminados». «Excel» y «PDF», arriba, sacan el listado de saldos.',
        '«Nuevo proveedor» da de alta uno; queda «sin dictamen» hasta que Dirección Técnica lo apruebe.',
      ],
    },
    aTener: [
      'Un comprobante o un pago no se edita ni se borra: se anula con motivo y se carga de nuevo.',
      'Sin factura no hay crédito fiscal de IVA.',
      'Las compras hechas con la tarjeta no van en el resumen bancario: se carga la factura de cada proveedor.',
      'Un comprobante con fecha anterior al saldo inicial no suma: ya está adentro. Si no lo estaba, corregí el saldo inicial.',
      'Los pagos se hacen desde acá o desde «Solicitudes de pago».',
    ],
  },

  '/cuentas-clientes': {
    queEs:
      'Lo que nos debe cada cliente en cada empresa (Nail Show, Athene y Virginia, que es la X), con el total. Lo que tiene a favor va aparte. Tocá un saldo para abrir la ventana con el gráfico por empresa y de dónde sale. Las A/B, además, hace cuánto se deben: hasta 30 días, 31 a 60, 61 a 90 y más de 90 (en rojo), y lo cobrado sin imputar a una factura. Al abrir uno se ven sus facturas, notas, recibos y cobros. La X suma la deuda (la de consumidor final no); la A y la B de una venta, los recibos y los cobros la bajan, en la cuenta de Virginia (X).',
    porRol: {
      ADMINISTRACION: [
        'Tocá un cliente, o usá «Ir a un cliente», para ver su cuenta; filtrá por período con «Desde» y «Hasta».',
        '«Excel» y «PDF», arriba, sacan el listado de saldos de todos los clientes.',
        'Tocá un saldo: arriba ves cuánto corresponde a cada empresa, con una barra. Tocá una empresa para ver solo lo suyo; «Ver todas las empresas» vuelve. «De dónde sale» lo separa en saldo inicial, facturas, notas y cobros. Abajo está cada movimiento.',
        '«Conciliar» compara el saldo de la app con el que informa el cliente, empresa por empresa: elegí el día, escribí cada saldo informado (o tocá «Coincide»), mirá el total, explicá la diferencia si hay (obligatorio) y tocá «Registrar». Solo lo hace Administración; los demás ven cómo quedó en la columna «Conciliación».',
        '«Saldo inicial»: lo que debía al empezar un día, por empresa. Reemplaza a todo lo anterior a esa fecha.',
        'Tocá «Registrar cobro»: elegí a quién le paga (Nail Show, Athene o Virginia), en qué cuenta entra («Entra a»), el medio, el importe y una referencia si querés.',
        'En «¿Qué facturas cancela?» imputá el cobro, sin pasarte de lo cobrado ni de lo que debe cada factura.',
        'Lo que no imputás queda como «Cobrado sin imputar».',
        'Tocá «Registrar cobro» para confirmar.',
        'Si un cobro estuvo mal, tocá «Anular» y escribí el motivo: se revierte el ingreso en la caja o banco y la factura vuelve a quedar pendiente. Después cargá el correcto.',
      ],
      GERENCIA: [
        'Abrí un cliente para ver sus facturas, notas de crédito, cobros y saldo.',
        'Tocá un saldo para ver cuánto es de cada empresa y de dónde sale. «Saldo inicial» lo carga o lo reemplaza.',
        '«Registrar cobro» anota lo que pagó: a qué empresa, cuenta, medio, importe e imputación a facturas. «Anular» lo deshace, con motivo.',
        '«Historial» muestra quién modificó cada movimiento.',
      ],
      VENTAS: [
        'Tocá un cliente para ver cuánto debe en cada empresa y de dónde sale. Tocá una empresa para ver solo lo suyo.',
        '«Registrar cobro» anota lo que pagó: a qué empresa, cuenta, medio, importe e imputación a facturas. «Anular» lo deshace, con motivo.',
      ],
      GERENCIA_PRODUCCION: [
        'Tocá un cliente para ver cuánto debe en cada empresa y de dónde sale. Tocá una empresa para ver solo lo suyo. Es solo para consultar: los cobros los carga Administración o Ventas.',
      ],
    },
    aTener: [
      'Un cobro no se borra ni se edita: se anula con motivo.',
      'Las facturas de prueba (homologación) no cuentan en los saldos.',
      'Un comprobante con fecha anterior al saldo inicial no suma: ya está adentro. Si no lo estaba, corregí el saldo inicial; un pago suelto se carga como recibo, marcando que el saldo no lo tenía.',
      'Las X de «Cliente ocasional» no van a la cuenta de nadie.',
    ],
  },

  '/solicitudes-pago': {
    queEs:
      'Cualquier área pide un pago y Administración lo aprueba y lo paga. La lista muestra qué se paga, a quién, quién lo pidió, el vencimiento, el importe y el estado (pendiente, aprobada, pagada, rechazada o anulada). «Comentarios (N)» es la conversación entre quien pidió y Administración; el último comentario se ve debajo del concepto.',
    porRol: {
      VENTAS: [
        'Tocá «Pedir un pago».',
        'Completá «Qué se paga», el proveedor (o «A quién» si no está cargado), el importe y el vencimiento. El medio sugerido es opcional.',
        'Tocá «Enviar a Administración»: queda «pendiente».',
        'Seguí el estado en la lista. «Pendientes y aprobadas» es la vista inicial; «Todas» incluye el resto.',
        'Si te equivocaste y sigue pendiente, tocá «Anular» y escribí el motivo (mínimo 3 letras).',
        'Si Administración pregunta algo, aparece debajo del concepto. Tocá «Comentarios» y respondé con «Comentar».',
        'Aprobar, rechazar y pagar es de Administración.',
      ],
      GERENCIA_PRODUCCION: [
        'Ves las solicitudes de todas las áreas, con quién pidió y cuándo.',
        'Tocá «Pedir un pago» para pagar algo de producción.',
        'Completá «Qué se paga», el proveedor (o «A quién»), el importe y «Vence», y tocá «Enviar a Administración».',
        'Seguí el estado en la lista.',
        'Para leer o responder, tocá «Comentarios (N)», escribí en «Nuevo comentario» y tocá «Comentar».',
        'Mientras esté pendiente podés tocar «Anular» en la tuya, con un motivo (mínimo 3 letras).',
        'Aprobar y pagar es de Administración.',
      ],
      ADMINISTRACION: [
        '«Pendientes y aprobadas» es lo que hay para resolver; «Todas» incluye el resto.',
        'En una pendiente tocá «Aprobar», o «Rechazar» (escribí el motivo y «Confirmar»).',
        'En una aprobada tocá «Pagar». Si es a un proveedor cargado, baja su cuenta corriente: elegí de qué cuenta sale, el medio y a qué comprobantes se imputa. Si no, se abre «Pagar la solicitud»: elegí la cuenta («Sale de») y, si querés, el comprobante.',
        '«Anular» deja sin efecto, con motivo, una aprobada o una pendiente que pediste vos.',
        'Para preguntar algo sin resolverla, tocá «Comentarios (N)», escribí en «Nuevo comentario» y tocá «Comentar». Quien la pidió lo ve y puede responder.',
        'Para pedir un pago vos, tocá «Pedir un pago», completá concepto, proveedor o destinatario, importe y vencimiento, y «Enviar a Administración».',
      ],
      GERENCIA: [
        'Ves las solicitudes de todas las áreas, con quién pidió y cuándo.',
        'Podés «Aprobar» o «Rechazar» las pendientes y «Pagar» las aprobadas.',
        '«Rechazar» y «Anular» piden motivo (mínimo 3 letras). Al pagar elegís la cuenta de la que sale la plata.',
        'También podés pedir un pago con «Pedir un pago».',
      ],
    },
    aTener: [
      'Para pedir un pago tu usuario necesita un sector asignado. Si «Enviar a Administración» no se activa, avisale al administrador del sistema.',
      'Una solicitud pagada no se modifica ni se borra.',
      'Un comentario tampoco: para corregirlo, agregá otro.',
    ],
  },

  '/reportes': {
    queEs:
      'Reportes por mes de IVA, ventas, resultado, flujo de fondos y compras, armados con lo que se carga día a día. Son solo para mirar.',
    porRol: {
      ADMINISTRACION: [
        'Elegí la pestaña: «IVA Compras vs. Ventas» (débito, crédito y posición del mes, «a pagar» o «a favor»), «Ventas» (facturado neto por mes y por cliente), «Resultado mensual», «Cash flow real», «Cash flow proyectado» o «Compras».',
        'El IVA es una estimación: la liquidación la hace el estudio.',
        'Las compras «Sin factura» no dan crédito fiscal.',
        '«Cash flow real»: lo que entró y salió por mes y cuenta, sin las transferencias. «Cash flow proyectado»: los vencimientos con fecha y, aparte, lo que no tiene fecha.',
        '«Compras» sigue cada compra desde el pedido de Producción hasta la recepción, la factura y el pago.',
        'Los datos se cargan en Facturas, Proveedores, Clientes y Tesorería.',
      ],
      GERENCIA: [
        'Elegí la pestaña: IVA, ventas, resultado mensual, cash flow real, cash flow proyectado o compras.',
        '«Resultado mensual» es ventas netas menos compras netas menos otros egresos. No es un estado contable y todavía no tiene costos.',
        '«Cash flow proyectado» muestra lo que vence y se espera cobrar.',
        '«Compras» muestra si cada compra está sin recibir, recibida sin factura cargada, impaga, pagada, descartada, o si es una recepción sin compra anotada.',
        'Si algo no cierra, buscá el detalle en la cuenta corriente de proveedores o de clientes.',
        'Las facturas de prueba (homologación) no cuentan.',
      ],
    },
    aTener: [
      'Una factura sin cargar no aparece acá.',
      'El IVA es una estimación, no la liquidación.',
    ],
  },

  '/usuarios': {
    queEs:
      'Las personas que usan el sistema, con su rol principal, los adicionales, el sector y el estado (Habilitado o Desactivado). Solo la ve el administrador del sistema.',
    porRol: {
      ADMINISTRADOR_SISTEMA: [
        'Tocá «Editar» en la fila de la persona.',
        'En «Rol principal» elegí su puesto. En «Roles adicionales» sumá otros si ocupa más de uno: los permisos se suman.',
        'Elegí su «Sector».',
        'Para dar de baja, apagá «Cuenta habilitada»: deja de entrar, pero su historial queda. Prendelo para volver a habilitarla.',
        'Tocá «Guardar» (o «Cancelar»). El rol cambia cuando la persona renueva su sesión: puede hacerlo con «Actualizar permisos» en su menú.',
        'Si te sacás el rol de administrador del sistema, perdés esta pantalla.',
      ],
    },
    aTener: [
      'Un usuario nunca se borra, solo se desactiva.',
      'Cada cambio queda en la auditoría.',
    ],
  },

  '/visibilidad': {
    queEs:
      'Qué pantallas y pestañas aparecen en el menú de cada rol. Solo cambia el menú: no da ni quita permisos sobre los datos.',
    porRol: {
      ADMINISTRADOR_SISTEMA: [
        'Cada fila es una pantalla (o una pestaña, sangrada debajo) y cada columna es un rol, con quién lo usa hoy.',
        'Tildado, ese rol la ve en su menú. Tocá la casilla para cambiarlo.',
        'El borde azul marca lo que es distinto del valor original.',
        'El cambio se guarda al instante.',
        'Si le mostrás una pantalla a un rol sin permiso sobre esos datos, la ve vacía.',
        'Vos ves todo siempre.',
      ],
    },
    aTener: ['Ocultar una pantalla no bloquea el acceso a los datos: es solo el menú.'],
  },

  '/auditoria': {
    queEs:
      'El registro de todo lo que se escribió en el sistema: quién, cuándo, y qué valor tenía antes y después. Es lo que un inspector va a pedir. Es de solo lectura.',
    porRol: {
      DIRECCION_TECNICA: [
        'Ves las últimas 200 escrituras, la más nueva primero.',
        'Cada fila indica el momento, la tabla, la operación (alta, cambio, intento de borrado, firma), el usuario y el rol de base.',
        '«Ver valores» muestra el «ANTES» y el «DESPUÉS»; «Ocultar» lo cierra.',
        'El aviso rojo («Escrituras con rol privilegiado») marca cambios que no hizo una persona: hay que justificarlos.',
      ],
      GERENCIA: [
        'Ves las últimas 200 escrituras, con usuario y momento.',
        '«Ver valores» muestra cómo estaba el registro antes y cómo quedó.',
        'Si aparece el aviso rojo de escrituras con rol privilegiado, avisá al administrador del sistema: hay que justificarlas.',
      ],
      ADMINISTRADOR_SISTEMA: [
        'Ves las últimas 200 escrituras con usuario, tabla, operación y rol de base.',
        '«Ver valores» muestra el «ANTES» y el «DESPUÉS» de cada una.',
        'Las filas con rol privilegiado van en rojo y un aviso arriba dice cuántas son: son anomalías y hay que justificarlas.',
      ],
    },
    aTener: ['Nadie puede modificar ni borrar la auditoría.'],
  },
};
