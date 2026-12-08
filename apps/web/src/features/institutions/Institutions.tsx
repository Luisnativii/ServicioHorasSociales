import Pagination from '../../components/Pagination';
import QueryNotice from '../../components/QueryNotice';
import { api } from '../../lib/api';
import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { deactivateInstitution, getInstitution, institutionKey, listInstitutions, type Institution } from './api';
import InstitutionForm, { institutionError } from './InstitutionForm';

const pageSize = 25;
const maxPage = Math.floor(0x7fffffff / pageSize) + 1;

function QueryFailure({ error, retry }: { error: Error; retry: () => void }) {
  return <QueryNotice state="error" action="Volver a consultar" onAction={retry}>{institutionError(error)}</QueryNotice>;
}

function InstitutionDetail({ institution, edit }: { institution: Institution; edit: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const projectFilters = new URLSearchParams({ institucion_id: institution.id, page_size: '5' });
  const projects = useQuery({
    queryKey: ['projects', 'list', projectFilters.toString()],
    queryFn: ({ signal }) => api.request<{
      proyectos: { id: string; titulo: string }[];
      pagina: { total: number };
    }>(`/api/v1/proyectos?${projectFilters}`, { signal }),
  });
  const deactivate = useMutation({
    mutationFn: () => deactivateInstitution(institution.id),
    onSuccess: result => {
      dialog.current?.close();
      void client.invalidateQueries({ queryKey: institutionKey });
      client.setQueryData([...institutionKey, 'detail', result.id], result);
    },
  });

  return <section className="institution-panel" aria-labelledby="institution-detail-title">
    <header className="institution-heading">
      <h2 id="institution-detail-title" tabIndex={-1}>{institution.nombre}</h2>
      <span role="status">{institution.activo ? 'Activa' : 'Inactiva'}</span>
    </header>
    <dl className="institution-facts">
      <div><dt>Código CSS</dt><dd>{institution.codigo_css ?? 'Sin código'}</dd></div>
      <div><dt>Municipio de la sede</dt><dd>{[institution.sede?.departamento, institution.sede?.nombre].filter(Boolean).join(' · ') || 'Sin identificar'}</dd></div>
      {institution.ubicacion_heredada && <div><dt>Ubicación histórica</dt><dd>{institution.ubicacion_heredada}</dd></div>}
    </dl>
    <h3>Contacto principal</h3>
    {institution.contacto ? <dl className="institution-facts">
      <div><dt>Nombre</dt><dd>{institution.contacto.nombre ?? 'Sin registrar'}</dd></div>
      <div><dt>Correo</dt><dd>{institution.contacto.correo ?? 'Sin registrar'}</dd></div>
      <div><dt>Teléfono</dt><dd>{institution.contacto.telefono ?? 'Sin registrar'}</dd></div>
      <div><dt>Extensión</dt><dd>{institution.contacto.extension ?? 'Sin registrar'}</dd></div>
    </dl> : <p>Sin contacto registrado.</p>}
    <section className="institution-projects" aria-label="Proyectos de la institución">
      <header className="section-heading">
        <h3>Proyectos de la institución</h3>
        <Link className="project-organization" to={`/proyectos?institucion_id=${encodeURIComponent(institution.id)}`}>Ver todos los proyectos</Link>
      </header>
      {projects.isPending && <QueryNotice state="loading">Cargando proyectos…</QueryNotice>}
      {projects.isError && <QueryNotice state="error" action="Reintentar proyectos" onAction={() => void projects.refetch()}>No se pudieron consultar los proyectos.</QueryNotice>}
      {projects.data && (projects.data.proyectos.length ? <ul className="related-projects">
        {projects.data.proyectos.map(project => <li key={project.id}>
          <Link to={`/proyectos?proyecto=${encodeURIComponent(project.id)}&institucion_id=${encodeURIComponent(institution.id)}`}>
            {project.titulo}<span aria-hidden="true">→</span>
          </Link>
        </li>)}
      </ul> : <p>Esta institución todavía no tiene proyectos registrados.</p>)}
    </section>
    <div className="institution-actions">
      <button type="button" className="shell-secondary" onClick={edit}>Editar institución</button>
      {institution.activo && <button type="button" className="shell-secondary" data-tone="danger" onClick={() => {
        deactivate.reset();
        dialog.current?.showModal();
      }}>Desactivar institución</button>}
    </div>
    <dialog ref={dialog} className="shell-confirm" aria-labelledby="institution-confirm-title"
      onCancel={event => { if (deactivate.isPending) event.preventDefault(); }}
      onClose={() => document.getElementById('institution-detail-title')?.focus()}>
      <h2 id="institution-confirm-title">¿Desactivar esta institución?</h2>
      <p>{institution.nombre} seguirá disponible en el listado de inactivas con sus datos históricos.</p>
      {deactivate.error && <p className="access-error" role="alert">{institutionError(deactivate.error)}</p>}
      <div className="shell-dialog-actions">
        <button type="button" className="shell-secondary" autoFocus disabled={deactivate.isPending}
          onClick={() => dialog.current?.close()}>Cancelar</button>
        <button type="button" className="access-primary" data-tone="danger" aria-busy={deactivate.isPending} disabled={deactivate.isPending}
          onClick={() => deactivate.mutate()}>{deactivate.isPending ? 'Desactivando…' : 'Desactivar'}</button>
      </div>
    </dialog>
  </section>;
}

export default function Institutions() {
  const [params, setParams] = useSearchParams();
  const id = params.get('institucion') ?? '';
  const view = params.get('vista');
  const creating = view === 'alta';
  const editing = id !== '' && view === 'editar';
  const showList = !creating && !id;
  const pageValue = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(pageValue) && pageValue > 0 && pageValue <= maxPage ? pageValue : 1;
  const search = [...(params.get('q') ?? '')].slice(0, 200).join('');
  const includeInactive = params.get('incluir_inactivas') === 'true';

  function changeParams(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  }

  const filters = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (search) filters.set('q', search);
  if (includeInactive) filters.set('incluir_inactivas', 'true');

  const listing = useQuery({
    queryKey: [...institutionKey, 'list', filters.toString()],
    queryFn: ({ signal }) => listInstitutions(filters, signal),
    enabled: showList,
  });
  const detail = useQuery({
    queryKey: [...institutionKey, 'detail', id],
    queryFn: ({ signal }) => getInstitution(id, signal),
    enabled: Boolean(id) && !creating,
  });
  const pages = Math.max(1, Math.ceil((listing.data?.pagina.total ?? 0) / pageSize));
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const title = creating || editing ? 'institution-form-title' : 'institution-detail-title';
    (document.getElementById(title) ?? heading.current)?.focus();
  }, [id, creating, editing, Boolean(detail.data)]);

  function showDetail(result: Institution) {
    setParams(changeParams({ institucion: result.id, vista: null }), { replace: true });
  }

  return <section className="accounts-page">
    <header className="page-heading">
      <div><h1 ref={heading} tabIndex={-1}>Instituciones</h1>{showList && <p className="shell-lead">Consulta las sedes, los contactos y los proyectos de cada institución.</p>}</div>
      {showList && <button className="access-primary" type="button" onClick={() => setParams(changeParams({ vista: 'alta' }))}>Nueva institución</button>}
    </header>
    {!showList && <Link className="institution-back shell-text-link"
      to={{ search: changeParams({ institucion: null, vista: null }).toString() }}>Volver al listado</Link>}
    {creating && <InstitutionForm key="new" onSaved={showDetail}
      onCancel={() => setParams(changeParams({ institucion: null, vista: null }), { replace: true })} />}
    {!creating && id && <>
      {detail.isPending && <p className="accounts-feedback" role="status">Cargando institución…</p>}
      {detail.isError && <QueryFailure error={detail.error} retry={() => void detail.refetch()} />}
      {detail.data && (editing
        ? <InstitutionForm key={id} institution={detail.data} onSaved={showDetail}
          onCancel={() => setParams(changeParams({ vista: null }), { replace: true })} />
        : <InstitutionDetail key={id} institution={detail.data}
          edit={() => setParams(changeParams({ vista: 'editar' }))} />)}
    </>}
    {showList && <>
      <form className="accounts-toolbar academic-toolbar list-filters" onSubmit={event => {
        event.preventDefault();
        const query = String(new FormData(event.currentTarget).get('q') ?? '').trim();
        setParams(changeParams({ q: query, page: null }));
      }}>
        <label>Buscar por nombre o código CSS
          <input type="search" name="q" key={search} defaultValue={search} maxLength={200} />
        </label>
        <button className="access-primary" type="submit">Buscar</button>
        {search && <button className="shell-secondary" type="button"
          onClick={() => setParams(changeParams({ q: null, page: null }))}>Limpiar búsqueda</button>}
        <label className="academic-checkbox">
          <input type="checkbox" checked={includeInactive} onChange={event =>
            setParams(changeParams({ incluir_inactivas: event.target.checked ? 'true' : null, page: null }))} />
          Incluir inactivas
        </label>
      </form>
      {listing.isPending && <QueryNotice state="loading">Cargando instituciones…</QueryNotice>}
      {listing.isError && <QueryFailure error={listing.error} retry={() => void listing.refetch()} />}
      {listing.data && <>
        {listing.data.instituciones.length === 0 ? <QueryNotice state="empty">No encontramos instituciones con estos filtros.</QueryNotice>
          : <div className="accounts-table-wrap">
            <table className="accounts-table academic-table stacked-table" role="table" aria-label="Instituciones">
              <thead><tr><th scope="col">Nombre</th><th scope="col">Sede</th><th scope="col">Estado</th></tr></thead>
              <tbody>{listing.data.instituciones.map(item => <tr key={item.id}>
                <th scope="row">
                  <Link to={{ search: changeParams({ institucion: item.id }).toString() }}>{item.nombre}</Link>
                  {item.codigo_css && <small>{item.codigo_css}</small>}
                </th>
                <td data-label="Sede">{item.sede?.nombre ?? 'Sin identificar'}</td>
                <td data-label="Estado"><span className="status-tag" data-tone={item.activo ? 'active' : 'neutral'}>{item.activo ? 'Activa' : 'Inactiva'}</span></td>
              </tr>)}</tbody>
            </table>
          </div>}
        <Pagination page={page} pages={pages} total={listing.data.pagina.total} label="Páginas de instituciones" change={value => setParams(changeParams({ page: String(value) }))} />
      </>}
    </>}
  </section>;
}
