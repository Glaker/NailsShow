import { Anchor, Box, Button, Group, Stack, Table, Text } from '@mantine/core';
import { Exportar } from '@/components/Exportar';
import { fecha, fechaISO } from '@/lib/formato';
import type { Celda } from '@/lib/xlsx';
import {
  pesos,
  saldosPorEmpresa,
  type MovimientoCuentaCorriente,
} from '@/lib/consultasAdministracion';
import { r2, useEmpresas } from './compartidos';

/** Cómo se llama cada lado del saldo, según de quién es la cuenta. */
export interface Lados {
  debe: string;
  favor: string;
}
export const LADOS_CLIENTE: Lados = { debe: 'Nos debe', favor: 'A favor del cliente' };
export const LADOS_PROVEEDOR: Lados = {
  debe: 'Le debemos',
  favor: 'A nuestro favor',
};

const suma = (v: number[]) => r2(v.reduce((a, n) => a + n, 0));
/** Lo que se debe y lo que hay a favor, sin netear una empresa con otra. */
const dosLados = (saldos: number[]) => ({
  debe: suma(saldos.filter((n) => n > 0)),
  favor: suma(saldos.filter((n) => n < 0).map((n) => -n)),
});

/** Un saldo sin signo: lo que se debe, o «… a favor». */
function Importe({ valor }: { valor: number }) {
  if (valor === 0) return <>—</>;
  if (valor > 0) return <>{pesos(valor)}</>;
  return (
    <>
      {pesos(-valor)}
      <Text span display="block" size="xs" c="dimmed" ff="text" fw={400}>
        a favor
      </Text>
    </>
  );
}

type PorEmpresa = Record<string, number>;

/** Las columnas de saldo de las tablas de cuentas: una por empresa y los dos totales. */
export function useColumnasSaldo(filas: { por_empresa: unknown }[], lados: Lados) {
  const { ids, nombre } = useEmpresas();
  const datos = filas.map((f) => (f.por_empresa ?? {}) as PorEmpresa);
  // Una empresa de más (o «Sin empresa») aparece solo si alguien tiene saldo ahí.
  const otras = new Set(
    datos.flatMap((d) =>
      Object.keys(d).filter((k) => !ids.includes(k) && Number(d[k]) !== 0),
    ),
  );
  const columnas = [...ids, ...otras];
  const valor = (d: PorEmpresa, k: string) => r2(Number(d[k] ?? 0));
  const totales = datos.map((d) => dosLados(columnas.map((k) => valor(d, k))));

  // En el Excel cada empresa va en dos columnas: así todo es número y sin signo.
  const dos = (v: number): Celda[] => [v > 0 ? v : null, v < 0 ? -v : null];
  return {
    excel: {
      encabezados: [
        ...columnas.flatMap((k) => [
          `${nombre(k)}: ${lados.debe.toLowerCase()}`,
          `${nombre(k)}: ${lados.favor.toLowerCase()}`,
        ]),
        `Total: ${lados.debe.toLowerCase()}`,
        `Total: ${lados.favor.toLowerCase()}`,
      ],
      celdas: (i: number): Celda[] => [
        ...columnas.flatMap((k) => dos(valor(datos[i]!, k))),
        totales[i]!.debe,
        totales[i]!.favor,
      ],
      total: [
        ...columnas.flatMap((k) => {
          const t = dosLados(datos.map((d) => valor(d, k)));
          return [t.debe, t.favor];
        }),
        suma(totales.map((t) => t.debe)),
        suma(totales.map((t) => t.favor)),
      ] as Celda[],
    },
    encabezado: (
      <>
        {columnas.map((k) => (
          <Table.Th key={k} ta="right">
            {nombre(k)}
          </Table.Th>
        ))}
        <Table.Th ta="right">{lados.debe}</Table.Th>
        <Table.Th ta="right">{lados.favor}</Table.Th>
      </>
    ),
    celdas: (i: number, quien: string, abrir: (empresa: string | null) => void) => {
      const boton = (texto: React.ReactNode, donde: string, empresa: string | null) => (
        <Anchor
          component="button"
          ff="monospace"
          ta="right"
          fw={empresa === null ? 700 : 400}
          py={8}
          aria-label={`De dónde sale el saldo de ${quien}: ${donde}`}
          onClick={(e) => {
            e.stopPropagation();
            abrir(empresa);
          }}
        >
          {texto}
        </Anchor>
      );
      const t = totales[i]!;
      return (
        <>
          {columnas.map((k) => {
            const v = valor(datos[i]!, k);
            return (
              <Table.Td key={k} ta="right">
                {v === 0 ? '—' : boton(<Importe valor={v} />, nombre(k), k)}
              </Table.Td>
            );
          })}
          <Table.Td ta="right">
            {t.debe ? boton(pesos(t.debe), lados.debe, null) : '—'}
          </Table.Td>
          <Table.Td ta="right">
            {t.favor ? boton(pesos(t.favor), lados.favor, null) : '—'}
          </Table.Td>
        </>
      );
    },
    pie: (
      <>
        {columnas.map((k) => {
          const t = dosLados(datos.map((d) => valor(d, k)));
          return (
            <Table.Th key={k} ta="right" ff="monospace">
              {t.debe || !t.favor ? <div>{pesos(t.debe)}</div> : null}
              {t.favor ? (
                <div>
                  <Importe valor={-t.favor} />
                </div>
              ) : null}
            </Table.Th>
          );
        })}
        <Table.Th ta="right" ff="monospace">
          {pesos(suma(totales.map((t) => t.debe)))}
        </Table.Th>
        <Table.Th ta="right" ff="monospace">
          {pesos(suma(totales.map((t) => t.favor)))}
        </Table.Th>
      </>
    ),
  };
}

/** El listado de saldos en Excel, o en PDF (la tabla de la pantalla, apaisada). */
export function ExportarCuentas({
  de,
  encabezados,
  filas,
}: {
  de: 'proveedores' | 'clientes';
  encabezados: string[];
  filas: Celda[][];
}) {
  const hoy = fechaISO(new Date());
  return (
    <>
      <style>{`@media print {
        @page { size: A4 landscape; margin: 8mm; }
        .cuentas-listado { border: 0 !important; overflow: visible !important; }
        .cuentas-listado * { min-width: 0 !important; overflow: visible !important; }
        .cuentas-listado table { width: 100%; font-size: 8.5px; }
        .cuentas-listado th, .cuentas-listado td { padding: 3px 4px !important; }
        .cuentas-listado table * { font-size: 8.5px !important; line-height: 1.3; color: #000 !important; }
        .cuentas-listado button { padding: 0 !important; }
        .cuentas-listado tr { break-inside: avoid; }
        .cuentas-listado tfoot { display: table-row-group; }
      }`}</style>
      <span className="solo-impresion" style={{ display: 'none' }}>
        Saldos al {fecha(hoy)}
      </span>
      <Exportar
        archivo={`cuentas_corrientes_${de}_${hoy}`}
        encabezados={encabezados}
        filas={filas}
      />
    </>
  );
}

/**
 * El saldo repartido por empresa, con una barra por cada una: a la derecha del
 * eje lo que se debe, a la izquierda lo que hay a favor. Tocar una empresa deja
 * ver solo sus movimientos.
 */
export function SaldoPorEmpresa({
  movimientos,
  lados,
  elegida,
  onElegir,
}: {
  movimientos: MovimientoCuentaCorriente[];
  lados: Lados;
  elegida: string | null;
  onElegir: (empresa: string | null) => void;
}) {
  const { ids, nombre } = useEmpresas();
  const saldos = saldosPorEmpresa(movimientos);
  const filas = [...ids, ...[...saldos.keys()].filter((k) => !ids.includes(k))].map(
    (k) => ({ id: k, saldo: saldos.get(k) ?? 0 }),
  );
  const maxDebe = Math.max(0, ...filas.map((f) => f.saldo));
  const maxFavor = Math.max(0, ...filas.map((f) => -f.saldo));
  const escala = maxDebe + maxFavor || 1;
  const eje = (maxFavor / escala) * 100;
  const total = dosLados(filas.map((f) => f.saldo));
  const neto = r2(total.debe - total.favor);

  return (
    <Stack gap={4} role="group" aria-label="Saldo por empresa">
      {filas.map(({ id, saldo }) => {
        const ancho = (Math.abs(saldo) / escala) * 100;
        return (
          <Button
            key={id}
            variant={elegida === id ? 'light' : 'subtle'}
            color={elegida === id ? 'azul' : 'gray'}
            h="auto"
            mih={48}
            px="sm"
            py={6}
            fullWidth
            aria-pressed={elegida === id}
            aria-label={`${nombre(id)}: ${saldo < 0 ? `${lados.favor} ` : saldo > 0 ? `${lados.debe} ` : ''}${pesos(Math.abs(saldo))}`}
            onClick={() => onElegir(elegida === id ? null : id)}
            styles={{ inner: { display: 'block' }, label: { display: 'block' } }}
          >
            <Group gap="sm" wrap="nowrap">
              <Text size="sm" fw={600} w={104} ta="left" c="var(--mantine-color-text)">
                {nombre(id)}
              </Text>
              <Box pos="relative" h={16} style={{ flex: 1, minWidth: 40 }}>
                <Box
                  pos="absolute"
                  top={0}
                  bottom={0}
                  left={`${eje}%`}
                  w={1}
                  bg="var(--superficie-borde)"
                />
                <Box
                  pos="absolute"
                  top={2}
                  h={12}
                  left={`${saldo < 0 ? eje - ancho : eje}%`}
                  w={`${ancho}%`}
                  miw={saldo === 0 ? 0 : 2}
                  bg={
                    saldo < 0
                      ? 'var(--mantine-color-azul-3)'
                      : 'var(--mantine-color-azul-6)'
                  }
                  style={{ borderRadius: saldo < 0 ? '4px 0 0 4px' : '0 4px 4px 0' }}
                />
              </Box>
              <Box w={148} ta="right">
                <Text size="sm" ff="monospace" fw={600} c="var(--mantine-color-text)">
                  {saldo === 0 ? '—' : pesos(Math.abs(saldo))}
                </Text>
                {saldo === 0 ? null : (
                  <Text size="xs" c="dimmed">
                    {saldo < 0 ? lados.favor : lados.debe}
                  </Text>
                )}
              </Box>
            </Group>
          </Button>
        );
      })}
      <Group justify="space-between" px="sm" mih={36}>
        <Group gap="lg" style={{ rowGap: 0 }}>
          {total.debe || !total.favor ? (
            <Text fw={700}>{`${lados.debe} ${pesos(total.debe)}`}</Text>
          ) : null}
          {total.favor ? (
            <Text fw={700}>{`${lados.favor} ${pesos(total.favor)}`}</Text>
          ) : null}
        </Group>
        {total.debe && total.favor ? (
          <Text size="sm" c="dimmed">
            Compensado: {(neto < 0 ? lados.favor : lados.debe).toLowerCase()}{' '}
            {pesos(Math.abs(neto))}
          </Text>
        ) : null}
        {elegida === null ? null : (
          <Button size="sm" variant="default" onClick={() => onElegir(null)}>
            Ver todas las empresas
          </Button>
        )}
      </Group>
    </Stack>
  );
}
