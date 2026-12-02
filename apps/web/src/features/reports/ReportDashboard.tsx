import { useState, type ReactNode } from 'react';
import { departmentPaths, departmentViewBox } from './departmentPaths';

export type Summary = {
  estudiantes: number; participaciones: number; proyectos: number;
  internas: number; externas: number; cumplimientos_conocidos: number;
};

type Breakdown = { nombre: string; total: number };
type Month = { periodo: string; internas: number; externas: number };
type Department = { id: string; codigo: string; nombre: string; proyectos: number; horas: number };
export type Analytics = {
  avance: { total: number; sin_horas: number; en_avance: number; sin_actividad: number; completos: number };
  meses: Month[];
  carreras: Breakdown[];
  estados: Breakdown[];
  departamentos: Department[];
};

const number = new Intl.NumberFormat('es-SV');
const monthLabel = new Intl.DateTimeFormat('es-SV', { month: 'short', year: '2-digit', timeZone: 'UTC' });
export const projectStates: Record<string, string> = {
  BORRADOR: 'Borrador', ACTIVO: 'Activo', PAUSADO: 'Pausado',
  FINALIZADO: 'Finalizado', CANCELADO: 'Cancelado', ABANDONADO: 'Abandonado',
};

function Panel({ id, title, description, children, className = '' }: {
  id: string; title: string; description: string; children: ReactNode; className?: string;
}) {
  return <section className={`report-panel ${className}`} aria-labelledby={id}>
    <header><h3 id={id}>{title}</h3><p>{description}</p></header>
    {children}
  </section>;
}

function EmptyChart() {
  return <p className="report-chart-empty">Sin datos para los filtros aplicados.</p>;
}

function MonthlyChart({ months }: { months: Month[] }) {
  if (!months.length) return <EmptyChart />;
  const peak = Math.max(1, ...months.map(month => month.internas + month.externas));
  const step = 10 ** Math.floor(Math.log10(peak));
  const axis = Math.ceil(peak / step * 2) * step / 2;
  return <>
    <div className="report-chart-legend">
      <span className="report-internal">Internas</span><span className="report-external">Externas</span>
    </div>
    <div className="report-trend">
      <div className="report-trend-axis" aria-hidden="true">
        {[axis, axis / 2, 0].map(value => <span key={value}>{number.format(value)}</span>)}
      </div>
      <div className="report-trend-scroll" tabIndex={0} aria-label="Barras por mes">
        <ul className="report-trend-bars" style={{ minWidth: months.length * 44 }}>
          {months.map(month => {
            const label = monthLabel.format(new Date(`${month.periodo}-01T12:00:00Z`));
            const detail = `${label}: ${number.format(month.internas)} horas internas y ${number.format(month.externas)} externas`;
            return <li key={month.periodo} aria-label={detail} title={detail}>
              <div className="report-trend-stack" aria-hidden="true">
                <div className="report-external" style={{ height: `${month.externas / axis * 100}%` }} />
                <div className="report-internal" style={{ height: `${month.internas / axis * 100}%` }} />
              </div>
              <span aria-hidden="true">{label}</span>
            </li>;
          })}
        </ul>
      </div>
    </div>
    <details className="disclosure report-chart-data">
      <summary>Ver cifras mensuales</summary>
      <table>
        <thead><tr><th scope="col">Mes</th><th scope="col">Internas</th><th scope="col">Externas</th></tr></thead>
        <tbody>{months.map(month => <tr key={month.periodo}>
          <th scope="row">{monthLabel.format(new Date(`${month.periodo}-01T12:00:00Z`))}</th>
          <td>{number.format(month.internas)}</td><td>{number.format(month.externas)}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </>;
}

function StudentProgress({ progress }: { progress: Analytics['avance'] }) {
  if (!progress.total) return <EmptyChart />;
  const levels = [
    { label: 'Horas completadas', detail: '300 internas y 300 externas', value: progress.completos, tone: 'complete' },
    { label: 'En avance', detail: 'Saldo parcial con actividad filtrada', value: progress.en_avance, tone: 'active' },
    { label: 'Sin actividad en la selección', detail: 'Saldo parcial acumulado', value: progress.sin_actividad, tone: 'inactive' },
    { label: 'Sin horas registradas', detail: 'Sin movimientos al corte', value: progress.sin_horas, tone: 'zero' },
  ];
  return <>
    <div className="report-progress-total"><strong>{number.format(progress.total)}</strong> estudiantes evaluados</div>
    <div className="report-progress-stack" aria-hidden="true">{levels.map(level =>
      <span key={level.tone} data-tone={level.tone} style={{ flexGrow: level.value }} />)}
    </div>
    <ul className="report-progress-list">{levels.map(level => <li key={level.tone}>
      <span className="report-progress-dot" data-tone={level.tone} aria-hidden="true" />
      <span><strong>{level.label}</strong><small>{level.detail}</small></span>
      <b>{number.format(level.value)}</b>
    </li>)}</ul>
  </>;
}

function Ranking({ items, expandable = false }: { items: Breakdown[]; expandable?: boolean }) {
  const [all, setAll] = useState(false);
  if (!items.length) return <EmptyChart />;
  const peak = Math.max(1, ...items.map(item => item.total));
  return <>
    <ul className="report-ranking">
      {(expandable && !all ? items.slice(0, 6) : items).map(item => <li key={item.nombre}>
        <span>{item.nombre}</span><strong>{number.format(item.total)}</strong>
        <div aria-hidden="true"><span style={{ width: `${item.total / peak * 100}%` }} /></div>
      </li>)}
    </ul>
    {expandable && items.length > 6 && <button className="shell-secondary report-ranking-toggle" type="button"
      aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Mostrar las primeras 6' : `Ver las ${items.length} categorías`}</button>}
  </>;
}

function TerritoryMap({ departments, selected, select }: {
  departments: Department[]; selected: string | null; select: (department: string) => void;
}) {
  const [metric, setMetric] = useState<'proyectos' | 'horas'>('proyectos');
  const [hovered, setHovered] = useState<string | null>(null);
  const located = departments.filter(department => department.id).sort((a, b) => b[metric] - a[metric]);
  const locations = new Map(located.map(department => [department.codigo, department]));
  const unlocated = departments.find(department => !department.id);
  const maximum = Math.max(0, ...located.map(department => department[metric]));
  const unit = metric === 'proyectos' ? 'proyectos' : 'horas';
  return <>
    <div className="report-map-switch" role="group" aria-label="Indicador del mapa">
      <button type="button" aria-pressed={metric === 'proyectos'} onClick={() => setMetric('proyectos')}>Proyectos</button>
      <button type="button" aria-pressed={metric === 'horas'} onClick={() => setMetric('horas')}>Horas</button>
    </div>
    <div className="report-map-content">
      <figure>
        <svg viewBox={departmentViewBox} role="group" aria-label={`Mapa de El Salvador por ${unit}`}>
          {departmentPaths.map(({ code, name, path }) => {
            const location = locations.get(code);
            const total = location?.[metric] ?? 0;
            const filter = location ? () => select(location.id) : undefined;
            const label = `${name}: ${number.format(total)} ${unit}`;
            return <path key={code} d={path} fillRule="evenodd" aria-label={label}
              role={filter ? 'button' : 'img'} tabIndex={filter ? 0 : undefined}
              aria-pressed={location ? selected === location.id : undefined}
              data-hovered={hovered === code}
              data-level={total ? Math.ceil(total / maximum * 4) : 0}
              onClick={filter}
              onKeyDown={filter ? event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); filter(); }
              } : undefined}>
              <title>{label}</title>
            </path>;
          })}
        </svg>
        <figcaption>
          <span>0</span><span className="report-map-colors" aria-hidden="true">{[0, 1, 2, 3, 4].map(level =>
            <i key={level} data-level={level} />)}</span><span>{number.format(maximum)} {unit}</span>
        </figcaption>
      </figure>
      <div className="report-map-ranking">
        <h4>Departamentos con actividad</h4>
        {located.length ? <ul>{located.map(location => <li key={location.id}>
          <button type="button" aria-pressed={selected === location.id} onClick={() => select(location.id)}
            onMouseEnter={() => setHovered(location.codigo)} onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(location.codigo)} onBlur={() => setHovered(null)}>
            <span>{location.nombre}</span><strong>{number.format(location[metric])}</strong>
          </button>
        </li>)}</ul> : <p>Sin movimientos con departamento vinculado.</p>}
        {unlocated && <p>{number.format(unlocated[metric])} {unit} sin municipio vinculado.</p>}
        {selected && <button type="button" className="shell-secondary" onClick={() => select('')}>Quitar filtro territorial</button>}
      </div>
    </div>
    <footer className="report-map-credit">
      Límites adaptados de <a href="https://www.geoboundaries.org/api/current/gbOpen/SLV/ADM1/">geoBoundaries</a>
      {' · © OpenStreetMap contributors · '}<a href="https://creativecommons.org/licenses/by-sa/2.0/">CC BY-SA 2.0</a>
    </footer>
  </>;
}

export default function ReportDashboard({ summary, analytics, selected, select, period }: {
  summary: Summary; analytics: Analytics; selected: string | null;
  select: (department: string) => void; period: string;
}) {
  const metrics = [
    { label: 'Horas acreditadas', value: summary.internas + summary.externas,
      detail: `${number.format(summary.internas)} internas · ${number.format(summary.externas)} externas` },
    { label: 'Estudiantes con actividad', value: summary.estudiantes,
      detail: `${number.format(summary.participaciones)} participaciones` },
    { label: 'Proyectos con actividad', value: summary.proyectos, detail: 'Proyectos únicos en la selección' },
    { label: 'Cumplimientos en el período', value: summary.cumplimientos_conocidos, detail: 'Primera vez con ambas metas y fecha conocida' },
  ];
  return <section className="report-dashboard" aria-label="Indicadores y gráficos">
    <div className="report-overview"><h2>Resumen de actividad</h2><span role="status">{period}</span></div>
    <dl className="report-kpis">{metrics.map(metric => <div key={metric.label}>
      <dt>{metric.label}</dt><dd>{number.format(metric.value)}</dd><dd>{metric.detail}</dd>
    </div>)}</dl>
    <div className="report-charts">
      <Panel id="report-monthly" title="Evolución de horas" description="Horas acreditadas por mes de actividad y naturaleza.">
        <MonthlyChart months={analytics.meses} />
      </Panel>
      <Panel id="report-progress" title="Avance estudiantil" description="Horas acumuladas hasta la fecha final o hasta hoy. El padrón se filtra por carrera vigente.">
        <StudentProgress progress={analytics.avance} />
      </Panel>
      <Panel id="report-map" title="Actividad en El Salvador" className="report-panel-wide"
        description="Departamento de ejecución vigente. Selecciona un departamento para filtrar el tablero.">
        <TerritoryMap departments={analytics.departamentos} selected={selected} select={select} />
      </Panel>
      <Panel id="report-careers" title="Horas por carrera" description="Carrera vigente al momento de la actividad, según el historial disponible.">
        <Ranking items={analytics.carreras} expandable />
      </Panel>
      <Panel id="report-states" title="Proyectos por estado" description="Estado actual de los proyectos con actividad en la selección.">
        <Ranking items={analytics.estados.map(item => ({ ...item, nombre: projectStates[item.nombre] ?? item.nombre }))} />
      </Panel>
    </div>
  </section>;
}
