/**
 * Liquidación de horas (20261207120000). Reglas pedidas el 2026-12-07:
 * - Jornada contratada de `horasDia` (4) horas, lunes a sábado; lo que pasa
 *   de eso en el día es hora extra a valor hora × 1,5. Domingo: todo extra.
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
      ((j.fin ? new Date(j.fin) : a.ahora).getTime() - new Date(j.inicio).getTime()) / 60_000,
    );
    const p = porDia.get(dia) ?? { min: 0, home: 0 };
    p.min += min;
    if (j.modalidad === 'HOME_OFFICE') p.home += min;
    porDia.set(dia, p);
  }
  const feriado = new Map(a.feriados.map((x) => [x.fecha, x]));
  const especial = new Map(a.especiales.map((x) => [x.fecha, x.tipo]));

  const dias: DiaLiquidado[] = [];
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
    if (esp) {
      normales = J;
      extra = minutos;
    } else if (fer?.tipo === 'FERIADO') {
      feriadoTrabajado = minutos;
      if (minutos === 0 && dow >= 1 && dow <= 5) normales = J; // feriado pago
    } else if (dow === 0) {
      extra = minutos;
    } else {
      normales = Math.min(minutos, J);
      extra = minutos - normales;
    }
    if (minutos === 0 && normales === 0) continue;
    const importe = r2(
      (valorDia * normales) / J +
        (extra / 60) * valorHora * 1.5 +
        (feriadoTrabajado / 60) * valorHora * 2,
    );
    dias.push({
      fecha,
      diaSemana: dow,
      minutos,
      minutosHome,
      feriado: fer,
      especial: esp,
      normales,
      extra,
      feriadoTrabajado,
      importe,
    });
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
    importeDias,
    importeExtras,
    importeFeriados,
    bono,
    total: r2(importeDias + importeExtras + importeFeriados + bono),
  };
}
