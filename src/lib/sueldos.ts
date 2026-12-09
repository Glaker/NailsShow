/**
 * Liquidación de horas (20261207120000). Reglas pedidas el 2026-12-07:
 * - Jornada contratada de `horasDia` (4) horas, lunes a viernes; lo que pasa
 *   de eso en el día es hora extra a valor hora × 1,5. Sábado y domingo: todo
 *   extra (corrección del 2026-12-07).
 * - Día con menos de la jornada: paga lo trabajado y queda «faltan»; con
 *   «Recuperar horas» se completa con extras de otro día del mes, que dejan
 *   de pagarse como extra (20261207150000).
 * - Feriado trabajado: cada hora a valor hora × 2. Feriado de lunes a viernes
 *   sin trabajar: se paga el día. Día no laborable (puente): día común.
 * - Vacaciones y día pedido: el día completo pago sin play ni pausa.
 * - Cada día se cuenta al minuto y se redondea a 5 minutos.
 * - Una jornada cuenta para el día en que empieza, en hora de Argentina.
 */
export type Modalidad = 'PRESENCIAL' | 'HOME_OFFICE';
export type TipoEspecial = 'VACACIONES' | 'DIA_PEDIDO';
export type TipoFeriado = 'FERIADO' | 'NO_LABORABLE';

export interface Jornada {
  id: string;
  inicio: string;
  fin: string | null;
  modalidad: Modalidad;
}
export interface DiaEspecial {
  id: string;
  fecha: string;
  tipo: TipoEspecial;
}
export interface Feriado {
  fecha: string;
  nombre: string;
  tipo: TipoFeriado;
}
export interface Recupero {
  id: string;
  fecha_corta: string;
  fecha_extra: string;
  minutos: number;
}
export interface Valores {
  valorDia: number;
  valorHora: number;
  horasDia: number;
  aumentoPct: number;
  bono: number;
}

export interface DiaLiquidado {
  fecha: string;
  /** 0 domingo … 6 sábado */
  diaSemana: number;
  minutos: number;
  minutosHome: number;
  feriado: Feriado | null;
  especial: TipoEspecial | null;
  /** Minutos que pagan el valor día (proporcional a la jornada contratada). */
  normales: number;
  extra: number;
  feriadoTrabajado: number;
  /** Minutos de extra de otros días que completaron este. */
  recuperado: number;
  /** Minutos de extra de este día usados para completar otro. */
  cedido: number;
  /** Lo que todavía falta para la jornada contratada (solo lunes a viernes trabajados). */
  faltan: number;
  importe: number;
}

export interface Liquidacion {
  valorDia: number;
  valorHora: number;
  dias: DiaLiquidado[];
  diasPagos: number;
  minutosTrabajados: number;
  minutosHome: number;
  minutosNormales: number;
  minutosExtra: number;
  minutosFeriado: number;
  /** Minutos que faltan recuperar en el mes. */
  minutosFaltan: number;
  importeDias: number;
  importeExtras: number;
  importeFeriados: number;
  bono: number;
  total: number;
}

const ZONA = 'America/Argentina/Buenos_Aires';
const fmtDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 'YYYY-MM-DD' del instante, en hora de Argentina. */
export const diaAR = (t: string | Date) => fmtDia.format(new Date(t));

const r2 = (n: number) => Math.round(n * 100) / 100;
export const redondear5 = (min: number) => Math.round(min / 5) * 5;

/** "15 h 30 min" */
export function duracion(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export const pesos = (n: number) =>
  `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Días del mes 'YYYY-MM' hasta `hasta` inclusive ('YYYY-MM-DD'). */
function diasDelMes(mes: string, hasta: string) {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const out: string[] = [];
  for (let d = 1; d <= ultimo; d++) {
    const f = `${mes}-${String(d).padStart(2, '0')}`;
    if (f > hasta) break;
    out.push(f);
  }
  return out;
}

export function liquidar(a: {
  mes: string; // 'YYYY-MM'
  jornadas: Jornada[];
  especiales: DiaEspecial[];
  feriados: Feriado[];
  recuperos?: Recupero[];
  valores: Valores;
  /** Las jornadas en curso cuentan hasta acá; los días después no se listan. */
  ahora: Date;
}): Liquidacion {
  const f = 1 + a.valores.aumentoPct / 100;
  const valorDia = r2(a.valores.valorDia * f);
  const valorHora = r2(a.valores.valorHora * f);
  const J = a.valores.horasDia * 60;
  const hoy = diaAR(a.ahora);

  const porDia = new Map<string, { min: number; home: number }>();
  for (const j of a.jornadas) {
    const dia = diaAR(j.inicio);
    const min = Math.max(
      0,
      ((j.fin ? new Date(j.fin) : a.ahora).getTime() - new Date(j.inicio).getTime()) /
        60_000,
    );
    const p = porDia.get(dia) ?? { min: 0, home: 0 };
    p.min += min;
    if (j.modalidad === 'HOME_OFFICE') p.home += min;
    porDia.set(dia, p);
  }
  const feriado = new Map(a.feriados.map((x) => [x.fecha, x]));
  const especial = new Map(a.especiales.map((x) => [x.fecha, x.tipo]));

  const todos = new Map<string, DiaLiquidado>();
  for (const fecha of diasDelMes(a.mes, hoy)) {
    const p = porDia.get(fecha);
    const minutos = redondear5(p?.min ?? 0);
    const minutosHome = Math.min(minutos, redondear5(p?.home ?? 0));
    const dow = new Date(`${fecha}T12:00:00Z`).getUTCDay();
    const fer = feriado.get(fecha) ?? null;
    const esp = especial.get(fecha) ?? null;
    let normales = 0;
    let extra = 0;
    let feriadoTrabajado = 0;
    let faltan = 0;
    if (esp) {
      normales = J;
      extra = minutos;
    } else if (fer?.tipo === 'FERIADO') {
      feriadoTrabajado = minutos;
      if (minutos === 0 && dow >= 1 && dow <= 5) normales = J; // feriado pago
    } else if (dow === 0 || dow === 6) {
      extra = minutos;
    } else {
      normales = Math.min(minutos, J);
      extra = minutos - normales;
      faltan = J - normales;
    }
    todos.set(fecha, {
      fecha,
      diaSemana: dow,
      minutos,
      minutosHome,
      feriado: fer,
      especial: esp,
      normales,
      extra,
      feriadoTrabajado,
      recuperado: 0,
      cedido: 0,
      faltan,
      importe: 0,
    });
  }
  // Recuperar horas: pasa extra de un día a la jornada corta de otro, sin
  // pasarse de lo que falta ni de la extra que queda.
  for (const r of [...(a.recuperos ?? [])].sort((x, y) =>
    x.fecha_corta.localeCompare(y.fecha_corta),
  )) {
    const corta = todos.get(r.fecha_corta);
    const ext = todos.get(r.fecha_extra);
    if (!corta || !ext) continue;
    const m = Math.min(r.minutos, corta.faltan, ext.extra);
    if (m <= 0) continue;
    corta.normales += m;
    corta.faltan -= m;
    corta.recuperado += m;
    ext.extra -= m;
    ext.cedido += m;
  }
  const dias: DiaLiquidado[] = [];
  for (const d of todos.values()) {
    if (d.minutos === 0 && d.normales === 0) continue;
    d.importe = r2(
      (valorDia * d.normales) / J +
        (d.extra / 60) * valorHora * 1.5 +
        (d.feriadoTrabajado / 60) * valorHora * 2,
    );
    dias.push(d);
  }

  const suma = (k: keyof DiaLiquidado) => dias.reduce((s, d) => s + (d[k] as number), 0);
  const minutosNormales = suma('normales');
  const minutosExtra = suma('extra');
  const minutosFeriado = suma('feriadoTrabajado');
  const importeDias = r2((valorDia * minutosNormales) / J);
  const importeExtras = r2((minutosExtra / 60) * valorHora * 1.5);
  const importeFeriados = r2((minutosFeriado / 60) * valorHora * 2);
  const bono = r2(a.valores.bono);
  return {
    valorDia,
    valorHora,
    dias,
    diasPagos: dias.filter((d) => d.normales > 0).length,
    minutosTrabajados: suma('minutos'),
    minutosHome: suma('minutosHome'),
    minutosNormales,
    minutosExtra,
    minutosFeriado,
    minutosFaltan: suma('faltan'),
    importeDias,
    importeExtras,
    importeFeriados,
    bono,
    total: r2(importeDias + importeExtras + importeFeriados + bono),
  };
}
