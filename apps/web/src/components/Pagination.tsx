type Props = {
  page: number;
  pages: number;
  total: number;
  label: string;
  change: (page: number) => void;
  singular?: string;
  plural?: string;
};

export default function Pagination({ page, pages, total, label, change, singular = 'resultado', plural = 'resultados' }: Props) {
  if (total === 0 && page === 1) return null;
  return <nav className="accounts-pagination" aria-label={label}>
    <p role="status">{total.toLocaleString('es-SV')} {total === 1 ? singular : plural}
      {page <= pages ? ` · Página ${page} de ${pages}` : ' · Fuera de página'}</p>
    {page > pages ? <button type="button" className="shell-secondary" onClick={() => change(1)}>Primera página</button>
      : pages > 1 && <div>
        <button type="button" className="shell-secondary" disabled={page <= 1} onClick={() => change(page - 1)}>Anterior</button>
        <button type="button" className="shell-secondary" disabled={page >= pages} onClick={() => change(page + 1)}>Siguiente</button>
      </div>}
  </nav>;
}
