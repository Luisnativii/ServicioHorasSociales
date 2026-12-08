type Filter = { key: string; label: string; clear: () => void };

export default function AppliedFilters({ filters }: { filters: Filter[] }) {
  if (filters.length === 0) return null;
  return <ul className="applied-filters" aria-label="Filtros aplicados">
    {filters.map(filter => <li key={filter.key}>
      <button type="button" onClick={filter.clear} aria-label={`Quitar filtro: ${filter.label}`}>
        {filter.label}<span aria-hidden="true">×</span>
      </button>
    </li>)}
  </ul>;
}
