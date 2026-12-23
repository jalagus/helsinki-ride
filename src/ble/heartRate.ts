// Bluetooth SIG Heart Rate Service. Chest straps, and watches broadcasting HR
// (Wear OS 6 "share heart rate", or apps like HR Transmitter) all speak this.
export const HR_SERVICE = '0000180d-0000-1000-8000-00805f9b34fb';
export const HR_MEASUREMENT = '00002a37-0000-1000-8000-00805f9b34fb';

/** Heart Rate Measurement: flags bit 0 selects a uint8 or uint16 bpm value. */
export function parseHeartRate(bytes: Uint8Array): number | null {
  if (bytes.length < 2) return null;
  const wide = (bytes[0] & 0x01) !== 0;
  if (wide) return bytes.length >= 3 ? bytes[1] | (bytes[2] << 8) : null;
  return bytes[1];
}
