// Add only implemented, protected destinations here; never infer a return URL.
export const navigation = [
  { path: '/', label: 'Inicio', title: 'Inicio', group: 'Gestión' },
  { path: '/estudiantes', label: 'Estudiantes', title: 'Estudiantes', group: 'Gestión' },
  { path: '/proyectos', label: 'Proyectos', title: 'Proyectos', group: 'Gestión' },
  { path: '/instituciones', label: 'Instituciones', title: 'Instituciones', group: 'Gestión' },
  { path: '/reportes', label: 'Reportes', title: 'Tablero de horas sociales', group: 'Gestión' },
  { path: '/catalogos/academico', label: 'Catálogo académico', title: 'Catálogo académico', group: 'Catálogos' },
  { path: '/catalogos/territorial', label: 'Catálogo territorial', title: 'Catálogo territorial', group: 'Catálogos' },
  { path: '/catalogos/clasificacion', label: 'Clasificación de proyectos', title: 'Clasificación de proyectos', group: 'Catálogos' },
  { path: '/administradores', label: 'Administradores', title: 'Cuentas administradoras', group: 'Sistema' },
  { path: '/sistema/estado', label: 'Estado del portal', title: 'Estado del portal', group: 'Sistema' },
] as const;

export function authorizedDestination(value: unknown): string {
  if (typeof value === 'string') return navigation.some(item => item.path === value) ? value : '/';
  if (!value || typeof value !== 'object' || !('pathname' in value)) return '/';
  const pathname = value.pathname;
  if (typeof pathname !== 'string' || !navigation.some(item => item.path === pathname)) return '/';
  const search = 'search' in value ? value.search : '';
  if (typeof search !== 'string' || (search && !search.startsWith('?'))) return pathname;
  const query = new URLSearchParams(search).toString();
  return query ? `${pathname}?${query}` : pathname;
}
