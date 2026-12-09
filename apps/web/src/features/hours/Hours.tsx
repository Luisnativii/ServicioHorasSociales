import { hourCategoryLabel } from './categories';
import MonthlyChart, { type Month } from '../../components/MonthlyChart';
import { saveFile } from '../../lib/download';
import QueryNotice from '../../components/QueryNotice';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';

type Ledger = {
  movimientos: {
    id: string; proyecto_id: string; proyecto: string; horas: number; naturaleza: 'INTERNA' | 'EXTERNA';
    categoria_horas: string | null; fecha_horas: string; registrado_en: string; origen: 'IMPORTACION' | 'MANUAL'; concepto: string | null;
    administrador_id: string | null; usuario_core_id: string | null; revocable: boolean;
  }[];
  avance: { internas: number; externas: number; internas_pendientes: number; externas_pendientes: number; meta_por_categoria: number };
  pagina: { total: number };
  meses: Month[];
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

export default function Hours({ student, carnet }: { student: string; carnet: string }) {
  const [page, setPage] = useState(1);
  const [revoking, setRevoking] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const ledgerURL = `/api/v1/estudiantes/${encodeURIComponent(student)}/horas`;
  const download = useMutation({
    mutationFn: () => api.request<Blob>(`${ledgerURL}.xlsx`, { responseType: 'blob' }),
    onSuccess: blob => saveFile(blob, `resumen-horas-${carnet}.xlsx`),
  });
  const query = useQuery({
    queryKey: ['hours', student, page],
    queryFn: ({ signal }) => api.request<Ledger>(
      `${ledgerURL}?page=${page}&page_size=${size}`, { signal }),
  });
  const revoke = useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) =>
      api.request<void>(`${ledgerURL}/${encodeURIComponent(id)}/revocacion`, { method: 'POST', body: { motivo } }),
    onSuccess: async () => {
      setRevoking(null);
      setPage(1);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['hours', student] }),
        queryClient.invalidateQueries({ queryKey: ['activity-report'] }),
      ]);
    },
  });
  const data = query.data;
  const pages = Math.max(1, Math.ceil((data?.pagina.total ?? 0) / size));

  return <section className="institution-panel hours-panel" aria-label="Libro de horas">
    <header className="section-heading">
      <h3>Avance de horas</h3>
      <div className="hours-header-actions">
        <a className="shell-text-link" href="#participaciones">Ver participaciones</a>
        <button type="button" className="shell-secondary" disabled={!data || download.isPending}
          aria-busy={download.isPending} onClick={() => download.mutate()}>
          {download.isPending ? 'Preparando Excel…' : 'Descargar Excel del estudiante'}
        </button>
      </div>
    </header>
    {download.isError && <p className="access-error" role="alert">
      {download.error instanceof ApiError && download.error.status === 413
        ? 'El expediente supera el límite de 5,000 movimientos para una descarga.'
        : 'No se pudo descargar el resumen de horas. Intenta de nuevo.'}
    </p>}
    {download.isSuccess && <p className="notice-success" role="status">Se inició la descarga del Excel.</p>}
    {query.isPending && <QueryNotice state="loading">Consultando el libro de horas…</QueryNotice>}
    {query.isError && <QueryNotice state="error" action="Reintentar" onAction={() => void query.refetch()}>No se pudo consultar el libro de horas.</QueryNotice>}
    {data && !query.isError && <>
      <dl className="hours-summary">
        <HoursProgress label="Internas" total={data.avance.internas} goal={data.avance.meta_por_categoria} remaining={data.avance.internas_pendientes} />
        <HoursProgress label="Externas" total={data.avance.externas} goal={data.avance.meta_por_categoria} remaining={data.avance.externas_pendientes} />
      </dl>
      <section className="hours-monthly" aria-labelledby="student-monthly-title">
        <header><h4 id="student-monthly-title">Horas por mes</h4><p>Horas internas y externas en todo el historial del estudiante.</p></header>
        <MonthlyChart months={data.meses} emptyMessage="Todavía no hay horas acreditadas para mostrar en la gráfica." />
      </section>
      <details className="disclosure hours-log">
        <summary>Ver detalle de horas <span>{data.pagina.total}</span></summary>
        {revoke.isSuccess && <p role="status">Acreditación revocada.</p>}
        {data.movimientos.length > 0 && <p className="hours-origin-note">
          Origen indica cómo ingresó el movimiento. <strong>Manual</strong> significa captura directa y <strong>Importación</strong> significa que proviene de registros anteriores.
        </p>}
        {data.movimientos.length ? <div className="accounts-table-wrap"><table className="accounts-table stacked-table" role="table" aria-label="Movimientos de horas">
          <thead><tr><th scope="col">Proyecto y concepto</th><th scope="col">Horas</th><th scope="col">Categoría</th><th scope="col">Actividad</th>
            <th scope="col">Registro</th><th scope="col">Origen</th></tr></thead>
          <tbody>{data.movimientos.map(row => <tr key={row.id}>
            <th scope="row"><Link to={`/proyectos?proyecto=${row.proyecto_id}`}>{row.proyecto}</Link>{row.concepto && <p>{row.concepto}</p>}</th>
            <td data-label="Horas">{row.horas} {row.naturaleza === 'INTERNA' ? 'internas' : 'externas'}</td>
            <td data-label="Categoría">{hourCategoryLabel(row.categoria_horas)}</td>
            <td data-label="Actividad">{row.fecha_horas}</td><td data-label="Registro">{registrationDate.format(new Date(row.registrado_en))}</td>
            <td data-label="Origen">{row.origen === 'IMPORTACION' ? 'Importación' : 'Manual'}
              {(row.administrador_id || row.usuario_core_id) && <details className="movement-audit">
                <summary>Ver autoría</summary>
                {row.administrador_id && <small>ADMIN del portal: {row.administrador_id}</small>}
                {row.usuario_core_id && <small>Usuario del core: {row.usuario_core_id}</small>}
              </details>}
              {row.revocable && <button type="button" className="shell-secondary" disabled={revoke.isPending}
                onClick={() => { revoke.reset(); setRevoking(row.id); }}>Revocar</button>}
              {revoking === row.id && <form onSubmit={event => {
                event.preventDefault();
                const motivo = String(new FormData(event.currentTarget).get('motivo') ?? '').trim();
                if (motivo && !revoke.isPending) revoke.mutate({ id: row.id, motivo });
              }}>
                <label>Motivo <textarea name="motivo" maxLength={500} required autoFocus /></label>
                <button type="submit" disabled={revoke.isPending}>Confirmar revocación</button>
                <button type="button" disabled={revoke.isPending} onClick={() => setRevoking(null)}>Cancelar</button>
                {revoke.isError && <p role="alert">No se pudo revocar. Verifica que el proyecto y la participación sigan abiertos.</p>}
              </form>}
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
