import { describe, expect, it } from 'vitest';
import { diaAR, duracion, liquidar, redondear5, type Jornada } from './sueldos';

const v = { valorDia: 33027.27, valorHora: 5555.56, horasDia: 4, aumentoPct: 0, bono: 0 };
const j = (inicio: string, fin: string | null, home = false): Jornada => ({
  id: inicio,
  inicio,
  fin,
  modalidad: home ? 'HOME_OFFICE' : 'PRESENCIAL',
});
const ahora = new Date('2026-12-31T23:00:00-03:00');

describe('liquidar sueldo', () => {
  it('redondea a 5 minutos y usa la hora de Argentina', () => {
    expect(redondear5(242)).toBe(240);
    expect(redondear5(243)).toBe(245);
    expect(diaAR('2026-12-03T01:30:00Z')).toBe('2026-12-02');
    expect(duracion(930)).toBe('15 h 30 min');
  });

  it('4 h pagan el día; lo que pasa es extra × 1,5 (miércoles 2/12)', () => {
    const l = liquidar({
      mes: '2026-12',
      jornadas: [
        j('2026-12-02T09:00:00-03:00', '2026-12-02T12:00:00-03:00'),
        j('2026-12-02T14:00:00-03:00', '2026-12-02T16:32:00-03:00', true),
      ],
      especiales: [],
      feriados: [],
      valores: v,
      ahora,
    });
    expect(l.dias).toHaveLength(1);
    expect(l.minutosTrabajados).toBe(330); // 5 h 32 → 5 h 30
    expect(l.minutosExtra).toBe(90);
    expect(l.minutosHome).toBe(150);
    expect(l.importeDias).toBe(33027.27);
    expect(l.importeExtras).toBe(12500.01);
  });

  it('el recibo de noviembre: 15 h 30 de extras = $ 129.166,67', () => {
    const l = liquidar({
      mes: '2026-11',
      jornadas: [j('2026-11-29T08:00:00-03:00', '2026-11-29T23:30:00-03:00')], // domingo: todo extra
      especiales: [],
      feriados: [],
      valores: v,
      ahora,
    });
    expect(l.minutosExtra).toBe(930);
    expect(l.importeExtras).toBeCloseTo(129166.67, -1);
  });

  it('feriado trabajado × 2, feriado sin trabajar pago, puente común, vacaciones', () => {
    const l = liquidar({
      mes: '2026-12',
      jornadas: [
        j('2026-12-07T09:00:00-03:00', '2026-12-07T15:00:00-03:00'),
        j('2026-12-25T10:00:00-03:00', '2026-12-25T12:00:00-03:00'),
      ],
      especiales: [{ id: 'v', fecha: '2026-12-04', tipo: 'VACACIONES' }],
      feriados: [
        { fecha: '2026-12-07', nombre: 'puente', tipo: 'NO_LABORABLE' },
        { fecha: '2026-12-08', nombre: 'Inmaculada', tipo: 'FERIADO' },
        { fecha: '2026-12-25', nombre: 'Navidad', tipo: 'FERIADO' },
      ],
      valores: { ...v, aumentoPct: 10, bono: 25000 },
      ahora,
    });
    expect(l.dias.map((d) => d.fecha)).toEqual([
      '2026-12-04',
      '2026-12-07',
      '2026-12-08',
      '2026-12-25',
    ]);
    expect(l.valorHora).toBe(6111.12);
    expect(l.diasPagos).toBe(3); // vacaciones, puente, feriado pago del 8
    expect(l.minutosExtra).toBe(120); // puente: 6 h = 4 + 2 extra
    expect(l.importeFeriados).toBe(24444.48); // 2 h × 2 × 6111,12
    expect(l.total).toBe(l.importeDias + l.importeExtras + l.importeFeriados + 25000);
  });

  it('una jornada en curso cuenta hasta ahora y no lista días futuros', () => {
    const l = liquidar({
      mes: '2026-12',
      jornadas: [j('2026-12-09T09:00:00-03:00', null)],
      especiales: [],
      feriados: [{ fecha: '2026-12-25', nombre: 'Navidad', tipo: 'FERIADO' }],
      valores: v,
      ahora: new Date('2026-12-09T10:02:00-03:00'),
    });
    expect(l.dias).toHaveLength(1);
    expect(l.minutosTrabajados).toBe(60);
  });
});

describe('sábado y recuperar horas (2026-12-07)', () => {
  it('el sábado es todo extra', () => {
    const l = liquidar({
      mes: '2026-12',
      jornadas: [j('2026-12-05T09:00:00-03:00', '2026-12-05T12:00:00-03:00')],
      especiales: [],
      feriados: [],
      valores: v,
      ahora,
    });
    expect(l.minutosExtra).toBe(180);
    expect(l.minutosNormales).toBe(0);
    expect(l.minutosFaltan).toBe(0);
  });

  it('un día corto queda con faltan y se completa con extra de otro día', () => {
    const base = {
      mes: '2026-12',
      jornadas: [
        j('2026-12-03T09:00:00-03:00', '2026-12-03T12:00:00-03:00'), // jueves: 3 h, faltan 60
        j('2026-12-09T09:00:00-03:00', '2026-12-09T15:00:00-03:00'), // miércoles: 6 h, 120 extra
      ],
      especiales: [],
      feriados: [],
      valores: v,
      ahora,
    };
    const sin = liquidar(base);
    expect(sin.minutosFaltan).toBe(60);
    expect(sin.minutosExtra).toBe(120);
    const con = liquidar({
      ...base,
      recuperos: [
        { id: 'r', fecha_corta: '2026-12-03', fecha_extra: '2026-12-09', minutos: 90 },
      ],
    });
    // Se recupera solo lo que falta (60), no 90.
    expect(con.minutosFaltan).toBe(0);
    expect(con.minutosExtra).toBe(60);
    expect(con.minutosNormales).toBe(480);
    expect(con.importeDias).toBeCloseTo(2 * v.valorDia, 2);
  });
});
