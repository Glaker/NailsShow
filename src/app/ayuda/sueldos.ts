import type { MapaAyuda } from './tipos';

/** Ayuda «¿Cómo funciona?» de sueldos, estabilidad y descargas. */
export const AYUDA_SUELDOS: MapaAyuda = {
  '/recibos-sueldo': {
    queEs:
      'El sueldo de cada persona, mes por mes, según las horas que marcó con el botón de play de su Tablero. Al cerrar el mes el recibo queda fijo y se descarga en PDF.',
    porRol: {
      ADMINISTRACION: [
        'Elegí al «Empleado» y el «Mes». El mes en curso se calcula hasta hoy.',
        'Revisá el resumen: días pagos, horas extra, feriados trabajados, home office, bono y total. Los sábados, todo cuenta como hora extra.',
        'Para corregir horas, tocá «Corregir» en un tramo. Para un día que falta, tocá «Agregar un tramo a mano», completá fecha, desde, hasta y modalidad, y «Guardar».',
        'Si un día quedó corto, dice «Faltan»: tocá «Recuperar horas», elegí de qué día salen las horas extra y cuántos minutos, y tocá «Recuperar».',
        'Para un día sin trabajar que se paga, tocá «Vacaciones» o «Día pedido». «Quitar marca» lo deshace.',
        'Con el mes abierto, escribí «Aumento %» y «Bono ($)» y tocá «Guardar». Tildá «Dejarlo como estándar desde este mes» si el aumento sigue en los meses siguientes.',
        'En «Valores base» están el sueldo mensual, los días base (se divide por 22) y las horas por día. Un cambio vale para los meses abiertos.',
        'En «Feriados» agregás un feriado o día no laborable, lo corregís con «Guardar» o lo anulás con «Anular».',
        'Cuando esté todo bien, tocá «Cerrar el mes» y confirmá. Después, «Descargar PDF».',
      ],
    },
    aTener: [
      'Un mes cerrado no se puede modificar: revisalo antes.',
      'La hora extra vale 1,5 horas comunes. La de un feriado trabajado, el doble.',
    ],
  },
  '/recibos-sueldo/:empleadoId/:mes': {
    queEs:
      'El recibo del mes, con el detalle de cada día. Si el mes no se cerró, sale como borrador.',
    porRol: {
      ADMINISTRACION: [
        'Tocá «Imprimir o guardar como PDF».',
        'En la ventana de impresión elegí «Guardar como PDF» y tocá «Guardar».',
        '«Volver» regresa a la liquidación.',
      ],
    },
  },
  '/estabilidad': {
    queEs:
      'Estudios para saber cuánto dura un producto: se lo guarda en una condición (por ejemplo, estufa) y se mide cada tanto cómo cambia.',
    porRol: {
      DIRECCION_TECNICA: [
        'Elegí el «Producto», escribí el «Lote», elegí la «Condición» y la fecha de «Inicio», y tocá «Nuevo estudio».',
        'Tocá un estudio para cargar los resultados de cada medición.',
      ],
      CONTROL_CALIDAD: ['Ves los estudios y sus resultados. No se cargan acá.'],
      GERENCIA: ['Ves los estudios y sus conclusiones. No se cargan acá.'],
    },
  },
  '/estabilidad/:id': {
    queEs:
      'Un estudio de estabilidad: cada parámetro con su especificación, el resultado de cada medición y la conclusión.',
    porRol: {
      DIRECCION_TECNICA: [
        'Completá la especificación de cada parámetro y el resultado en cada fecha de medición.',
        'Si falta un parámetro, escribilo abajo y tocá «Agregar parámetro». «Quitar» saca uno.',
        'Cuando termine el estudio, escribí la «Conclusión» y tocá «Cerrar estudio». Un estudio cerrado no se modifica.',
      ],
      CONTROL_CALIDAD: ['Ves la tabla y la conclusión. No se carga acá.'],
      GERENCIA: ['Ves la tabla y la conclusión. No se carga acá.'],
    },
  },
  '/descargas': {
    queEs:
      'Los documentos para descargar o imprimir, en carpetas: registros de lote, estudios de estabilidad, cotizaciones y más. Ves las carpetas de las pantallas que podés abrir.',
    porRol: {
      GERENCIA: [
        'Tocá una carpeta: muestra los últimos documentos.',
        'Tocá un documento: en su ficha está el botón para descargar o imprimir.',
        'Para ver todos los de un tipo, tocá el nombre de la carpeta.',
      ],
      DIRECCION_TECNICA: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
      ADMINISTRACION: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
      CONTROL_CALIDAD: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
      GERENCIA_PRODUCCION: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
      VENTAS: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
      ENCARGADA_STOCK: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
      FINANZAS: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
      RECEPCION: [
        'Tocá una carpeta y después un documento. En su ficha descargás o imprimís.',
      ],
    },
  },
};
