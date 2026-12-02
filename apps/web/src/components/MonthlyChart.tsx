export type Month = { periodo: string; internas: number; externas: number };

const number = new Intl.NumberFormat('es-SV');
const monthLabel = new Intl.DateTimeFormat('es-SV', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export default function MonthlyChart({ months, emptyMessage = 'Sin datos para los filtros aplicados.' }: {
  months: Month[]; emptyMessage?: string;
}) {
  if (!months.length) return <p className="report-chart-empty">{emptyMessage}</p>;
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
