import AppliedFilters from '../../components/AppliedFilters';
import Pagination from '../../components/Pagination';
import QueryNotice from '../../components/QueryNotice';
import OptionChecklist from '../../components/OptionChecklist';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../lib/api';
import { listClassification, type ClassificationKind, type ClassificationOption } from '../classification/api';
import { listInstitutions, type Institution } from '../institutions/api';
import CloseAction from '../participations/CloseAction';
import Participations from '../participations/Participations';
import TerritorySelector from '../territory/TerritorySelector';

type Contact = { nombre: string; correo: string | null; telefono: string | null; extension: string | null };
type Project = {
  id: string; titulo: string; descripcion: string; estado: string; naturaleza: string; cupo: number | null; revision: string;
  cerrado_por: string | null; motivo_cierre: string | null;
  fecha_inicio: string | null; fecha_cierre: string | null; correlativo_css: string | null;
  institucion_id: string; institucion: string; sede: string | null; sede_departamento?: string | null; distrito_id: string | null;
  distrito: string | null; departamento?: string | null; ubicacion_heredada: string | null; area_css: string | null;
  tipo_id: string | null; tipo: string | null; area_id: string | null; area: string | null;
  modalidad_id: string | null; modalidad: string | null; responsable: Contact | null;
};
type Page = { proyectos: Project[]; pagina: { total: number } };
const base = '/api/v1/proyectos';
const size = 25;
const emptyTerritory = { departmentId: '', municipalityId: '' };
const catalogFields = [
  { id: 'tipo_id', name: 'tipo', label: 'Tipo de proyecto', kind: 'tipos-proyecto' },
  { id: 'area_id', name: 'area', label: 'Área', kind: 'areas' },
  { id: 'modalidad_id', name: 'modalidad', label: 'Modalidad', kind: 'modalidades' },
] as const;

async function options(kind: ClassificationKind, signal: AbortSignal, includeInactive = false) {
  const values: ClassificationOption[] = [];
  for (let page = 1; ; page++) {
    const result = await listClassification(kind, new URLSearchParams({ page: String(page), page_size: '100', incluir_inactivos: String(includeInactive) }), signal);
    values.push(...result.opciones);
    if (values.length >= result.pagina.total || !result.opciones.length) return values;
  }
}

async function institutions(signal: AbortSignal) {
  const values: Institution[] = [];
  for (let page = 1; ; page++) {
    const result = await listInstitutions(new URLSearchParams({ page: String(page), page_size: '100', incluir_inactivas: 'true' }), signal);
    values.push(...result.instituciones);
    if (values.length >= result.pagina.total || !result.instituciones.length) return values;
  }
}

function message(error: Error) {
  if (error instanceof ApiError) {
    if (error.status === 404) return 'El proyecto no está disponible.';
    if (error.field === 'revision') return 'El proyecto cambió. Cierra el formulario y vuelve a abrirlo para revisar los datos actuales.';
    if (error.status === 409) return 'Ya existe un proyecto con ese título en la institución.';
    if (error.field === 'escritura_core') return 'La edición de proyectos todavía no está habilitada en este entorno.';
    if (error.field === 'distrito_id') return 'Selecciona un municipio válido para la ejecución.';
    if (error.status === 400) return `Revisa el campo ${error.field?.replaceAll('_', ' ') ?? 'indicado'}.`;
  }
  return 'No se pudo completar la operación. Intenta de nuevo.';
}

function CatalogSelect({ item, project }: { item: typeof catalogFields[number]; project?: Project }) {
  const query = useQuery({ queryKey: ['project-options', item.kind], queryFn: ({ signal }) => options(item.kind, signal) });
  const current = project?.[item.id] ?? '';
  return <label>{item.label}
    <select name={item.id} defaultValue={current} required>
      <option value="">Seleccionar</option>
      {current && !query.data?.some(option => option.id === current) && <option value={current}>{project?.[item.name]}</option>}
      {query.data?.map(option => <option key={option.id} value={option.id}>{option.nombre}</option>)}
    </select>
    {query.isError && <span role="alert">No se pudo consultar el catálogo.</span>}
    {query.data?.length === 0 && !current && <Link to={`/catalogos/clasificacion?vista=${item.kind}`}>Agregar una opción al catálogo</Link>}
  </label>;
}

function ProjectForm({ project, saved, cancel }: { project?: Project; saved: (p: Project) => void; cancel: () => void }) {
  const [revision] = useState(project?.revision);
  const [selected, select] = useState(project?.institucion_id ?? '');
  const [territory, setTerritory] = useState(emptyTerritory);
  const [changeTerritory, setChangeTerritory] = useState(!project?.distrito_id);
  const [error, setError] = useState('');
  const orgs = useQuery({ queryKey: ['project-institutions'], queryFn: ({ signal }) => institutions(signal) });
  const org = orgs.data?.find(item => item.id === selected);
  const save = useMutation({
    mutationFn: (body: unknown) => api.request<Project>(project ? `${base}/${project.id}` : base, {
      method: project ? 'PUT' : 'POST', body,
    }), onSuccess: saved,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const distrito_id = changeTerritory ? territory.municipalityId : project?.distrito_id;
    if (!distrito_id) { setError('Selecciona el municipio de ejecución.'); return; }
    setError('');
    save.mutate({
      revision,
      titulo: value('titulo'), descripcion: value('descripcion'), institucion_id: selected, distrito_id,
      naturaleza: value('naturaleza'), cupo: value('cupo') ? Number(value('cupo')) : null,
      fecha_inicio: value('fecha_inicio') || null, tipo_id: value('tipo_id'), area_id: value('area_id'),
      modalidad_id: value('modalidad_id'), responsable: {
        nombre: value('nombre'), correo: value('correo') || null, telefono: value('telefono') || null, extension: value('extension') || null,
      },
    });
  }
  return <section className="institution-panel form-panel"><h2>{project ? 'Editar proyecto' : 'Nuevo proyecto'}</h2>
    <form className="institution-form" onSubmit={submit}>
      <label>Título <input name="titulo" defaultValue={project?.titulo} maxLength={300} required /></label>
      <label>Descripción <textarea name="descripcion" defaultValue={project?.descripcion} maxLength={10000} /></label>
      {project ? <p>Institución: {project.institucion}</p> : <label>Institución
        <select required value={selected} onChange={event => select(event.target.value)}>
          <option value="">Seleccionar</option>
          {orgs.data?.filter(item => item.activo).map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
        </select>
      </label>}
      {orgs.isError && !project && <p role="alert">No se pudieron cargar las instituciones.</p>}
      <p>Sede institucional: {[org?.sede?.departamento ?? project?.sede_departamento, org?.sede?.nombre ?? project?.sede].filter(Boolean).join(' · ') || 'Sin identificar'}</p>
      <fieldset><legend>Lugar de ejecución</legend>
        {project?.distrito_id && <label><input type="checkbox" checked={changeTerritory} onChange={event => setChangeTerritory(event.target.checked)} /> Cambiar municipio guardado ({project.distrito})</label>}
        {changeTerritory && <TerritorySelector value={territory} onChange={setTerritory} historicalName={project?.ubicacion_heredada} />}
      </fieldset>
      <label>Naturaleza <select name="naturaleza" defaultValue={project?.naturaleza ?? 'EXTERNA'}><option>EXTERNA</option><option>INTERNA</option></select></label>
      <label>Fecha de inicio <input name="fecha_inicio" type="date" defaultValue={project?.fecha_inicio ?? ''} /></label>
      <label>Cupo solicitado <input name="cupo" type="number" step={1} min={1} max={2147483647} defaultValue={project?.cupo ?? ''} /></label>
      {catalogFields.map(item => <CatalogSelect key={item.id} item={item} project={project} />)}
      <fieldset><legend>Responsable del proyecto</legend>
        <label>Nombre <input name="nombre" maxLength={200} defaultValue={project?.responsable?.nombre} required /></label>
        <label>Correo <input name="correo" type="email" defaultValue={project?.responsable?.correo ?? ''} /></label>
        <label>Teléfono <input name="telefono" type="tel" maxLength={20} defaultValue={project?.responsable?.telefono ?? ''} /></label>
        <label>Extensión <input name="extension" maxLength={200} defaultValue={project?.responsable?.extension ?? ''} /></label>
      </fieldset>
      {(error || save.error) && <p role="alert" className="access-error">{error || (save.error && message(save.error))}</p>}
      <div className="institution-actions"><button type="button" className="shell-secondary" disabled={save.isPending} onClick={cancel}>Cancelar</button>
      <button type="submit" className="access-primary" aria-busy={save.isPending} disabled={save.isPending}>{save.isPending ? 'Guardando…' : 'Guardar'}</button></div>
    </form>
  </section>;
}

const projectStates: Record<string, string> = {
  ACTIVO: 'Activo', BORRADOR: 'Borrador', PAUSADO: 'Pausado',
  FINALIZADO: 'Finalizado', CANCELADO: 'Cancelado', ABANDONADO: 'Abandonado',
};
const projectDate = new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeZone: 'UTC' });

function Facts({ items }: { items: [string, string | null | undefined][] }) {
  return <dl className="institution-facts project-facts">
    {items.filter(([, value]) => value != null && value !== '').map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function Detail({ project, edit }: { project: Project; edit: () => void }) {
  const active = project.estado === 'ACTIVO';
  const closed = ['FINALIZADO', 'CANCELADO', 'ABANDONADO'].includes(project.estado);
  const organization = `/instituciones?institucion=${encodeURIComponent(project.institucion_id)}`;
  const classification = [project.tipo, project.area, project.modalidad].filter(Boolean);
  return <div className="record-layout">
    <section className="institution-panel project-profile">
      <header className="section-heading">
        <div className="project-identity">
          <span className="status-tag" data-tone={active ? 'active' : 'neutral'}>{projectStates[project.estado] ?? project.estado}</span>
          <h2>{project.titulo}</h2>
          <Link className="project-organization" to={organization}>{project.institucion}</Link>
        </div>
        {!closed && <button type="button" className="shell-secondary" onClick={edit}>Editar proyecto</button>}
      </header>
      {project.descripcion && <p className="project-description">{project.descripcion}</p>}
      <dl className="project-summary">
        <div><dt>Horas acreditadas como</dt><dd>{project.naturaleza === 'INTERNA' ? 'Internas' : 'Externas'}</dd></div>
        <div><dt>Cupo solicitado</dt><dd>{project.cupo ?? 'Sin definir'}</dd></div>
        <div><dt>Municipio de ejecución</dt><dd>{[project.departamento, project.distrito].filter(Boolean).join(' · ') || 'Sin identificar'}</dd></div>
        <div><dt>Inicio</dt><dd>{project.fecha_inicio ? projectDate.format(new Date(project.fecha_inicio)) : 'Sin fecha'}</dd></div>
      </dl>
      {classification.length > 0 && <ul className="project-tags" aria-label="Clasificación del proyecto">
        {classification.map((value, index) => <li key={index}>{value}</li>)}
      </ul>}
    </section>
    <Participations key={project.id} view="proyecto" id={project.id} eligible={active} />
    <section className="project-details" aria-label="Información del proyecto">
      <article className="institution-panel">
        <h3>Institución y contacto</h3>
        <Link className="project-organization" to={organization}>Ver ficha de la institución</Link>
        <Facts items={[
          ['Sede institucional', [project.sede_departamento, project.sede].filter(Boolean).join(' · ') || null], ['Responsable', project.responsable?.nombre],
          ['Correo', project.responsable?.correo], ['Teléfono', project.responsable?.telefono],
          ['Extensión', project.responsable?.extension],
        ]} />
      </article>
      <article className="institution-panel">
        <h3>Historial del proyecto</h3>
        {closed && <Facts items={[
          ['Fecha de cierre', project.fecha_cierre ? projectDate.format(new Date(project.fecha_cierre)) : null],
          ['Motivo', project.motivo_cierre], ['Responsable del cierre', project.cerrado_por],
        ]} />}
        {active && <div className="project-close-actions">
          <CloseAction project={project.id} action="finalizar" />
          <CloseAction project={project.id} action="cancelar" />
        </div>}
        {(project.correlativo_css || project.area_css || project.ubicacion_heredada) &&
          <details className="disclosure project-history"><summary>Referencias históricas</summary>
            <Facts items={[
              ['Correlativo CSS', project.correlativo_css], ['Área histórica CSS', project.area_css],
              ['Ubicación histórica', project.ubicacion_heredada],
            ]} />
          </details>}
        {!active && !closed && !project.correlativo_css && !project.area_css && !project.ubicacion_heredada &&
          <p className="project-description">Todavía no hay referencias históricas.</p>}
      </article>
    </section>
  </div>;
}

export default function Projects() {
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  const id = params.get('proyecto') ?? '';
  const view = params.get('vista');
  const creating = view === 'alta';
  const listing = !creating && !id;
  const filtered = ['q', 'estado', 'institucion_id', 'area_id'].some(field => params.has(field));
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [id, view]);
  const rawPage = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const filters = new URLSearchParams({ page: String(page), page_size: String(size) });
  for (const field of ['q', 'estado', 'institucion_id', 'area_id']) {
    for (const value of params.getAll(field)) if (value) filters.append(field, value);
  }
  const list = useQuery({ queryKey: ['projects', 'list', filters.toString()], enabled: listing,
    queryFn: ({ signal }) => api.request<Page>(`${base}?${filters}`, { signal }) });
  const detail = useQuery({ queryKey: ['projects', 'detail', id], enabled: !!id && !creating,
    queryFn: ({ signal }) => api.request<Project>(`${base}/${encodeURIComponent(id)}`, { signal }) });
  const areas = useQuery({ queryKey: ['project-options', 'area-filter'], enabled: listing, queryFn: ({ signal }) => options('areas', signal, true) });
  const orgs = useQuery({ queryKey: ['project-institutions'], enabled: listing, queryFn: ({ signal }) => institutions(signal) });
  const pages = Math.max(1, Math.ceil((list.data?.pagina.total ?? 0) / size));
  function next(changes: Record<string, string | string[]>) {
    const updated = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      updated.delete(key);
      for (const item of Array.isArray(value) ? value : [value]) if (item) updated.append(key, item);
    }
    return updated;
  }
  function saved(project: Project) {
    client.setQueryData(['projects', 'detail', project.id], project);
    void client.invalidateQueries({ queryKey: ['projects', 'list'] });
    setParams(next({ proyecto: project.id, vista: '' }), { replace: true });
  }
  const projectFilters = [
    { key: 'q', label: params.get('q') },
    { key: 'estado', label: projectStates[params.get('estado') ?? ''] },
    { key: 'institucion_id', label: params.has('institucion_id')
      ? orgs.data?.find(org => org.id === params.get('institucion_id'))?.nombre ?? 'Institución seleccionada' : null },
  ].filter(filter => filter.label).map(filter => ({
    key: filter.key, label: filter.label!, clear: () => setParams(next({ [filter.key]: '', page: '' })),
  }));
  for (const id of params.getAll('area_id').filter(Boolean)) {
    projectFilters.push({
      key: id, label: areas.data?.find(area => area.id === id)?.nombre ?? 'Área seleccionada',
      clear: () => setParams(next({ area_id: params.getAll('area_id').filter(area => area !== id), page: '' })),
    });
  }
  return <section className="accounts-page">
    <header className="page-heading">
      <div><h1 ref={heading} tabIndex={-1}>Proyectos</h1>{listing && <p className="shell-lead">Consulta proyectos, su estado y las asignaciones de estudiantes.</p>}</div>
      {listing && <button type="button" className="access-primary" onClick={() => setParams(next({ vista: 'alta' }))}>Nuevo proyecto</button>}
    </header>
    {!listing && <Link className="institution-back shell-text-link" to={{ search: next({ proyecto: '', vista: '' }).toString() }}>Volver a proyectos</Link>}
    {creating && <ProjectForm key="new" saved={saved} cancel={() => setParams(next({ vista: '' }))} />}
    {!creating && id && <>
      {detail.isPending && <p role="status">Cargando proyecto…</p>}
      {detail.isError ? <QueryNotice state="error" action="Reintentar detalle" onAction={() => void detail.refetch()}>{message(detail.error)}</QueryNotice> : detail.data && (view === 'editar' && !['FINALIZADO', 'CANCELADO', 'ABANDONADO'].includes(detail.data.estado)
        ? <ProjectForm key={id} project={detail.data} saved={saved} cancel={() => setParams(next({ vista: '' }))} />
        : <Detail project={detail.data} edit={() => setParams(next({ vista: 'editar' }))} />)}
    </>}
    {listing && <div className="desktop-directory">
      <form aria-label="Filtrar proyectos" key={filters.toString()} className="accounts-toolbar academic-toolbar list-filters project-filters" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setParams(next({ q: String(form.get('q') ?? '').trim(), estado: String(form.get('estado') ?? ''),
          institucion_id: String(form.get('institucion_id') ?? ''), area_id: form.getAll('area_id').map(String), page: '' }));
      }}>
        <h2 className="desktop-filter-heading">Filtros</h2>
        <label>Nombre, institución o CSS <input name="q" type="search" maxLength={200} defaultValue={params.get('q') ?? ''} /></label>
        <label>Estado <select name="estado" defaultValue={params.get('estado') ?? ''}><option value="">Todos</option>
          {['BORRADOR', 'ACTIVO', 'PAUSADO', 'FINALIZADO', 'CANCELADO', 'ABANDONADO'].map(state => <option key={state} value={state}>{projectStates[state]}</option>)}</select></label>
        <label>Institución <select name="institucion_id" defaultValue={params.get('institucion_id') ?? ''}><option value="">Todas</option>
          {params.get('institucion_id') && !orgs.data?.some(org => org.id === params.get('institucion_id')) && <option value={params.get('institucion_id')!}>Institución seleccionada</option>}
          {orgs.data?.map(org => <option key={org.id} value={org.id}>{org.nombre}</option>)}</select></label>
        <details className="disclosure project-areas" open={params.has('area_id')}>
          <summary>Áreas {params.has('area_id') && <span>{params.getAll('area_id').length} seleccionadas</span>}</summary>
          <OptionChecklist name="area_id" title="Filtrar por áreas" options={areas.data ?? []} selected={params.getAll('area_id')} />
          {areas.isError && <p role="alert">No se pudieron cargar las áreas.</p>}
        </details>
        <div className="directory-filter-actions">
          <button type="submit" className="access-primary">Aplicar filtros</button>
          {filtered && <button type="button" className="shell-secondary" onClick={() => setParams({})}>Limpiar filtros</button>}
        </div>
      </form>
      <div className="directory-results">
      <AppliedFilters filters={projectFilters} />
      {list.isPending && <QueryNotice state="loading">Cargando proyectos…</QueryNotice>}
      {list.isError ? <QueryNotice state="error" action="Reintentar listado" onAction={() => void list.refetch()}>{message(list.error)}</QueryNotice> : list.data && <>
        {list.data.proyectos.length ? <div className="accounts-table-wrap"><table className="accounts-table academic-table stacked-table" role="table" aria-label="Proyectos">
          <thead><tr><th scope="col">Proyecto</th><th scope="col">Institución</th><th scope="col">Estado</th></tr></thead>
          <tbody>{list.data.proyectos.map(project => <tr key={project.id}>
            <th scope="row">
              <Link to={{ search: next({ proyecto: project.id }).toString() }}>{project.titulo}</Link>
              <small>{[project.area, project.naturaleza === 'INTERNA' ? 'Horas internas' : 'Horas externas'].filter(Boolean).join(' · ')}</small>
            </th>
            <td data-label="Institución"><Link to={`/instituciones?institucion=${encodeURIComponent(project.institucion_id)}`}>{project.institucion}</Link></td><td data-label="Estado"><span className="status-tag" data-tone={project.estado === 'ACTIVO' ? 'active' : 'neutral'}>{projectStates[project.estado] ?? project.estado}</span></td>
          </tr>)}</tbody>
        </table></div> : <QueryNotice state="empty">No encontramos proyectos con estos filtros.</QueryNotice>}
        <Pagination page={page} pages={pages} total={list.data.pagina.total} label="Páginas de proyectos" change={value => setParams(next({ page: String(value) }))} />
      </>}
      </div>
    </div>}
  </section>;
}
