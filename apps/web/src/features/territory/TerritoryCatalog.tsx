import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import TerritorialResults from './TerritorialResults';
import QueryNotice from '../../components/QueryNotice';
import { departmentPaths, departmentViewBox } from '../reports/departmentPaths';
import { useTerritoryOptions } from './useTerritoryOptions';

const byName = new Intl.Collator('es-SV');
function searchable(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-SV').trim();
}

export default function TerritoryCatalog() {
  const [params, setParams] = useSearchParams();
  const departmentId = params.get('departamento_id') ?? '';
  const municipalityId = params.get('municipio_historico_id') ?? '';
  const [search, setSearch] = useState('');
  const departments = useTerritoryOptions('departamentos');
  const selected = departments.data?.find(place => place.id === departmentId);
  const municipalities = useTerritoryOptions('municipios-historicos', departmentId, Boolean(selected));
  const municipality = municipalities.data?.find(place => place.id === municipalityId);
  const byCode = new Map(departments.data?.map(place => [place.codigo, place]));
  const term = searchable(search);
  const visible = (municipalities.data ?? []).filter(place => searchable(place.nombre).includes(term))
    .sort((a, b) => byName.compare(a.nombre, b.nombre));

  function select(id: string, town = '') {
    if (id !== departmentId) setSearch('');
    const next = new URLSearchParams();
    if (id) next.set('departamento_id', id);
    if (town) next.set('municipio_historico_id', town);
    setParams(next);
  }

  return <section className="accounts-page territorial-catalog">
    <header className="page-heading">
      <div>
        <h1>Catálogo territorial</h1>
        <p className="shell-lead">Encuentra los proyectos y las instituciones de cada departamento o municipio de El Salvador.</p>
      </div>
    </header>
    {departments.isPending && <QueryNotice state="loading">Cargando departamentos…</QueryNotice>}
    {departments.isError && <QueryNotice state="error" action="Reintentar" onAction={() => void departments.refetch()}>
      No se pudo cargar el catálogo territorial.
    </QueryNotice>}
    {departments.data && !departments.isError && <><div className="territorial-grid">
      <figure className="institution-panel territorial-map">
        <header className="territorial-map-heading">
          <div><h2>El Salvador</h2><p>Elige un departamento en el mapa.</p></div>
          <label>Departamento
            <select value={departmentId} onChange={event => select(event.target.value)}>
              <option value="">Seleccionar</option>
              {departments.data.map(place => <option key={place.id} value={place.id}>{place.nombre}</option>)}
            </select>
          </label>
        </header>
        <svg viewBox={departmentViewBox} role="group" aria-label="Mapa de departamentos de El Salvador">
          {departmentPaths.map(({ code, name, path }) => {
            const place = byCode.get(code);
            const label = place?.nombre ?? name;
            return <path key={code} d={path} fillRule="evenodd" role={place ? 'button' : 'img'}
              aria-label={label} aria-pressed={place ? departmentId === place.id : undefined}
              tabIndex={place ? 0 : undefined} onClick={place ? () => select(place.id) : undefined}
              onKeyDown={place ? event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  select(place.id);
                }
              } : undefined}>
              <title>{label}</title>
            </path>;
          })}
        </svg>
        <figcaption>
          Límites adaptados de <a href="https://www.geoboundaries.org/api/current/gbOpen/SLV/ADM1/">geoBoundaries</a>
          {' · © OpenStreetMap contributors · '}<a href="https://creativecommons.org/licenses/by-sa/2.0/">CC BY-SA 2.0</a>
        </figcaption>
      </figure>
      <section className="institution-panel territorial-municipalities" aria-labelledby="territorial-municipalities-heading">
        <h2 id="territorial-municipalities-heading">{selected?.nombre ?? 'Municipios'}</h2>
        {!selected && <p className="shell-lead">Selecciona un departamento para ver sus municipios.</p>}
        {selected && <>
          <div className="territorial-controls">
            <button type="button" className="shell-secondary territorial-all" aria-pressed={!municipalityId}
              onClick={() => select(departmentId)}>
              Todos los municipios
            </button>
            {(!municipalityId || municipality) && <a className="shell-text-link" href="#resultados-territoriales">Ver resultados</a>}
          </div>
          {municipalities.isPending && <QueryNotice state="loading">Cargando municipios…</QueryNotice>}
          {municipalities.isError && <QueryNotice state="error" action="Reintentar" onAction={() => void municipalities.refetch()}>
            No se pudieron cargar los municipios.
          </QueryNotice>}
          {municipalities.data && !municipalities.isError && <>
            <label>Buscar municipio<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
            <p className="territorial-count" role="status">{visible.length} de {municipalities.data.length} municipios</p>
            {visible.length ? <ul>{visible.map(place => <li key={place.id}>
              <button type="button" aria-pressed={municipalityId === place.id} onClick={() => select(departmentId, place.id)}>
                <span>{place.nombre}</span>
                {municipalityId === place.id && <span className="territorial-link-caption" aria-hidden="true">Seleccionado</span>}
              </button>
            </li>)}</ul> : <QueryNotice state="empty">No hay municipios que coincidan con la búsqueda.</QueryNotice>}
          </>}
        </>}
      </section>
    </div>
      {selected && (!municipalityId || municipality) && <TerritorialResults
        key={`${departmentId}:${municipalityId}`}
        department={selected} municipality={municipality} />}
      {selected && municipalityId && municipalities.data && !municipality && <QueryNotice state="empty"
        action="Ver todo el departamento" onAction={() => select(departmentId)}>
        El municipio guardado no está disponible en este departamento.
      </QueryNotice>}
    </>}
  </section>;
}
