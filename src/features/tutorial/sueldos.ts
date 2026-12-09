import type { TutorialDef } from './tipos';

/**
 * Tutorial de «Recibos de sueldo» (Administración, Diego). Describe lo
 * funcional; los botones y campos son los de la pantalla.
 */
export const TUTORIAL_SUELDOS: TutorialDef = {
  id: 'recibos-sueldo',
  titulo: 'Tutorial de recibos de sueldo',
  roles: ['ADMINISTRACION'],
  abrirEn: '/recibos-sueldo',
  botonEn: ['/recibos-sueldo'],
  pasos: [
    {
      titulo: 'Para qué sirve',
      resumen:
        'Acá se liquida el sueldo de cada persona, mes por mes. El sistema cuenta las horas que cada una trabajó y calcula cuánto le toca.',
      pasos: [
        'Cada persona marca su entrada y su salida con el botón de play en su Tablero.',
        'Vos revisás los días, corregís lo que haga falta y cerrás el mes.',
        'Con el mes cerrado se descarga el recibo en PDF.',
      ],
    },
    {
      titulo: 'Elegir empleado y mes',
      resumen: 'Arriba de la pantalla elegís de quién y de qué mes es la liquidación.',
      pasos: [
        'En «Empleado» elegí a la persona.',
        'En «Mes» elegí el mes. El mes en curso se calcula hasta hoy.',
        'Abajo aparece el resumen del mes y la lista de días.',
      ],
    },
    {
      titulo: 'Leer el resumen',
      resumen: 'El resumen te muestra cuánto se paga y de dónde sale cada parte.',
      pasos: [
        'Mirá los días pagos, las horas extra, los feriados trabajados, las horas de home office y el bono.',
        '«Valor día» y «Valor hora» salen del sueldo mensual dividido por los días base. La hora extra vale una vez y media la hora común. La hora de feriado vale el doble.',
        'Los sábados no son un día común: todo lo que se trabaja ese día cuenta como hora extra.',
        '«Total» es lo que se paga.',
      ],
    },
    {
      titulo: 'Ver los días y las horas',
      resumen:
        'Debajo del resumen hay una tarjeta por cada día del mes, con sus tramos de trabajo.',
      pasos: [
        'Cada día muestra los tramos: desde qué hora hasta qué hora y si fue presencial o home office.',
        'Una etiqueta de extra indica las horas que pasaron del día completo.',
        'Una etiqueta naranja «Faltan» indica que ese día quedó corto. Esas horas se pueden recuperar.',
      ],
    },
    {
      titulo: 'Corregir o agregar horas',
      resumen: 'Si alguien se olvidó de marcar o marcó mal, se corrige a mano.',
      pasos: [
        'Para cargar un día que falta, tocá «Agregar un tramo a mano» o «Agregar tramo» dentro del día.',
        'Completá «Fecha», «Desde» y «Hasta», elegí Presencial u Home office, y tocá «Guardar».',
        'Para cambiar un tramo, tocá «Corregir» en ese tramo, cambiá las horas y tocá «Guardar».',
        'Para sacar un tramo, tocá «Anular» y después tocá de nuevo para confirmar. Queda el registro de lo que se anuló.',
      ],
    },
    {
      titulo: 'Recuperar horas',
      resumen:
        'Cuando alguien trabaja menos de lo debido un día, puede compensarlo con horas extra de otro día.',
      pasos: [
        'En el día corto, tocá «Recuperar horas».',
        'En «Tomar la extra del día» elegí de qué día salen las horas. Solo aparecen los días con extra disponible.',
        'En «Minutos» escribí cuántos. No pueden ser más que los que faltan ni más que la extra de ese día.',
        'Tocá «Recuperar». Esos minutos dejan de pagarse como extra y se cuentan como horas del día corto.',
        'Para deshacerlo, tocá «Anular» en la línea de la recuperación.',
      ],
    },
    {
      titulo: 'Vacaciones y día pedido',
      resumen: 'Para los días que no se trabajaron pero se pagan.',
      pasos: [
        'En el día, tocá «Vacaciones» o «Día pedido».',
        'El día queda marcado y se paga como día completo.',
        'Para sacar la marca, tocá «Quitar marca».',
      ],
    },
    {
      titulo: 'Bono y aumento',
      resumen:
        'Se cargan antes de cerrar el mes. Solo se ven mientras el mes está abierto.',
      pasos: [
        'En «Aumento %» escribí el porcentaje. Se aplica a este mes.',
        'Tildá «Dejarlo como estándar desde este mes» si el aumento tiene que seguir en los meses siguientes.',
        'En «Bono ($)» escribí el importe. En «Detalle del bono» podés anotar el motivo.',
        'Tocá «Guardar». El resumen se actualiza al instante.',
      ],
    },
    {
      titulo: 'Valores base',
      resumen: 'Son los números con los que se calcula todo: el sueldo y cómo se divide.',
      pasos: [
        'Tocá «Valores base (mostrar)».',
        '«Sueldo mensual ($)»: el sueldo completo del mes.',
        '«Días base»: entre cuántos días se divide. Lo habitual es 22. «Horas por día»: la jornada de esa persona.',
        'Tocá «Guardar valores». Valen para los meses abiertos. Los meses cerrados no cambian.',
      ],
    },
    {
      titulo: 'Feriados',
      resumen:
        'La lista de feriados y días no laborables. Un feriado de lunes a viernes sin trabajar se paga como día completo. Si se trabaja, la hora vale el doble.',
      pasos: [
        'Tocá «Feriados (mostrar)» para ver la lista.',
        'Para agregar uno, escribí la fecha y el nombre, elegí «Feriado» o «No laborable» y tocá «Agregar».',
        'Para corregir uno, cambiá el nombre o el tipo y tocá «Guardar».',
        'Para anularlo, tocá «Anular». Con «Reactivar» vuelve a valer.',
      ],
    },
    {
      titulo: 'Cerrar el mes',
      resumen: 'Al cerrar, el recibo queda fijo. Ya no se puede cambiar nada de ese mes.',
      pasos: [
        'Revisá los días, el bono y el aumento.',
        'Tocá «Cerrar el mes». Aparece una pregunta de confirmación.',
        'Tocá «Sí, cerrar: no se puede deshacer». Si dudás, tocá «No».',
        'Un mes cerrado muestra el cartel «Mes cerrado: no se puede modificar».',
      ],
    },
    {
      titulo: 'Descargar el PDF',
      resumen: 'El recibo se descarga cuando el mes está cerrado.',
      pasos: [
        'Con el mes cerrado, tocá «Descargar PDF».',
        'Se abre el recibo. Tocá «Imprimir o guardar como PDF».',
        'En la ventana de impresión elegí «Guardar como PDF» como destino.',
        'Si el mes todavía está abierto, el recibo sale como borrador.',
      ],
    },
    {
      titulo: 'Listo',
      resumen: 'Ya sabés todo el circuito de la liquidación.',
      pasos: [
        'Si te olvidás de algo, tocá «¿Cómo funciona?» arriba de la pantalla.',
        'Para ver este tutorial otra vez, tocá «Tutorial» arriba o abrilo desde tu nombre, abajo a la izquierda.',
      ],
    },
  ],
};
