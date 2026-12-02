import QueryNotice from '../../components/QueryNotice';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

type Ledger = {
  movimientos: {
    id: string; proyecto_id: string; proyecto: string; horas: number; naturaleza: 'INTERNA' | 'EXTERNA';
    fecha_horas: string; registrado_en: string; origen: 'IMPORTACION' | 'MANUAL'; concepto: string | null;
    administrador_id: string | null; usuario_core_id: string | null;
  }[];
  avance: { internas: number; externas: number; internas_pendientes: number; externas_pendientes: number; meta_por_categoria: number };
  pagina: { total: number };
};
const size = 10;
const registrationDate = new Intl.DateTimeFormat('es-SV', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/El_Salvador',
});

function HoursProgress({ label, total, goal, remaining }: { label: string; total: number; goal: number; remaining: number }) {
  return <div className="hours-progress">
    <dt>{label}</dt>
    <dd>
      <div className="hours-values">
        <strong>{total}</strong><span> de {goal} · {remaining} pendientes</span>
      </div>
      <progress aria-label={label} value={Math.min(total, goal)} max={goal} />
    </dd>
  </div>;
}

export default function Hours({ student }: { student: string }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['hours', student, page],
    queryFn: ({ signal }) => api.request<Ledger>(
      `/api/v1/estudiantes/${encodeURIComponent(student)}/horas?page=${page}&page_size=${size}`, { signal }),
  });
  const data = query.data;
  const pages = Math.max(1, Math.ceil((data?.pagina.total ?? 0) / size));

  return <section className="institution-panel hours-panel" aria-label="Libro de horas">
    <header className="section-heading">
      <h3>Avance de horas</h3>
      <a className="shell-text-link" href="#participaciones">Ver participaciones</a>
    </header>
    {query.isPending && <QueryNotice state="loading">Consultando el libro de horas…</QueryNotice>}
    {query.isError && <QueryNotice state="error" action="Reintentar" onAction={() => void query.refetch()}>No se pudo consultar el libro de horas.</QueryNotice>}
    {data && !query.isError && <>
      <dl className="hours-summary">
        <HoursProgress label="Internas" total={data.avance.internas} goal={data.avance.meta_por_categoria} remaining={data.avance.internas_pendientes} />
        <HoursProgress label="Externas" total={data.avance.externas} goal={data.avance.meta_por_categoria} remaining={data.avance.externas_pendientes} />
      </dl>
      <details className="disclosure hours-log">
        <summary>Ver detalle de horas <span>{data.pagina.total}</span></summary>
        {data.movimientos.length ? <div className="accounts-table-wrap"><table className="accounts-table stacked-table" role="table" aria-label="Movimientos de horas">
          <thead><tr><th scope="col">Proyecto y concepto</th><th scope="col">Horas</th><th scope="col">Actividad</th>
            <th scope="col">Registro</th><th scope="col">Origen</th></tr></thead>
          <tbody>{data.movimientos.map(row => <tr key={row.id}>
            <th scope="row"><Link to={`/proyectos?proyecto=${row.proyecto_id}`}>{row.proyecto}</Link>{row.concepto && <p>{row.concepto}</p>}</th>
            <td data-label="Horas">{row.horas} {row.naturaleza === 'INTERNA' ? 'internas' : 'externas'}</td>
            <td data-label="Actividad">{row.fecha_horas}</td><td data-label="Registro">{registrationDate.format(new Date(row.registrado_en))}</td>
            <td data-label="Origen">{row.origen === 'IMPORTACION' ? 'Importación' : 'Manual'}
              {(row.administrador_id || row.usuario_core_id) && <details className="movement-audit">
                <summary>Ver autoría</summary>
                {row.administrador_id && <small>ADMIN del portal: {row.administrador_id}</small>}
                {row.usuario_core_id && <small>Usuario del core: {row.usuario_core_id}</small>}
              </details>}
            </td>
          </tr>)}</tbody>
        </table></div> : <QueryNotice state="empty">Todavía no hay movimientos de horas en esta página.</QueryNotice>}
        {pages > 1 && <nav className="accounts-pagination" aria-label="Páginas del libro de horas">
          <p>{data.pagina.total} movimientos · Página {page} de {pages}</p>
          <div>
            <button type="button" className="shell-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
            <button type="button" className="shell-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</button>
          </div>
        </nav>}
      </details>
    </>}
  </section>;
}
