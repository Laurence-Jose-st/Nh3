import SelectField from './SelectField';

// Shown only when the user has two or more devices
export default function DeviceSelect({ devices, value, onChange, className = '' }) {
  return (
    <div className={className}>
      <SelectField
        label="Device"
        id="device-select"
        value={value}
        onChange={onChange}
        options={devices.map((device) => ({ value: device.deviceCode, label: device.name || device.deviceCode }))}
      />
    </div>
  );
}
