import { FINANZAS } from '@/features/auth/sesion';
import type { MapaAyuda } from './tipos';

/** Ayuda del módulo de costos (D-38 a D-54). Quién hace qué: espejo de las políticas, manda la base. */
export const AYUDA_COSTOS: MapaAyuda = {
  '/costos': {
    queEs:
      'Cuánto cuesta cada insumo y cada producto. Es costo de gestión, sin IVA: no es la valuación contable. Pestañas: «Insumos» (costo vigente y de dónde sale), «Lotes» (lo que se pagó por cada lote recibido), «Recepciones» (si lo cargado coincide con la factura del proveedor), «Productos» (costo calculado), «Stock valorizado» (cuánta plata hay parada), «Gastos», «Avisos» y «Parámetros». De acá salen las cotizaciones, el resultado del mes y la eficiencia.',
    porRol: {
      [FINANZAS]: [
        'En «Insumos» ves el «Costo vigente», la «Unidad», el «Origen» (lote, precio manual de Finanzas o planilla de apertura) y la «Fecha». Debajo del costo están los tres valores: Finanzas, último lote y apertura.',
        'Buscá por «Insumo o código» o filtrá con «Sin costo», «Pendientes» y «Desactualizados»; tocá de nuevo para sacar el filtro.',
        'Para fijar un precio de referencia tocá «Fijar precio» en la fila. Completá «Importe», «Cantidad de la presentación» y «Unidad» (por ejemplo, 25 kg), si incluye IVA (y la alícuota) y la moneda; en dólares, el tipo de cambio. «Vigente desde» es obligatoria; «Vigente hasta» y «Motivo», opcionales. Se guarda el neto sin IVA y ves a cuánto equivale por unidad del catálogo. Tocá «Guardar precio».',
        'Si avisa que la unidad no se puede pasar a la del catálogo (por ejemplo, litros a kilos sin densidad), cargalo en la unidad del catálogo.',
        '«Dar de baja» saca un precio manual: desde mañana vuelve a regir el costo del último lote. Lo ya pagado en cada lote no cambia.',
        'Para cargar muchos costos, bajá «Excel de pendientes» (los insumos que faltan, con las columnas de la plantilla), completala y subila con «Importar Excel». «Más información» explica las columnas y «Descargar la plantilla» baja una vacía. Ves una vista previa; si un renglón tiene error, corregí la planilla y subila de nuevo: no se importa a medias. «Excel» y «PDF» exportan lo que estás viendo.',
        'En «Lotes» elegí el mes y mirá qué porcentaje del costo no tiene comprobante. En «Lotes recibidos sin costo» tocá «Cargar costo»: elegí comprobante, moneda, importe y cantidad, y confirmá. Para corregir uno tocá «Rectificar», cambiá lo que esté mal, escribí el motivo (obligatorio, mínimo 3 letras) y tocá «Guardar rectificación».',
        'En «Recepciones» cada fila compara el neto de los lotes contra el de la factura: «Concilia» está bien; «Revisar», hay diferencia. Tocá la fila para ver sus costos accesorios. Para sumar uno elegí el «Concepto» (Flete, Seguro, Aranceles, Despachante u Otro), el comprobante, el importe y la fecha, y tocá «Agregar accesorio». Para sacar uno tocá «Quitar», escribí el motivo y confirmá con «Quitar accesorio»: queda un movimiento en cero que corrige al original.',
        'En «Productos» tocá una fila para ver el desglose (granel, acondicionamiento y mano de obra) y «Ver panel del producto». Cargá los «Minutos por unidad» («Guardar minutos») y, si hace falta, el costo de planilla con «Guardar costo»: materiales (C.V.D.), mano de obra (M.O.D.) e indirectos (C.V.I.). El de planilla rige solo mientras el calculado esté incompleto; si ya había uno, pide un motivo. El contenido neto del rótulo lo cargan Dirección Técnica o Producción.',
        'En «Stock valorizado» alterná entre «Insumos» (por lote, a lo que costó cada uno) y «Producto terminado» (al costo unitario vigente). Si hay lotes sin costo, un aviso amarillo te manda a «Lotes».',
        'En «Gastos» tocá «Cargar gasto». Elegí la categoría (define si es fijo, operativo o inversión), el mes al que corresponde (no el del pago), la descripción, el comprobante, la moneda y el importe. En una inversión completá la «Vida útil (meses)»: se reparte en cuotas iguales. El link al comprobante es opcional. Los gastos fijos solo los cargás vos. Para corregir uno tocá «Corregir», escribí el motivo y tocá «Guardar corrección»; para quitarlo, corregilo con importe 0.',
        'En «Avisos» (entre paréntesis, los no vistos) están los lotes cuyo precio se apartó de tu referencia, ya descontada la inflación. Decidí si actualizás la referencia en «Insumos» y tocá «Marcar visto».',
        'En «Parámetros», «Cambiar parámetros» cambia costo hora de mano de obra, umbral de aviso, margen mínimo, vigencia de cotización en días, cortes del Pareto (clase A y B) y corte de la apertura: escribí el motivo y tocá «Guardar parámetros». En «Cargar un mes» cargás el IPC y el tipo de cambio (A3500 promedio y cierre); marcá «Provisorio» si el dato no es oficial. Solo Finanzas los cambia.',
        'El selector de moneda ($, U$D, $ const.) cambia los montos de los gráficos y del stock valorizado.',
      ],
      GERENCIA: [
        'En «Insumos» ves el costo vigente de cada materia prima, el origen del precio (lote, manual de Finanzas o apertura) y si está «Desactualizado». Buscá por nombre o código, o filtrá con «Sin costo», «Pendientes» y «Desactualizados».',
        'En «Productos» ves el costo unitario en granel, acondicionamiento y mano de obra. Filtrá con «Sólo completos» o «Sólo con faltantes». Tocá una fila para ver el desglose y «Ver panel del producto» para gráficos, precios y stock.',
        'En «Stock valorizado» alterná entre «Insumos» y «Producto terminado» para ver cuánta plata hay parada. No es un valor contable.',
        'En «Gastos» tocá «Cargar gasto» para gastos operativos o inversiones: elegí categoría, mes al que corresponde (no el del pago), descripción, comprobante, moneda e importe; en una inversión, la «Vida útil (meses)». Los fijos los carga Finanzas. Para corregir uno, «Corregir», con motivo.',
        'En «Avisos» están los precios de compra que se movieron más que la inflación. «Pendiente» es que nadie lo revisó; los marca Finanzas.',
        'En «Lotes» y «Recepciones» ves qué se pagó por cada lote y si coincide con la factura. No cargás ni rectificás costos.',
        'En «Parámetros» ves el costo hora, el margen mínimo y los demás valores. Los cambia Finanzas, igual que los precios de referencia.',
      ],
      ADMINISTRACION: [
        'En «Lotes», en «Lotes recibidos sin costo», tocá «Cargar costo»: elegí el comprobante (Factura A, B, C, IVA no discriminado o Sin comprobante) y la moneda, y completá lo que pagaste y por qué cantidad; en dólares, el tipo de cambio. En factura A indicá si el importe incluye IVA y la alícuota: el IVA recuperable no es costo. Con otro comprobante, el total es costo.',
        'Para corregir un costo tocá «Rectificar» en la fila, cambiá los datos, escribí el motivo (obligatorio) y tocá «Guardar rectificación».',
        'Arriba en «Lotes» elegí el mes y mirá qué porcentaje del costo está sin comprobante. Filtrá con «Sin comprobante» o «Apertura».',
        'En «Recepciones» cada fila compara el neto de los lotes contra el de la factura: «Concilia» está bien; «Revisar», hay diferencia. Tocá la fila para ver los costos accesorios. Para sumar uno elegí el «Concepto» (Flete, Seguro, Aranceles, Despachante u Otro), el comprobante, el importe y la fecha, y tocá «Agregar accesorio». «Quitar» pide un motivo.',
        'En «Gastos» tocá «Cargar gasto»: elegí categoría, mes al que corresponde (no el del pago), descripción, comprobante e importe; en una inversión, la «Vida útil (meses)». Los fijos los carga Finanzas. Para corregir uno, «Corregir», con motivo.',
        'En «Insumos» podés bajar el «Excel de pendientes» (los insumos sin costo de la planilla de apertura) o exportar lo que ves con «Excel» y «PDF». Fijar precios de referencia e importar planillas es de Finanzas.',
        'En «Stock valorizado» y «Productos» ves cuánta plata hay parada y cuánto cuesta cada producto. Solo lectura.',
      ],
      GERENCIA_PRODUCCION: [
        'En «Lotes», en «Lotes recibidos sin costo», tocá «Cargar costo»: elegí el comprobante y la moneda, y completá lo que se pagó y la cantidad. En factura A indicá si el importe incluye IVA: el IVA recuperable no es costo. Con otro comprobante, el total es costo.',
        'Si hay un error, tocá «Rectificar» en la fila, corregí y escribí el motivo (obligatorio).',
        'En «Recepciones» comparás el neto de los lotes contra la factura. Tocá una fila para ver sus costos accesorios y sumar fletes, seguros, aranceles o despachante con «Agregar accesorio».',
        'En «Productos» tocá una fila y completá el «Contenido neto del rótulo» (número y unidad g o mL, «Guardar contenido») y los «Minutos por unidad» («Guardar minutos»; el motivo es opcional). Con eso se calcula la mano de obra.',
        'Ahí mismo, «Ver panel del producto» abre los gráficos y el detalle de cada componente. «costo incompleto» indica que faltan datos.',
        'En «Gastos» tocá «Cargar gasto» para gastos operativos o inversiones, en el mes al que corresponden. Para corregir uno, «Corregir», con motivo. Los fijos los carga Finanzas.',
        'Fijar precios de referencia y cambiar parámetros es de Finanzas.',
      ],
    },
    aTener: [
      'Un costo o un gasto cargado no se edita ni se borra: se corrige con un motivo y el anterior queda en el historial.',
      'Los importes son sin IVA. Solo la factura A discrimina IVA recuperable; con factura B, C o sin comprobante, el total es costo.',
      'Un producto se costea con la fórmula vigente; si no hay, con la última no dada de baja. El panel avisa cuál se usó.',
      'Los productos con datos faltantes figuran con «costo incompleto».',
      'Los fletes y accesorios se reparten por valor entre los lotes de la recepción.',
    ],
  },

  '/costos/producto/:id': {
    queEs:
      'Cuánto cuesta fabricar un producto, de qué se compone ese costo y cómo se movió contra sus precios de venta. Arriba, las etiquetas de estado y «Costo unitario», «Stock de este producto» y «Stock de sus insumos»; después, cuánto pesa cada componente, el costo contra el precio neto por banda, la evolución mensual, la «Sensibilidad» y la tabla de componentes. Se llega desde Costos › Productos, Eficiencia o Stock valorizado.',
    porRol: {
      [FINANZAS]: [
        'Mirá las etiquetas: «sin contenido neto», «costo incompleto: N datos faltan» o «fórmula no vigente» avisan qué no es confiable. Otra dice qué parte del costo usa precios desactualizados.',
        '«Costo unitario» suma granel, acondicionamiento y mano de obra. Si falta algo dice «Incompleto: ver «Falta» en el desglose». Las otras dos tarjetas muestran lo que vale hoy ese stock.',
        'La torta muestra cuánto pesa cada componente. «Costo contra precio, por banda» compara el costo con el precio neto de IVA y da el margen. Las líneas muestran costo y precios mes a mes.',
        'En «Sensibilidad» elegí un componente en «Si cambia el costo de» y mové el control (de −50 % a +100 %): el texto dice cuánto cambia el costo del producto y cuánto pesa ese componente.',
        'En la tabla, «Origen» dice de dónde sale cada precio y «Falta» (en naranja bajo el nombre), qué dato falta. Los precios se corrigen en Costos › Insumos; los minutos de mano de obra, en Costos › Productos.',
        'El selector de moneda ($, U$D o $ const.) cambia entre pesos, dólares y pesos constantes. «Volver a Costos» regresa a Costos.',
        'Es solo lectura.',
      ],
      GERENCIA: [
        'Mirá «Costo unitario» y las etiquetas: avisan si el costo está incompleto, si la fórmula no está vigente o si usa precios viejos.',
        'La torta y la tabla muestran qué componentes pesan más. «Origen» dice de dónde sale el precio de cada uno.',
        '«Costo contra precio, por banda» compara el costo con el precio neto de IVA: ahí ves si alguna banda deja poco margen.',
        'Las líneas muestran el costo y los precios mes a mes.',
        'En «Sensibilidad» elegí un componente y mové el control: el texto dice cuánto cambia el costo del producto.',
        'El selector de moneda cambia entre pesos, dólares y pesos constantes. Es solo lectura.',
      ],
      ADMINISTRACION: [
        'Mirá «Costo unitario» y las etiquetas para saber si el número está completo.',
        'La tabla muestra cada componente con su cantidad, costo unitario, «Origen» del precio y, en naranja, lo que «Falta» cargar.',
        'Para completar un dato, tocá «Volver a Costos» y cargá el costo del lote en «Lotes» o revisá la recepción.',
        'El selector de moneda cambia cómo ves los montos.',
        'Es solo lectura.',
      ],
      GERENCIA_PRODUCCION: [
        'Mirá «Costo unitario» y la tabla para ver qué componente pesa más: cantidad, costo unitario, origen del precio, subtotal y porcentaje del total.',
        'Si dice «sin contenido neto», abrí el producto en Costos › Productos y completá «Contenido neto del rótulo».',
        'Si falta mano de obra, cargá los «Minutos por unidad» en Costos › Productos.',
        'Si a un componente le «Falta» un dato (por ejemplo, el costo del lote), el costo del producto queda incompleto hasta que se cargue.',
        'En «Sensibilidad» elegí un insumo y mové el control: dice cuánto cambia el costo del producto.',
        'Es solo lectura.',
      ],
    },
    aTener: [
      'Merma: cantidad dividido (1 − merma). Con 10 % de merma se compra 1,11 veces lo que lleva el producto, no 1,10.',
      'Cada mes cerrado queda fijo con los valores de ese mes; el mes en curso se calcula hoy. Un mes sin datos guardados queda como hueco.',
      'Un punto hueco en el gráfico usa un IPC estimado, todavía provisorio.',
      'Los montos van en la moneda elegida; los porcentajes no cambian.',
    ],
  },

  '/resultado': {
    queEs:
      'Cuánto se facturó, cuánto costó todo y cuánto hay que vender para no perder. Es resultado de gestión, no fiscal: lo valida el estudio contable. Las tarjetas («Resultado», «Facturación», «Punto de equilibrio» y «Falta para el equilibrio» o «Sobra sobre el equilibrio») son del último mes con datos; abajo, los últimos 12 meses. La facturación sale de las facturas autorizadas; los costos, de lo vendido más los gastos de Costos › Gastos.',
    porRol: {
      [FINANZAS]: [
        '«Resultado» en verde es «Ganancia»; en rojo, «Pérdida». «Facturación» muestra el margen de contribución. «Punto de equilibrio», y lo que «Falta» o «Sobra» para llegar.',
        'El equilibrio es lo que hay que facturar para cubrir costos fijos, nómina, gastos operativos y amortizaciones, con las ventas de ese mes.',
        'Si una tarjeta sale «—» o dice «Falta el tipo de cambio o el IPC del mes», cargalo en Costos › Parámetros › «Cargar un mes».',
        'El aviso amarillo dice en cuántos meses se vendieron productos sin costo completo: el costo de lo vendido está subestimado. Completalos en Costos › Productos.',
        '«Gastos sin comprobante en los últimos 12 meses» dice qué porcentaje no tiene comprobante. Si el resultado sale mejor de lo esperado, revisá que estén todos los gastos del mes en Costos › Gastos.',
        'El gráfico compara facturación contra costos totales. La tabla detalla cada mes: facturación, costo de lo vendido, MC % (margen de contribución), fijos, mano de obra no absorbida, operativos, amortizaciones, resultado y equilibrio.',
        'El selector de moneda ($, U$D, $ const.) cambia los montos; los porcentajes no.',
        '«Excel» y «PDF» bajan o imprimen los números. Es solo lectura.',
      ],
      GERENCIA: [
        '«Resultado»: verde es ganancia, rojo es pérdida.',
        '«Punto de equilibrio» es lo que hay que facturar para no perder; «Falta para el equilibrio» o «Sobra sobre el equilibrio» dice qué tan lejos estás.',
        'El aviso amarillo significa que se vendió algo sin costo completo: el resultado real es peor que el que ves.',
        'El gráfico compara facturación contra costos totales; la tabla detalla cada mes (fijos, operativos, amortizaciones, resultado, equilibrio).',
        'El selector de moneda cambia los montos. «Excel» y «PDF» exportan o imprimen.',
        'Es solo lectura: los gastos se cargan en Costos › Gastos.',
      ],
      ADMINISTRACION: [
        'Mirá «Resultado», «Facturación» y «Punto de equilibrio» del último mes con datos.',
        'Si el resultado sale mejor de lo esperado, revisá que estén los gastos del mes en Costos › Gastos (el mes al que corresponden, no el del pago).',
        'El aviso amarillo indica meses con productos vendidos sin costo completo: el costo de lo vendido está subestimado.',
        'Debajo del gráfico está el porcentaje de gastos sin comprobante de los últimos 12 meses.',
        '«Excel» y «PDF» exportan o imprimen. Es solo lectura.',
      ],
    },
    aTener: [
      'Es resultado de gestión: no reemplaza al balance ni a la contabilidad.',
      'La mano de obra de producción se cuenta una sola vez: parte en el costo de lo vendido y el resto como «no absorbida».',
      'Sin margen de contribución no se puede calcular el equilibrio y queda «—».',
    ],
  },

  '/eficiencia': {
    queEs:
      'Qué productos explican la mayor parte de la facturación, cuánto margen deja cada uno y dónde hay plata parada en stock. Arriba: productos por clase A, B y C, la curva de Pareto, «Facturación × margen» y la tabla por producto. Abajo: «Stock: rotación y capital inmovilizado», «Precios por proveedor» y «Alertas de precio». Los datos salen de las facturas autorizadas, los costos y el stock valorizado.',
    porRol: {
      [FINANZAS]: [
        'Elegí el período: «Último mes», «3 meses», «6 meses» o «12 meses». Cambia el Pareto, la matriz y la tabla. «Excel» y «PDF» exportan o imprimen.',
        'La curva de Pareto ordena los productos por facturación: clase A, los que juntos llegan al 80 %; B, hasta el 95 %; C, el resto. Los cortes se cambian en Costos › Parámetros.',
        'En «Facturación × margen» buscá un A con margen bajo o un C con margen alto. Solo aparecen productos con costo completo.',
        'En la tabla, «Margen» es lo que queda del precio después del costo; en rojo, si no llega al margen mínimo. Con «costo incompleto» no se calcula. Tocá un producto para abrir su panel de costos.',
        '«Stock: rotación y capital inmovilizado» muestra lo que vale hoy el stock de cada insumo y cuántos días dura al ritmo de los últimos 90. Filtrá por «Todos», «Sin consumo» o «Más de 6 meses».',
        '«Precios por proveedor» compara el precio unitario neto de cada compra; el promedio y el mínimo están en pesos de hoy (ajustados por IPC). El más conveniente figura como «más barato». Buscá por «Insumo o proveedor».',
        '«Alertas de precio» lista las bandas «Debajo del costo» o con «Margen bajo el mínimo». Las subas de precio de compra están en Costos › Avisos.',
        'Es solo lectura.',
      ],
      GERENCIA: [
        'Elegí el período: «Último mes», «3 meses», «6 meses» o «12 meses». El Pareto muestra qué pocos productos explican casi toda la facturación (clase A hasta el 80 %, B hasta el 95 %, C el resto).',
        'En «Facturación × margen», un A con margen bajo es un problema; un C con margen alto puede ser una oportunidad. Solo aparecen productos con costo completo.',
        'Tocá un producto de la tabla para abrir su panel de costos. Con «costo incompleto», el margen no se puede calcular.',
        'En «Stock: rotación y capital inmovilizado» ves qué insumos llevan mucho tiempo parados y cuánta plata es. Filtrá por «Sin consumo» o «Más de 6 meses».',
        'En «Precios por proveedor» ves a quién se le compra más barato cada insumo.',
        'En «Alertas de precio» ves las bandas por debajo del costo o del margen mínimo.',
        '«Excel» y «PDF» exportan o imprimen. Es solo lectura.',
      ],
      ADMINISTRACION: [
        'Elegí el período («Último mes», «3 meses», «6 meses» o «12 meses») y mirá los productos clase A, B y C.',
        'En «Stock: rotación y capital inmovilizado» filtrá los insumos «Sin consumo» o con «Más de 6 meses» de stock.',
        'En «Precios por proveedor» ves a quién se le compra más barato: última compra, promedio y mínimo en pesos de hoy.',
        'En «Alertas de precio» ves las bandas por debajo del costo o del margen mínimo.',
        '«Excel» y «PDF» exportan o imprimen. Es solo lectura.',
      ],
    },
    aTener: [
      'El producto que completa el 80 % es A: el que cruza un corte queda en la clase de abajo.',
      'Los días de stock salen de lo consumido en producción en los últimos 90 días.',
      'Los montos cambian con la moneda elegida; los porcentajes, no.',
    ],
  },

  '/cotizaciones': {
    queEs:
      'Las cotizaciones, separadas en «Para clientes» y «Uso interno», con número, producto, para quién es, precio unitario, margen, estado (Borrador, Emitida o Anulada), vencimiento y quién la emitió. Desde acá armás una nueva o abrís una existente. Una emitida no se edita.',
    porRol: {
      [FINANZAS]: [
        'Tocá «Nueva cotización». Escribí el «Título del producto» y elegí «Partir de»: «Hoja en blanco» o «Copiar un producto» (buscalo en «Producto a copiar»; el original no cambia). Tocá «Crear cotización».',
        'Se abre el editor. Queda como Borrador, sin número, hasta que la emitas.',
        'Filtrá por estado («Todas», «Borradores», «Emitidas», «Anuladas»), destino (Clientes o Potenciales), fechas «Desde» y «Hasta», o por título o cliente.',
        'Ves todas las cotizaciones, no solo las tuyas.',
        'Tocá el título para abrirla. Un borrador se sigue editando; una emitida o anulada solo se mira.',
        '«vencida» marca las emitidas que pasaron su vencimiento. Una emitida no se edita: se duplica desde su pantalla.',
      ],
      GERENCIA: [
        'Tocá «Nueva cotización». Escribí el «Título del producto» y elegí «Partir de»: «Hoja en blanco» o «Copiar un producto» (el original no cambia). Tocá «Crear cotización» y se abre el editor.',
        'Ves todas las cotizaciones, no solo las tuyas.',
        'Filtrá por estado («Todas», «Borradores», «Emitidas», «Anuladas»), destino, fechas «Desde» y «Hasta», o por título o cliente.',
        '«Uso interno» es para saber costo y precio sin cliente. El PDF para el cliente sale sin costos; la marca «USO INTERNO» va solo en el «PDF interno (con costos)».',
        'Tocá el título para abrirla. Un borrador se sigue editando; una emitida solo se mira o se duplica.',
      ],
      GERENCIA_PRODUCCION: [
        'Tocá «Nueva cotización». Escribí el «Título del producto» y elegí «Partir de»: «Hoja en blanco» o «Copiar un producto» (el original no cambia). Tocá «Crear cotización» y se abre el editor.',
        'Solo ves las cotizaciones que armaste vos.',
        'Un borrador se sigue editando; una emitida solo se mira o se duplica.',
        'Filtrá por estado («Borradores», «Emitidas», «Anuladas»), fechas o texto. «Uso interno» es para conocer costo y precio sin cliente.',
      ],
    },
    aTener: [
      'El número se asigna al emitir, correlativo por año.',
      'Ventas y Administración no cotizan.',
      'La vigencia por defecto se define en Costos › Parámetros.',
    ],
  },

  '/cotizaciones/:id': {
    queEs:
      'Acá armás el costo por unidad, definís margen o precio y emitís el PDF para el cliente. Arriba van los datos generales; después, «Composición por unidad» con cada componente y la mano de obra; a la derecha, el costo unitario, el precio y el margen. Los costos salen de Costos › Insumos o los escribís a mano. Cada campo se guarda al salir de él. Al emitir, el costo queda fijo y la cotización ya no se edita.',
    porRol: {
      [FINANZAS]: [
        'Completá «Producto», «Contenido por unidad» (g, mL o unidades) y «Cantidad cotizada (unidades del pedido)». Cada campo se guarda al salir de él.',
        'En «Para» elegí «Cliente», «Cliente potencial» (uno cargado o uno nuevo con «Razón social»; CUIT y contacto son opcionales) o «Uso interno» (sin cliente: sirve para conocer costo y precio).',
        'Para cotizar varios productos juntos tocá «Agregar otro producto»: cada uno tiene su composición y su precio, y salen con un mismo número y un solo PDF. Para no cargar componentes, usá «Costo total sin desglose» con el costo por unidad.',
        'En «Imágenes para el PDF» cargá fotos del producto.',
        'En «Composición por unidad» tocá «Agregar componente» y elegí el tipo: «Insumo del catálogo» (buscalo por código o nombre; usa el costo vigente), «Insumo nuevo» (cargás precio y presentación a mano) o «Costo libre» (un flete, un análisis o un servicio). Indicá la cantidad por unidad de producto y la merma, y tocá «Agregar». Si el insumo mezcla masa y volumen, cargá la densidad.',
        'En un precio a mano, prendé «Incluye IVA recuperable (factura A)» solo si es factura A. Con monotributista, factura B o C, o sin factura, dejalo apagado: el total es costo.',
        'En la tabla cambiás la cantidad de cada componente o lo quitás con el tacho. Si falta un costo, aparece en naranja y no se puede emitir hasta completarlo.',
        '«Incluir mano de obra» suma los minutos por unidad que escribas, al costo hora de Costos › Parámetros.',
        'Elegí «Fijo el margen» (el porcentaje y «Cómo se cuenta»: margen sobre el precio o recargo sobre el costo) o «Fijo el precio» (el precio final por unidad). Ajustá «Redondeo» y «En el PDF»: «Precio más IVA» o «Precio con IVA incluido». Abajo ves el precio unitario, el margen y el total del pedido.',
        'Si el margen queda bajo el mínimo, completá «Por qué se cotiza con este margen»: sin eso no se puede emitir.',
        'Escribí las «Observaciones para el cliente (van en el PDF)» y la «Vigencia (días)».',
        '«Emitir cotización» se habilita con al menos un componente, todos con costo, y precio mayor que cero. Al emitir, el costo queda fijo y se asigna el número. Después podés abrir «PDF para el cliente» (y «Imprimir o guardar como PDF»), «Duplicar» (arma un borrador igual) o «Anular» con motivo obligatorio: queda en el historial.',
      ],
      GERENCIA: [
        'Completá «Producto», «Contenido por unidad» y «Cantidad cotizada (unidades del pedido)», y en «Para» elegí «Cliente», «Cliente potencial» o «Uso interno». Cada campo se guarda al salir de él.',
        'En «Composición por unidad» tocá «Agregar componente»: un insumo del catálogo, uno nuevo o un costo libre. Indicá cantidad por unidad de producto y merma, y tocá «Agregar». En la tabla cambiás la cantidad o lo quitás con el tacho.',
        'Mirá «Costo unitario» y elegí «Fijo el margen» o «Fijo el precio». Ajustá «Redondeo» y «En el PDF» (precio más IVA o con IVA incluido).',
        'Si el margen queda bajo el mínimo de Finanzas, completá «Por qué se cotiza con este margen»: sin eso no se puede emitir.',
        'Escribí las «Observaciones para el cliente» y la «Vigencia (días)».',
        'Tocá «Emitir cotización» (se habilita si todos los componentes tienen costo). Después podés abrir el «PDF para el cliente», «Duplicar» o «Anular» con un motivo.',
        'El costo hora de la mano de obra lo fija Finanzas.',
      ],
      GERENCIA_PRODUCCION: [
        'Completá «Producto», «Contenido por unidad» y «Cantidad cotizada (unidades del pedido)», y en «Para» elegí para quién es. Cada campo se guarda al salir de él.',
        'Tocá «Agregar componente»: un insumo del catálogo, uno nuevo o un costo libre. Indicá la cantidad por unidad de producto y la merma, y tocá «Agregar». El tacho quita un componente.',
        'Si el insumo no está en el catálogo, el ícono de enviar, «Proponer para el catálogo», se lo pide a Dirección Técnica. No lo agrega solo.',
        'Prendé «Incluir mano de obra» y completá los minutos por unidad. El costo hora lo fija Finanzas.',
        'Elegí «Fijo el margen» o «Fijo el precio» y mirá el precio por unidad y el total. Si el margen queda bajo el mínimo, escribí por qué: sin eso no se puede emitir.',
        'Con todos los componentes con costo, tocá «Emitir cotización». Después podés abrir el «PDF para el cliente», «Duplicar» o «Anular» con un motivo.',
      ],
    },
    aTener: [
      'Una cotización emitida no se edita: se duplica. Anularla pide un motivo y no la borra.',
      'El costo de un borrador se actualiza solo; al emitir queda fijo aunque cambien los precios.',
      'El PDF para el cliente nunca muestra costos ni margen.',
      'Se puede emitir por debajo del margen mínimo, con justificación.',
      'Merma: cantidad dividido (1 − merma).',
      'La vigencia es de 7 días por defecto; Finanzas la cambia en Parámetros.',
    ],
  },

  '/gerencia': {
    queEs:
      'El mes en pocos números: resultado, facturación, punto de equilibrio y producción. Abajo, los cinco productos más vendidos con su margen y las órdenes de producción terminadas. El detalle está en Resultado y Eficiencia.',
    porRol: {
      [FINANZAS]: [
        '«Resultado»: verde si hay ganancia, rojo si hay pérdida.',
        '«Facturación» muestra debajo el margen de contribución.',
        '«Punto de equilibrio» es lo que hay que facturar para no perder; debajo, si «Falta» o «Sobra».',
        '«Producción del mes» cuenta las unidades terminadas y, debajo, cuántas órdenes son.',
        'Si el mes en curso no tiene facturas, ves el último mes con datos.',
        'Si sale «—», falta cargar el tipo de cambio o el IPC del mes en Costos › Parámetros.',
        'El aviso amarillo indica que parte de lo vendido no tiene costo completo y el resultado real es peor: completá los costos en Costos › Productos.',
        '«Lo que más se vendió este mes» lista cinco productos con su margen («costo incompleto»: no se puede calcular). «Producción del período» lista las órdenes terminadas.',
        'Es solo lectura. El detalle está en Resultado y Eficiencia.',
      ],
      GERENCIA: [
        '«Resultado»: verde si hay ganancia, rojo si hay pérdida.',
        '«Facturación» muestra debajo el margen de contribución.',
        '«Punto de equilibrio» es lo que hay que facturar para no perder; debajo, si «Falta» o «Sobra».',
        '«Producción del mes» cuenta las unidades terminadas y, debajo, cuántas órdenes son.',
        'El aviso amarillo indica que parte de lo vendido no tiene costo completo: el resultado real es peor.',
        'Si el mes en curso no tiene facturas, ves el último mes con datos. Si sale «—», falta el tipo de cambio o el IPC del mes: lo carga Finanzas.',
        'Abajo están «Lo que más se vendió este mes» (cinco productos, con su margen) y «Producción del período» (las últimas órdenes terminadas).',
        'Es solo lectura. El detalle está en Resultado y Eficiencia.',
      ],
    },
    aTener: [
      'Es resultado de gestión, no fiscal. Los montos siguen la moneda elegida.',
      'Sin facturas ni gastos cargados la pantalla queda vacía.',
    ],
  },
};
