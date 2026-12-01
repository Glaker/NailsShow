import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { theme } from '@/app/theme';
import type { LoteVista } from '@/lib/consultas';

vi.mock('@/lib/consultas', async (orig) => ({
  ...(await orig<object>()),
  useFotosInsumos: () => ({ data: new Map([['ins-1', 'data:image/jpeg;base64,AA==']]) }),
}));

const { RotuloLote } = await import('./RotuloLote');

const lote = {
  id: 'l',
  insumo_id: 'ins-1',
  insumo_nombre: 'ENVASE 120ml',
  cantidad_unidades: 500,
  unidad: 'u',
} as LoteVista;

const rotulo = (estado: 'APROBADO' | 'CUARENTENA' | 'SALDO_APERTURA') =>
  render(
    <MantineProvider theme={theme}>
      <RotuloLote
        lote={lote}
        rotulo={{ estado, version_formato: '01', emitido_en: '2026-12-01' }}
      />
    </MantineProvider>,
  );

describe('foto del insumo en el rótulo', () => {
  it('el aprobado y el saldo de apertura la llevan', () => {
    rotulo('APROBADO');
    expect(screen.getByAltText('Foto de ENVASE 120ml')).toBeTruthy();
    rotulo('SALDO_APERTURA');
    expect(screen.getAllByAltText('Foto de ENVASE 120ml')).toHaveLength(2);
  });
  it('la cuarentena no', () => {
    rotulo('CUARENTENA');
    expect(screen.queryByAltText('Foto de ENVASE 120ml')).toBeNull();
  });
});
