import { base64ToBytes, bytesToBase64 } from '../src/ble/bytes';
import { cadenceFromCrank, parsePowerMeasurement, wahooSetErg } from '../src/ble/cyclingPower';
import { parseControlResponse, parseIndoorBikeData, setSimulation, setTargetPower } from '../src/ble/ftms';
import { parseHeartRate } from '../src/ble/heartRate';
import { decodeProtobuf } from '../src/ble/protobuf';
import {
  ShiftEdgeDetector, canVibrate, parseControllerMessage, zwiftKindFromManufacturerData,
  PadEdgeDetector, RIDE_BUTTON_BITS,
} from '../src/ble/zwiftController';

const varint = (n: number) => {
  const out: number[] = [];
  while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return out;
};

describe('base64', () => {
  it('round-trips arbitrary bytes', () => {
    for (const len of [0, 1, 2, 3, 4, 5, 17]) {
      const b = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 11) & 0xff);
      expect(Array.from(base64ToBytes(bytesToBase64(b)))).toEqual(Array.from(b));
      expect(bytesToBase64(b)).toBe(Buffer.from(b).toString('base64'));
    }
  });
});

describe('FTMS', () => {
  it('parses indoor bike data with speed, cadence, power', () => {
    // flags: speed present (bit0 clear), cadence (bit2), power (bit6) => 0x0044
    const bytes = Uint8Array.of(0x44, 0x00, 0xc4, 0x09, 0xb4, 0x00, 0xc8, 0x00);
    expect(parseIndoorBikeData(bytes)).toEqual({ speedKmh: 25, cadenceRpm: 90, powerW: 200 });
  });

  it('skips the optional fields it does not use', () => {
    // flags: avg speed (1), cadence (2), distance (4), power (6), HR (9)
    const flags = (1 << 1) | (1 << 2) | (1 << 4) | (1 << 6) | (1 << 9);
    const bytes = Uint8Array.of(flags & 0xff, flags >> 8, 0x10, 0x27, 0x10, 0x27, 0xa0, 0x00, 0x2c, 0x01, 0x00, 0xfa, 0x00, 0x8c);
    expect(parseIndoorBikeData(bytes)).toEqual({ speedKmh: 100, cadenceRpm: 80, distanceM: 300, powerW: 250, heartRate: 140 });
  });

  it('encodes control point commands', () => {
    expect(Array.from(setTargetPower(250))).toEqual([0x05, 0xfa, 0x00]);
    expect(Array.from(setTargetPower(-5))).toEqual([0x05, 0, 0]);
    expect(Array.from(setSimulation(-1.5, 0.004, 0.51))).toEqual([0x11, 0, 0, 0x6a, 0xff, 40, 51]);
    expect(parseControlResponse(Uint8Array.of(0x80, 0x05, 0x01))).toEqual({ op: 5, ok: true, result: 1 });
  });
});

describe('Cycling power', () => {
  it('parses power + crank data and derives cadence', () => {
    const a = parsePowerMeasurement(Uint8Array.of(0x20, 0x00, 0x96, 0x00, 0x0a, 0x00, 0x00, 0x04));
    const b = parsePowerMeasurement(Uint8Array.of(0x20, 0x00, 0x96, 0x00, 0x0b, 0x00, 0xaa, 0x06));
    expect(a).toEqual({ powerW: 150, crankRevs: 10, crankEventTime: 1024 });
    // 1 rev in 682/1024 s ≈ 90 rpm
    expect(cadenceFromCrank(a, b)).toBeCloseTo(90.1, 0);
  });
  it('handles uint16 rollover', () => {
    const a = { powerW: 0, crankRevs: 0xffff, crankEventTime: 0xff00 };
    const b = { powerW: 0, crankRevs: 0x0000, crankEventTime: 0x0100 };
    expect(cadenceFromCrank(a, b)).toBeCloseTo(120, 0);
  });
  it('encodes Wahoo ERG', () => {
    expect(Array.from(wahooSetErg(300))).toEqual([0x42, 0x2c, 0x01]);
  });
});

describe('protobuf', () => {
  it('decodes varints and nested messages', () => {
    const inner = [0x08, 0x01, 0x10, ...varint(200)];
    const f = decodeProtobuf(Uint8Array.of(0x08, ...varint(0xffff), 0x1a, inner.length, ...inner));
    expect(f.get(1)).toEqual([0xffff]);
    const nested = decodeProtobuf(f.get(3)![0] as Uint8Array);
    expect(nested.get(2)).toEqual([200]);
  });
});

describe('Zwift controllers', () => {
  it('identifies devices from manufacturer data', () => {
    expect(zwiftKindFromManufacturerData(bytesToBase64([0x4a, 0x09, 0x09]))).toBe('click');
    expect(zwiftKindFromManufacturerData(bytesToBase64([0x4a, 0x09, 0x08, 0x01]))).toBe('rideLeft');
    expect(zwiftKindFromManufacturerData(bytesToBase64([0x4c, 0x00, 0x09]))).toBeNull();
  });

  it('decodes Click v1: 0 = pressed', () => {
    const plus = parseControllerMessage(Uint8Array.of(0x37, 0x08, 0x00, 0x10, 0x01));
    expect(plus).toEqual({ type: 'buttons', pressed: new Set(['shiftUp']) });
    const none = parseControllerMessage(Uint8Array.of(0x37, 0x08, 0x01, 0x10, 0x01));
    expect(none).toEqual({ type: 'buttons', pressed: new Set() });
  });

  it('decodes Ride / Click v2 inverted button map', () => {
    const allReleased = 0xffff;
    const upRight = allReleased & ~0x1000;
    const ev = parseControllerMessage(Uint8Array.of(0x23, 0x08, ...varint(upRight)));
    expect(ev).toMatchObject({ type: 'buttons', pressed: new Set(['shiftUp']) });
    const dnLeft = parseControllerMessage(Uint8Array.of(0x23, 0x08, ...varint(allReleased & ~0x200)));
    expect(dnLeft).toMatchObject({ type: 'buttons', pressed: new Set(['shiftDown']) });
    const idle = parseControllerMessage(Uint8Array.of(0x23, 0x08, ...varint(allReleased)));
    expect(idle).toMatchObject({ type: 'buttons', pressed: new Set() });
  });

  it('maps the Ride arrow pad up/down to grade changes', () => {
    const press = (bit: number) => parseControllerMessage(Uint8Array.of(0x23, 0x08, ...varint(0xffff & ~bit)));
    expect(press(0x02)).toMatchObject({ type: 'buttons', pressed: new Set(['gradeUp']) });
    expect(press(0x08)).toMatchObject({ type: 'buttons', pressed: new Set(['gradeDown']) });
    expect(press(0x01)).toMatchObject({ type: 'buttons', pressed: new Set() }); // left arrow: unused
  });

  it('decodes Play paddle at full deflection (zigzag sint32)', () => {
    // RightPad ON (0), everything else OFF, analog LR = -100 -> zigzag 199
    const msg = [0x08, 0x00, 0x10, 1, 0x18, 1, 0x20, 1, 0x28, 1, 0x30, 1, 0x38, 1, 0x40, ...varint(199)];
    expect(parseControllerMessage(Uint8Array.of(0x07, ...msg))).toMatchObject({ type: 'buttons', pressed: new Set(['shiftUp']) });
  });

  it('decodes packets captured from a real Zwift Ride', () => {
    const hex = (h: string) => Uint8Array.from(h.split(' ').map((b) => parseInt(b, 16)));
    const paddles = '1a 04 08 00 10 00 1a 04 08 01 10 00 1a 04 08 02 10 00 1a 04 08 03 10 00';
    const ride = (map: string) => parseControllerMessage(hex(`23 08 ${map} ${paddles}`));
    expect(ride('ff ff ff ff 0f')).toMatchObject({ type: 'buttons', pressed: new Set() });
    expect(ride('ff df ff ff 0f')).toMatchObject({ type: 'buttons', pressed: new Set(['shiftUp']) }); // right up
    expect(ride('ff bf ff ff 0f')).toMatchObject({ type: 'buttons', pressed: new Set(['shiftDown']) }); // right down
    expect(ride('ff fd ff ff 0f')).toMatchObject({ type: 'buttons', pressed: new Set(['shiftUp']) }); // left up
    expect(ride('ff fb ff ff 0f')).toMatchObject({ type: 'buttons', pressed: new Set(['shiftDown']) }); // left down
    expect(parseControllerMessage(hex('19 10 4a'))).toEqual({ type: 'battery', percent: 74 });
  });

  it('only vibrates devices with a motor', () => {
    expect(canVibrate('rideLeft')).toBe(true);
    expect(canVibrate('playRight')).toBe(true);
    expect(canVibrate('click')).toBe(false);
    expect(canVibrate('clickV2')).toBe(false);
  });

  it('fires shifts only on press edges', () => {
    const d = new ShiftEdgeDetector();
    expect(d.update(new Set(['shiftUp']))).toEqual(['shiftUp']);
    expect(d.update(new Set(['shiftUp']))).toEqual([]);
    expect(d.update(new Set())).toEqual([]);
    expect(d.update(new Set(['shiftUp']))).toEqual(['shiftUp']);
  });
});

describe('heart rate', () => {
  it('parses 8- and 16-bit measurements', () => {
    expect(parseHeartRate(Uint8Array.of(0x00, 72))).toBe(72);
    expect(parseHeartRate(Uint8Array.of(0x16, 140, 0x10, 0x02))).toBe(140); // uint8 + RR intervals
    expect(parseHeartRate(Uint8Array.of(0x01, 0x2c, 0x01))).toBe(300);
    expect(parseHeartRate(Uint8Array.of(0x00))).toBeNull();
  });
});

describe('full Ride button set for game input', () => {
  const ride = (map: number) => {
    const bytes: number[] = [];
    let v = map;
    while (v > 0x7f) { bytes.push((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
    bytes.push(v);
    return parseControllerMessage(Uint8Array.from([0x23, 0x08, ...bytes]));
  };
  it('reports every held button by name (a clear bit means pressed)', () => {
    const ev = ride(0xffff & ~RIDE_BUTTON_BITS.left & ~RIDE_BUTTON_BITS.a);
    expect(ev.type === 'buttons' && [...(ev.pad ?? [])].sort()).toEqual(['a', 'left']);
  });
  it('turns held state into press and release edges', () => {
    const d = new PadEdgeDetector();
    expect(d.update(new Set(['left']))).toEqual({ pressed: ['left'], released: [] });
    expect(d.update(new Set(['left']))).toEqual({ pressed: [], released: [] });
    expect(d.update(new Set(['up']))).toEqual({ pressed: ['up'], released: ['left'] });
  });
});
