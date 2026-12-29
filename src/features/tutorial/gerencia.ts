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
      resumen: 'Este tutorial recorre las pantallas que ves. Tarda unos minutos.',
      pasos: [
        'A la izquierda está el menú, agrupado: Inicio, Ventas, Producción, Stock, Calidad, Administración y finanzas, Gerencia e informes.',
        'En el celular, el botón redondo de abajo a la derecha abre el menú.',
        '«¿Cómo funciona?», arriba, explica cada pantalla.',
        'Para volver a verlo: tocá tu nombre abajo a la izquierda y elegí «Tutorial para Gerencia».',
        'Nada se borra: lo mal cargado se anula con un motivo.',
      ],
    },
    {
      titulo: 'Tablero (tu inicio)',
      resumen:
        'Cómo están los insumos: qué está en cuarentena, qué está aprobado y qué falta rotular.',
      pasos: [
        'Tocá una tarjeta para ir a su lista: lotes en cuarentena, lotes aprobados, recepciones del mes y lotes sin rotular.',
        'Más abajo están los ingresos de los últimos 30 días y los lotes en cada estado.',
        '«En cuarentena, a muestrear» son los lotes que esperan que Calidad los analice.',
        'Acá solo mirás.',
      ],
      ruta: '/',
    },
    {
      titulo: 'Descargas',
      resumen:
        'Los documentos para bajar o imprimir, en carpetas: registros de lote, estabilidad, cotizaciones y más.',
      pasos: [
        'Tocá una carpeta para ver los últimos documentos.',
        'Tocá un documento: en su ficha está el botón para descargar o imprimir.',
        'Tocá el nombre de la carpeta para ver todos.',
      ],
      ruta: '/descargas',
    },
    {
      titulo: 'Ventas: la lista de pedidos',
      resumen:
        'Cada fila es un pedido mayorista, con cliente, fecha, forma de pago, descuento, importe y estado del stock.',
      pasos: [
        'Arriba elegí «Abiertos», «Entregados» o «Todos». Empieza en «Abiertos».',
        'Buscá por cliente, número o destino.',
        'Naranja: falta stock, producir o armar; la columna «Faltantes» dice qué. Verde: entregado y pago.',
        'Tocá una fila para abrir el pedido.',
        'En la columna «Pago» cambiás el estado del pago sin abrir el pedido.',
      ],
      ruta: '/ventas',
    },
    {
      titulo: 'Ventas: cargar un pedido nuevo',
      resumen:
        'Un pedido es la lista de precios con una columna para escribir cantidades. El total y el descuento se calculan solos.',
      pasos: [
        'En la lista de Ventas tocá «Nuevo pedido».',
        'Escribí el nombre del cliente y, si está en el padrón, elegilo de la lista.',
        'Completá «Entrega» (la fecha), «Forma de pago», «Destino» (envío o retiro, con nombre y domicilio) y «Observación» si hace falta.',
        'En «Descuento del pedido» elegí «Por monto» (lo calcula la escala) o «Fijo» (escribís el porcentaje).',
        'Escribí la cantidad de cada producto. La columna «Calle 5» dice cuánto hay disponible.',
        'Abajo ves el total, el descuento y cuánto te falta para el próximo escalón.',
        '«Guardar borrador» lo guarda sin avisar a nadie. Cuando esté completo, tocá «Pedir fecha a Producción».',
        'Aprobar el pedido lo hace Ventas.',
      ],
      ruta: '/ventas',
    },
    {
      titulo: 'Pedidos a armar',
      resumen:
        'Lo que hay que preparar para cada pedido y lo que hay en Calle 5. La usa la encargada de stock.',
      pasos: [
        'Cada tarjeta es un pedido, con cuánto falta armar y cuánto hay en Calle 5.',
        'Con el pedido preparado, tocá «Enviado». Elegí «Va completo» o «Va con faltantes».',
        'Si sale distinto de lo pedido, escribí el motivo. Al confirmar se descuenta el stock.',
        'En «Stock de Calle 5» ves el stock del local, las reservas y los últimos movimientos.',
      ],
      ruta: '/armado',
    },
    {
      titulo: 'Despacho: facturas X',
      resumen: 'Acá se registra lo que salió de verdad: la factura X baja el stock real.',
      pasos: [
        'Tocá «Cargar factura» y elegí el PDF. Se lee en tu dispositivo y no se guarda.',
        'Elegí el canal: Mayorista, Educadores o Minorista. En Mayorista, revisá que el pedido sea el correcto.',
        'Tocá «Cargar factura y descontar stock». Una A o B no mueve stock: baja la deuda.',
        '«Pedidos despachados» muestra los que ya salieron y «Facturas cargadas» todas las facturas.',
      ],
      ruta: '/despacho',
    },
    {
      titulo: 'Pedidos de producción',
      resumen:
        'Los pedidos para fabricar: pendientes, en producción, sin planificar y con entrega vencida.',
      pasos: [
        'Cambiá entre pedidos en curso y cerrados con los botones de arriba.',
        'Tocá una tarjeta para ver los productos y si hay material para hacerlos.',
        'Solo mirás. Producción los planifica.',
      ],
      ruta: '/pedidos',
    },
    {
      titulo: 'Clientes',
      resumen:
        'Los clientes y su condición de IVA, que decide qué factura corresponde: A, B u otra.',
      pasos: [
        'Buscá por nombre o documento.',
        'Tocá «Nuevo cliente», completá nombre, documento y condición de IVA, y tocá «Dar de alta».',
        'Para corregir datos, tocá la fila, cambialos y tocá «Guardar».',
        'Para dar de baja a uno, abrilo y destildá «Activo».',
        'El cuadro azul dice qué factura le toca.',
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
        '«Sin precio» muestra los productos que faltan.',
        'En «Descuentos por cliente» fijás un descuento general o por producto.',
        'En «Escala por monto» tocá «Cambiar los cortes» para cambiar los escalones.',
      ],
      ruta: '/precios',
    },
    {
      titulo: 'Cotizaciones',
      resumen:
        'Calculás el precio de un producto según su costo y el margen que querés, y armás un PDF para el cliente.',
      pasos: [
        'Tocá «Nueva cotización». Escribí el «Título del producto».',
        'En «Partir de» elegí «Hoja en blanco» o «Copiar un producto». Tocá «Crear cotización».',
        'Completá el producto, el contenido por unidad y la cantidad cotizada. Elegí si es para un cliente, un cliente potencial o uso interno.',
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
        'Cuándo se produce cada pedido, en un Gantt (barras por día) y en un calendario.',
      pasos: [
        'Cambiá entre «Gantt» y «Calendario» con los botones de arriba.',
        'La línea roja es la entrega comprometida.',
        'En la pestaña de órdenes, tocá una para ver sus etapas y quién las hizo.',
        'Solo mirás.',
      ],
      ruta: '/planificacion',
    },
    {
      titulo: 'Fórmulas y calculadora',
      resumen: 'Qué lleva cada producto y cuánto de cada insumo hace falta para un lote.',
      pasos: [
        'Tocá una fórmula para ver sus componentes, la densidad, el estado y el procedimiento.',
        'En la calculadora elegí un producto y cuánto querés hacer: dice cuánto de cada insumo hace falta.',
        'Solo mirás. Las fórmulas las aprueba Dirección Técnica.',
      ],
      ruta: '/formulas',
    },
    {
      titulo: 'Tercerizados',
      resumen:
        'Los clientes para los que Nail Show fabrica con la marca de ellos, con sus pedidos, stock y producción.',
      pasos: [
        'Tocá el cuadrito de un cliente para abrir su ficha.',
        'Tocá «Nuevo cliente», escribí el nombre, elegí un color y tocá «Dar de alta».',
        '«Editar», en la ficha, cambia nombre, color, observaciones y si está activo.',
      ],
      ruta: '/tercerizados',
    },
    {
      titulo: 'Stock y recepciones',
      resumen: 'El stock y la mercadería que entró, en pestañas.',
      pasos: [
        '«Insumos»: cuánto hay de cada materia prima.',
        '«Recepciones»: lo que llegó de los proveedores.',
        '«Stock de seguridad»: el mínimo que querés tener de cada producto. El lápiz lo cambia y «Producir para stock» pide producción.',
        '«Depósitos»: el stock de Fábrica, Calle 5 y Berna.',
        '«Conteo»: los conteos físicos.',
      ],
      ruta: '/stock',
    },
    {
      titulo: 'Lotes de insumo',
      resumen:
        'Los lotes de materia prima recibidos y su estado: cuarentena, análisis, aprobado o rechazado.',
      pasos: [
        'Buscá por número interno, lote del proveedor o insumo, y filtrá por estado.',
        'Tocá una fila para ver la ficha del lote.',
        'Si hay un problema, tocá «Bloquear lote» en la ficha, elegí el motivo y escribí el fundamento.',
        'Aprobar y rechazar lotes es de Dirección Técnica y Calidad.',
      ],
      ruta: '/lotes',
    },
    {
      titulo: 'Catálogos',
      resumen: 'Las listas maestras: insumos, productos, proveedores y depósitos.',
      pasos: ['Elegí la pestaña.', 'Insumos y productos tienen buscador.', 'Solo mirás.'],
      ruta: '/catalogos',
    },
    {
      titulo: 'Compras pendientes',
      resumen: 'Lo que falta comprar y para qué pedido.',
      pasos: [
        'Ves las compras abiertas y el historial.',
        'Solo mirás. Las compras las anota Gerencia de Producción.',
      ],
      ruta: '/compras',
    },
    {
      titulo: 'Liberación de lotes',
      resumen:
        'Los lotes de producto terminado que Dirección Técnica tiene que liberar para vender.',
      pasos: [
        'Ves los lotes pendientes y los ya resueltos.',
        '«Batch record» abre el registro completo del lote.',
        'Solo mirás. Liberar o rechazar es de Dirección Técnica.',
      ],
      ruta: '/liberacion',
    },
    {
      titulo: 'Especificaciones',
      resumen: 'Los requisitos que cada material o producto debe cumplir para aprobarse.',
      pasos: [
        'Tocá una especificación para ver sus componentes y requisitos.',
        'Solo mirás. Las carga Dirección Técnica.',
      ],
      ruta: '/especificaciones',
    },
    {
      titulo: 'Estabilidad acelerada',
      resumen:
        'Pruebas para saber cuánto dura un producto: se guarda en una condición y se mide cada tanto.',
      pasos: [
        'Tocá un estudio para ver cada parámetro, sus resultados y la conclusión.',
        'Solo mirás. Los estudios los carga Dirección Técnica.',
      ],
      ruta: '/estabilidad',
    },
    {
      titulo: 'Administración (resumen)',
      resumen:
        'Lo que hay que resolver: pagos vencidos, solicitudes por aprobar, facturas por cargar y diferencias con proveedores.',
      pasos: [
        'Tocá un cuadro para ir a donde se resuelve.',
        'Más abajo ves el saldo de cajas y bancos, el IVA del mes, lo que hay para cobrar y los vencimientos de los próximos 7 días.',
        'Los gráficos muestran el flujo de fondos.',
      ],
      ruta: '/administracion',
    },
    {
      titulo: 'Facturas',
      resumen: 'Las facturas emitidas y su estado en ARCA.',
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
        'Elegí un proveedor para ver su detalle; podés filtrar por período.',
        'Tocá «Registrar pago». Elegí la cuenta de la que sale la plata, el importe y qué comprobantes cancela.',
        '«Cargar factura», arriba, anota una factura del proveedor que elijas y sugiere los datos de la última.',
        '«Anular» deshace un pago o comprobante, con un motivo.',
        '«Nuevo proveedor» da de alta uno. Queda «sin dictamen» hasta que Dirección Técnica lo apruebe.',
      ],
      ruta: '/cuentas-proveedores',
    },
    {
      titulo: 'Cuentas de clientes',
      resumen: 'Cuánto nos debe cada cliente y desde cuándo.',
      pasos: [
        'Abrí un cliente para ver cuánto debe en cada empresa, sus facturas, notas y cobros.',
        'Tocá «Registrar cobro». Elegí a qué empresa le paga, la cuenta donde entra la plata, el medio y el importe, y marcá qué facturas cancela.',
        '«Anular» deshace un cobro, con un motivo.',
        '«Historial» muestra quién cambió cada movimiento.',
      ],
      ruta: '/cuentas-clientes',
    },
    {
      titulo: 'Tesorería',
      resumen: 'La plata de cada caja y banco, y sus movimientos.',
      pasos: [
        'Arriba está el saldo de cada cuenta y el total. Elegí una para ver sus movimientos.',
        '«Nueva cuenta» crea una caja o un banco.',
        'En «Ingreso o egreso» escribí el concepto y el importe.',
        '«Transferir» mueve plata entre cuentas propias.',
        '«Conciliar» compara con el extracto del banco. Si hay diferencia, explicala.',
        'Los pagos y cobros crean su movimiento solos: no los cargues de nuevo.',
      ],
      ruta: '/tesoreria',
    },
    {
      titulo: 'Solicitudes de pago',
      resumen: 'Cada área pide sus pagos; se aprueban y después se pagan.',
      pasos: [
        'Ves quién pidió cada una y cuándo.',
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
        '«Insumos»: el costo vigente de cada materia prima. «Desactualizado»: hace tiempo que no se actualiza.',
        '«Productos»: el costo en granel, envase y mano de obra. Tocá una fila para ver el desglose.',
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
        'Con un aviso amarillo, se vendió algo sin costo completo: el resultado real es peor que el que ves.',
        'El gráfico compara facturación y costos mes a mes.',
        '«Excel» y «PDF» lo exportan o imprimen.',
      ],
      ruta: '/resultado',
    },
    {
      titulo: 'Eficiencia',
      resumen: 'Qué productos dan más plata y qué insumos tienen plata parada.',
      pasos: [
        'Elegí el período arriba: último mes, 3, 6 o 12 meses.',
        'La curva de Pareto muestra los pocos productos (clase A) que hacen casi toda la facturación.',
        'La matriz cruza facturación con margen. Un producto A con margen bajo es un problema.',
        '«Stock: rotación» muestra qué insumos están parados.',
        '«Precios por proveedor» muestra a quién conviene comprarle cada insumo.',
      ],
      ruta: '/eficiencia',
    },
    {
      titulo: 'Resumen de gerencia',
      resumen: 'Cómo viene el negocio, en pocos números.',
      pasos: [
        '«Resultado»: verde si hay ganancia, rojo si hay pérdida.',
        '«Facturación» y «Punto de equilibrio»: cuánto se vendió y cuánto hacía falta vender.',
        '«Producción del mes»: cuántas unidades se terminaron.',
        'Abajo, los cinco productos más vendidos y las últimas órdenes terminadas.',
        '«—»: falta el tipo de cambio o la inflación del mes. Lo carga Finanzas.',
      ],
      ruta: '/gerencia',
    },
    {
      titulo: 'Reportes',
      resumen: 'Informes del mes para el estudio contable o para revisar los números.',
      pasos: [
        'Elegí la pestaña: IVA, ventas, resultado mensual, cash flow real, cash flow proyectado o compras.',
        '«Cash flow proyectado» muestra lo que vence y lo que se espera cobrar.',
        '«Compras» muestra si cada una está sin recibir, sin factura, impaga o pagada.',
        'Las facturas de prueba no cuentan en los números.',
      ],
      ruta: '/reportes',
    },
    {
      titulo: 'Informes y estadísticas',
      resumen:
        'Cuánto produce cada operaria y los informes de producción para bajar a Excel.',
      pasos: [
        '«Productividad»: unidades por hora de cada operaria en el mes.',
        '«Informe mensual»: quién hizo qué tarea, de qué producto y en qué horario.',
        '«Informe anual»: cada producto por semana.',
        'Elegí el mes o el año y tocá «Descargar Excel».',
      ],
      ruta: '/informes',
    },
    {
      titulo: 'Auditoría',
      resumen: 'Quién cambió qué y cuándo. Nadie puede borrarlo ni modificarlo.',
      pasos: [
        'Ves las últimas escrituras con el usuario y el momento.',
        '«Ver valores» muestra el dato antes y después.',
        'Si aparece un aviso rojo de escrituras con rol privilegiado, avisá al administrador del sistema.',
      ],
      ruta: '/auditoria',
    },
    {
      titulo: 'Listo',
      resumen: 'No hace falta acordarse de todo.',
      pasos: [
        'Cuando dudes, tocá «¿Cómo funciona?» arriba de la pantalla.',
        'Si algo falla, el aviso rojo trae un botón «Cómo solucionarlo».',
        'Este tutorial está en tu nombre, abajo a la izquierda: «Tutorial para Gerencia».',
      ],
    },
  ],
};
