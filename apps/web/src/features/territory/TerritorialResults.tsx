import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import Pagination from '../../components/Pagination';
import QueryNotice from '../../components/QueryNotice';
import { api } from '../../lib/api';
import { listInstitutions } from '../institutions/api';
import type { TerritoryPlace } from './api';

const pageSize = 8;
type Project = {
  id: string; titulo: string; institucion: string; institucion_id: string;
  departamento: string | null; distrito: string | null;
};
type Entry = { id: string; name: string; location: string; url: string; institution?: { name: string; url: string } };

function ResultsList({ title, description, entries, total, page, change, pending, error, retry }: {
  title: string; description: string; entries: Entry[]; total: number; page: number; change: (page: number) => void;
  pending: boolean; error: boolean; retry: () => void;
}) {
  return <section className="institution-panel territorial-records-card" aria-label={title}>
    <h3>{title}</h3>
    <p className="territorial-count">{description}</p>
    {pending ? <QueryNotice state="loading">Cargando {title.toLowerCase()}…</QueryNotice>
      : error ? <QueryNotice state="error" action="Reintentar" onAction={retry}>No se pudieron consultar {title.toLowerCase()}.</QueryNotice>
        : <>
          {entries.length ? <ul>{entries.map(entry => <li key={entry.id}>
            <Link to={entry.url}>{entry.name}</Link>
            <small>{entry.location}</small>
            {entry.institution && <small>Institución <Link to={entry.institution.url}>{entry.institution.name}</Link></small>}
          </li>)}</ul>
            : <p className="territorial-count">No hay {title.toLowerCase()} para esta selección.</p>}
          <Pagination label={`Páginas de ${title.toLowerCase()}`} total={total} page={page}
            pages={Math.max(1, Math.ceil(total / pageSize))} change={change} />
        </>}
  </section>;
}

export default function TerritorialResults({ department, municipality }: { department: TerritoryPlace; municipality?: TerritoryPlace }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [projectPage, setProjectPage] = useState(1);
  const [institutionPage, setInstitutionPage] = useState(1);
  const scope = municipality ? `${department.nombre} · ${municipality.nombre}` : department.nombre;

  function filters(page: number) {
    const params = new URLSearchParams({ departamento_id: department.id, page: String(page), page_size: String(pageSize) });
    if (municipality) params.set('municipio_historico_id', municipality.id);
    if (search) params.set('q', search);
    return params;
  }

  const projects = useQuery({
    queryKey: ['territorial-projects', department.id, municipality?.id, search, projectPage],
    queryFn: ({ signal }) => api.request<{ proyectos: Project[]; pagina: { total: number } }>(
      `/api/v1/proyectos?${filters(projectPage)}`, { signal }),
  });
  const institutions = useQuery({
    queryKey: ['territorial-institutions', department.id, municipality?.id, search, institutionPage],
    queryFn: ({ signal }) => {
      const params = filters(institutionPage);
      params.set('incluir_inactivas', 'true');
      return listInstitutions(params, signal);
    },
  });

  function apply(term: string) {
    setSearch(term.trim());
    setProjectPage(1);
    setInstitutionPage(1);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    apply(draft);
  }

  return <section id="resultados-territoriales" className="territorial-results" aria-labelledby="territorial-results-heading">
    <header className="section-heading">
      <div>
        <h2 id="territorial-results-heading">Resultados en {scope}</h2>
        {!municipality && <p className="territorial-count">Incluye todos los municipios del departamento.</p>}
      </div>
      <form className="territorial-results-search" onSubmit={submit}>
        <label>Buscar proyectos o instituciones
          <input type="search" value={draft} onChange={event => setDraft(event.target.value)} maxLength={200} />
        </label>
        <button className="access-primary" type="submit">Buscar</button>
        {search && <button className="shell-secondary" type="button" onClick={() => { setDraft(''); apply(''); }}>Limpiar</button>}
      </form>
    </header>
    <div className="territorial-grid territorial-results-grid">
      <ResultsList title="Proyectos" description="Por lugar de ejecución." total={projects.data?.pagina.total ?? 0}
        page={projectPage} change={setProjectPage} pending={projects.isPending} error={projects.isError} retry={() => void projects.refetch()}
        entries={(projects.data?.proyectos ?? []).map(project => ({
          id: project.id, name: project.titulo, url: `/proyectos?proyecto=${project.id}`,
          location: [project.departamento, project.distrito].filter(Boolean).join(' · '),
          institution: { name: project.institucion, url: `/instituciones?institucion=${project.institucion_id}` },
        }))} />
      <ResultsList title="Instituciones" description="Por ubicación de la sede." total={institutions.data?.pagina.total ?? 0}
        page={institutionPage} change={setInstitutionPage} pending={institutions.isPending} error={institutions.isError}
        retry={() => void institutions.refetch()} entries={(institutions.data?.instituciones ?? []).map(item => ({
          id: item.id, name: item.nombre, url: `/instituciones?institucion=${item.id}`,
          location: [item.sede?.departamento, item.sede?.nombre].filter(Boolean).join(' · '),
        }))} />
    </div>
  </section>;
}
