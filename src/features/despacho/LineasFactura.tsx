import { useState } from 'react';
import {
  ActionIcon,
  Autocomplete,
  Button,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconGift, IconPlus, IconTrash } from '@tabler/icons-react';
import { useProductos } from '@/lib/consultas';
import { useClientes } from '@/lib/consultasFacturacion';
import type { Canal, EmisionFacturaX } from '@/lib/consultasDespacho';
import { FORMAS_PAGO, useListaMayorista } from '@/lib/consultasVentas';
import { numero } from '@/lib/formato';
import { ElegirDeposito, EsConsumidorFinal, useDepositoSalida } from './OpcionesSalida';
import { SalidasAMano } from './SalidasAMano';

interface Envio {
  enviando: boolean;
  enviar: (e: EmisionFacturaX, total: number) => void;
}

export function BotonEmitir({
  enviando,
  falta,
  alTocar,
  nota = 'No va a ARCA ni es válida como factura. Baja el stock al emitirla.',
  texto = 'Emitir y descontar stock',
}: {
  enviando: boolean;
  nota?: string | undefined;
  texto?: string | undefined;
  falta: string | null;
  alTocar: () => void;
}) {
  return (
    <Group justify="space-between" wrap="wrap">
      <Text size="sm" c="dimmed">
        {falta ?? nota}
      </Text>
      <Button size="md" loading={enviando} disabled={falta !== null} onClick={alTocar}>
        {texto}
      </Button>
    </Group>
  );
}

interface Linea {
  /** Un producto puede ir dos veces: cobrado y de regalo. */
  clave: number;
  producto_id: string;
  cantidad: number | string;
  precio: number | string;
  bonificacion: number | string;
}

export interface InicialX {
  canal: Canal;
  cliente: string;
  condicion: string | null;
  general?: number;
  depositoId?: string;
  consumidorFinal?: boolean;
  lineas: Omit<Linea, 'clave'>[];
}

/** Los productos de una X, a elección: sin pedido, o los que salen de verdad de uno. */
export function Lineas({
  pedidoId,
  enviando,
  enviar,
  inicial,
  para,
  nota,
  texto,
}: Envio & {
  pedidoId?: string;
  inicial?: InicialX | undefined;
  /** El cliente ya se eligió afuera. */
  para?: { id: string; nombre: string } | undefined;
  nota?: string;
  texto?: string;
}) {
  const productos = useProductos();
  const clientes = useClientes();
  const precios = useListaMayorista();
  const [elegido, setElegido] = useState<string | null>(inicial?.depositoId ?? null);
  // Berna, si no se elige otro.
  const salida = useDepositoSalida(elegido, 'BER');
  // Con el cliente ya elegido afuera, es siempre una venta de mostrador.
  const [final, setFinal] = useState(para ? true : (inicial?.consumidorFinal ?? false));
  const [canal, setCanal] = useState<Canal>(inicial?.canal ?? 'MAYORISTA');
  const [cliente, setCliente] = useState(inicial?.cliente ?? '');
  const [condicion, setCondicion] = useState<string | null>(inicial?.condicion ?? null);
  const [general, setGeneral] = useState<number | string>(inicial?.general ?? 0);
  const [lineas, setLineas] = useState<Linea[]>(() =>
    (inicial?.lineas ?? []).map((l, clave) => ({ ...l, clave })),
  );

  // Los productos de un tercero no los vende Nail Show.
  const propios = (productos.data ?? []).filter((p) => !p.tercero_id);
  const porId = new Map(propios.map((p) => [p.id, p]));
  const cambiar = (clave: number, c: Partial<Linea>) =>
    setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, ...c } : l)));
  const subtotal = (l: Linea) =>
    Math.round(
      Number(l.cantidad) * Number(l.precio) * (1 - Number(l.bonificacion) / 100) * 100,
    ) / 100;
  // Como la base: cada producto se redondea con las dos bonificaciones.
  const queda = 1 - (Number(general) || 0) / 100;
  const suma = lineas.reduce((a, l) => a + subtotal(l), 0);
  const total = lineas.reduce(
    (a, l) =>
      a +
      Math.round(
        Number(l.cantidad) *
          Number(l.precio) *
          (1 - Number(l.bonificacion) / 100) *
          queda *
          100,
      ) /
        100,
    0,
  );
  const incompleta = lineas.some((l) => !(Number(l.cantidad) > 0) || l.precio === '');

  function agregar(id: string | null) {
    if (!id) return;
    // El precio de la lista mayorista es final y por unidad; se puede cambiar.
    const p = precios.data?.find((x) => x.producto_id === id);
    setLineas((ls) => [
      ...ls,
      {
        clave: Math.max(-1, ...ls.map((l) => l.clave)) + 1,
        producto_id: id,
        cantidad: 1,
        precio: p ? p.precio_promo * p.unidades_pack : '',
        bonificacion: 0,
      },
    ]);
  }

  return (
    <Stack gap="md">
      {pedidoId ? (
        <Text size="sm" c="dimmed">
          Poné lo que sale de verdad: el stock baja por estos productos. El pedido queda
          como está.
        </Text>
      ) : (
        <>
          <SegmentedControl
            size="md"
            value={canal}
            onChange={(v) => setCanal(v as Canal)}
            data={[
              { value: 'MAYORISTA', label: 'Mayorista' },
              { value: 'EDUCADORES', label: 'Educadores' },
              { value: 'MINORISTA', label: 'Minorista' },
            ]}
          />
          <SimpleGrid cols={{ base: 1, sm: para ? 2 : 3 }}>
            {para ? null : (
              <Autocomplete
                size="md"
                label="Cliente"
                placeholder="Del padrón, o escribí el nombre"
                data={[...new Set((clientes.data ?? []).map((c) => c.razon_social))]}
                limit={30}
                maxLength={200}
                value={cliente}
                onChange={setCliente}
              />
            )}
            <ElegirDeposito salida={salida} alElegir={setElegido} />
            <Select
              size="md"
              label="Condición de venta (opcional)"
              data={FORMAS_PAGO}
              clearable
              value={condicion}
              onChange={setCondicion}
            />
          </SimpleGrid>
          {para ? null : <EsConsumidorFinal valor={final} alCambiar={setFinal} />}
        </>
      )}
      <Select
        size="md"
        label="Agregar producto"
        placeholder="Código o nombre"
        searchable
        limit={50}
        leftSection={<IconPlus size={18} />}
        value={null}
        data={propios.map((p) => ({
          value: p.id,
          label: `${p.codigo_interno} · ${p.nombre}`,
        }))}
        onChange={agregar}
        disabled={productos.isLoading || precios.isLoading}
      />
      {lineas.length ? (
        <Table.ScrollContainer minWidth={640}>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Producto</Table.Th>
                <Table.Th>Cantidad</Table.Th>
                <Table.Th>Precio con IVA</Table.Th>
                <Table.Th>% Bonif.</Table.Th>
                <Table.Th ta="right">Subtotal</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lineas.map((l) => {
                const p = porId.get(l.producto_id);
                const cod = p?.codigo_interno ?? '';
                return (
                  <Table.Tr key={l.clave}>
                    <Table.Td>
                      <Text size="sm" fw={600}>
                        {cod}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {p?.nombre}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="md"
                        w={100}
                        min={1}
                        allowDecimal={false}
                        allowNegative={false}
                        aria-label={`Cantidad de ${cod}`}
                        value={l.cantidad}
                        onChange={(v) => cambiar(l.clave, { cantidad: v })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="md"
                        w={140}
                        min={0}
                        decimalScale={2}
                        allowNegative={false}
                        hideControls
                        prefix="$ "
                        aria-label={`Precio de ${cod}`}
                        value={l.precio}
                        onChange={(v) => cambiar(l.clave, { precio: v })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="md"
                        w={90}
                        min={0}
                        max={100}
                        clampBehavior="strict"
                        decimalScale={2}
                        allowNegative={false}
                        hideControls
                        aria-label={`Bonificación de ${cod}`}
                        value={l.bonificacion}
                        onChange={(v) => cambiar(l.clave, { bonificacion: v })}
                      />
                    </Table.Td>
                    <Table.Td ta="right">$ {numero(subtotal(l), 2)}</Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <ActionIcon
                          size="lg"
                          variant={Number(l.bonificacion) === 100 ? 'filled' : 'subtle'}
                          aria-label={`Regalo ${cod}`}
                          aria-pressed={Number(l.bonificacion) === 100}
                          title="Regalo: sale sin cobrar"
                          onClick={() =>
                            cambiar(l.clave, {
                              bonificacion: Number(l.bonificacion) === 100 ? 0 : 100,
                            })
                          }
                        >
                          <IconGift size={18} />
                        </ActionIcon>
                        <ActionIcon
                          size="lg"
                          variant="subtle"
                          color="red"
                          aria-label={`Quitar ${cod}`}
                          onClick={() =>
                            setLineas((ls) => ls.filter((x) => x.clave !== l.clave))
                          }
                        >
                          <IconTrash size={18} />
                        </ActionIcon>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : null}
      {lineas.length ? (
        <Group justify="space-between" align="flex-end">
          <NumberInput
            size="md"
            w={220}
            label="Bonificación general %"
            description="De toda la factura, va al pie"
            min={0}
            max={100}
            clampBehavior="strict"
            decimalScale={2}
            allowNegative={false}
            hideControls
            value={general}
            onChange={setGeneral}
          />
          <Stack gap={0} align="flex-end">
            {Number(general) ? (
              <Text size="sm" c="dimmed">
                Subtotal $ {numero(suma, 2)} · Bonificación $ {numero(suma - total, 2)}
              </Text>
            ) : null}
            <Text fw={600}>Total: $ {numero(total, 2)}</Text>
          </Stack>
        </Group>
      ) : null}
      {pedidoId ? (
        <SalidasAMano
          productos={[...new Set(lineas.map((l) => l.producto_id))]}
          codigoDe={(id) => porId.get(id)?.codigo_interno ?? ''}
        />
      ) : null}
      <BotonEmitir
        enviando={enviando}
        nota={nota}
        texto={texto}
        falta={
          !pedidoId && !para && !final && !cliente.trim()
            ? 'Falta el cliente.'
            : lineas.length === 0
              ? 'Agregá al menos un producto.'
              : incompleta
                ? 'Completá cantidad y precio de cada producto.'
                : null
        }
        alTocar={() => {
          const renglones = lineas.map((l) => ({
            producto_id: l.producto_id,
            cantidad: Number(l.cantidad),
            precio: Number(l.precio),
            bonificacion: Number(l.bonificacion) || 0,
          }));
          const bonificacionGeneral = Number(general) || 0;
          if (pedidoId)
            return enviar(
              {
                pedidoId,
                bonificacionGeneral,
                renglones,
              },
              total,
            );
          const homonimos = (clientes.data ?? []).filter(
            (c) => c.razon_social === cliente.trim(),
          );
          enviar(
            {
              canal,
              depositoId: salida.id,
              consumidorFinal: final,
              // Con dos clientes del mismo nombre no se adivina: va solo el nombre.
              clienteId: para?.id ?? (homonimos.length === 1 ? homonimos[0]!.id : null),
              cliente: para?.nombre ?? (cliente.trim() || 'Consumidor final'),
              condicionVenta: condicion ?? '',
              bonificacionGeneral,
              renglones,
            },
            total,
          );
        }}
      />
    </Stack>
  );
}
