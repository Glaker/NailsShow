/**
 * PostgREST corta cada respuesta en `max_rows` (1000, supabase/config.toml) y
 * no avisa: una lista que crece pasa a mostrarse incompleta sin ningún error.
 * Esto pide página por página hasta que llega una incompleta.
 *
 * `pagina` arma la consulta DESDE CERO en cada llamada (un builder de supabase
 * es mutable) y le aplica `.range(desde, hasta)`. Hay que ordenar por una
 * columna única al final (id) para que las páginas no se pisen.
 */
export const FILAS_POR_PAGINA = 1000;

export async function traerTodo<T>(
  pagina: (
    desde: number,
    hasta: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
  tamano = FILAS_POR_PAGINA,
): Promise<T[]> {
  const todas: T[] = [];
  for (let desde = 0; ; desde += tamano) {
    const { data, error } = await pagina(desde, desde + tamano - 1);
    if (error) throw error as Error;
    const filas = data ?? [];
    todas.push(...filas);
    if (filas.length < tamano) return todas;
  }
}
