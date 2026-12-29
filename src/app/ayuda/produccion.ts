import { FINANZAS } from '@/features/auth/sesion';
import type { MapaAyuda } from './tipos';

/** Ayuda «¿Cómo funciona?» de las pantallas de producción, stock y calidad. */
export const AYUDA_PRODUCCION: MapaAyuda = {
  '/': {
    queEs:
      'Tu pantalla de inicio: lo que te toca hacer hoy. Los números y las filas llevan a la pantalla donde se resuelve cada cosa.',
    porRol: {
      PRODUCCION: [
        'Tus tareas, la más importante arriba.',
        'Tocá «Iniciar», elegí con quién trabajás (o sola) y empezá. Una sola carga por todas.',
        'Si alguien se suma o se va, tocá «Sumar a alguien» o la × al lado de su nombre. Si la tarea la empezó otra y te sumás, tocá «Sumarme».',
        '⏸ es la pausa (por ejemplo, para comer): no pide cantidad, y con ▶ siguen con el mismo grupo. Si alguna sigue trabajando, la que para elige «Pauso solo yo» y al volver toca ▶.',
        '«Cancelar», si la empezaron por error: no se cuenta.',
        'Al terminar tocá «Listo»: poné cuántas hicieron entre todas y elegí «Listo por hoy» (queda pendiente para mañana) o «Completamos la tarea».',
      ],
      DIRECCION_TECNICA: [
        'Elegí «Presencial» o «Home office» y tocá play para empezar. Para parar (almuerzo, salida) tocá pausa.',
        'Debajo ves cuánto llevás hoy, de cuántas horas es tu día y las horas extra.',
        '«Mi sueldo de…» muestra lo acumulado del mes hasta hoy: días pagos, horas extra, feriados, bono y aumento. Con el selector ves los meses anteriores.',
        'Si un día no usaste play, tocá «Agregar un tramo a mano» y completá fecha, desde y hasta.',
        'Si un día quedó corto, aparece «Faltan». Tocá «Recuperar horas» para compensarlo con horas extra de otro día.',
        'Si no trabajaste, tocá «Vacaciones» o «Día pedido» en ese día.',
        'Los dos contadores son «Insumos sin aprobar» (lotes de insumo en cuarentena o en análisis) y «Lotes de producto por liberar» (órdenes terminadas que esperan tu firma).',
        '«Insumos sin aprobar» lleva a los lotes en cuarentena: ahí registrás el muestreo, mandás a análisis y aprobás o rechazás.',
        '«Lotes de producto por liberar» lleva a Liberación, donde firmás los lotes terminados.',
        '«Análisis pendientes» lista los lotes de insumo en análisis y los graneles ya elaborados. Producción puede envasar el granel igual, pero el lote no se libera sin su registro de análisis aprobado.',
        'En «Insumos en cuarentena o en análisis», tocá el nombre del insumo para abrir su ficha.',
        'En «Producto terminado esperando liberación», tocá el número de lote para abrir la orden, o «Ir a liberación».',
      ],
      GERENCIA_PRODUCCION: [
        'Arriba están «Pedidos pendientes», «En producción», «Sin planificar» y «Con la entrega vencida» (en rojo si hay alguno).',
        '«Resumen de pedidos» muestra hasta diez, los más urgentes primero, con su fecha de producción («produce dd/mm» o «sin planificar») y la de entrega. Tocá el número para abrir uno.',
        'El Gantt de dos semanas y el calendario del mes son solo para mirar: para mover algo andá a «Planificación».',
        'Al final están las «Tareas de planta». Si la pesada la hacés vos, tocá «Hacer» en esa tarjeta y completala.',
        'Asignar es opcional: elegí la persona en «Para todos». Sin asignar, la ven todos.',
        '«Nueva tarea» pide lo que quieras («Poner etiquetas a…»), para alguien o para todos.',
        'Cuando alguien termina, aparece un puntito rojo en «Tablero» y el aviso «Terminaron»: tocá «Asignarle otra tarea» o «Visto».',
      ],
      VENTAS: [
        'Arriba están los pedidos en curso: «Pedidos pendientes», «En producción», «Sin planificar» y «Con la entrega vencida».',
        '«Resumen de pedidos» muestra hasta diez, los de entrega más cercana primero, con la fecha de producción o «sin planificar». Tocá el número para abrir uno.',
        'El Gantt y el calendario muestran cuándo se produce cada pedido. Son solo para mirar.',
      ],
      ENCARGADA_STOCK: [
        'En «Pedidos a armar» hay una tarjeta por pedido, con «Código», «Producto», «Armar» (cuánto falta preparar) y «En C5» (cuánto hay en Calle 5: verde si alcanza, naranja si no).',
        'Con el pedido preparado, tocá «Enviado»: elegí «Va completo» o «Va con faltantes» y confirmá cuánto sale de cada producto. Si sale distinto de lo pedido, escribí por qué.',
        'Si la tarjeta tiene «Hay» y «Falta», avisá cómo está el stock: «Hay» lo confirma; «Falta» pide escribir qué falta y avisa a Ventas con «Avisar a Ventas».',
        'En «Stock de Calle 5» ves y registrás lo que entra y sale del local.',
      ],
      ADMINISTRACION: [
        'Ves pagos vencidos, solicitudes por aprobar, facturas por cargar, diferencias con proveedores y la posición del mes. Cada bloque lleva a donde se resuelve.',
        '«Facturas por cargar» lista las recepciones sin factura del proveedor. Tocá «Cargar» en cada una y completá el comprobante.',
      ],
      [FINANZAS]: [
        'Ves la facturación del mes contra los costos.',
        'Es un resultado de gestión, no fiscal. Lo valida el estudio contable.',
        'Si dice que todavía no hay resultado, falta cargar los gastos del mes en Costos.',
      ],
      GERENCIA: [
        'Tocá una tarjeta para ir a su lista: «Lotes en cuarentena» (esperan muestreo), «Lotes aprobados» (disponibles para pesar), «Recepciones del mes» (con cuántas siguen sin carga administrativa) y «Sin rotular» (recibidos sin rótulo de estado).',
        '«Ingreso de lotes» muestra los últimos 30 días, y «Lotes por estado», cuántos hay en cada estado de calidad.',
        '«En cuarentena, a muestrear» muestra los primeros ocho lotes, con una alerta si vencen en 90 días o menos. Tocá el insumo para abrir el lote o «Ver todos».',
        '«Resumen» cuenta insumos en catálogo, proveedores activos y sin dictamen, lotes que vencen en 90 días, lotes en análisis y usuarios habilitados.',
        'Solo mirás. Las acciones las hace cada área.',
      ],
      CONTROL_CALIDAD: [
        'Lo más importante para vos es «En cuarentena, a muestrear»: los lotes que esperan muestreo.',
        'Tocá un insumo para abrir el lote y registrar el muestreo. «Ver todos» lleva a la lista completa.',
        'Las tarjetas de arriba cuentan los lotes en cuarentena, los aprobados, las recepciones del mes y los que esperan rótulo («Sin rotular»). «Lotes por estado» da el panorama completo.',
      ],
      OPERARIO: [
        'Ves el próximo paso de cada orden (pesada, elaboración o fraccionamiento) y las tareas que pidió Gerencia de Producción («Poner etiquetas a…»). Las «Para todos» las hace cualquiera; las que tienen tu nombre son tuyas.',
        'Elegí una y tocá «Hacer»: la hora de inicio se anota sola.',
        'Contestá las verificaciones previas (área limpia, balanza, vestimenta…). Si alguna da «No», anotá el desvío en observaciones: sin eso no se puede registrar.',
        'Completá lo que pide el POE: en la pesada, cuánto pesaste de cada materia prima, el lote y la balanza; en la elaboración, cada paso con su equipo; en el fraccionamiento, envases, horarios y cuántas cajas se llenaron.',
        'Lo que dice «automático» (horarios, fechas, tu nombre, número de pesada) se completa solo. Al agregar un paso se cierra la hora del anterior.',
        'Tocá «Listo, hecho»: queda en el batch record a tu nombre y le avisa a Producción.',
        'En las tareas libres tocá «Empezar» al arrancar y «Listo» al terminar.',
        'Si la hicieron entre varios, la carga uno solo: vale la primera que se registró.',
      ],
      ADMINISTRADOR_SISTEMA: [
        'Ves lotes en cuarentena y aprobados, recepciones del mes, lotes sin rotular y el resumen de catálogo, proveedores y vencimientos. Es solo lectura.',
        'Tus herramientas propias (Usuarios, Quién ve qué, Auditoría) están en el menú.',
      ],
    },
    aTener: ['Si un número no es el que esperabas, tocá la tarjeta y mirá el detalle.'],
  },

  '/lotes': {
    queEs:
      'Todos los lotes de insumo recibidos, con su estado de calidad, rótulo vigente (una llama marca los inflamables), depósito, vencimiento y cantidad. Los lotes nacen al registrar una recepción en Stock; desde acá se busca uno y se abre su ficha.',
    porRol: {
      OPERARIO: [
        'Buscá por N° interno (el del rótulo), lote del proveedor o insumo.',
        'Filtrá por estado: «Todos», «Recibido», «En cuarentena», «Muestreado», «En análisis», «Aprobado» o «Rechazado».',
        '«Vence» marca «vencido» o los días que faltan, si son 90 o menos.',
        'Tocá una fila para abrir la ficha del lote.',
        'En la ficha podés poner en cuarentena un lote recién recibido. No podés muestrear, aprobar ni rechazar.',
      ],
      GERENCIA_PRODUCCION: [
        'Buscá por N° interno, lote del proveedor o insumo.',
        'Filtrá por estado: «Todos», «Recibido», «En cuarentena», «Muestreado», «En análisis», «Aprobado» o «Rechazado».',
        'Tocá una fila para abrir la ficha: ahí ponés en cuarentena un lote recién recibido y registrás movimientos de stock.',
        'Aprobar y rechazar es de Calidad y Dirección Técnica.',
      ],
      GERENCIA: [
        'Buscá por N° interno, lote del proveedor o insumo, y filtrá por estado.',
        'Tocá una fila para ver la ficha.',
        'En la ficha podés bloquear un lote para despacho, pero no aprobarlo ni rechazarlo.',
      ],
      CONTROL_CALIDAD: [
        'Filtrá por «En cuarentena» para ver lo que falta muestrear, y por «Muestreado» o «En análisis» para lo que sigue en el circuito.',
        'Tocá un lote para seguir el circuito: muestreo, análisis, aprobado o rechazado.',
        'Buscá por N° interno, lote del proveedor o insumo.',
      ],
      DIRECCION_TECNICA: [
        'Filtrá por «En cuarentena» para ver lo que falta muestrear, y por «En análisis» para lo que falta aprobar o rechazar.',
        'Tocá un lote para llevarlo por el circuito de calidad.',
        'Buscá por N° interno, lote del proveedor o insumo.',
      ],
    },
    aTener: [
      'El circuito es: recibido, cuarentena, muestreado, en análisis y aprobado o rechazado, que son finales.',
    ],
  },

  '/lotes/:id': {
    queEs:
      'La ficha de un lote de insumo. Arriba están su estado y los botones, que cambian según el estado y tu rol; a la derecha, el rótulo vigente para imprimir. Abajo: «Datos del lote», «Registro de análisis», «Bloqueos», «Existencia» y «Movimientos» por depósito, «Muestreos» e «Historial de rótulos».',
    porRol: {
      OPERARIO: [
        'Si está «recibido», tocá «Poner en cuarentena» y confirmá. Se emite el rótulo amarillo y el material va al depósito de cuarentena.',
        '«Imprimir rótulo» saca el rótulo vigente. Si hubo un muestreo, «Imprimir etiqueta» saca la de la muestra.',
        'Lo demás es solo lectura.',
        'No podés muestrear, aprobar ni rechazar.',
      ],
      GERENCIA_PRODUCCION: [
        'Si está «recibido», tocá «Poner en cuarentena» y confirmá. Se emite el rótulo amarillo y el material va al depósito de cuarentena.',
        'En «Existencia» ves cuánto hay en cada depósito y si se puede despachar. Los botones de icono son «Transferir a otro depósito» (destino, cantidad y motivo) y «Ajuste, descarte o muestra» (tipo, cantidad en positivo y motivo de al menos 10 caracteres).',
        'En «Movimientos», «Anular» genera el movimiento inverso y pide el motivo.',
        'No muestreás, aprobás ni rechazás.',
      ],
      CONTROL_CALIDAD: [
        'En cuarentena, tocá «Registrar muestreo». Marcá las verificaciones previas (contenedor íntegro, contenedor limpio, rotulado correcto y, si el insumo trae protocolo, que el lote coincida con el certificado del proveedor) y confirmá la cantidad de contenedores. Si alguna da mal, no se muestrea.',
        'Completá la cantidad tomada con su unidad (si te apartás del tamaño de muestra sugerido, justificalo), el destino del sobrante y el área de muestreo. Podés anotar una circunstancia inusual y signos de no conformidad. Tocá «Registrar muestreo»: se emite la etiqueta de la muestra y el lote pasa a muestreado.',
        'Muestreado, tocá «Enviar a análisis» y confirmá. Se emite el rótulo gris.',
        'En análisis, tocá «Aprobar» o «Rechazar»: se abre el registro de análisis (R.50.5.1, o R.50.6.1 si es semielaborado). Completá tamaño y descripción de la muestra, observaciones y conclusiones, y tocá «Registrar análisis y dictamen»: el registro y el rótulo (verde o rojo) se hacen juntos. Si rechazás, abrí una no conformidad (PG.60.18).',
        'El registro queda en «Registro de análisis».',
        'En «Bloqueos», «Bloquear lote» pide motivo y fundamento (al menos 10 caracteres); al tocar «Bloquear» el lote deja de despacharse de inmediato. Levantarlo es solo de Dirección Técnica.',
      ],
      DIRECCION_TECNICA: [
        'En cuarentena, tocá «Registrar muestreo»: marcá las verificaciones previas, completá la cantidad tomada, el destino del sobrante y el área de muestreo, y confirmá con «Registrar muestreo». Se emite la etiqueta de la muestra.',
        'Muestreado, tocá «Enviar a análisis». En análisis, tocá «Aprobar» o «Rechazar»: se abre el registro de análisis (R.50.5.1 o R.50.6.1), que se firma con «Registrar análisis y dictamen».',
        'En «Bloqueos», «Bloquear lote» pide motivo y fundamento, y «Levantar» levanta uno vigente con su motivo. Queda en la lista.',
        'En «Existencia», los botones de icono transfieren entre depósitos o registran un ajuste, descarte o muestra. En «Movimientos», «Anular» genera el movimiento inverso, con motivo.',
        'Si está recién recibido, podés tocar «Poner en cuarentena».',
      ],
      GERENCIA: [
        'Ves los datos del lote, su rótulo vigente, el registro de análisis y la historia de rótulos y muestreos.',
        'En «Bloqueos», «Bloquear lote» pide motivo y fundamento (al menos 10 caracteres). Levantarlo es solo de Dirección Técnica.',
        'No aprobás, rechazás ni movés stock.',
      ],
    },
    aTener: [
      'Aprobar y rechazar quedan a tu nombre y no se deshacen: un error se corrige con una no conformidad.',
      'Al cambiar el estado, el rótulo anterior deja de estar vigente, pero queda guardado.',
      'Un lote bloqueado no se despacha aunque esté aprobado. No se repite un motivo de bloqueo vigente.',
    ],
  },

  '/stock': {
    queEs:
      'El stock, en pestañas: «Insumos», «Recepciones», «Stock de seguridad», «Punto de pedido», «Depósitos», «Conteo» y «Etiquetados». Cada rol ve solo las que le tocan (se configuran en «Quién ve qué»).',
    porRol: {
      OPERARIO: [
        'En «Insumos» ves de cada artículo «Hay», «Despachable», «Mínimo», la cantidad de lotes y qué vence primero. Buscá («Insumo, código o SKU») o filtrá por «Con existencia», «Bajo el mínimo», «Con material retenido» y «Todos». La flecha abre el desglose por lote y depósito.',
        'Cuando llega mercadería, en «Recepciones» tocá «Nueva recepción». Elegí el proveedor; el N° de remito es opcional. Activá, si corresponde, «Coincide con lo pedido» y «Proveedor nuevo», y anotá faltantes o roturas en «Observaciones».',
        'En «Lotes recibidos» tocá «Agregar lote» por cada insumo y completá insumo, lote del proveedor (como figura en el envase), bultos, cantidad, unidad y plazo de validez. Respondé «¿Los bultos pesan parecido?». Si el insumo exige protocolo, tildá «Protocolo de análisis del fabricante recibido»: sin eso no se recepciona. Tildá «Contenedores limpiados» cuando corresponda. «Quitar lote» saca uno cargado por error.',
        'Si aparece «¿Es de alguna compra pendiente?», marcá las que llegaron con este remito y «Llegó todo» si vino completa.',
        'Dejá tildado «Emitir rótulo de cuarentena al guardar» (si no, se hace después desde el lote) y tocá «Registrar recepción».',
        '«Comprobante del proveedor» (la factura) es opcional: «Cargar la factura ahora» la completa. Si no, le queda a Administración en «Facturas por cargar». El costo de cada lote no lo cargás vos.',
        'En «Stock de seguridad» y «Depósitos» solo mirás.',
        'No cargás recepciones a stock ni dás de baja.',
      ],
      GERENCIA_PRODUCCION: [
        'En «Insumos», la flecha de un artículo abre su desglose por lote y depósito. «Dar de baja todo el stock» registra un descarte «Discontinuado» por cada posición con saldo y pide el motivo.',
        'En «Reservas», «Reservar» aparta stock para un cliente (insumo, cantidad, para quién, motivo y vencimiento; si no se usa, se libera sola al vencer) y «Liberar» lo devuelve al disponible.',
        'Al llegar mercadería, en «Recepciones» tocá «Nueva recepción» (proveedor, remito opcional y un renglón por lote con «Agregar lote»). En las que figuran «Pendiente», tocá «Cargar a stock» y confirmá: entra cada lote en su depósito asignado. Podés anotar la estiba (letra-número, por ejemplo B-12); no sale en el rótulo.',
        'En «Stock de seguridad» ves por producto (SKU) qué hay en fábrica y qué falta producir o comprar. Tildá productos y tocá «Producir para stock» para mandar el pedido a producción; el lápiz de «SS (meta)» fija la meta.',
        'En «Conteo» imprimís la planilla, contás y cargás lo contado: el saldo pasa a ser ese.',
        'En «Depósitos» ves el producto terminado de Fábrica, Calle 5 y Berna; ahí contás, registrás entradas y salidas y movés entre depósitos. Al elegir un producto dice si está reservado, para qué pedido y cuánto queda libre; si no alcanza, lo marca en rojo.',
      ],
      DIRECCION_TECNICA: [
        'En «Recepciones» mirás lo que llegó para aprobar calidad y cantidad. Podés usar «Nueva recepción» y, en las «Pendiente», «Cargar a stock».',
        'En «Insumos», la flecha de un artículo abre su desglose: ahí está «Dar de baja todo el stock» (pide el motivo). «Reservar» aparta stock.',
        'No ves «Comprobante del proveedor»: la factura la carga Administración desde «Facturas por cargar».',
        'En «Stock de seguridad» tildá productos y tocá «Producir para stock», o editá la meta con el lápiz de «SS (meta)».',
        'En «Conteo» cargás lo contado de cada insumo.',
      ],
      ADMINISTRACION: [
        'En «Recepciones» ves lo que llegó y si está «Cargada a stock» o «Pendiente».',
        'En una pendiente tocá «Cargar a stock» y confirmá: entra cada lote en su depósito asignado, con la estiba si la anotás (B-12). Un envase aprobado pregunta si va al Depósito de envases 1 o 2; la estiba, solo en el 1. No se deshace.',
        'Las recepciones con comprobante «sin cargar» están en «Facturas por cargar» de tu inicio: completalo ahí.',
        'En «Insumos» podés reservar stock con «Reservar» y dar de baja todo el de un artículo desde su desglose (pide el motivo).',
        'En «Conteo» escribí la cantidad contada, una observación si querés, y tocá «Registrar».',
        'En «Depósitos» ves el producto terminado.',
        'No registrás recepciones nuevas ni tocás calidad.',
      ],
      CONTROL_CALIDAD: [
        'En «Insumos» ves cuánto hay, qué no se puede despachar («Con material retenido») y qué vence primero.',
        'En «Recepciones» ves cada ingreso y podés usar «Nueva recepción» (proveedor, remito opcional y un renglón por lote). No cargás recepciones a stock.',
        'Para muestrear, aprobar o rechazar, abrí el lote desde «Lotes».',
      ],
      GERENCIA: [
        'Ves «Insumos», «Recepciones», «Stock de seguridad», «Punto de pedido», «Depósitos» y «Conteo». En «Stock de seguridad» podés fijar la meta con el lápiz y tocar «Producir para stock».',
        'El resto es solo consulta.',
      ],
    },
    aTener: [
      '«Rótulos», arriba a la derecha (Encargada de stock, Recepción, Gerencia de Producción y Dirección Técnica), arma la hoja de rótulos. «Producto» trae las órdenes del día elegido: podés cambiar código, producto, lote, cantidad y cliente, y elegir el estado (Etiquetado, Aprobado, Por reprocesar) o escribir otro. «Insumos» trae los de cuarentena, en análisis, aprobado o rechazado de los lotes que elijas. «Imprimir» saca todo junto, 6 por hoja A4 apaisada.',
      'Un movimiento de stock no se edita ni se borra: se anula con un movimiento inverso, con motivo.',
      '«Cargar a stock» y «Dar de baja todo el stock» no se deshacen: se corrigen con un ajuste.',
      'La campanita «Avisos», en el menú (Ventas, Gerencia de Producción y Despacho), guarda los avisos de poco stock en Casiopea de lo que más se vende: dice cuánto queda, para cuántos días y si hay en fábrica para mandar o hay que producir. Se cierran solos cuando se repone.',
    ],
  },

  '/liberacion': {
    queEs:
      'Los lotes de producto terminado que esperan la firma de Dirección Técnica y los últimos 30 resueltos, con lote, producto, cantidad y estado («espera liberación», «liberada» o «rechazada»). Se firma en la orden de producción; desde acá la abrís o bajás el batch record.',
    porRol: {
      DIRECCION_TECNICA: [
        '¿Primera vez? «Ver un lote de ejemplo» abre un batch record inventado, con marca de agua «SOLO EJEMPLO», que podés descargar.',
        'En «Esperan liberación» están los lotes terminados.',
        'Tocá «Batch record» para revisar el registro del lote antes de firmar.',
        'Tocá «Liberar o rechazar»: se abre la orden, con el mismo botón. Si falta controlar una etapa, el cartel «Todavía no se puede liberar» dice cuál. Para liberar tocá «Liberar al mercado»; para rechazar, escribí el motivo y tocá «Rechazar el lote».',
        'En «Resueltos» están los últimos 30 liberados o rechazados, con su batch record.',
      ],
      CONTROL_CALIDAD: [
        'Ves los lotes que esperan liberación y los ya resueltos.',
        'Tocá «Batch record» para revisar el registro de un lote.',
        'Tocá el N° de lote para abrir la orden. Liberar o rechazar lo firma solo Dirección Técnica.',
      ],
      GERENCIA: [
        'Ves los lotes que esperan liberación y los resueltos. «Batch record» abre el registro de cada uno.',
        'Es solo lectura: no liberás ni rechazás.',
      ],
    },
    aTener: [
      'Liberar habilita la venta del lote. Es una firma y no se deshace.',
      'No se puede liberar un lote si falta registrar o controlar una etapa.',
    ],
  },

  '/ordenes': {
    queEs:
      'Las órdenes de producción, una por lote, con producto, lote, vencimiento, cantidad y estado. En cada una se registran las etapas, de la pesada a la liberación; de ahí sale el batch record.',
    porRol: {
      GERENCIA_PRODUCCION: [
        'Tocá «Abrir orden» y elegí el producto: trae su fórmula. Si dice «Falta la fórmula», «Cargar fórmula» abre Fórmulas en otra pestaña, y «No trae fórmula (se envasa el granel)» te pide qué granel se envasa; la pesada registra el lote de ese granel. Después completá la fecha de elaboración y la cantidad teórica en kg.',
        'Completá la partida del granel (1 si es el primero del día), el número de presentación (1, 2… si un granel va a varias) y la presentación en texto («14 g, 45 g…»). Con eso se arma el número de lote según I.40.25.',
        'El «Vencimiento» se escribe MM/AA (por ejemplo 10/28) y viene en dos años desde la elaboración: cambialo si hace falta. Si la fórmula no trae especificación, la asigna Dirección Técnica.',
        '«Abrir orden» se habilita con producto (con fórmula o con el granel), fecha, vencimiento y una cantidad mayor que cero. Después tocá la orden en la lista para registrar las etapas.',
        '«Equipos» muestra las balanzas y demás equipos que se eligen en los registros. Para sumar uno, completá Código, Tipo y Nombre y tocá «Dar de alta».',
        'Si la orden se abrió por error, abrila y tocá «Anular», con motivo, mientras esté abierta.',
      ],
      DIRECCION_TECNICA: [
        '«Abrir orden» crea una orden (fórmula, producto, especificación, fecha de elaboración, cantidad teórica, partida, presentación y vencimiento). «Equipos» da de alta equipos.',
        'Tocá una orden para ver sus etapas, registrarlas o controlarlas, y liberar el lote cuando esté terminada.',
      ],
      OPERARIO: [
        'Tocá una orden para registrar las etapas que te toquen (pesada, elaboración, fraccionamiento…).',
        'No abrís ni anulás órdenes.',
      ],
      CONTROL_CALIDAD: [
        'Tocá una orden para registrar y controlar las etapas de calidad (granel, producto terminado y revisión del batch record).',
      ],
      GERENCIA: [
        'Tocá una orden para ver su avance y su batch record.',
        'Es solo lectura.',
      ],
    },
    aTener: ['El número de una orden anulada no se reutiliza.'],
  },

  '/ordenes/:id': {
    queEs:
      'La ficha de una orden de producción, con las nueve etapas del registro. Cada etapa la registra alguien («Realizó») y otra persona la cierra con «Controlar». Arriba ves el estado, la cantidad teórica y lo obtenido; abajo, «Más información: procedimiento» y la trazabilidad. Con todo controlado y la orden terminada, Dirección Técnica libera el lote.',
    porRol: {
      OPERARIO: [
        'En cada etapa tocá «Registrar» y completá los datos. La pesada ya trae las materias primas y cuánto pesar según la fórmula.',
        'Contestá las verificaciones previas con Sí o No. Si alguna da NO, anotá el desvío en «Observaciones»: sin eso no se registra. Si la etapa no corresponde, tildá «No aplica en este lote» y escribí por qué.',
        'Al final tocá «Registrar (realizó)». Horarios, fecha y tu nombre se completan solos. La etapa pasa a «falta controlar».',
        'Hasta que se controle, «Corregir» cambia lo cargado («Guardar corrección»).',
        'Tocá «Controlar» para cerrarla: después no se cambia. Conviene que controle otra persona; si es la misma, aparece «misma persona».',
        'No registrás las etapas de calidad, ni terminás ni anulás la orden.',
      ],
      GERENCIA_PRODUCCION: [
        'Registrá cada etapa con «Registrar» y cerrala con «Controlar». Conviene que controle otra persona; si es la misma, aparece «misma persona».',
        'Si una verificación previa da NO, anotá el desvío en observaciones.',
        '«Batch record» abre el documento para imprimir.',
        'Con el granel aprobado, tocá «Cargar lo que salió»: el día y las unidades de cada producto. Se descuentan los insumos. El último día tildá «Con esto termina la orden», revisá lo obtenido y tocá «Cargar y terminar la orden».',
        'Mientras esté abierta, «Anular» la cierra con motivo (al menos 3 caracteres). El número no se reutiliza.',
        'Las etapas de calidad las registra Calidad o Dirección Técnica.',
      ],
      CONTROL_CALIDAD: [
        'Granel: en «Control de calidad de producto a granel» tocá «Analizar granel (R.50.10.1)» y completá el registro y el dictamen. Si no corresponde (por ejemplo, granel tercerizado), usá «No aplica» con el motivo; la etapa igual se controla. Producción puede envasar antes, pero el lote no se libera sin este registro aprobado. Está en «Análisis pendientes» del tablero.',
        'Producto terminado: en «Control de calidad de producto terminado» tocá «Registrar» y cargá los resultados contra la especificación. Si el resultado difiere del calculado, justificalo.',
        'Tocá «Controlar» para cerrar la etapa. Conviene que lo haga otra persona.',
        'La «Revisión de documentación del lote (batch record)» también es de Calidad.',
        'También podés registrar las etapas de producción.',
      ],
      DIRECCION_TECNICA: [
        'Podés registrar y controlar cualquier etapa, y terminar o anular la orden mientras está abierta.',
        'Con la orden terminada, tocá «Liberar o rechazar». Si falta algo, el cartel «Todavía no se puede liberar» dice qué etapa y por qué.',
        'Para rechazar escribí el motivo (al menos 3 caracteres) y tocá «Rechazar el lote». Para liberar, «Liberar al mercado» (el motivo es opcional).',
        'Revisá el «Batch record» antes de firmar. La firma física del documento se hace aparte.',
      ],
      GERENCIA: [
        'Ves quién hizo («Realizó») y quién controló cada etapa, con fecha y hora.',
        'Tocá «Batch record» para ver el documento.',
        'Solo lectura.',
      ],
    },
    aTener: [
      'Una etapa controlada no se modifica. Liberar y rechazar son firmas y no se deshacen.',
      'Al terminar, la cantidad y las unidades obtenidas quedan a tu nombre.',
    ],
  },

  '/ordenes/:id/batch-record': {
    queEs:
      'El documento con todo lo registrado del lote (pesada, elaboración, fraccionamiento, controles de calidad, procedimiento, trazabilidad y liberación), para imprimir o guardar como PDF. Sale de lo cargado en la orden.',
    porRol: {
      GERENCIA_PRODUCCION: [
        'Revisá que cada etapa tenga sus datos, quién la hizo y quién la controló.',
        'Tocá «Descargar PDF» y elegí imprimir o guardar como PDF.',
        '«Volver a la orden» regresa a la ficha.',
      ],
      OPERARIO: [
        'Tocá «Descargar PDF» si necesitás una copia (imprimir o guardar como PDF).',
        '«Volver a la orden» regresa a la ficha.',
      ],
      CONTROL_CALIDAD: [
        'Revisá los resultados y controles de todas las etapas, incluidos los insumos usados.',
        '«Descargar PDF» guarda una copia; «Volver a la orden» regresa.',
      ],
      DIRECCION_TECNICA: [
        'Revisalo completo antes de liberar el lote.',
        '«Descargar PDF» guarda una copia. Firmá desde «Volver a la orden»; el documento tiene al final el espacio para tu firma a mano.',
      ],
      GERENCIA: ['Tocá «Descargar PDF» si necesitás una copia.'],
    },
    aTener: ['Este documento no se edita. La firma física se hace aparte.'],
  },

  '/especificaciones': {
    queEs:
      'Los requisitos de cada producto (documentos I-E.50.xx): composición, almacenamiento, vida útil y límites. Las órdenes controlan el producto terminado contra estas especificaciones.',
    porRol: {
      GERENCIA_PRODUCCION: [
        'Tocá «Nueva especificación» y completá código del documento, variedad, denominación, composición (INCI), almacenamiento, instrucciones de muestreo, reanálisis y vida útil (en meses). Código, denominación y vida útil son obligatorios.',
        'Mientras sea borrador, abrila y cargá cada componente con su % mín y % máx («Agregar»), y los requisitos con «Agregar requisito»: nombre, grupo, criterio, mínimo, máximo, unidad, norma o referencia, condición de ensayo y método.',
        '«Datos generales» edita la cabecera del borrador.',
        'La aprueba Dirección Técnica.',
        'Si ya está aprobada, escribí el «Motivo de la nueva versión» (al menos 3 caracteres) y tocá «Nueva versión». La anterior queda en el historial.',
      ],
      DIRECCION_TECNICA: [
        'Revisá el borrador (componentes y requisitos) y corregilo si hace falta.',
        'Tocá «Aprobar» para dejarla vigente.',
        'Para cambiar una vigente, escribí el «Motivo de la nueva versión» y tocá «Nueva versión».',
        '«Nueva especificación» carga una desde cero.',
      ],
      CONTROL_CALIDAD: [
        'Tocá una especificación para ver su composición, vida útil y requisitos.',
        'Solo lectura: no creás ni aprobás.',
      ],
      GERENCIA: [
        'Tocá una especificación para ver sus componentes y requisitos.',
        'Solo lectura.',
      ],
    },
    aTener: ['Una especificación vigente no se edita: se emite una versión nueva.'],
  },

  '/formulas': {
    queEs:
      '«Fórmulas» tiene la fórmula maestra de cada producto, en porcentaje P/P, con su variedad, versión, código ME y estado. «Calculadora de lote» dice cuánto pesar o medir de cada componente para el lote que quieras. Las órdenes de producción usan estas fórmulas.',
    porRol: {
      DIRECCION_TECNICA: [
        'En «Fórmulas» tocá «Nueva fórmula»: elegí producto, variedad y código ME (opcionales) y versión (v1 para la primera). Tocá «Crear en borrador».',
        'En la ficha cargá los componentes, la densidad y el procedimiento.',
        'Tocá una fórmula para verla, o editarla si está en borrador.',
        'En «Calculadora de lote» elegí fórmula, objetivo («Por volumen» o «Por masa») y temperatura de trabajo.',
      ],
      GERENCIA_PRODUCCION: [
        'En «Fórmulas» ves cuál está vigente para cada producto. Solo podés cargar o editar el procedimiento, desde la ficha.',
        'En «Calculadora de lote» elegí fórmula, objetivo («Por volumen», en L, o «Por masa», en kg) y temperatura de trabajo.',
        'El resultado muestra el % P/P y la cantidad a pesar o medir de cada componente. Si la fórmula no está vigente, sirve solo como vista previa.',
        '«Qué lleva cada producto» muestra la lista de materiales.',
      ],
      OPERARIO: [
        'En «Fórmulas» ves cuál está vigente. Solo lectura.',
        'En «Calculadora de lote» elegí la fórmula, el objetivo («Por volumen» o «Por masa»), la cantidad y la temperatura de trabajo: dice cuánto pesar de cada componente.',
        'Si aparece un cartel rojo, corregí el dato que señala (por ejemplo, una temperatura fuera de rango).',
        '«Más información: procedimiento» muestra los pasos de elaboración.',
      ],
      CONTROL_CALIDAD: [
        'Mirá las fórmulas y su estado. Solo lectura.',
        'Podés usar la calculadora de lote para verificar cantidades.',
      ],
      GERENCIA: [
        'Mirá las fórmulas y su estado. Solo lectura.',
        'Podés usar la calculadora de lote.',
      ],
    },
    aTener: [
      'Una fórmula vigente no se edita: se crea una versión nueva, solo Dirección Técnica.',
    ],
  },

  '/formulas/:id': {
    queEs:
      'La ficha de una fórmula: versión y estado (borrador, vigente o dada de baja), densidad del producto terminado, componentes (en % P/P, a qué se miden y en qué etapa entran) y procedimiento, que se versiona aparte. La usan la calculadora de lote y la pesada de las órdenes.',
    porRol: {
      DIRECCION_TECNICA: [
        'En borrador, tocá «Agregar componente»: elegí un insumo del catálogo o un nombre libre, el % P/P y la etapa si corresponde. Uno solo puede ser «csp» (completa al 100 %).',
        'Los porcentajes tienen que cerrar. «Quitar componente» saca uno cargado por error.',
        'En «Densidad del producto terminado» cargá la densidad medida (g/mL) y la temperatura de referencia, y tocá «Guardar». Si no la medís, se usa la estimada de la mezcla. En una fórmula vigente es lo único que se puede cambiar.',
        'En «Procedimiento» tocá «Cargar procedimiento» (o «Editar») y escribí un paso por línea. Cada edición es una versión nueva; la anterior se conserva.',
        'Cuando esté lista, tocá «Marcar como vigente» y confirmá. Después no se editan los componentes.',
      ],
      GERENCIA_PRODUCCION: [
        'Ves componentes, densidad y estado. Solo lectura.',
        'El procedimiento sí lo podés cambiar con «Editar» o «Cargar procedimiento»: un paso por línea. Queda como versión nueva, con qué cambió y por qué si lo escribís.',
        '«Versiones anteriores» muestra cómo estaba antes.',
      ],
      OPERARIO: [
        'Ves componentes en porcentaje, densidad y estado. Solo lectura.',
        'En «Procedimiento» están los pasos de elaboración.',
      ],
      CONTROL_CALIDAD: ['Revisá componentes, densidad y procedimiento. Solo lectura.'],
      GERENCIA: ['Ves componentes, densidad, estado y procedimiento. Solo lectura.'],
    },
    aTener: [
      'Marcar como vigente no se deshace. Para corregir una vigente, creá una versión nueva desde «Nueva fórmula».',
      'Para pasar a vigente hace falta la densidad: la medida que cargás vos o una que se pueda estimar con la mezcla.',
    ],
  },

  '/pedidos': {
    queEs:
      'Los pedidos a producir. Se cargan acá, Producción los revisa contra el stock y lo que falta queda anotado en compras. Vistas: «Tablero» (todo lo que está en curso y lo terminado en los últimos 14 días), «Para revisar» (enviados y sin tomar), «En producción», «Borradores» (cargados y no enviados) y «Cerrados» (terminados y cancelados).',
    porRol: {
      ADMINISTRACION: [
        'Tocá «Nuevo pedido». Elegí «Para Nail Show» o «Tercerizado» (con su cliente). Completá «Número» y «Cliente»: del padrón, para poder facturarle, o uno nuevo con «Nuevo cliente».',
        'Poné la «Entrega comprometida»: ordena la bandeja de Producción y es la fecha límite de las compras. Agregá cada producto con cantidad, precio neto e IVA («Agregar otro producto») y, si hace falta, «Observaciones» para Producción.',
        '«Guardar borrador» lo deja solo para vos. «Enviar a producción» lo manda a Gerencia de Producción: necesita número, cliente y al menos un producto.',
        'En «Borradores» están los que no mandaste: abrí uno y tocá «Enviar a producción».',
        '«Compras pendientes» muestra lo que falta comprar y cuántas compras hay abiertas.',
      ],
      GERENCIA_PRODUCCION: [
        '«Ventas esperando fecha», arriba, lista los pedidos que esperan que pongas cuándo salen. Tocá «Proponer fecha», poné la «Fecha del pedido entero» y, si un producto demora más, su fecha en «Demora hasta» (la del pedido entero no puede ser anterior). Podés dejarle una nota a Ventas, que decide si aprueba.',
        'Cada producto se compara con el depósito del que sale el pedido (Fábrica, Berna o Calle 5). Si dice «En stock», tocá «Reservar»: queda apartado para ese pedido. La fecha es solo para lo que hay que producir. Si reservás todo, el pedido queda aprobado para hoy, sin pasar por Ventas.',
        '«Descartar pedido» lo cancela, con motivo, y libera lo reservado.',
        'Si Ventas cambia productos o cantidades, el pedido vuelve a «Ventas esperando fecha» para que la reconfirmes. Si bajó algo que habías reservado, esa reserva se libera: volvé a hacerla.',
        'En «Para revisar» están los enviados y sin tomar. Abrí cada uno para ver si alcanza el material.',
        'En «En producción» están los que ya tomaste.',
        'En «Tablero» ves todo lo que está en curso, también lo de clientes tercerizados.',
        '«Nuevo pedido» carga uno (número, cliente, entrega comprometida y productos con su cantidad): guardalo como borrador o envialo.',
        '«Compras pendientes» muestra lo que falta comprar.',
      ],
      OPERARIO: [
        'Ves lo que está «Para revisar», «En producción» y lo terminado en los últimos 14 días. Tocá una tarjeta para abrir el pedido.',
        'Solo lectura.',
      ],
      GERENCIA: [
        'Cambiá entre pedidos en curso y cerrados con los botones de arriba.',
        'Tocá una tarjeta o una fila para abrir el pedido.',
        'Solo lectura.',
      ],
    },
    aTener: [
      'Los pedidos de venta al público (S-xxxx) están en Ventas.',
      'Si alcanza el stock, se ve al abrir cada pedido, no en la lista.',
    ],
  },

  '/pedidos/:id': {
    queEs:
      'La ficha de un pedido: cliente, entrega comprometida, productos con su cantidad y precio, y si alcanza el material para fabricarlo. Los botones de arriba llevan al paso siguiente (borrador, enviado, en producción y terminado) según tu rol. Si falta material, un cartel dice qué insumos y cuánto.',
    porRol: {
      ADMINISTRACION: [
        'En borrador corregí los productos (cantidad, precio, IVA, «Quitar producto») o tocá «Aplicar precios de lista».',
        'Tocá «Enviar a producción» cuando esté completo (necesita al menos un producto).',
        'Si lo enviaste por error, «Devolver a borrador» lo saca de Producción para corregirlo; después hay que volver a enviarlo.',
        'En el cartel «Falta material para cubrir este pedido», tocá «Anotar» en un insumo o «Anotar todo lo que falta»: queda en Compras pendientes.',
        '«Emitir factura» factura el pedido (si está deshabilitado, avisa qué dato falta). «Despachar» registra la entrega: elegí si sale de Calle 5 o de fábrica y cuánto sale de cada producto; si va incompleto queda «Despachado con faltantes».',
        '«Cancelar» lo deja en «Cerrados» y pide confirmación. «Descartar pedido» lo saca de todas las bandejas y pide un motivo.',
      ],
      GERENCIA_PRODUCCION: [
        'El cartel de arriba dice si alcanza el material o qué falta.',
        '«Anotar» o «Anotar todo lo que falta» pasa los faltantes a Compras pendientes.',
        'Tocá «Pasar a producción» para tomar el pedido. En «Órdenes de producción» tocá «Abrir orden» para fabricarlo.',
        'Al terminar de fabricar, tocá «Terminado»: revisá lo que se usó de cada insumo (viene lo de la receta; si difiere, pide el motivo), sumá lo que no estaba en la receta, y completá cuánto se produjo y adónde va. «Terminado: descontar stock» descuenta el lote que vence primero y cierra el pedido.',
        'Si salió menos de lo pedido, lo que falta queda pendiente de despacho y vuelve a aparecer en lo que falta producir.',
        '«Despachar» entrega el pedido al cliente (de Calle 5 o de fábrica; completo o con faltantes).',
        'Según el estado, también están «Devolver a borrador», «Cancelar» y «Descartar pedido», con confirmación o motivo.',
      ],
      DIRECCION_TECNICA: [
        'Podés usar «Pasar a producción», «Abrir orden», anotar faltantes y «Terminado».',
        'Si es de un cliente tercerizado, al pasar a producción elegís de qué stock sale cada insumo (de Nail Show o del cliente).',
        'Despachar es de Producción, Administración, Ventas, Gerencia y Encargada de stock.',
      ],
      OPERARIO: [
        'Ves el pedido, su estado, los productos y si alcanza el material.',
        'Solo lectura.',
      ],
      GERENCIA: [
        'Ves el pedido, sus productos y su cobertura de material.',
        'Podés «Despachar» (pedido de Nail Show con mercadería pendiente de entregar) y emitir la factura.',
      ],
    },
    aTener: [
      '«Terminado» descuenta el stock y cierra el pedido, y no se deshace: se corrige con ajustes de stock.',
      '«Cancelar» deja el pedido en «Cerrados»; las compras que anotaste siguen en la lista hasta que alguien las descarte.',
      'Un pedido borrado no figura en ninguna bandeja, pero queda registrado.',
    ],
  },

  '/informes': {
    queEs:
      '«Productividad»: unidades por hora de cada operaria en el mes; si trabajaron de a varias, a cada una le toca su parte según el tiempo que estuvo. «Informe mensual»: quién hizo qué tarea, de qué producto y lote, cuánto, en qué horario y con quién; hasta dos años atrás. «Informe anual»: cada SKU por semana (cierra el viernes), de las órdenes terminadas; hasta cuatro años atrás. Los dos informes se bajan a Excel.',
    porRol: {
      GERENCIA_PRODUCCION: [
        'Elegí el mes o el año y tocá «Descargar Excel». El mes y el año en curso se actualizan solos; los anteriores quedan cerrados.',
      ],
      FINANZAS: ['Mirá la productividad del mes y bajá los informes que necesites.'],
    },
    aTener: [
      'Los tiempos salen de cuándo inician y terminan cada tarea: las operarias no los ven ni los escriben.',
    ],
  },

  '/mis-tareas': {
    queEs:
      'Las tareas que te mandó Gerencia de Producción y las que están en curso para sumarte. «Iniciar» (elegís con quién), pausa (⏸), seguir (▶), «Cancelar» y «Listo» (cuántas hicieron, y si quedan pendientes o se completó).',
    porRol: {
      ENCARGADA_STOCK: [
        'Cuando Naza te sume a una tarea, la ves acá.',
        'En «Asignar tareas» armás el día y mandás tareas a las chicas o a vos. Podés cambiar cualquiera pendiente o en curso, aunque la haya cargado Naza.',
      ],
      GERENCIA_PRODUCCION: [
        'Si te asignás una tarea, la hacés desde acá. «Asignar tareas» es el mismo tablero que en Planificación.',
      ],
      RECEPCION: ['Cuando Naza te sume a una tarea, la ves acá.'],
    },
    aTener: [
      'Una sola carga la cantidad por todo el grupo.',
      'Cada tarea dice dónde están las cosas, dónde dejarlas y las notas de Naza. «Dónde están los insumos» muestra depósito, estiba y lote, primero el que vence antes.',
    ],
  },

  '/planificacion': {
    queEs:
      'Qué se produce cada día y cuánto dura cada pedido. «Gantt» tiene una fila por pedido, en tres semanas: la línea roja es la entrega comprometida, y la fila avisa si se pasa. «Calendario» muestra el mes. «Sin planificar» lista los pedidos abiertos sin fecha de producción.',
    porRol: {
      GERENCIA_PRODUCCION: [
        'Cada fila es una producción: «Producto × cantidad», con su número y para quién es («Para V-0012 — Cliente» o «Para stock»). Al aprobar una venta, lo que falta llega acá, una producción por producto.',
        'En «Tareas» armás el día de las chicas: sumá a quién trabaja hoy (con hora de entrada y de salida, 8 a 15 por defecto) y tocá «Tarea» para mandar una: etiquetar, envasar, lotear u otra, el producto, la orden (de ahí sale el lote), la cantidad y quiénes la hacen.',
        'Van por prioridad, de arriba abajo. Para ordenarlas, mantené apretada una y arrastrala, o tocá «Ordenar». Las del mismo grupo tienen el mismo color.',
        'Tocá el nombre de una producción para abrirla. En «Para» elegí el pedido de venta aprobado (la lista muestra cuánto pide y cuánto le falta producir) o «Para stock». Al tocar «Terminado» en Calle 5, lo producido queda reservado para el pedido elegido en ese momento.',
        '«Nueva producción», arriba: elegí «Producto», «Cantidad a producir», «Para» qué pedido o stock y, si querés, la fecha de inicio y los días. Si le sacás una producción a un pedido para dársela a otro, el primero se queda sin ella: fijate en la lista cuánto le falta.',
        'En «Sin planificar» tocá «Planificar», elegí cuándo «Empieza a producirse» y los «Días de producción» (entre 1 y 60), y guardá.',
        'Para mover uno planificado usá los iconos del bloque en el Gantt: «Un día antes», «Un día después», «Un día menos» y «Un día más».',
        'Para sacarlo del plan, tocá su número en el texto de abajo (se listan hasta ocho) y «Sacar del plan». Ahí también cambiás la fecha y los días.',
        'Las flechas y «Hoy» te mueven en el tiempo (de a una semana en el Gantt y de a cuatro en el calendario).',
      ],
      DIRECCION_TECNICA: [
        'Tocá «Planificar» en cada pedido sin planificar, y movelo con los botones del bloque.',
        'Cambiá entre «Gantt» y «Calendario» arriba. «Hoy» y las flechas te mueven en el tiempo.',
      ],
      GERENCIA: ['Ves el plan en «Gantt» y «Calendario».', 'Solo lectura.'],
    },
    aTener: [
      'Planificar solo agenda: no abre la orden de producción ni cambia el estado del pedido.',
    ],
  },

  '/tercerizados': {
    queEs:
      'Los clientes para los que Nail Show fabrica con la marca de ellos. Cada cuadrito dice cuántos pedidos tiene en curso y en producción, cuántos insumos en stock (y si alguno está en cuarentena) y cuántos productos.',
    porRol: {
      GERENCIA_PRODUCCION: [
        'Tocá el cuadrito de un cliente para abrir su ficha.',
        'Para dar de alta uno, tocá «Nuevo cliente», completá el nombre, el color del cuadrito y observaciones si querés, y tocá «Dar de alta».',
        'En la ficha cargás su stock, sus productos y sus pedidos.',
      ],
      GERENCIA: [
        'Tocá el cuadrito de un cliente para ver su ficha.',
        'Para dar de alta uno, tocá «Nuevo cliente» (nombre, color del cuadrito y observaciones) y «Dar de alta».',
        'No cargás stock ni productos.',
      ],
    },
    aTener: ['El stock de un cliente tercerizado no se mezcla con el de Nail Show.'],
  },

  '/tercerizados/:id': {
    queEs:
      'La ficha de un cliente tercerizado: «Pedidos» (los abiertos y qué tiene que traer el cliente), «Stock» (su material, aparte del de Nail Show), «Productos» (los que se fabrican con su marca) y «Producción» (pedidos en producción y terminados).',
    porRol: {
      GERENCIA_PRODUCCION: [
        'En «Pedidos» tocá «Nuevo pedido». Un cartel dice qué insumos tiene que traer el cliente para los pedidos en curso.',
        'Cuando el cliente trae material, en «Stock» tocá «Agregar stock»: insumo, cantidad, lote, vencimiento, si vino con protocolo y el remito. Queda en cuarentena, con rótulo amarillo, hasta que Calidad lo apruebe. «Quitar» saca stock de un lote (descarte con motivo). En «Reservas», «Reservar» lo aparta y «Liberar» lo devuelve al disponible.',
        'En «Productos» tocá «Nuevo producto» (uno nuevo o uno de Nail Show con la etiqueta del cliente). «Qué lleva» abre su lista de materiales.',
        'En «Producción» ves los pedidos en producción y los terminados; tocá uno para abrirlo.',
        '«Editar» cambia los datos del cliente.',
        'Al pasar un pedido a producción, elegís insumo por insumo si sale del stock de Nail Show o del cliente.',
      ],
      GERENCIA: [
        'Ves los pedidos, el stock, los productos y la producción del cliente.',
        '«Editar» cambia nombre, color, observaciones y si está activo. Confirmá con «Guardar».',
        'No cargás stock, productos ni pedidos.',
      ],
    },
    aTener: [
      'El material del cliente entra a cuarentena y sigue el circuito de calidad como cualquier otro.',
    ],
  },

  '/catalogos': {
    queEs:
      'Las listas sobre las que se arma todo lo demás (recepciones, órdenes, fórmulas): «Productos», «Nuevo producto» (Gerencia de Producción y Dirección Técnica), «Insumos», «Proveedores» y «Depósitos».',
    porRol: {
      GERENCIA_PRODUCCION: [
        'En «Productos» tocá «Nuevo producto»: código interno, nombre, variedad, origen, tipo, forma cosmética y vida útil en meses. Sin origen no se puede abrir una orden de producción. Para cambiar uno, tocá su fila.',
        'En «Insumos» tocá «Nuevo insumo»: código interno, nombre, tipo, unidad de medida (sin unidad no se puede recepcionar), depósito de cuarentena y de aprobados. Marcá qué se exige al recibirlo: «Exige protocolo de análisis del fabricante», «Es pigmento: se pesa al recibirlo» e «Inflamable».',
        'En «Proveedores» tocá «Nuevo proveedor» (razón social, CUIT, contacto, teléfono, correo y domicilio). Aprobarlo es solo de Dirección Técnica.',
        'En «Depósitos» solo mirás.',
        'En «Nuevo producto» cargás todo por secciones: producto, fórmula, insumos (envases, etiquetas y lo demás), procedimiento, especificación y, si los sabés, costos y tiempos.',
        'En fórmula, procedimiento y especificación podés empezar de cero, copiar con «Usar … de otro producto» y ajustar, o tocar «No la sé»: la carga Dirección Técnica.',
        'Queda en borrador o «Espera aprobación de DT»: rige cuando Dirección Técnica lo aprueba.',
      ],
      DIRECCION_TECNICA: [
        'Cargá insumos y productos con «Nuevo insumo» y «Nuevo producto»; para editar uno, tocá su fila.',
        'En «Proveedores» das de alta con «Nuevo proveedor». En los pendientes tocá «Aprobar» o «Rechazar», con el fundamento en «Observaciones» si querés: se firma con tu nombre y la fecha. El dictamen es solo tuyo.',
        'En «Depósitos» ves su contenido, el estado admitido y la ubicación.',
        'En «Nuevo producto», «Para Dirección Técnica» lista lo que te pidieron («No la sabe») y lo que espera tu aprobación. Tocá «Abrir».',
        'Aprobá la fórmula con «Marcar como vigente», y el procedimiento y la especificación con «Aprobar». Si querés cambiar algo, editalo antes: lo que edita DT rige sin otra aprobación.',
        'También podés cargar un producto entero, o copiar fórmula, procedimiento o especificación de otro.',
      ],
      CONTROL_CALIDAD: [
        'Consultás insumos, productos, proveedores y depósitos.',
        'Solo lectura.',
      ],
      GERENCIA: [
        'Consultás insumos, productos, proveedores y depósitos.',
        'Solo lectura.',
      ],
    },
    aTener: [
      'Sin un insumo y un proveedor cargados no se puede registrar una recepción.',
      'Un insumo o un producto no se borra, se desactiva: los registros que lo citan quedan igual.',
      'El dictamen de un proveedor (aprobado o rechazado) queda a nombre de quien lo firma.',
    ],
  },

  '/compras': {
    queEs:
      'Lo que falta comprar para los pedidos, anotado desde cada pedido con «Anotar». Arriba: «Por comprar» (no se le pidió al proveedor), «Pedido al proveedor» (esperando que llegue) y «Pasadas de fecha» (la entrega del pedido pasó y la compra sigue abierta). Debajo: «Abiertas», lo más urgente arriba, e «Historial», lo resuelto y lo descartado. El circuito es «Ya lo pedí» → «Ya llegó», que abre la recepción con los datos cargados; el material entra en cuarentena y pasa a stock cuando Control de Calidad lo aprueba.',
    porRol: {
      GERENCIA_PRODUCCION: [
        'En «Abiertas» ves cada compra con cantidad, proveedor sugerido, pedido y fecha límite (en rojo si ya pasó).',
        '«Anotado para N pedidos» muestra el total de un insumo que hace falta en varios: sumá antes de comprar, porque cada pedido se calculó contra el mismo stock.',
        'Cuando hacés el pedido al proveedor, tocá «Ya lo pedí»: pasa a «Pedido al proveedor» y el botón cambia a «Ya llegó».',
        'Cuando llega el material, tocá «Ya llegó»: se abre la recepción con proveedor, insumo y cantidad cargados, y la compra marcada en «¿Es de alguna compra pendiente?».',
        'Completá número de remito, lote del proveedor, bultos, vencimiento, protocolo si el insumo lo pide, y si los contenedores se limpiaron. Corregí la cantidad si no llegó lo pedido.',
        'Si llegó una parte, apagá «Llegó todo»: la compra queda en «Pedido al proveedor» con la nota de lo recibido, y cuando llegue el resto volvés a tocar «Ya llegó».',
        'Tocá «Registrar recepción»: el lote entra en cuarentena (rótulo amarillo) y la compra pasa al historial, vinculada a ese lote.',
        'Para sacar compras que ya no hacen falta, marcá sus casillas (la de arriba elige todas), tocá «Descartar» y escribí el motivo (mínimo 5 caracteres): vale para todas. Para una sola, «Descartar» en su fila.',
      ],
      ADMINISTRACION: [
        'En «Abiertas» ves cada compra con cantidad, proveedor sugerido, pedido y fecha límite. Las más urgentes van arriba.',
        'Cuando hacés el pedido al proveedor, tocá «Ya lo pedí»: pasa a «Pedido al proveedor».',
        'El material lo recibe Gerencia de Producción con «Ya llegó»: tu fila dice «La recibe Gerencia de Producción». Al registrarlo, la compra pasa sola al historial.',
        'Para sacar compras que ya no hacen falta, marcá sus casillas (la de arriba elige todas), tocá «Descartar» y escribí el motivo (mínimo 5 caracteres): vale para todas.',
        'En «Historial» ves las resueltas y descartadas, con quién, cuándo y el motivo o el lote con que llegó.',
      ],
      GERENCIA: [
        'Ves las compras abiertas y el historial, con el pedido de cada una.',
        'Es solo lectura.',
      ],
    },
    aTener: [
      '«Descartar» no borra: la compra queda en el historial con el motivo, quién y cuándo.',
      'El material recibido no se usa hasta que Control de Calidad apruebe el lote.',
      'Si cambiás el insumo en la recepción, la compra no se vincula y queda abierta.',
    ],
  },
};
