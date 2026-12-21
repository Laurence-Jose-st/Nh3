// Shown only when the user has two or more devices
export default function DeviceSelect({ devices, value, onChange }) {
  return (
    <div className="sm:max-w-xs">
      <label htmlFor="device-select" className="block text-sm font-medium text-slate-700">
        Device
      </label>
      <select
        id="device-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
      >
        {devices.map((device) => (
          <option key={device.deviceCode} value={device.deviceCode}>
            {device.name || device.deviceCode}
          </option>
        ))}
      </select>
    </div>
  );
}
