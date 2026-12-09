import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { sequelize } from './dist/core/config/database.js';
import { issueToken } from './dist/core/security/token.js';

const actor = randomUUID();
const student = randomUUID();
const institution = randomUUID();
const project = randomUUID();
const enrollment = randomUUID();
const servicioMovement = randomUUID();
const root = 'http://127.0.0.1:3000/api/v1';
const { token } = issueToken(actor);
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function sql(query, replacements = {}) {
  return sequelize.query(query, { replacements });
}

async function request(path, method, expected, body) {
  const response = await fetch(root + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, expected, `${method} ${path}`);
  return response.json();
}

try {
  await sql(`INSERT INTO users (id,nombres,apellidos,correo,password_hash)
    VALUES (:actor,'Operador','Sintético','core-94@example.test','hash-sintetico-no-inicia-sesion')`, { actor });
  await sql(`INSERT INTO students (id,carnet,nombres,apellidos,correo_institucional,career_id)
    SELECT :student,'94000001','Estudiante','Sintético','core-94@uca.edu.sv',id FROM careers ORDER BY id LIMIT 1`, { student });
  await sql(`INSERT INTO institutions (id,nombre,telefono,contacto_extension)
    VALUES (:institution,'Institución sintética de coexistencia','22222222','012')`, { institution });
  await sql(`INSERT INTO projects (id,institution_id,titulo,descripcion,estado)
    VALUES (:project,:institution,'Proyecto sintético de coexistencia','Ensayo','ACTIVO')`, { project, institution });
  await sql('INSERT INTO project_enrollments (id,project_id,student_id) VALUES (:enrollment,:project,:student)',
    { enrollment, project, student });
  await sql(`INSERT INTO hour_movements
    (id,enrollment_id,horas,naturaleza,fecha_horas,origen,concepto,categoria_horas,aplicativo_origen)
    VALUES (:id,:enrollment,2,'EXTERNA',current_date,'MANUAL','Ensayo Servicio','TERRITORIO','SERVICIO')`,
    { id: servicioMovement, enrollment });

  const movementPath = `/students/${student}/hour-movements`;
  const { data: visible } = await request(movementPath, 'GET', 200);
  assert.ok(visible.some((movement) => movement.id === servicioMovement && !movement.revocable),
    'Core lee horas de Servicio y las identifica como ajenas');
  await request(`${movementPath}/${servicioMovement}`, 'DELETE', 403);

  const { meta } = await request(movementPath, 'POST', 201, {
    projectId: project,
    horas: 1,
    fechaHoras: '2025-01-01',
    concepto: 'Ensayo de alta manual Core',
  });
  const [[manual]] = await sql('SELECT aplicativo_origen FROM hour_movements WHERE id=:id', { id: meta.movementId });
  assert.equal(manual.aplicativo_origen, 'CORE');
  await request(`${movementPath}/${meta.movementId}`, 'DELETE', 200);
  const [[surviving]] = await sql('SELECT id FROM hour_movements WHERE enrollment_id=:enrollment', { enrollment });
  assert.equal(surviving.id, servicioMovement);

  const apply = await readFile('/app/src/modules/imports/sql/apply.sql', 'utf8');
  const adjustment = apply.match(/^-- @step movimientos_actualizados\s*$([\s\S]*?)(?=^-- @step )/m)?.[1];
  assert.ok(adjustment, 'El Core conserva la actualización SQL de horas del CSS');
  await sequelize.transaction(async (transaction) => {
    const q = (query, replacements = {}) => sequelize.query(query, { transaction, replacements });
    await q(`CREATE TEMP TABLE t_enr_c (project_id uuid, enrollment_id uuid, carnet text, cod_institucion text,
      correlativo text, horas int, fecha_fin date, archivo text, pagina int) ON COMMIT DROP`);
    await q('CREATE TEMP TABLE t_enr_actualizadas (enrollment_id uuid) ON COMMIT DROP');
    await q("SELECT set_config('app.import_id', :batch, true)", { batch: randomUUID() });
    await q(`INSERT INTO t_enr_c VALUES (:project,:enrollment,'94000001','00094','00001',7,current_date,'sintetico.pdf',1)`,
      { project, enrollment });
    await q('INSERT INTO t_enr_actualizadas VALUES (:enrollment)', { enrollment });
    await q(`INSERT INTO hour_movements (enrollment_id,horas,naturaleza,fecha_horas,origen,solicitud_id)
      VALUES (:enrollment,1,'EXTERNA',current_date,'IMPORTACION',md5('etl-css|94000001|00094|00001')::uuid)`, { enrollment });
    await q(adjustment);
    const [rows] = await q('SELECT origen, horas FROM hour_movements WHERE enrollment_id=:enrollment ORDER BY origen', { enrollment });
    assert.deepEqual(rows, [{ origen: 'IMPORTACION', horas: 7 }, { origen: 'MANUAL', horas: 2 }]);
  });

  await request(`/institutions/${institution}`, 'PATCH', 200, { telefono: '22222223' });
  const [[updatedInstitution]] = await sql('SELECT contacto_extension FROM institutions WHERE id=:institution', { institution });
  assert.equal(updatedInstitution.contacto_extension, null);

  const current = await request(`/projects/${project}`, 'GET', 200);
  await sql("UPDATE projects SET descripcion='Cambio concurrente de Servicio', cupos=1 WHERE id=:project", { project });
  await request(`/projects/${project}`, 'PATCH', 409, { descripcion: 'Edición anterior', revision: current.revision });
  const full = await request(`/projects/${project}/enrollments`, 'POST', 409, { carnet: '94000001', nombre: 'Estudiante Sintético' });
  assert.match(JSON.stringify(full), /cupos/i);

  await sql("UPDATE project_enrollments SET estado='RETIRADA',cerrada_en=now() WHERE id=:enrollment", { enrollment });
  await sql("UPDATE projects SET estado='ABANDONADO',fecha_cierre=current_date WHERE id=:project", { project });
  const abandoned = await request(`/projects/${project}`, 'GET', 200);
  assert.equal(abandoned.estado, 'Cerrado');
  await request(`/projects/${project}/enrollments`, 'POST', 409, { carnet: '94000001', nombre: 'Estudiante Sintético' });
  console.log('Core: horas, conciliación sintética CSS, contacto, revisión, cupos y cierre comprobados.');
} finally {
  await sequelize.close();
}
