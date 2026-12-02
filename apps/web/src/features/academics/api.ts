import { api } from '../../lib/api';

export type Faculty = { id: string; nombre: string; activo: boolean };
export type Career = Faculty & { facultad_id: string; facultad_activa: boolean };
export type CatalogKind = 'facultades' | 'carreras';
export type CatalogEntry = Faculty | Career;
type Pagination = { page: number; page_size: number; total: number };

const base = '/api/v1/catalogos';

export async function listCatalog(kind: CatalogKind, params: URLSearchParams, signal: AbortSignal) {
  if (kind === 'facultades') {
    const result = await api.request<{ facultades: Faculty[]; pagina: Pagination }>(`${base}/facultades?${params}`, { signal });
    return { entries: result.facultades, pagination: result.pagina };
  }
  const result = await api.request<{ carreras: Career[]; pagina: Pagination }>(`${base}/carreras?${params}`, { signal });
  return { entries: result.carreras, pagination: result.pagina };
}

export async function listAllCatalog(kind: CatalogKind, filters: URLSearchParams, signal: AbortSignal) {
  const params = new URLSearchParams(filters);
  const entries = new Map<string, CatalogEntry>();
  const pageSize = 100;
  params.set('page_size', String(pageSize));
  for (let page = 1; ; page++) {
    params.set('page', String(page));
    const result = await listCatalog(kind, params, signal);
    for (const entry of result.entries) entries.set(entry.id, entry);
    if (!result.entries.length || page * pageSize >= result.pagination.total) return [...entries.values()];
  }
}

export function getCatalogEntry(kind: CatalogKind, id: string, signal: AbortSignal) {
  return api.request<CatalogEntry>(`${base}/${kind}/${encodeURIComponent(id)}`, { signal });
}

export type CareerCoordinator = { carrera_id: string; coordinador_nombre: string | null };

export function getCareerCoordinator(id: string, signal: AbortSignal) {
  return api.request<CareerCoordinator>(`${base}/carreras/${encodeURIComponent(id)}/coordinador`, { signal });
}

export function saveCareerCoordinator(id: string, name: string | null) {
  return api.request<CareerCoordinator>(`${base}/carreras/${encodeURIComponent(id)}/coordinador`, {
    method: 'PUT',
    body: { coordinador_nombre: name },
  });
}
