import { hourCategories, hourCategoryLabel } from '../hours/categories';
import { saveFile } from '../../lib/download';
import Pagination from '../../components/Pagination';
import QueryNotice from '../../components/QueryNotice';
import OptionChecklist from '../../components/OptionChecklist';
import { useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../lib/api';
import { listCatalog } from '../academics/api';
import { listClassification } from '../classification/api';
import TerritorySelector, { type TerritorySelection } from '../territory/TerritorySelector';
import ReportDashboard, { projectStates, type Analytics, type Summary } from './ReportDashboard';

type Row = {
  carnet: string; estudiante: string; proyecto: string; fecha_horas: string; horas: number;
  naturaleza: string; categoria_horas: string | null; facultad: string | null; carrera: string | null; tipo: string | null;
  area: string | null; area_css: string | null; distrito: string | null; estado: string;
};
type Report = {
  resumen: Summary;
  analitica: Analytics;
  movimientos: Row[];
  pagina: { total: number };
};
type Option = { id: string; nombre: string };
const size = 25;
const reportDay = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'America/El_Salvador' });
const displayDate = new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeZone: 'UTC' });
const filterNames = ['desde', 'hasta', 'estado', 'departamento_id', 'municipio_id', 'distrito_id', 'municipio_historico_id', 'carrera_id', 'tipo_id', 'area_id', 'categoria_horas'];

async function options(kind: 'carreras' | 'tipos-proyecto' | 'areas', signal: AbortSignal) {
  const found: Option[] = [];
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ page: String(page), page_size: '100' });
    if (kind === 'carreras') {
      params.set('incluir_inactivas', 'true');
      const result = await listCatalog(kind, params, signal);
      found.push(...result.entries);
      if (found.length >= result.pagination.total || !result.entries.length) return found;
    } else {
      params.set('incluir_inactivos', 'true');
      const result = await listClassification(kind, params, signal);
      found.push(...result.opciones);
      if (found.length >= result.pagina.total || !result.opciones.length) return found;
    }
  }
}

function FilterSelect({ field, label, kind, selected }: {
  field: string; label: string; kind: 'carreras' | 'tipos-proyecto' | 'areas'; selected: string[];
}) {
  const query = useQuery({ queryKey: ['report-options', kind], queryFn: ({ signal }) => options(kind, signal) });
  if (kind === 'areas') return <div className="report-areas">
    <OptionChecklist name={field} title={label} options={query.data ?? []} selected={selected} />
    {query.isError && <p role="alert">No se pudo consultar el catálogo.</p>}
  </div>;
  return <label>{label}
    <select name={field} defaultValue={selected[0] ?? ''}>
      <option value="">{kind === 'carreras' ? 'Todas las carreras' : 'Todos los tipos'}</option>
      {selected.filter(id => !query.data?.some(item => item.id === id)).map(id =>
        <option key={id} value={id}>Selección guardada</option>)}
      {query.data?.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
    </select>
    {query.isError && <span role="alert">No se pudo consultar el catálogo.</span>}
  </label>;
}

function Filters({ current, apply, clear }: {
  current: URLSearchParams; apply: (filters: URLSearchParams) => void; clear: () => void;
}) {
  const [territory, setTerritory] = useState<TerritorySelection>({
    departmentId: current.get('departamento_id') ?? '',
    municipalityId: current.get('municipio_historico_id') ?? current.get('distrito_id') ?? '',
  });
  const [legacyMunicipality, setLegacyMunicipality] = useState(current.get('municipio_id'));

  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) if (value) next.append(key, String(value));
    if (territory.departmentId) next.set('departamento_id', territory.departmentId);
    if (territory.municipalityId) next.set('municipio_historico_id', territory.municipalityId);
    if (legacyMunicipality) next.set('municipio_id', legacyMunicipality);
    if (next.get('desde') && next.get('hasta') && next.get('desde')! > next.get('hasta')!) {
      setError('La fecha inicial debe ser anterior o igual a la final.');
      return;
    }
    setError('');
    apply(next);
  }
  return <form className="institution-panel institution-form report-filters" onSubmit={submit}>
    <label>Actividad desde <input type="date" name="desde" defaultValue={current.get('desde') ?? ''} /></label>
    <label>Actividad hasta <input type="date" name="hasta" defaultValue={current.get('hasta') ?? ''} /></label>
    <FilterSelect field="carrera_id" label="Carrera" kind="carreras" selected={current.getAll('carrera_id')} />
    <label>Estado vigente del proyecto
      <select name="estado" defaultValue={current.get('estado') ?? ''}>
        <option value="">Todos los estados</option>{Object.entries(projectStates).map(([state, label]) => <option key={state} value={state}>{label}</option>)}
      </select>
    </label>
    <label>Categoría de horas
      <select name="categoria_horas" defaultValue={current.get('categoria_horas') ?? ''}>
        <option value="">Todas las categorías</option>
        {Object.entries(hourCategories).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        <option value="SIN_CLASIFICAR">Sin clasificar</option>
      </select>
    </label>
    <details className="disclosure report-advanced" open={filterNames.some(key => !['desde', 'hasta', 'carrera_id', 'estado', 'categoria_horas'].includes(key) && current.has(key))}>
      <summary>Más filtros <span>Geografía, tipo y área</span></summary>
      <div className="report-advanced-fields">
        <fieldset><legend>Geografía vigente del proyecto</legend>
        <TerritorySelector value={territory} onChange={next => {
          setLegacyMunicipality(null);
          setTerritory(next);
        }} />
        {legacyMunicipality && <p className="territory-note">Hay un filtro territorial guardado. Selecciona una ubicación para reemplazarlo.</p>}
      </fieldset>
      <FilterSelect field="tipo_id" label="Tipo histórico" kind="tipos-proyecto" selected={current.getAll('tipo_id')} />
      <FilterSelect field="area_id" label="Áreas históricas" kind="areas" selected={current.getAll('area_id')} />
      </div>
    </details>
    {error && <p role="alert">{error}</p>}
    <div className="institution-actions">
      <button type="submit" className="access-primary">Aplicar filtros</button>
      <button type="button" className="shell-secondary" onClick={clear}>Limpiar filtros</button>
    </div>
  </form>;
}

function errorMessage(error: Error) {
  if (error instanceof ApiError && error.status === 413) return 'La descarga supera los 5,000 movimientos. Reduce el intervalo o aplica más filtros.';
  if (error instanceof ApiError && error.status === 400) return 'Revisa los filtros y el intervalo de actividad.';
  return 'No se pudo completar la consulta. Intenta de nuevo.';
}

export default function ActivityReport() {
  const [params, setParams] = useSearchParams();
  const [clearVersion, setClearVersion] = useState(0);
  const filters = new URLSearchParams();
  for (const key of filterNames) for (const value of params.getAll(key)) if (value) filters.append(key, value);
  const filterString = filters.toString();
  const raw = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(raw) && raw > 0 ? raw : 1;
  const result = useQuery({
    queryKey: ['activity-report', filterString, page],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => {
      const url = new URLSearchParams(filterString);
      url.set('page', String(page));
      url.set('page_size', String(size));
      return api.request<Report>(`/api/v1/reportes/actividad?${url}`, { signal });
    },
  });
  const download = useMutation({
    mutationFn: (applied: string) => api.request<Blob>(`/api/v1/reportes/actividad.xlsx?${applied}`, { responseType: 'blob' }),
    onSuccess: blob => saveFile(blob, 'actividad-horas-sociales.xlsx'),
  });
  const data = result.data;
  const pages = Math.max(1, Math.ceil((data?.pagina.total ?? 0) / size));
  function changePage(next: number) {
    const query = new URLSearchParams(filterString);
    if (next > 1) query.set('page', String(next));
    setParams(query);
  }

  const today = reportDay.format(new Date());
  const daysAgo = (days: number) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
  };
  const periods = [
    { label: 'Este mes', from: `${today.slice(0, 7)}-01` },
    { label: 'Últimos 30 días', from: daysAgo(29) },
    { label: 'Este año', from: `${today.slice(0, 4)}-01-01` },
  ];
  function applyFilters(next: URLSearchParams) {
    download.reset();
    setParams(next);
  }
  function selectDepartment(department: string) {
    const updated = new URLSearchParams(filters);
    for (const field of ['departamento_id', 'municipio_id', 'distrito_id', 'municipio_historico_id']) updated.delete(field);
    if (department) updated.set('departamento_id', department);
    applyFilters(updated);
  }
  const from = filters.get('desde');
  const to = filters.get('hasta');
  const dates = data && !result.isPlaceholderData && [from && `Desde ${displayDate.format(new Date(`${from}T12:00:00Z`))}`,
    to && `Hasta ${displayDate.format(new Date(`${to}T12:00:00Z`))}`].filter(Boolean).join(' · ');

  return <section className="accounts-page report-page">
    <header className="page-heading">
      <div><h1>Tablero de horas sociales</h1><p className="shell-lead">Consulta el avance de los estudiantes, las horas acreditadas y la actividad de los proyectos en El Salvador.</p></div>
      {data && !result.isError && <button type="button" className="access-primary" aria-busy={download.isPending} disabled={download.isPending || result.isPlaceholderData}
        onClick={() => download.mutate(filterString)}>{download.isPending ? 'Preparando Excel…' : 'Descargar Excel'}</button>}
    </header>
    {download.isSuccess && <p className="notice-success" role="status">Se inició la descarga del Excel.</p>}
    {download.error && <p className="access-error" role="alert">{errorMessage(download.error)}</p>}
    <div className="desktop-report-periods" role="group" aria-label="Períodos rápidos">
      <span>Período</span>
      {periods.map(period => <button type="button" key={period.label} className="shell-secondary"
        aria-pressed={filters.get('desde') === period.from && filters.get('hasta') === today}
        onClick={() => {
          const updated = new URLSearchParams(filters);
          updated.set('desde', period.from);
          updated.set('hasta', today);
          applyFilters(updated);
        }}>{period.label}</button>)}
    </div>
    <Filters key={`${filterString}:${clearVersion}`} current={filters} apply={applyFilters} clear={() => {
      download.reset(); setClearVersion(version => version + 1); setParams(new URLSearchParams());
    }} />
    {result.isPending && <QueryNotice state="loading">Actualizando el tablero…</QueryNotice>}
    {result.isError && <QueryNotice state="error" action="Reintentar" onAction={() => void result.refetch()}>{errorMessage(result.error)}</QueryNotice>}
    {data && !result.isError && <>
      <ReportDashboard summary={data.resumen} analytics={data.analitica}
        selected={filters.get('departamento_id')} select={selectDepartment} period={result.isPlaceholderData ? 'Actualizando indicadores…' : dates || 'Todo el historial'} />
      <div className="report-detail-heading">
        <h2>Detalle de movimientos</h2>
        <p>Consulta las horas acreditadas por estudiante, proyecto y fecha.</p>
      </div>
      {data.movimientos.length ? <div className="accounts-table-wrap"><table className="accounts-table stacked-table" role="table" aria-label="Movimientos del informe">
        <thead><tr><th scope="col">Estudiante</th><th scope="col">Proyecto</th><th scope="col">Actividad</th><th scope="col">Horas</th><th scope="col">Categoría</th>
          <th scope="col">Academia histórica</th><th scope="col">Clasificación histórica</th><th scope="col">Referencias vigentes</th>
        </tr></thead>
        <tbody>{data.movimientos.map((row, idx) => <tr key={idx}>
          <th scope="row"><Link to={{ pathname: '/estudiantes', search: new URLSearchParams({ q: row.carnet }).toString() }}>{row.estudiante}</Link><small>{row.carnet}</small></th>
          <td data-label="Proyecto"><Link to={{ pathname: '/proyectos', search: new URLSearchParams({ q: row.proyecto.slice(0, 200) }).toString() }}>{row.proyecto}</Link></td><td data-label="Actividad">{row.fecha_horas}</td>
          <td data-label="Horas">{row.horas} · {row.naturaleza}</td>
          <td data-label="Categoría">{hourCategoryLabel(row.categoria_horas)}</td>
          <td data-label="Academia histórica">{row.carrera ?? 'Sin dato histórico'}{row.facultad && <small>{row.facultad}</small>}</td>
          <td data-label="Clasificación histórica">{row.tipo ?? 'Sin dato histórico'} · {row.area ?? 'Sin dato histórico'}{row.area_css && <small>Área CSS original: {row.area_css}</small>}</td>
          <td data-label="Referencias vigentes">{row.distrito ?? 'Sin municipio'} · {projectStates[row.estado] ?? row.estado}</td>
        </tr>)}</tbody>
      </table></div> : <QueryNotice state="empty">No hay movimientos para los filtros aplicados.</QueryNotice>}
      <Pagination page={page} pages={pages} total={data.pagina.total} label="Páginas del informe" singular="movimiento" plural="movimientos" change={changePage} />
    </>}
  </section>;
}
