const assert = require('node:assert/strict');
const { chromium, request } = require('playwright');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const origin = 'http://127.0.0.1:8080';
const mobile = process.env.HS_E2E_MOBILE === '1';
const day = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'short', timeZone: 'America/El_Salvador',
}).format(new Date());
const run = process.env.HS_E2E_RUN || String(Date.now());
let stage = 'arranque';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true }).waitFor();

async function login(browser, suffix) {
  stage = 'inicio de sesión de administrador ' + suffix;
  const context = await browser.newContext({
    baseURL: origin,
    ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' } : {}),
  });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(`e2e-${suffix}@example.test`);
  await page.getByLabel('Contraseña', { exact: true }).fill(
    readFileSync(`/e2e-secrets/${suffix}.password`, 'utf8'));
  await button(page, 'Ingresar').click();
  await page.waitForURL(origin + '/');
  const me = await context.request.get('/api/v1/auth/me');
  assert.equal(me.status(), 200);
  return { context, page, id: (await me.json()).id };
}

async function selectAny(locator) {
  await locator.locator('option:not([value=""])').first().waitFor({ state: 'attached' });
  await locator.selectOption({ index: 1 });
}

async function journey(browser, withReports) {
  stage = 'acceso anónimo';
  const unauthenticated = await request.newContext({ baseURL: origin });
  assert.equal((await unauthenticated.get('/api/v1/auth/me')).status(), 401);
  if (withReports) {
    assert.equal((await unauthenticated.get('/api/v1/reportes/actividad.xlsx')).status(), 401);
  }
  await unauthenticated.dispose();
  const { context, page, id } = await login(browser, 'a');
  const second = await login(browser, 'b');
  assert.notEqual(id, second.id);
  await second.context.close();

  stage = 'protección CSRF';
  const denied = await context.request.post('/api/v1/instituciones', {
    headers: { Origin: origin },
    data: { nombre: 'No guardar E2E80 ' + run },
  });
  assert.equal(denied.status(), 403);

  const org = 'Institución E2E80 ' + run;
  const title = 'Proyecto E2E80 ' + run;
  const carnet = '08' + run.slice(-6);
  stage = 'mapa y municipios históricos';
  await page.goto('/catalogos/territorial');
  const departmentMap = page.getByRole('group', { name: 'Mapa de departamentos de El Salvador' });
  await departmentMap.getByRole('button', { name: 'La Libertad', exact: true }).press('Enter');
  await heading(page, 'La Libertad');
  await page.getByLabel('Buscar municipio', { exact: true }).fill('santa tecla');
  await button(page, 'Santa Tecla').waitFor();
  await heading(page, 'Resultados en La Libertad');
  assert.equal(await page.getByText('La Libertad Sur', { exact: true }).count(), 0);

  stage = 'alta de institución';
  await page.goto('/instituciones');
  await button(page, 'Nueva institución').click();
  await page.getByLabel('Nombre de la institución').fill(org);
  await page.getByLabel('Departamento', { exact: true }).selectOption({ label: 'La Libertad' });
  await page.getByLabel('Municipio', { exact: true }).selectOption({ label: 'Comasagua' });
  await button(page, 'Guardar institución').click();
  await heading(page, org);

  stage = 'alta de proyecto';
  await page.goto('/proyectos');
  await button(page, 'Nuevo proyecto').click();
  const projectPanel = page.getByRole('heading', { name: 'Nuevo proyecto', exact: true }).locator('..');
  await projectPanel.getByLabel('Título', { exact: true }).fill(title);
  await projectPanel.getByLabel('Descripción', { exact: true }).fill('Datos sintéticos de la prueba integral');
  await projectPanel.locator('select').first().selectOption({ label: org });
  await projectPanel.getByLabel('Departamento', { exact: true }).selectOption({ label: 'La Libertad' });
  await projectPanel.getByLabel('Municipio', { exact: true }).selectOption({ label: 'Santa Tecla' });
  assert.equal(await projectPanel.getByLabel('Distrito', { exact: true }).count(), 0);
  await selectAny(projectPanel.locator('select[name=tipo_id]'));
  await selectAny(projectPanel.locator('select[name=area_id]'));
  await selectAny(projectPanel.locator('select[name=modalidad_id]'));
  await projectPanel.getByLabel('Nombre', { exact: true }).fill('Responsable de prueba integral');
  await button(page, 'Guardar').click();
  await heading(page, title);
  await page.getByText('La Libertad · Santa Tecla', { exact: true }).waitFor();
  const projectURL = page.url();

  stage = 'resultados por departamento y municipio';
  await page.goto('/catalogos/territorial');
  await departmentMap.getByRole('button', { name: 'La Libertad', exact: true }).press('Enter');
  const projectResults = page.getByRole('region', { name: 'Proyectos', exact: true });
  const institutionResults = page.getByRole('region', { name: 'Instituciones', exact: true });
  await projectResults.getByRole('link', { name: title, exact: true }).waitFor();
  await institutionResults.getByRole('link', { name: org, exact: true }).waitFor();
  await page.getByLabel('Buscar municipio', { exact: true }).fill('santa tecla');
  const santaInstitutions = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/v1/instituciones' && url.searchParams.has('municipio_historico_id');
  });
  await button(page, 'Santa Tecla').click();
  await page.waitForURL(url => url.pathname === '/catalogos/territorial' && url.searchParams.has('municipio_historico_id'));
  await heading(page, 'Resultados en La Libertad · Santa Tecla');
  await projectResults.getByRole('link', { name: title, exact: true }).waitFor();
  const institutionsAtSantaTecla = await santaInstitutions;
  assert.equal(institutionsAtSantaTecla.status(), 200);
  assert.ok(!(await institutionsAtSantaTecla.json()).instituciones.some(item => item.nombre === org));

  await page.getByLabel('Buscar municipio', { exact: true }).fill('comasagua');
  const comasaguaProjects = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/v1/proyectos' && url.searchParams.has('municipio_historico_id');
  });
  await button(page, 'Comasagua').click();
  await heading(page, 'Resultados en La Libertad · Comasagua');
  await institutionResults.getByRole('link', { name: org, exact: true }).waitFor();
  const projectsAtComasagua = await comasaguaProjects;
  assert.equal(projectsAtComasagua.status(), 200);
  assert.ok(!(await projectsAtComasagua.json()).proyectos.some(item => item.titulo === title));
  await button(page, 'Todos los municipios').click();
  await heading(page, 'Resultados en La Libertad');
  await projectResults.getByRole('link', { name: title, exact: true }).waitFor();
  await institutionResults.getByRole('link', { name: org, exact: true }).waitFor();
  await page.getByLabel('Buscar proyectos o instituciones', { exact: true }).fill('Sin coincidencia E2E ' + run);
  await button(page, 'Buscar').click();
  await projectResults.getByText('No hay proyectos para esta selección.').waitFor();
  await institutionResults.getByText('No hay instituciones para esta selección.').waitFor();
  await button(page, 'Limpiar').click();
  await projectResults.getByRole('link', { name: title, exact: true }).waitFor();

  stage = 'alta de expediente';
  await page.goto('/estudiantes');
  await button(page, 'Nuevo expediente').click();
  await page.getByLabel('Carnet', { exact: true }).fill(carnet);
  await page.getByLabel('Nombres', { exact: true }).fill('Prueba');
  await page.getByLabel('Apellidos', { exact: true }).fill('Integral ' + run);
  await page.getByLabel('Correo institucional', { exact: true }).fill(`e2e80-${run}@uca.edu.sv`);
  await selectAny(page.getByLabel('Carrera'));
  await button(page, 'Guardar').click();
  await heading(page, 'Prueba Integral ' + run);
  const studentURL = page.url();

  stage = 'asignación y acreditación';
  await page.goto(projectURL);
  await button(page, 'Asignar estudiante').click();
  await page.getByLabel('Buscar por nombre o carnet', { exact: true }).fill(carnet);
  await button(page, 'Buscar').click();
  await page.getByRole('button', { name: 'Prueba Integral ' + run + ' · ' + carnet, exact: true }).click();
  await button(page, 'Asignar').click();
  await page.getByText('Asignación guardada.', { exact: true }).waitFor();
  await button(page, 'Acreditar horas').click();
  let dialog = page.getByRole('dialog');
  if (mobile) assert.equal(await dialog.evaluate(element => getComputedStyle(element).animationName), 'none');
  await dialog.getByLabel('Horas', { exact: true }).fill('7');
  await dialog.locator('select[name=categoria_horas]').selectOption('TERRITORIO');
  await dialog.getByLabel('Concepto', { exact: true }).fill('Movimiento E2E80 ' + run);
  await dialog.getByRole('button', { name: 'Acreditar', exact: true }).click();
  await page.getByText('Horas acreditadas.').waitFor();
  await button(page, 'Acreditar horas').click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Horas', { exact: true }).fill('1');
  await dialog.locator('select[name=categoria_horas]').selectOption('TERRITORIO');
  const revokeConcept = 'Movimiento a revocar E2E80 ' + run;
  await dialog.getByLabel('Concepto', { exact: true }).fill(revokeConcept);
  await dialog.getByRole('button', { name: 'Acreditar', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.goto(studentURL);
  await page.getByRole('link', { name: title }).first().waitFor();
  stage = 'revocación de una acreditación de Servicio';
  await page.getByText('8 de 300 · 292 pendientes', { exact: true }).waitFor();
  await page.getByText('Ver detalle de horas', { exact: false }).click();
  const movement = page.getByRole('row').filter({ hasText: revokeConcept });
  await movement.getByRole('button', { name: 'Revocar', exact: true }).click();
  await movement.getByLabel('Motivo', { exact: true }).fill('Corrección E2E80 ' + run);
  await movement.getByRole('button', { name: 'Confirmar revocación', exact: true }).click();
  await page.getByText('Acreditación revocada.', { exact: true }).waitFor();
  await page.getByText('7 de 300 · 293 pendientes', { exact: true }).waitFor();
  if (mobile) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  stage = 'gráfica y descarga individual';
  await heading(page, 'Horas por mes');
  const studentDownload = page.waitForEvent('download');
  await button(page, 'Descargar Excel del estudiante').click();
  const studentFile = await studentDownload;
  assert.equal(studentFile.suggestedFilename(), 'resumen-horas-' + carnet + '.xlsx');
  const studentArchive = await studentFile.path();
  const studentStrings = execFileSync('unzip', ['-p', studentArchive, 'xl/sharedStrings.xml'], { encoding: 'utf8' });
  assert.ok(studentStrings.includes(carnet));
  assert.ok(studentStrings.includes(title));
  assert.ok(studentStrings.includes('Territorio'));
  assert.ok(execFileSync('unzip', ['-p', studentArchive, 'xl/charts/chart1.xml'], { encoding: 'utf8' }).includes('Horas acreditadas por mes'));

  stage = 'retiro y cierre';
  await button(page, 'Retirar estudiante').click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Motivo', { exact: true }).fill('Retiro E2E80 ' + run);
  await dialog.getByRole('button', { name: 'Confirmar cierre' }).click();
  await page.getByText('Retirada', { exact: true }).waitFor();
  await page.goto(projectURL);
  await page.getByText(/^abandonado$/i).waitFor();
  assert.equal(await button(page, 'Asignar estudiante').count(), 0);

  if (withReports) {
    stage = 'dashboard y descarga';
    await page.goto('/reportes');
    await page.getByLabel('Actividad desde', { exact: true }).fill(day);
    await page.getByLabel('Actividad hasta', { exact: true }).fill(day);
    await page.locator('select[name=estado]').selectOption('ABANDONADO');
    await button(page, 'Aplicar filtros').click();
    await page.getByRole('row').filter({ hasText: title }).waitFor();
    const query = new URLSearchParams({ desde: day, hasta: day, estado: 'ABANDONADO' });
    const dashboard = await context.request.get('/api/v1/reportes/actividad?' + query);
    assert.equal(dashboard.status(), 200);
    const { resumen, analitica } = await dashboard.json();
    await heading(page, 'Tablero de horas sociales');
    await heading(page, 'Evolución de horas');
    await heading(page, 'Avance estudiantil');
    const map = page.getByRole('region', { name: 'Actividad en El Salvador' });
    const area = analitica.departamentos.find(item => item.id);
    assert.ok(area, 'El mapa debe incluir el departamento del proyecto');
    await map.getByRole('button', { name: 'Horas', exact: true }).click();
    await map.getByRole('group', { name: 'Mapa de El Salvador por horas', exact: true }).waitFor();
    await map.getByRole('button', { name: new RegExp('^' + area.nombre + ':') }).press('Enter');
    await page.waitForURL(url => url.searchParams.get('departamento_id') === area.id);
    await map.getByRole('button', { name: 'Quitar filtro territorial' }).click();
    await page.waitForURL(url => !url.searchParams.has('departamento_id'));
    await page.getByRole('row').filter({ hasText: title }).waitFor();
    const downloaded = page.waitForEvent('download');
    await button(page, 'Descargar Excel').click();
    const download = await downloaded;
    const archive = await download.path();
    const summary = execFileSync('unzip', ['-p', archive, 'xl/worksheets/sheet1.xml'], { encoding: 'utf8' });
    const movements = execFileSync('unzip', ['-p', archive, 'xl/sharedStrings.xml'], { encoding: 'utf8' });
    assert.ok(movements.includes(carnet));
    assert.ok(movements.includes(title));
    assert.match(summary, new RegExp(`<c r="B32"[^>]*><v>${resumen.externas}</v></c>`));
  }

  stage = 'cierre de sesión';
  if (mobile) await button(page, 'Menú').click();
  await button(page, 'Cerrar sesión').first().click();
  const logoutResponse = page.waitForResponse(response => response.url() === origin + '/api/v1/auth/logout');
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  assert.equal((await logoutResponse).status(), 204);
  await page.waitForURL(/\/login/);
  assert.equal((await context.request.get('/api/v1/auth/me')).status(), 401);
  await context.close();
  const reports = withReports ? ', reportes y XLSX' : '';
  console.log('Recorrido Chromium aprobado: dos ADMIN, CSRF, instituciones, proyectos, expedientes, asignación, retiro y cierre, horas' + reports + ' y logout.');
}

async function benchmark(browser) {
  const { context } = await login(browser, 'a');
  const storageState = await context.storageState();
  const clients = await Promise.all(Array.from({ length: 5 }, () =>
    request.newContext({ baseURL: origin, storageState })));
  const activity = '/api/v1/reportes/actividad';
  const filters = 'desde=2024-02-01&hasta=2024-02-01';
  const scenarios = [
    ['estudiantes_25', '/api/v1/estudiantes?q=Bench80&page_size=25'],
    ['proyectos_25', '/api/v1/proyectos?q=Bench80&page_size=25'],
    ['dashboard_5000', activity + '?' + filters],
    ['xlsx_5000', activity + '.xlsx?' + filters],
  ];
  try {
    for (const [name, path] of scenarios) {
      stage = 'medir ' + name;
      const samples = [];
      let failures = 0;
      let bytes = 0;
      async function batch(record) {
        await Promise.all(clients.map(async client => {
          const start = performance.now();
          try {
            const response = await client.get(path, { timeout: 35000 });
            const payload = await response.body();
            if (record) {
              if (!response.ok()) failures++;
              else {
                samples.push(performance.now() - start);
                bytes = Math.max(bytes, payload.length);
              }
            }
            if (!record) assert.equal(response.status(), 200);
            await response.dispose();
          } catch (error) {
            if (record) failures++;
            else throw error;
          }
        }));
      }
      await batch(false);
      for (let batchNumber = 0; batchNumber < 20; batchNumber++) await batch(true);
      samples.sort((a, b) => a - b);
      function p(q) {
        return samples.length ? Math.round(samples[Math.ceil(samples.length * q) - 1]) : null;
      }
      console.log(JSON.stringify({ escenario: name, muestras: samples.length, errores: failures,
        p50_ms: p(0.5), p95_ms: p(0.95), max_ms: p(1), bytes_max: bytes }));
      assert.equal(failures, 0);
    }
  } finally {
    await Promise.all(clients.map(client => client.dispose()));
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    if (process.argv[2] === 'benchmark') await benchmark(browser);
    else if (process.argv[2] === 'smoke') {
      const { context } = await login(browser, 'a');
      for (const module of ['instituciones', 'estudiantes', 'proyectos']) {
        stage = 'consulta de ' + module;
        assert.equal((await context.request.get('/api/v1/' + module)).status(), 200);
      }
      await context.close();
      console.log('Login y consultas de instituciones, estudiantes y proyectos aprobados.');
    } else await journey(browser, process.argv[2] !== 'journey-without-reports');
  } finally { await browser.close(); }
})().catch(error => {
  // Do not dump Playwright call logs, cookies or input values.
  const location = error.stack?.match(/run\.cjs:\d+:\d+/)?.[0];
  console.error(`Falló ${stage} (${error.name}, ${location ?? 'sin ubicación'}).`);
  process.exitCode = 1;
});
