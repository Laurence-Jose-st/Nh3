import SelectField from './SelectField';

// Shown only when the user has two or more devices
export default function DeviceSelect({ devices, value, onChange }) {
  return (
    <div className="sm:max-w-xs">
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
