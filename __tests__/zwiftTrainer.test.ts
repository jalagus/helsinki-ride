import {
  GET_GEAR, encodeErg, encodePhysical, encodeSimulation, isRideOnReply, parseGearResponse,
  parseRidingData,
} from '../src/ble/zwiftTrainer';

const hex = (h: string) => Array.from(h.split(' '), (b) => parseInt(b, 16));
const arr = (u: Uint8Array) => Array.from(u);

// Byte strings below are Zwift's own frames, captured from an HCI trace
// (qdomyos-zwift zwiftPlayInit) and the makinolo protocol write-up.
describe('Zwift trainer protocol', () => {
  it('encodes the gear ratio exactly like Zwift', () => {
    expect(arr(encodePhysical({ gearRatio: 2.4 }))).toEqual(hex('04 2a 04 10 c0 bb 01'));
    expect(arr(encodePhysical({ gearRatio: 2.4, bikeKg: 8.31, riderKg: 85 })))
      .toEqual(hex('04 2a 0a 10 c0 bb 01 20 bf 06 28 b4 42'));
  });

  it('encodes simulation parameters exactly like Zwift', () => {
    expect(arr(encodeSimulation({ gradePct: 1.73 }))).toEqual(hex('04 22 0b 08 00 10 da 02 18 ec 27 20 90 03'));
    // negative grade -> zigzag
    expect(arr(encodeSimulation({ gradePct: -0.85 })).slice(5, 8)).toEqual(hex('10 a9 01'));
  });

  it('encodes ERG power', () => {
    expect(arr(encodeErg(250))).toEqual(hex('04 18 fa 01'));
  });

  it('parses riding data', () => {
    const d = parseRidingData(Uint8Array.from(hex('03 08 be 01 10 50 18 bd 06 20 00 28 e2 ba 01 30 8b eb 01')));
    expect(d?.powerW).toBe(190);
    expect(d?.cadenceRpm).toBe(80);
    expect(d?.speedKmh).toBeCloseTo(29.844); // 829 cm/s
  });

  it('parses the gear confirmation and RideOn reply', () => {
    expect(parseGearResponse(Uint8Array.from(hex('3c 08 88 04 12 06 0a 04 40 c0 bb 01')))).toBeCloseTo(2.4);
    expect(isRideOnReply(Uint8Array.from(hex('52 69 64 65 4f 6e 02 00')))).toBe(true);
    expect(isRideOnReply(Uint8Array.from(hex('2a 08 03')))).toBe(false);
    expect(arr(GET_GEAR)).toEqual(hex('00 08 88 04'));
  });
});
