type Option = { id: string; nombre: string };

export default function OptionChecklist({ name, title, options, selected }: {
  name: string;
  title: string;
  options: Option[];
  selected: string[];
}) {
  const missing = selected.filter(id => !options.some(option => option.id === id));
  return <fieldset className="option-checklist">
    <legend>{title}</legend>
    {!options.length && !missing.length && <p>No hay opciones disponibles.</p>}
    {[...missing.map(id => ({ id, nombre: 'Selección guardada' })), ...options].map(option =>
      <label key={option.id}>
        <input type="checkbox" name={name} value={option.id} defaultChecked={selected.includes(option.id)} />
        <span>{option.nombre}</span>
      </label>)}
  </fieldset>;
}
