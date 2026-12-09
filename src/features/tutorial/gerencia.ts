import type { TutorialDef } from './tipos';

/**
 * Tutorial de Gerencia (Virginia): una pantalla por paso, en el orden del menú.
 * Describe lo que el rol ve y puede hacer en cada una; la base manda sobre lo
 * que de verdad se permite.
 */
export const TUTORIAL_GERENCIA: TutorialDef = {
  id: 'gerencia',
  titulo: 'Tutorial para Gerencia',
  roles: ['GERENCIA'],
  abrirEn: '/',
  botonEn: ['/'],
  pasos: [
    {
      titulo: 'Bienvenida',
      resumen:
        'Este tutorial recorre una por una las pantallas que ves. Tarda unos minutos y lo podés volver a abrir cuando quieras.',
      pasos: [
        'A la izquierda está el menú. Las pantallas están agrupadas: Inicio, Ventas, Producción, Stock, Calidad, Administración y finanzas, Gerencia e informes.',
        'En el celular, el botón redondo de abajo a la derecha abre el menú completo.',
        'Arriba de cada pantalla está el botón «¿Cómo funciona?». Te explica esa pantalla en particular.',
        'Para volver a ver este tutorial: tocá tu nombre abajo a la izquierda y elegí «Tutorial para Gerencia».',
        'Nada se borra en el sistema. Si algo se cargó mal, se anula con un motivo y queda el registro.',
      ],
    },
    {
      titulo: 'Tablero (tu inicio)',
      resumen:
        'Es lo primero que ves. Resume cómo está el circuito de insumos: qué está en cuarentena, qué está aprobado y qué falta rotular.',
      pasos: [
        'Arriba hay cuatro tarjetas: lotes en cuarentena, lotes aprobados, recepciones del mes y lotes sin rotular. Tocá una y vas a la lista.',
        'Más abajo hay un gráfico con los ingresos de los últimos 30 días y la cantidad de lotes en cada estado.',
        'La tabla «En cuarentena, a muestrear» te muestra qué lotes esperan que Calidad los analice.',
        'Acá solo mirás. Cada área hace sus acciones en su pantalla.',
      ],
      ruta: '/',
    },
    {
      titulo: 'Descargas',
      resumen:
        'Todos los documentos que se pueden bajar o imprimir, ordenados en carpetas: registros de lote, estabilidad, cotizaciones y más.',
      pasos: [
        'Tocá una carpeta para abrirla. Se muestran los últimos documentos.',
        'Tocá un documento: se abre su ficha, y ahí está el botón para descargar o imprimir.',
        'Tocá el nombre de la carpeta para ver la lista completa.',
      ],
      ruta: '/descargas',
    },
    {
      titulo: 'Ventas: la lista de pedidos',
      resumen:
        'Cada fila es un pedido de un cliente mayorista. Ves cliente, fecha, forma de pago, descuento, importe y estado del stock.',
      pasos: [
        'Arriba elegí «Abiertos», «Entregados» o «Todos». Empieza en «Abiertos».',
        'Para buscar uno, escribí el cliente, el número o el destino en el buscador.',
        'Una fila naranja tiene algo pendiente: falta stock, falta producir o falta armar. Una fila verde está entregada y paga. La columna «Faltantes» dice qué es.',
        'Tocá una fila para abrir el pedido.',
        'En la columna «Pago» cambiás el estado del pago sin abrir el pedido.',
      ],
      ruta: '/ventas',
    },
    {
      titulo: 'Ventas: cargar un pedido nuevo',
      resumen:
        'Un pedido es como la lista de precios con una columna para escribir cantidades. El total y el descuento se calculan solos.',
      pasos: [
        'En la lista de Ventas tocá «Nuevo pedido».',
        'Escribí el nombre del cliente. Si está en el padrón, elegilo de la lista que aparece.',
        'Completá «Entrega» (la fecha), «Forma de pago», «Destino» (envío o retiro, con nombre y domicilio) y «Observación» si hace falta.',
        'En «Descuento del pedido» elegí «Por monto» (lo calcula la escala) o «Fijo» (escribís el porcentaje).',
        'En la tabla de productos escribí la cantidad de cada uno. La columna «Calle 5» te dice cuánto hay disponible.',
        'Abajo ves el total, el descuento y cuánto te falta para el próximo escalón.',
        'Tocá «Guardar borrador» para guardarlo sin avisar a nadie. Cuando esté completo, tocá «Pedir fecha a Producción».',
        'Aprobar el pedido lo hace Ventas, no vos.',
      ],
      ruta: '/ventas',
    },
    {
      titulo: 'Pedidos a armar',
      resumen:
        'La lista de lo que hay que preparar para cada pedido, con lo que hay en Calle 5. La usa la encargada de stock.',
      pasos: [
        'Cada tarjeta es un pedido: número, cliente y una tabla con cuánto falta armar y cuánto hay en Calle 5.',
        'Con el pedido preparado, tocá «Enviado». Elegí «Va completo» o «Va con faltantes».',
        'Si sale distinto de lo pedido, escribí el motivo. Al confirmar se descuenta el stock.',
        'En la pestaña «Stock de Calle 5» ves el stock del local, las reservas y los últimos movimientos.',
      ],
      ruta: '/armado',
    },
    {
      titulo: 'Despacho: facturas X',
      resumen:
        'Acá se registra lo que salió de verdad. La factura cargada es lo que baja el stock real.',
      pasos: [
        'Tocá «Cargar factura» y elegí el PDF. Se lee en tu dispositivo y no se guarda.',
        'Elegí el canal: Mayorista, Educadores o Minorista. En Mayorista, revisá que el pedido sea el correcto.',
        'Tocá «Cargar factura y descontar stock».',
        '«Pedidos despachados» muestra los que ya salieron y «Facturas cargadas» todas las facturas.',
      ],
      ruta: '/despacho',
    },
    {
      titulo: 'Pedidos de producción',
      resumen:
        'Los pedidos que hay que fabricar, con su estado: pendientes, en producción, sin planificar y con entrega vencida.',
      pasos: [
        'Cambiá entre pedidos en curso y cerrados con los botones de arriba.',
        'Tocá una tarjeta para abrir el pedido: ves los productos y si hay material para hacerlo.',
        'Solo mirás. Producción los planifica.',
      ],
      ruta: '/pedidos',
    },
    {
      titulo: 'Clientes',
      resumen:
        'El padrón de clientes con su condición de IVA. De ahí sale qué factura corresponde: A, B u otra.',
      pasos: [
        'Para buscar, escribí el nombre o el documento.',
        'Tocá «Nuevo cliente», completá nombre, documento y condición de IVA, y tocá «Dar de alta».',
        'Para corregir datos, tocá la fila, cambiá lo que haga falta y tocá «Guardar».',
        'Para dar de baja a un cliente, abrilo y destildá «Activo». No se borra.',
        'El cuadro azul del formulario te dice qué factura le toca según su condición de IVA.',
      ],
      ruta: '/clientes',
    },
    {
      titulo: 'Precios y descuentos',
      resumen:
        'Los precios de lista, los descuentos por cliente y la escala de descuento por monto.',
      pasos: [
        'En «Precios de lista» tocá «Cambiar» (o «Poner precio» si falta). Escribí el precio con IVA y, si querés, el motivo.',
        'Tocá «Guardar precio». Los pedidos ya cargados no cambian.',
        '«Sin precio» te muestra rápido los productos a los que les falta precio.',
        'En «Descuentos por cliente» fijás un descuento a un cliente, general o por producto.',
        'En «Escala por monto» tocá «Cambiar los cortes» para modificar los escalones.',
      ],
      ruta: '/precios',
    },
    {
      titulo: 'Cotizaciones',
      resumen:
        'Sirve para calcular el precio de un producto a partir de su costo y el margen que querés, y armar un PDF para el cliente.',
      pasos: [
        'Tocá «Nueva cotización». Escribí el «Título del producto».',
        'En «Partir de» elegí «Hoja en blanco» o «Copiar un producto». Tocá «Crear cotización».',
        'En el editor completá el producto, el contenido por unidad y la cantidad cotizada. Elegí si es para un cliente, un cliente potencial o uso interno.',
        'En «Composición por unidad» tocá «Agregar componente». Elegí un insumo, escribí cuánto lleva por unidad y tocá «Agregar».',
        'Mirá el «Costo unitario». Elegí «Fijo el margen» o «Fijo el precio» y escribí el valor.',
        'Si el margen queda bajo el mínimo, escribí por qué se cotiza así. Sin ese texto no se puede emitir.',
        'Tocá «Emitir cotización». Después podés abrir el PDF para el cliente, duplicarla o anularla con un motivo.',
      ],
      ruta: '/cotizaciones',
    },
    {
      titulo: 'Planificación y producción',
      resumen:
        'El plan de producción en un Gantt (barras por día) y en un calendario. Ves cuándo se produce cada pedido.',
      pasos: [
        'Cambiá entre «Gantt» y «Calendario» con los botones de arriba.',
        'Una línea roja marca el día de hoy.',
        'En la pestaña de órdenes ves cada orden de producción y su avance. Tocá una para ver sus etapas y quién las hizo.',
        'Solo mirás. No movés pedidos.',
      ],
      ruta: '/planificacion',
    },
    {
      titulo: 'Fórmulas y calculadora',
      resumen: 'Qué lleva cada producto y cuánto de cada insumo hace falta para un lote.',
      pasos: [
        'Tocá una fórmula para ver sus componentes, la densidad, el estado y el procedimiento.',
        'En la calculadora elegí un producto y escribí cuánto querés hacer. Te dice cuánto de cada insumo se necesita.',
        'Solo mirás. Las fórmulas las aprueba Dirección Técnica.',
      ],
      ruta: '/formulas',
    },
    {
      titulo: 'Tercerizados',
      resumen:
        'Los clientes para los que Nail Show fabrica con la marca de ellos. Cada uno tiene su ficha con pedidos, stock y producción.',
      pasos: [
        'Cada cuadrito de color es un cliente. Tocalo para abrir su ficha.',
        'Tocá «Nuevo cliente», escribí el nombre, elegí un color y tocá «Dar de alta».',
        'En la ficha, «Editar» cambia el nombre, el color, las observaciones y si está activo.',
      ],
      ruta: '/tercerizados',
    },
    {
      titulo: 'Stock y recepciones',
      resumen:
        'El stock de insumos y las mercaderías que entraron. Tiene varias pestañas.',
      pasos: [
        '«Insumos»: cuánto hay de cada materia prima.',
        '«Recepciones»: lo que llegó de los proveedores.',
        '«Stock de seguridad»: la cantidad mínima que querés tener de cada producto. Tocá el lápiz para cambiarla y «Producir para stock» para pedir producción.',
        '«Depósitos»: el stock de Fábrica, Calle 5 y Berna.',
        '«Conteo»: acá se cargan los conteos físicos.',
      ],
      ruta: '/stock',
    },
    {
      titulo: 'Lotes de insumo',
      resumen:
        'Todos los lotes de materia prima recibidos, con su estado de calidad: cuarentena, análisis, aprobado o rechazado.',
      pasos: [
        'Buscá por número interno, lote del proveedor o nombre del insumo. Filtrá por estado con los botones.',
        'Tocá una fila para ver la ficha del lote.',
        'Si hay un problema, en la ficha podés tocar «Bloquear lote». Elegí el motivo y escribí el fundamento.',
        'Aprobar y rechazar lotes es de Dirección Técnica y Calidad.',
      ],
      ruta: '/lotes',
    },
    {
      titulo: 'Catálogos',
      resumen: 'Las listas maestras: insumos, productos, proveedores y depósitos.',
      pasos: [
        'Elegí la pestaña que querés ver.',
        'En insumos y productos hay un buscador.',
        'Solo mirás. Las altas las hacen las áreas responsables.',
      ],
      ruta: '/catalogos',
    },
    {
      titulo: 'Compras pendientes',
      resumen:
        'Lo que falta comprar. Cada compra está ligada al pedido para el que se anotó.',
      pasos: [
        'Arriba ves los contadores, después las compras abiertas y el historial.',
        'Solo mirás. Las compras las anota Gerencia de Producción.',
      ],
      ruta: '/compras',
    },
    {
      titulo: 'Liberación de lotes',
      resumen:
        'Los lotes de producto terminado que esperan que Dirección Técnica los libere para vender.',
      pasos: [
        'Ves los lotes pendientes y los ya resueltos.',
        'Tocá «Batch record» para abrir el registro completo de cómo se hizo el lote.',
        'Solo mirás. Liberar o rechazar es de Dirección Técnica.',
      ],
      ruta: '/liberacion',
    },
    {
      titulo: 'Especificaciones',
      resumen:
        'Dicen qué requisitos debe cumplir cada material o producto para aprobarse.',
      pasos: [
        'Tocá una especificación para ver sus componentes y requisitos.',
        'Solo mirás. Las carga Dirección Técnica.',
      ],
      ruta: '/especificaciones',
    },
    {
      titulo: 'Estabilidad acelerada',
      resumen:
        'Pruebas para saber cuánto dura un producto: se lo guarda en una condición y se mide cada tanto.',
      pasos: [
        'Tocá un estudio para ver cada parámetro, sus resultados y la conclusión.',
        'Solo mirás. Los estudios los carga Dirección Técnica.',
      ],
      ruta: '/estabilidad',
    },
    {
      titulo: 'Administración (resumen)',
      resumen:
        'Lo que hay que resolver en plata: pagos vencidos, solicitudes por aprobar, facturas por cargar y diferencias con proveedores.',
      pasos: [
        'Cada cuadro lleva a la pantalla donde se resuelve. Por ejemplo, «Solicitudes por aprobar» lleva a Solicitudes de pago.',
        'Más abajo ves el saldo de cajas y bancos, el IVA del mes, lo que hay para cobrar y los vencimientos de los próximos 7 días.',
        'Los gráficos muestran el flujo de fondos.',
      ],
      ruta: '/administracion',
    },
    {
      titulo: 'Facturas',
      resumen: 'Todas las facturas emitidas, con su estado frente a ARCA.',
      pasos: [
        'Arriba ves el total autorizado (las notas de crédito restan), cuántas fueron rechazadas y cuántas están pendientes.',
        'Filtrá por estado con los botones.',
        'Si una está rechazada, la columna «CAE / motivo» dice por qué.',
        'Tocá el pedido de una factura para ver su detalle.',
      ],
      ruta: '/facturas',
    },
    {
      titulo: 'Cuentas de proveedores',
      resumen: 'Cuánto le debemos a cada proveedor, qué está vencido y qué pagamos.',
      pasos: [
        'Elegí un proveedor para ver su detalle. Podés filtrar por período.',
        'Tocá «Registrar pago». Elegí la cuenta de la que sale la plata, el importe y qué comprobantes cancela.',
        'Tocá «Cargar comprobante» para anotar una factura del proveedor.',
        'Tocá «Anular» para deshacer algo. Pide un motivo.',
        'Tocá «Nuevo proveedor» para dar de alta uno. Queda «sin dictamen» hasta que Dirección Técnica lo apruebe.',
      ],
      ruta: '/cuentas-proveedores',
    },
    {
      titulo: 'Cuentas de clientes',
      resumen: 'Cuánto nos debe cada cliente y desde cuándo.',
      pasos: [
        'Abrí un cliente para ver sus facturas, notas de crédito, cobros y saldo.',
        'Tocá «Registrar cobro». Elegí la cuenta donde entra la plata, el medio y el importe, y marcá qué facturas cancela.',
        'Tocá «Anular» para deshacer un cobro. Pide un motivo.',
        'El «Historial» muestra quién cambió cada movimiento.',
      ],
      ruta: '/cuentas-clientes',
    },
    {
      titulo: 'Tesorería',
      resumen: 'El dinero que tenemos en cada caja y banco, y todos sus movimientos.',
      pasos: [
        'Arriba ves el saldo de cada cuenta y el total. Elegí una para ver sus movimientos.',
        'Tocá «Nueva cuenta» para crear una caja o un banco.',
        'Tocá «Ingreso o egreso». Escribí el concepto y el importe.',
        'Tocá «Transferir» para mover plata entre cuentas propias.',
        'Tocá «Conciliar» para comparar con el extracto del banco. Si hay diferencia, explicala.',
        'Los pagos y cobros crean su movimiento solos. No los cargues de nuevo.',
      ],
      ruta: '/tesoreria',
    },
    {
      titulo: 'Solicitudes de pago',
      resumen:
        'Cada área pide acá los pagos que necesita. Alguien aprueba y después se paga.',
      pasos: [
        'Ves todas las solicitudes, con quién la pidió y cuándo.',
        'En una pendiente, tocá «Aprobar» o «Rechazar». Rechazar pide un motivo.',
        'En una aprobada, tocá «Pagar» y elegí la cuenta de la que sale la plata.',
        'Para pedir un pago vos, tocá «Pedir un pago».',
      ],
      ruta: '/solicitudes-pago',
    },
    {
      titulo: 'Costos',
      resumen:
        'Cuánto cuesta cada insumo y cada producto, los gastos y cuánta plata hay parada en stock.',
      pasos: [
        '«Insumos»: el costo vigente de cada materia prima. «Desactualizado» significa que hace tiempo que no se actualiza.',
        '«Productos»: el costo de cada producto dividido en granel, envase y mano de obra. Tocá una fila para ver el desglose.',
        '«Stock valorizado»: cuánta plata hay en insumos y en producto terminado.',
        '«Gastos»: tocá «Cargar gasto». Elegí la categoría, el mes al que corresponde, la descripción, la moneda y el importe.',
        '«Avisos»: precios de compra que subieron más que la inflación.',
        'Los parámetros (costo hora, margen mínimo) los cambia Finanzas.',
      ],
      ruta: '/costos',
    },
    {
      titulo: 'Resultado',
      resumen:
        'Si el mes dio ganancia o pérdida, y cuánto hay que facturar para no perder.',
      pasos: [
        'Verde es ganancia y rojo es pérdida.',
        '«Punto de equilibrio» es lo que hay que facturar para no perder.',
        'Si hay un aviso amarillo, se vendió algo sin costo completo. El resultado real es peor que el que ves.',
        'El gráfico compara facturación y costos mes a mes.',
        'Con «Excel» y «PDF» lo exportás o imprimís.',
      ],
      ruta: '/resultado',
    },
    {
      titulo: 'Eficiencia',
      resumen: 'Qué productos dan más plata y qué insumos tienen plata parada.',
      pasos: [
        'Elegí el período arriba: último mes, 3, 6 o 12 meses.',
        'La curva de Pareto muestra los pocos productos (clase A) que explican casi toda la facturación.',
        'La matriz cruza facturación con margen. Un producto A con margen bajo es un problema.',
        '«Stock: rotación» muestra qué insumos llevan mucho tiempo parados.',
        '«Precios por proveedor» muestra a quién conviene comprarle cada insumo.',
      ],
      ruta: '/eficiencia',
    },
    {
      titulo: 'Resumen de gerencia',
      resumen:
        'Pocos números, grandes. Es la vista más rápida para saber cómo viene el negocio.',
      pasos: [
        '«Resultado del mes»: verde si hay ganancia, rojo si hay pérdida.',
        '«Facturación» y «Punto de equilibrio»: cuánto se vendió y cuánto hacía falta vender.',
        '«Producción del mes»: cuántas unidades se terminaron.',
        'Abajo están los cinco productos más vendidos y las últimas órdenes terminadas.',
        'Si un número muestra «—», falta cargar el tipo de cambio o la inflación del mes. Lo carga Finanzas.',
      ],
      ruta: '/gerencia',
    },
    {
      titulo: 'Reportes',
      resumen: 'Informes del mes para llevar al estudio contable o revisar los números.',
      pasos: [
        'Elegí la pestaña: IVA, ventas, resultado mensual, cash flow real, cash flow proyectado o compras.',
        '«Cash flow proyectado» muestra lo que vence y lo que se espera cobrar.',
        '«Compras» muestra en qué situación está cada compra: sin recibir, sin factura, impaga o pagada.',
        'Las facturas de prueba no cuentan en los números.',
      ],
      ruta: '/reportes',
    },
    {
      titulo: 'Informes y estadísticas',
      resumen:
        'Cuánto produce cada operaria y los informes de producción para bajar a Excel.',
      pasos: [
        '«Productividad»: barras con las unidades por hora de cada operaria en el mes.',
        '«Informe mensual»: quién hizo qué tarea, de qué producto y en qué horario.',
        '«Informe anual»: cada producto por semana.',
        'Elegí el mes o el año y tocá «Descargar Excel».',
      ],
      ruta: '/informes',
    },
    {
      titulo: 'Auditoría',
      resumen:
        'El registro de quién cambió qué y cuándo. Nadie puede borrarlo ni modificarlo.',
      pasos: [
        'Ves las últimas escrituras con el usuario y el momento.',
        'Tocá «Ver valores» para ver cómo estaba el dato antes y cómo quedó después.',
        'Si aparece un aviso rojo de escrituras con rol privilegiado, avisale al administrador del sistema.',
      ],
      ruta: '/auditoria',
    },
    {
      titulo: 'Listo',
      resumen: 'Ya conocés todas las pantallas. No hace falta acordarse de todo.',
      pasos: [
        'Cuando dudes, tocá «¿Cómo funciona?» arriba de la pantalla.',
        'Si algo falla, el aviso rojo trae un botón «Cómo solucionarlo».',
        'Para ver este tutorial otra vez: tu nombre abajo a la izquierda, «Tutorial para Gerencia».',
      ],
    },
  ],
};
