import AppliedFilters from '../../components/AppliedFilters';
import Pagination from '../../components/Pagination';
import QueryNotice from '../../components/QueryNotice';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Hours from '../hours/Hours';
import Participations from '../participations/Participations';
import { Link, useSearchParams } from 'react-router-dom';
import { academicOptions, getStudent, listStudents, saveStudent, studentError, studentKey,
  type Student, type StudentDetail, type StudentInput } from './api';

type Options = Awaited<ReturnType<typeof academicOptions>>;
const emptyOptions: Options = { faculties: [], careers: [] };
const time = new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/El_Salvador' });
const pageSize = 25;

function StudentForm({ student, options, onSaved, onCancel }: {
  student?: StudentDetail; options: Options; onSaved: (student: Student) => void; onCancel: () => void;
}) {
  const carnetHelp = useId();
  const [career, setCareer] = useState(student?.carrera.id ?? '');
  const current = options.careers.find(item => item.id === career);
  const faculty = options.faculties.find(item => item.id === current?.facultad_id);
  const changed = Boolean(student && career !== student.carrera.id);
  const save = useMutation({ mutationFn: (input: StudentInput) => saveStudent(input, student?.id), onSuccess: onSaved });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    const form = new FormData(event.currentTarget);
    const value = (field: string) => String(form.get(field) ?? '').trim();
    save.mutate({
      carnet: value('carnet'), nombres: value('nombres') || null, apellidos: value('apellidos') || null,
      correo_institucional: value('correo'), carrera_id: career, motivo_cambio_carrera: value('motivo'),
    });
  }

  return <section className="institution-panel form-panel">
    <h2>{student ? 'Editar expediente' : 'Nuevo expediente'}</h2>
    {student && !student.nombres && <p>Nombre histórico: {student.nombre_completo}. Puedes conservarlo dejando nombre y apellido vacíos.</p>}
    <form className="institution-form" onSubmit={submit}>
      <div className="form-field">
        <label>Carnet <input name="carnet" inputMode="numeric" pattern="[0-9]{8}" maxLength={8}
          defaultValue={student?.carnet} aria-describedby={carnetHelp} required /></label>
        <small id={carnetHelp}>8 dígitos, incluidos los ceros iniciales.</small>
      </div>
      <label>Nombres <input name="nombres" maxLength={120} defaultValue={student?.nombres ?? ''} required={!student || !!student.nombres} /></label>
      <label>Apellidos <input name="apellidos" maxLength={120} defaultValue={student?.apellidos ?? ''} required={!student || !!student.apellidos} /></label>
      <label>Correo institucional <input name="correo" type="email" defaultValue={student?.correo_institucional} required /></label>
      <label>Carrera <select value={career} onChange={event => setCareer(event.target.value)} required
        disabled={Boolean(student && !student.historial_disponible)}>
        <option value="">Selecciona una carrera</option>
        {student && !options.careers.some(item => item.id === student.carrera.id) && <option value={student.carrera.id}>{student.carrera.nombre}</option>}
        {options.careers.filter(item => item.id === student?.carrera.id || (item.activo && item.facultad_activa))
          .map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </select></label>
      <p>Facultad: {faculty?.nombre ?? (career === student?.carrera.id ? student?.facultad.nombre : 'Selecciona una carrera')}</p>
      {student && !student.historial_disponible && <p>El cambio de carrera estará disponible cuando el core habilite el historial académico.</p>}
      {changed && <label>Motivo del cambio <input name="motivo" maxLength={500} required /></label>}
      {save.error && <p role="alert" className="access-error">{studentError(save.error)}</p>}
      <div className="institution-actions">
        <button type="button" className="shell-secondary" onClick={onCancel} disabled={save.isPending}>Cancelar</button>
        <button type="submit" className="access-primary" aria-busy={save.isPending} disabled={save.isPending || !career}>{save.isPending ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  </section>;
}

function Detail({ student, edit }: { student: StudentDetail; edit: () => void }) {
  return <div className="record-layout">
    <section className="institution-panel record-profile" aria-label="Datos del expediente">
      <div className="institution-heading">
        <div>
          <span className="status-tag" data-tone={student.activo ? 'active' : 'neutral'}>{student.activo ? 'Activo' : 'Inactivo'}</span>
          <h2>{student.nombre_completo}</h2>
        </div>
        <button type="button" className="shell-secondary" onClick={edit}>Editar expediente</button>
      </div>
      <dl className="institution-facts">
        <div><dt>Carnet</dt><dd>{student.carnet}</dd></div>
        <div><dt>Carrera</dt><dd>{student.carrera.nombre}</dd></div>
        <div><dt>Facultad</dt><dd>{student.facultad.nombre}</dd></div>
        <div className="record-email"><dt>Correo institucional</dt><dd>{student.correo_institucional}</dd></div>
      </dl>
    </section>
    <Hours key={student.id} student={student.id} carnet={student.carnet} />
    <Participations key={student.id} view="estudiante" id={student.id} eligible={student.activo} />
    <details className="institution-panel disclosure">
      <summary>Historial académico</summary>
      {!student.historial_disponible ? <p>El core todavía no ofrece el historial académico.</p>
        : student.vigencias.length === 0 ? <p>No hay cambios de carrera registrados en el historial disponible.</p>
          : <ul className="record-history">{student.vigencias.map(period => <li key={period.desde ?? 'historica'}>
            {period.carrera.nombre} · {period.facultad.nombre} · {period.desde ? time.format(new Date(period.desde)) : 'Inicio desconocido'}
            {' — '}{period.hasta ? time.format(new Date(period.hasta)) : 'Vigente'}
            {period.motivo && <p>{period.motivo}</p>}
          </li>)}</ul>}
    </details>
  </div>;
}

export default function Students() {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [notice, setNotice] = useState<{ id: string; message: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const id = params.get('estudiante') ?? '';
  const view = params.get('vista');
  const creating = view === 'alta';
  const editing = id !== '' && view === 'editar';
  const showList = !id && !creating;
  const pageValue = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(pageValue) && pageValue >= 1 && pageValue < 1e12 ? pageValue : 1;
  const search = (params.get('q') ?? '').slice(0, 100);
  const faculty = params.get('facultad_id') ?? '';
  const career = params.get('carrera_id') ?? '';
  const filters = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (search) filters.set('q', search);
  if (faculty) filters.set('facultad_id', faculty);
  if (career) filters.set('carrera_id', career);

  const choices = useQuery({ queryKey: [...studentKey, 'catalogs'],
    queryFn: ({ signal }) => academicOptions(signal) });
  const options = choices.data ?? emptyOptions;
  const list = useQuery({ queryKey: [...studentKey, 'list', filters.toString()],
    queryFn: ({ signal }) => listStudents(filters, signal), enabled: showList });
  const detail = useQuery({ queryKey: [...studentKey, 'detail', id],
    queryFn: ({ signal }) => getStudent(id, signal), enabled: !!id && !creating });
  const pages = Math.max(1, Math.ceil((list.data?.pagina.total ?? 0) / pageSize));

  useEffect(() => { heading.current?.focus(); }, [id, view]);

  function next(changes: Record<string, string>) {
    const updated = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) updated.set(key, value);
      else updated.delete(key);
    }
    return updated;
  }

  function saved(student: Student) {
    setNotice({ id: student.id, message: id ? 'Cambios guardados.' : 'Expediente creado.' });
    void client.invalidateQueries({ queryKey: studentKey });
    setParams(next({ estudiante: student.id, vista: '' }), { replace: true });
  }

  const studentFilters: { key: string; label: string; changes: Record<string, string> }[] = [
    { key: 'q', label: search, changes: { q: '', page: '' } },
    { key: 'facultad', label: faculty && (options.faculties.find(item => item.id === faculty)?.nombre ?? 'Facultad seleccionada'),
    changes: { facultad_id: '', carrera_id: '', page: '' } },
    { key: 'carrera', label: career && (options.careers.find(item => item.id === career)?.nombre ?? 'Carrera seleccionada'),
    changes: { carrera_id: '', page: '' } },
  ];
  return <section className="accounts-page">
    <header className="page-heading">
      <div>
        <h1 ref={heading} tabIndex={-1}>{showList ? 'Estudiantes' : id && !editing ? 'Expediente' : 'Estudiantes'}</h1>
        {showList && <p className="shell-lead">Busca un expediente para consultar participaciones y horas.</p>}
      </div>
      {showList && <button className="access-primary" type="button" onClick={() => {
        setNotice(undefined); setParams(next({ vista: 'alta' }));
      }}>Nuevo expediente</button>}
    </header>
    {notice?.id === id && !editing && <p role="status" className="notice-success">{notice.message}</p>}
    {!showList && <Link className="institution-back shell-text-link"
      to={{ search: next({ estudiante: '', vista: '' }).toString() }}>Volver al listado</Link>}
    {choices.isError && <p role="alert">No se pudo cargar el catálogo académico.{' '}
      <button type="button" className="shell-secondary" onClick={() => void choices.refetch()}>Reintentar</button></p>}
    {creating && <StudentForm key="new" options={options} onSaved={saved} onCancel={() => setParams(next({ vista: '' }))} />}
    {!creating && id && <>
      {detail.isPending && <p role="status">Cargando expediente…</p>}
      {detail.isError && <QueryNotice state="error" action="Reintentar detalle" onAction={() => void detail.refetch()}>{studentError(detail.error)}</QueryNotice>}
      {!detail.isError && detail.data && (editing
        ? <StudentForm key={id} student={detail.data} options={options} onSaved={saved} onCancel={() => setParams(next({ vista: '' }))} />
        : <Detail student={detail.data} edit={() => { setNotice(undefined); setParams(next({ vista: 'editar' })); }} />)}
    </>}
    {showList && <div className="desktop-directory">
      <form aria-label="Buscar y filtrar estudiantes" className="accounts-toolbar academic-toolbar list-filters" onSubmit={event => {
        event.preventDefault();
        const query = String(new FormData(event.currentTarget).get('q') ?? '').trim();
        setParams(next({ q: query, page: '' }));
      }}>
        <h2 className="desktop-filter-heading">Buscar y filtrar</h2>
        <label>Buscar por nombre o carnet <input type="search" name="q" maxLength={100} key={search} defaultValue={search} placeholder="Ej. 00012345" /></label>
        <label>Facultad <select value={faculty} onChange={event => setParams(next({ facultad_id: event.target.value, carrera_id: '', page: '' }))}>
          <option value="">Todas</option>
          {options.faculties.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
        </select></label>
        <label>Carrera <select value={career} onChange={event => setParams(next({ carrera_id: event.target.value, page: '' }))}>
          <option value="">Todas</option>
          {options.careers.filter(item => !faculty || item.facultad_id === faculty)
            .map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
        </select></label>
        <div className="directory-filter-actions">
          <button className="access-primary" type="submit">Buscar</button>
          {(search || faculty || career) && <button type="button" className="shell-secondary" onClick={() => setParams({})}>Limpiar filtros</button>}
        </div>
      </form>
      <div className="directory-results">
      <AppliedFilters filters={studentFilters.filter(item => item.label).map(item => ({
        key: item.key, label: item.label, clear: () => setParams(next(item.changes)),
      }))} />
      {list.isPending && <QueryNotice state="loading">Cargando estudiantes…</QueryNotice>}
      {list.isError && <QueryNotice state="error" action="Reintentar listado" onAction={() => void list.refetch()}>{studentError(list.error)}</QueryNotice>}
      {list.data && !list.isError && <>
        {list.data.estudiantes.length ? <div className="accounts-table-wrap"><table className="accounts-table academic-table stacked-table" role="table" aria-label="Estudiantes">
          <thead><tr><th scope="col">Nombre</th><th scope="col">Carnet</th><th scope="col">Carrera</th><th scope="col">Facultad</th></tr></thead>
          <tbody>{list.data.estudiantes.map(student => <tr key={student.id}>
            <th scope="row"><Link to={{ search: next({ estudiante: student.id }).toString() }}>{student.nombre_completo}</Link></th>
            <td data-label="Carnet">{student.carnet}</td><td data-label="Carrera">{student.carrera.nombre}</td><td data-label="Facultad">{student.facultad.nombre}</td>
          </tr>)}</tbody>
        </table></div> : <QueryNotice state="empty">No encontramos expedientes con estos filtros.</QueryNotice>}
        <Pagination page={page} pages={pages} total={list.data.pagina.total} label="Páginas de estudiantes" change={value => setParams(next({ page: String(value) }))} />
      </>}
      </div>
    </div>}
  </section>;
}
