import { useState } from 'react';
import TerritorySelector, { type TerritorySelection } from './TerritorySelector';

export default function TerritoryCatalog() {
  const [value, setValue] = useState<TerritorySelection>({
    departmentId: '', municipalityId: '', districtId: '',
  });

  return <section className="accounts-page">
    <header className="page-heading">
      <div>
        <h1>Catálogo territorial</h1>
        <p className="shell-lead">Explora los departamentos, municipios y distritos de El Salvador. Estas ubicaciones sirven para registrar la sede de una institución, indicar dónde se realiza un proyecto y filtrar reportes.</p>
      </div>
    </header>
    <TerritorySelector value={value} onChange={setValue} />
  </section>;
}
