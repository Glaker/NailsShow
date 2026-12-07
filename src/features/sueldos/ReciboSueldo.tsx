import { Link, useParams } from 'react-router-dom';
import { Alert, Anchor, Box, Button, Group, Skeleton, Table, Text } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { duracion, pesos } from '@/lib/sueldos';
import { nombreMes, useLiquidacionMes } from './calculoMes';

const AMARILLO = '#ffe600';
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const celda = { border: '1px solid #000', padding: '6px 10px' } as const;

/** Recibo imprimible (sueldos, 2026-12-07): igual al de papel, más el detalle por día. */
export function ReciboSueldo() {
  const { empleadoId = null, mes = '' } = useParams();
  const { empleado, registro, cerrada, liq, cargando } = useLiquidacionMes(
    empleadoId,
    mes,
  );
  if (cargando) return <Skeleton h={500} />;
  if (!liq || !empleado) return <Text>No hay datos para ese recibo.</Text>;

  const pct = registro?.aumento_pct ?? 0;
  const total = cerrada ? (registro?.total ?? liq.total) : liq.total;
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const mesTxt = new Date(Date.UTC(a, m - 1, 1))
    .toLocaleDateString('es-AR', { month: 'long', timeZone: 'UTC' })
    .toUpperCase();
  const fila = (k: string, v: string, extra: object = {}) => (
    <tr key={k}>
      <td style={{ ...celda, ...extra }}>{k}</td>
      <td style={{ ...celda, textAlign: 'right', ...extra }}>{v}</td>
    </tr>
  );

  return (
    <>
      <Group justify="space-between" mb="md" className="no-imprimir">
        <Anchor component={Link} to="/recibos-sueldo" size="sm">
          Volver
        </Anchor>
        <Button leftSection={<IconPrinter size={18} />} onClick={() => window.print()}>
          Imprimir o guardar como PDF
        </Button>
      </Group>
      {cerrada ? null : (
        <Alert color="yellow" mb="md">
          Borrador: el mes todavía no se cerró.
        </Alert>
      )}
      <Box maw={560} mx="auto" c="black" style={{ background: '#fff' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontWeight: 700 }}>
          <tbody>
            <tr>
              <td style={celda}>{mesTxt} SUELDO</td>
              <td style={{ ...celda, textAlign: 'right', background: AMARILLO }}>
                {empleado.nombre.toUpperCase()}
              </td>
            </tr>
            {fila(`DÍAS ${liq.diasPagos}`, pesos(liq.importeDias))}
            {liq.bono > 0 ? fila('BONO', pesos(liq.bono)) : null}
            {liq.importeExtras > 0
              ? fila(
                  `HORAS EXTRAS (${duracion(liq.minutosExtra)})`,
                  pesos(liq.importeExtras),
                )
              : null}
            {liq.importeFeriados > 0
              ? fila(
                  `FERIADOS TRABAJADOS (${duracion(liq.minutosFeriado)})`,
                  pesos(liq.importeFeriados),
                )
              : null}
            {pct > 0 ? (
              <tr>
                <td colSpan={2} style={{ ...celda, fontWeight: 400, fontSize: 13 }}>
                  AUMENTO {pct}% incluido
                </td>
              </tr>
            ) : null}
            {fila('TOTAL', pesos(total), { background: AMARILLO })}
          </tbody>
        </table>
        <Table mt="lg" fz={11} withRowBorders>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Fecha</Table.Th>
              <Table.Th>Horas</Table.Th>
              <Table.Th>Home</Table.Th>
              <Table.Th>Extra</Table.Th>
              <Table.Th>Detalle</Table.Th>
              <Table.Th ta="right">Importe</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {liq.dias.map((d) => (
              <Table.Tr key={d.fecha}>
                <Table.Td>
                  {DIAS[d.diaSemana]} {d.fecha.slice(8)}/{d.fecha.slice(5, 7)}
                </Table.Td>
                <Table.Td>{d.minutos ? duracion(d.minutos) : '-'}</Table.Td>
                <Table.Td>{d.minutosHome ? duracion(d.minutosHome) : '-'}</Table.Td>
                <Table.Td>{d.extra && !d.especial ? duracion(d.extra) : '-'}</Table.Td>
                <Table.Td>
                  {d.especial === 'VACACIONES'
                    ? 'Vacaciones'
                    : d.especial === 'DIA_PEDIDO'
                      ? 'Día pedido'
                      : d.feriado?.tipo === 'FERIADO'
                        ? `Feriado: ${d.feriado.nombre}`
                        : ''}
                  {[
                    d.recuperado > 0 ? `Recuperado ${duracion(d.recuperado)}` : '',
                    d.cedido > 0 ? `Cedido ${duracion(d.cedido)}` : '',
                    d.faltan > 0 ? `Faltan ${duracion(d.faltan)}` : '',
                  ]
                    .filter(Boolean)
                    .map((t) => ` ${t}`)
                    .join(' ·')}
                </Table.Td>
                <Table.Td ta="right">{pesos(d.importe)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Text size="xs" mt="xs">
          {nombreMes(mes)} · valor día {pesos(liq.valorDia)} · valor hora{' '}
          {pesos(liq.valorHora)}
          {registro?.bono_detalle ? ` · Bono: ${registro.bono_detalle}` : ''}
        </Text>
      </Box>
    </>
  );
}
