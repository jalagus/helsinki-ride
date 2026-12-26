// What went wrong with Bluetooth, in words for someone who only wants to ride. The browser's own message goes to the log.
import type { DeviceRole } from '../ble/connections';

export function explainBluetooth(e: unknown, role: DeviceRole): string {
  const text = e instanceof Error ? e.message : String(e), thing = role === 'trainer' ? 'the trainer' : 'the controllers';
  if (/globally disabled|policy/i.test(text)) return 'Bluetooth is turned off in the settings of this browser.';
  if (/adapter|bluetooth.*(off|unavailable|not available)/i.test(text)) return 'Bluetooth is off. Turn it on in the settings of the computer and try again.';
  if (/permission|not allowed|denied/i.test(text)) return 'This browser may not use Bluetooth. Allow it in the settings of the computer and try again.';
  if (/stopped answering/i.test(text)) return `Connected, but ${thing} did not answer. Turn ${role === 'trainer' ? 'it' : 'them'} off and on, then try again.`;
  if (/service not found|has neither/i.test(text)) return `This device does not work as ${thing}. Remove it and choose another.`;
  return `Could not connect to ${thing}. Wake ${role === 'trainer' ? 'it' : 'them'} up, close other apps that use ${role === 'trainer' ? 'it' : 'them'}, and try again.`;
}

/** A device that was connected and is not any more: being called back, or given up. */
export type Lost = 'retrying' | 'gone';
interface Gone { lost?: Lost }
/** One line for the rider when something has dropped off during a ride; null when all is well. */
export function lostText(trainer: Gone, controllers: Gone[]): string | null {
  const pads = controllers.map((c) => c.lost), one = (what: string, lost?: Lost) => (lost ? `${what} lost${lost === 'retrying' ? ', connecting again' : ': connect again under Bike in the menu'}` : null);
  return one('Trainer', trainer.lost) ?? one('Controllers', pads.find((l) => l === 'gone') ?? pads.find((l) => l));
}
