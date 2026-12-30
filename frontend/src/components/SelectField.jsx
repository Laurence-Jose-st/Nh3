import ListboxSelect from './ListboxSelect';

// A labelled dropdown with the label above (used for the device picker in the sidebar)
export default function SelectField({ label, id, value, onChange, options }) {
  return <ListboxSelect label={label} id={id} value={value} onChange={onChange} options={options} />;
}
