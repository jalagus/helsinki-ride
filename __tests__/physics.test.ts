import {
  DEFAULT_RIDER, GEAR_RATIOS, RatioEstimator, measuredRatio, powerForSpeed, simParams,
  speedFromCadence, targetPower,
} from '../src/sim/physics';

describe('physics', () => {
  it('gives plausible flat-road numbers', () => {
    const v = speedFromCadence(90, 13); // ratio 2.82
    expect(v * 3.6).toBeCloseTo(32.1, 0);
    const p = powerForSpeed(v, 0);
    expect(p).toBeGreaterThan(150);
    expect(p).toBeLessThan(200);
  });
  it('a harder gear needs more power at the same cadence', () => {
    for (let g = 1; g < GEAR_RATIOS.length; g++) {
      expect(targetPower(85, g, 0)).toBeGreaterThan(targetPower(85, g - 1, 0));
    }
  });
  it('climbing costs more than flat; zero cadence costs nothing', () => {
    expect(targetPower(80, 8, 6)).toBeGreaterThan(targetPower(80, 8, 0));
    expect(targetPower(0, 8, 6)).toBe(0);
    expect(powerForSpeed(5, -20, DEFAULT_RIDER)).toBe(0);
  });
});

describe('simulation mode with virtual gears', () => {
  // Power the trainer generates at flywheel speed v with the given sim params
  // (same road model, trainer assumes the rider's mass).
  const m = DEFAULT_RIDER.riderKg + DEFAULT_RIDER.bikeKg;
  const trainerPower = (v: number, p: ReturnType<typeof simParams>) => {
    const th = Math.atan(p.gradePct / 100);
    return (m * 9.81 * (p.crr * Math.cos(th) + Math.sin(th)) + p.cwKgM * v * v) * v;
  };

  it('makes the trainer produce road power at the virtual speed', () => {
    const physical = 3.0;
    const full = { ...DEFAULT_RIDER, gradeFeel: 1 };
    for (const gear of [6, 12, 18]) {
      for (const grade of [0, 4]) {
        const p = simParams(gear, grade, physical, full);
        const vp = 6; // flywheel speed, m/s
        const vv = vp * (GEAR_RATIOS[gear] / physical);
        expect(trainerPower(vp, p)).toBeCloseTo(powerForSpeed(vv, grade), -0.5); // within ~±1.5 W
      }
    }
  });

  it('a harder virtual gear gives more resistance at the same flywheel speed', () => {
    const lo = simParams(8, 2, 3), hi = simParams(16, 2, 3);
    expect(hi.gradePct).toBeGreaterThan(lo.gradePct);
    expect(hi.cwKgM).toBeGreaterThan(lo.cwKgM);
  });

  it('difficulty scales climbs and drag but not descents', () => {
    const hard = { ...DEFAULT_RIDER, difficulty: 1.5 };
    expect(simParams(12, 5, 3, hard).gradePct).toBeCloseTo(simParams(12, 5, 3).gradePct * 1.5);
    expect(simParams(12, -5, 3, hard).gradePct).toBeCloseTo(simParams(12, -5, 3).gradePct);
  });

  it('sends half the gradient by default, like Zwift trainer difficulty', () => {
    const half = simParams(12, 4, 3);
    const full = simParams(12, 4, 3, { ...DEFAULT_RIDER, gradeFeel: 1 });
    expect(half.gradePct).toBeCloseTo(full.gradePct / 2);
    expect(simParams(12, 4, 3, { ...DEFAULT_RIDER, gradeFeel: 0 }).gradePct).toBe(0);
  });

  it('respects FTMS field limits', () => {
    const p = simParams(23, 30, 1.2, { ...DEFAULT_RIDER, difficulty: 2 });
    expect(p.crr).toBeLessThanOrEqual(0.0255);
    expect(p.cwKgM).toBeLessThanOrEqual(2.55);
    expect(p.gradePct).toBeLessThanOrEqual(40);
  });

  it('estimates the chain ratio from trainer speed and cadence (real KICKR samples)', () => {
    // Captured: 20.06 km/h at 53 rpm, 19.93 at 52, 19.46 at 52, 19.36 at 51
    const est = new RatioEstimator();
    for (const [kmh, rpm] of [[20.06, 53], [19.93, 52], [19.46, 52], [19.36, 51], [20.04, 52], [19.61, 53]]) {
      for (let i = 0; i < 3; i++) est.update(measuredRatio(kmh, rpm));
    }
    expect(est.value).toBeGreaterThan(2.9);
    expect(est.value).toBeLessThan(3.1);
    expect(measuredRatio(5, 20)).toBeNull(); // too slow to trust
  });
});

