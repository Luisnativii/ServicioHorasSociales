import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useSession } from '../../app/session';
import { accountsApi, accountError, uncertainChange, type Account, type AccountsPage } from './api';

const accounts = accountsApi();

export default function Accounts() {
  const session = useSession();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const pageInput = Number(params.get('page') ?? '1');
  const page = Number.isSafeInteger(pageInput) && pageInput > 0 ? pageInput : 1;
  const sizeInput = Number(params.get('page_size') ?? '25');
  const size = [10, 25, 50].includes(sizeInput) ? sizeInput : 25;
  const order = params.get('order') === 'desc' ? 'desc' : 'asc';
  const query = useQuery({ queryKey: ['accounts', page, size, order], queryFn: ({ signal }) => accounts.list(page, size, order, signal) });
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const [selected, setSelected] = useState<Account | null>(null);
  const [action, setAction] = useState<'password' | 'status'>('status');
  const [savingPassword, setSavingPassword] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [reloading, setReloading] = useState(false);

  const mutation = useMutation({
    mutationFn: accounts.setActive,
    onSuccess: async result => {
      // Only update after the server confirms the change, never optimistically.
      client.setQueriesData<AccountsPage>({ queryKey: ['accounts'] }, data => data ? {
        ...data, cuentas: data.cuentas.map(row => row.id === result.id ? result : row),
      } : data);
      setNotice(`Cuenta ${result.correo} ${result.activo ? 'activada' : 'desactivada'}.`);
      await client.invalidateQueries({ queryKey: ['accounts'] });
      dialog.current?.close();
    },
    onError: failure => { setError(accountError(failure)); setUncertain(uncertainChange(failure)); },
    onSettled: () => { submitting.current = false; },
  });

  useEffect(() => { if (selected && !dialog.current?.open) dialog.current?.showModal(); }, [selected]);

  function choose(row: Account, button: HTMLButtonElement, next: 'password' | 'status' = 'status') {
    setAction(next);
    opener.current = button; setError(''); setUncertain(false); setNotice(''); mutation.reset(); setSelected(row);
  }
  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || submitting.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get('password') ?? '');
    if (password !== fields.get('confirmation')) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    if ([...password].length < 6 || !/[0-9]/.test(password) || new TextEncoder().encode(password).length > 128) {
      setError('La contraseña necesita al menos 6 caracteres y un número, con un máximo de 128 bytes.');
      return;
    }
    submitting.current = true;
    setSavingPassword(true);
    setError('');
    try {
      await accounts.resetPassword(selected, password);
      form.reset();
      setNotice(`Contraseña actualizada para ${selected.correo}.`);
      dialog.current?.close();
    } catch (failure) {
      setError(accountError(failure));
    } finally {
      submitting.current = false;
      setSavingPassword(false);
    }
  }
  function paginate(next: number, nextSize = size, nextOrder = order) {
    setNotice(''); setParams({ page: String(next), page_size: String(nextSize), order: nextOrder });
  }
  async function reconcile() {
    setReloading(true);
    try { await query.refetch({ throwOnError: true }); dialog.current?.close(); setNotice('Listado actualizado. Revisa el estado de la cuenta antes de decidir otro cambio.'); }
    catch (failure) { setError(accountError(failure)); }
    finally { setReloading(false); }
  }

  const total = query.data?.pagina.total;
  const pages = total === undefined ? 1 : Math.max(1, Math.ceil(total / size));
  const busy = mutation.isPending || reloading || savingPassword;

  return <section className="accounts-page">
    <p className="access-eyebrow">Administración</p>
    <h1 ref={heading} tabIndex={-1}>Cuentas administradoras</h1>
    <p className="shell-lead">Restablece contraseñas y controla el acceso de las cuentas administradoras.</p>
    <div className="accounts-toolbar">
      <label>Orden de creación<select value={order} onChange={e => paginate(1, size, e.target.value as 'asc' | 'desc')}>
        <option value="asc">Más antiguas primero</option><option value="desc">Más recientes primero</option>
      </select></label>
      <label>Cuentas por página<select value={size} onChange={e => paginate(1, Number(e.target.value))}>
        {[10, 25, 50].map(n => <option key={n} value={n}>{n}</option>)}
      </select></label>
      <button className="shell-secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Actualizar listado</button>
    </div>
    {notice && <p role="status" className="accounts-success">{notice}</p>}
    {query.isPending ? <p role="status" className="accounts-feedback">Cargando cuentas…</p>
      : query.isError ? <div role="alert" className="accounts-feedback"><p>{accountError(query.error)} Vuelve a actualizar el listado.</p></div>
      : query.data.cuentas.length === 0 ? <div className="shell-empty"><h2>No hay cuentas en esta página</h2><p>Actualiza el listado o vuelve a la primera página.</p>
        {page > 1 && <button className="shell-secondary" onClick={() => paginate(1)}>Primera página</button>}</div>
      : <div className="accounts-table-wrap" aria-busy={query.isFetching}>
        <table className="accounts-table stacked-table" role="table"><caption className="sr-only">Cuentas administradoras y estado de acceso</caption>
          <thead><tr><th scope="col">Correo electrónico</th><th scope="col">Rol</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
          <tbody>{query.data.cuentas.map(row => <tr key={row.id}>
            <th scope="row">{row.correo}{row.id === session.user?.id && <small>Tu cuenta</small>}</th>
            <td data-label="Rol">{row.rol === 'SOPORTE' ? 'Soporte' : 'Administración'}</td>
            <td data-label="Estado"><span className="status-tag" data-tone={row.activo ? 'active' : 'neutral'}>{row.activo ? 'Activa' : 'Inactiva'}</span></td>
            <td>{row.rol === 'SOPORTE' ? <span>Cuenta protegida</span> : <div className="account-row-actions">
              <button type="button" className="account-action" disabled={busy} onClick={e => choose(row, e.currentTarget, 'password')}
                aria-label={`Cambiar contraseña de ${row.correo}`}>Cambiar contraseña</button>
              <button type="button" className="account-action" data-tone={row.activo ? 'danger' : undefined} disabled={busy} aria-label={`${row.activo ? 'Desactivar' : 'Activar'} cuenta ${row.correo}`}
              onClick={e => choose(row, e.currentTarget)}>{row.activo ? 'Desactivar' : 'Activar'}</button></div>}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    {total !== undefined && !query.isError && <div className="accounts-pagination">
      <p>{total} {total === 1 ? 'cuenta' : 'cuentas'} · Página {page} de {pages}</p>
      <div><button className="shell-secondary" disabled={page <= 1 || query.isFetching} onClick={() => paginate(page - 1)}>Anterior</button>
        <button className="shell-secondary" disabled={page >= pages || query.isFetching} onClick={() => paginate(page + 1)}>Siguiente</button></div>
    </div>}
    <aside className="accounts-policy" aria-label="Política de acceso">
      <h2>Sobre las cuentas</h2><p>Las cuentas nuevas se crean mediante la herramienta de administración del sistema.</p>
      <p>La cuenta de Soporte tiene acceso a todo el portal y está protegida en este panel.</p>
    </aside>

    <dialog ref={dialog} className="shell-confirm" aria-labelledby="account-change-title" aria-describedby="account-change-description"
      onCancel={e => { if (busy) e.preventDefault(); }} onClose={() => {
        setSelected(null); if (opener.current?.isConnected) opener.current.focus(); else heading.current?.focus();
      }}>
      {selected && action === 'password' && <form onSubmit={submitPassword} aria-busy={busy}>
        <h2 id="account-change-title">Cambiar contraseña</h2>
        <p className="account-dialog-email">{selected.correo}</p>
        <p id="account-change-description">Las sesiones abiertas de esta cuenta se cerrarán al guardar.</p>
        <label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" autoFocus required readOnly={busy} /></label>
        <label>Confirmar contraseña<input name="confirmation" type="password" autoComplete="new-password" required readOnly={busy} /></label>
        {error && <p role="alert" className="access-error">{error}</p>}
        <div className="shell-dialog-actions">
          <button type="button" className="shell-secondary" disabled={busy} onClick={() => dialog.current?.close()}>Cancelar</button>
          <button className="access-primary" disabled={busy}>{savingPassword ? 'Guardando…' : 'Guardar contraseña'}</button>
        </div>
      </form>}
      {selected && action === 'status' && <>
        <h2 id="account-change-title">¿{selected.activo ? 'Desactivar' : 'Activar'} esta cuenta?</h2>
        <p className="account-dialog-email">{selected.correo}</p>
        <p id="account-change-description">{selected.activo
          ? 'Las sesiones abiertas se cerrarán y la cuenta perderá el acceso al portal.'
          : 'Esta cuenta podrá volver a iniciar sesión con su contraseña actual.'}</p>
        {error && <p role="alert" className="access-error">{error}{uncertain && ' No sabemos si el cambio se completó. Actualiza el listado antes de intentarlo de nuevo.'}</p>}
        <div className="shell-dialog-actions">
          <button className="shell-secondary" autoFocus disabled={busy} onClick={() => dialog.current?.close()}>Cancelar</button>
          {uncertain ? <button className="access-primary" disabled={busy} onClick={() => void reconcile()}>{reloading ? 'Actualizando…' : 'Actualizar listado'}</button>
            : <button className="access-primary" data-tone={selected.activo ? 'danger' : undefined} aria-busy={busy} disabled={busy} onClick={() => {
              if (submitting.current) return; submitting.current = true; setError(''); mutation.mutate(selected);
            }}>{mutation.isPending ? 'Guardando…' : selected.activo ? 'Desactivar cuenta' : 'Activar cuenta'}</button>}
        </div>
      </>}
    </dialog>
  </section>;
}
