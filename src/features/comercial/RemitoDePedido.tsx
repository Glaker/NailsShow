import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Text, type ButtonProps } from '@mantine/core';
import { IconTruckDelivery } from '@tabler/icons-react';
import { useTieneRol } from '@/features/auth/sesion';
import { mensajeError } from '@/lib/consultas';
import { TEXTO_CONDICION, formatearCuit } from '@/lib/consultasFacturacion';
import { useRenglonesPedido, useRenglonesPorFacturar } from '@/lib/consultasDespacho';
import { comercial } from '@/lib/supabase';
import { ModalRemito } from './Remito';

/** Quién emite remitos: la política de comercial.remitos. */
const ROLES_REMITO = [
  'ENCARGADA_STOCK',
  'GERENCIA_PRODUCCION',
  'GERENCIA',
  'ADMINISTRACION',
  'VENTAS',
  'DESPACHO',
] as const;

/**
 * «Remito» de un pedido, con el cliente y los productos ya cargados: lo
 * facturado, si ya se facturó algo; si no, lo pedido. Se corrige antes de emitir.
 */
export function RemitoDePedido({
  pedidoId,
  ...boton
}: { pedidoId: string } & Pick<ButtonProps, 'size' | 'variant'>) {
  const puede = useTieneRol(...ROLES_REMITO);
  const [abierto, setAbierto] = useState(false);
  const activo = abierto ? pedidoId : null;
  const pedido = useQuery({
    queryKey: ['pedido', 'para-remito', pedidoId],
    enabled: abierto,
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('pedidos')
        .select('numero, cliente, deposito_origen_id, destino_envio, padron:clientes(*)')
        .eq('id', pedidoId)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const pedidos = useRenglonesPedido(activo);
  const facturados = useRenglonesPorFacturar(activo);
  if (!puede) return null;

  const error = pedido.error ?? pedidos.error ?? facturados.error;
  const listo = abierto && pedido.data && pedidos.data && facturados.data;
  const p = pedido.data;
  const c = p?.padron;
  const yaFacturado = (facturados.data ?? []).filter((r) => r.facturado > 0);
  const renglones = yaFacturado.length
    ? yaFacturado.map((r) => ({ ...r, cantidad: r.facturado }))
    : (pedidos.data ?? []).map((r) => ({ ...r, descripcion: r.producto }));

  return (
    <>
      <Button
        {...boton}
        leftSection={<IconTruckDelivery size={18} />}
        loading={abierto && !listo && !error}
        onClick={() => setAbierto(true)}
      >
        Remito
      </Button>
      {abierto && error ? (
        <Text size="sm" c="red">
          No se pudo leer el pedido: {mensajeError(error)}
        </Text>
      ) : null}
      {listo && p ? (
        <ModalRemito
          abierto
          onCerrar={() => setAbierto(false)}
          motivo="SALIDA"
          depositoOrigenId={p.deposito_origen_id}
          receptorInicial={{
            nombre: c?.razon_social ?? p.cliente,
            cuit:
              c && c.tipo_documento !== 'SIN_IDENTIFICAR'
                ? formatearCuit(c.numero_documento)
                : '',
            domicilio: [c?.domicilio, c?.localidad, c?.provincia]
              .filter(Boolean)
              .join(', '),
            iva: c ? TEXTO_CONDICION[c.condicion_iva] : '',
            entrega: p.destino_envio ?? '',
          }}
          observacionInicial={`Pedido ${p.numero}`}
          renglonesIniciales={renglones.map((r) => ({
            producto_id: r.producto_id,
            codigo: r.codigo,
            descripcion: r.descripcion,
            cantidad: r.cantidad,
          }))}
        />
      ) : null}
    </>
  );
}
