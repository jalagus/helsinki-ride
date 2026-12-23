// Virtual drivetrain and road physics. These drive the trainer in ERG mode and
// give the speed and distance shown in the app, like a smart trainer with
// virtual shifting.

/**
 * 24-speed virtual drivetrain, as overall ratios. Same table Zwift sends to
 * trainers with built-in virtual shifting (gear 12 = 2.40 is the start gear).
 */
export const GEAR_RATIOS = [
  0.75, 0.87, 0.99, 1.11, 1.23, 1.38, 1.53, 1.68, 1.86, 2.04, 2.22, 2.4,
  2.61, 2.82, 3.03, 3.24, 3.49, 3.74, 3.99, 4.24, 4.54, 4.84, 5.14, 5.49,
];
export const DEFAULT_GEAR = 11; // index into GEAR_RATIOS (ratio 2.40)

export interface RiderParams {
  riderKg: number;
  bikeKg: number;
  wheelCircumferenceM: number; // 700x25c ≈ 2.105
  cda: number;
  crr: number;
  /** Multiplies all resistance. 1 = realistic road physics. */
  difficulty: number;
  /** Fraction of the gradient sent to the trainer, like Zwift's "Trainer Difficulty" (default 50%). */
  gradeFeel: number;
  /** For heart-rate zones (max HR ≈ 220 − age). */
  age: number;
  /** Measured max heart rate; 0 = estimate from age. */
  maxHr: number;
}

export const DEFAULT_RIDER: RiderParams = {
  riderKg: 75,
  bikeKg: 9,
  wheelCircumferenceM: 2.105,
  cda: 0.32,
  crr: 0.004,
  difficulty: 1,
  gradeFeel: 0.5,
  age: 35,
  maxHr: 0,
};

const G = 9.81;
const RHO = 1.225;

export function clampGear(i: number) {
  return Math.max(0, Math.min(GEAR_RATIOS.length - 1, i));
}

/** Road speed in m/s for a cadence in a given virtual gear. */
export function speedFromCadence(cadenceRpm: number, gear: number, p: RiderParams = DEFAULT_RIDER): number {
  return (Math.max(0, cadenceRpm) / 60) * GEAR_RATIOS[clampGear(gear)] * p.wheelCircumferenceM;
}

/** Power in watts needed to hold speed v (m/s) on a grade (percent). */
export function powerForSpeed(v: number, gradePct: number, p: RiderParams = DEFAULT_RIDER): number {
  const m = p.riderKg + p.bikeKg;
  const theta = Math.atan(gradePct / 100);
  const rolling = p.crr * m * G * Math.cos(theta);
  const gravity = m * G * Math.sin(theta);
  const aero = 0.5 * RHO * p.cda * v * v;
  return Math.max(0, (rolling + gravity + aero) * v);
}

/** Power target for ERG mode from current cadence, virtual gear and grade. */
export function targetPower(cadenceRpm: number, gear: number, gradePct: number, p: RiderParams = DEFAULT_RIDER): number {
  return powerForSpeed(speedFromCadence(cadenceRpm, gear, p), gradePct, p);
}

// ---------------------------------------------------------------------------
// Simulation mode with virtual gears
//
// In FTMS simulation mode the trainer computes resistance from its own
// flywheel speed v_p, which follows the PHYSICAL chain ratio r_p. A virtual
// gear r_v means the road speed should be v_v = k * v_p, where k = r_v / r_p.
// Road power at v_v is
//   P = m g (crr + s) * k v_p  +  cw * k^3 v_p^3
// so the trainer produces the right power at every instant if we send it
//   crr' = k crr,  grade' = k s,  cw' = k^3 cw.
// The trainer applies this with no feedback loop, so it can't oscillate the
// way ERG targets recomputed from cadence did.

export const DEFAULT_PHYSICAL_RATIO = 2.75; // until measured; ~50x18

export interface SimParams {
  gradePct: number;
  crr: number;
  cwKgM: number;
}

// FTMS field limits: crr is uint8 x 0.0001, cw is uint8 x 0.01 kg/m.
const CRR_MAX = 0.0255;
const CW_MIN = 0.01;
const CW_MAX = 2.55;

export function simParams(gear: number, gradePct: number, physicalRatio: number, p: RiderParams = DEFAULT_RIDER): SimParams {
  const k = GEAR_RATIOS[clampGear(gear)] / physicalRatio;
  const d = p.difficulty > 0 ? p.difficulty : 1;
  const cw = 0.5 * RHO * p.cda;
  // Downhill grades aren't scaled by difficulty, so "harder" never means faster descents.
  const feel = p.gradeFeel >= 0 ? p.gradeFeel : 0.5;
  const grade = gradePct * feel * k * (gradePct > 0 ? d : 1);
  return {
    gradePct: Math.max(-40, Math.min(40, grade)),
    crr: Math.min(CRR_MAX, p.crr * k * d),
    cwKgM: Math.max(CW_MIN, Math.min(CW_MAX, cw * k ** 3 * d)),
  };
}

/** Physical chain ratio implied by trainer flywheel speed and cadence. */
export function measuredRatio(trainerSpeedKmh: number, cadenceRpm: number, p: RiderParams = DEFAULT_RIDER): number | null {
  if (cadenceRpm < 40 || trainerSpeedKmh < 8) return null; // too noisy when slow
  const r = trainerSpeedKmh / 3.6 / ((cadenceRpm / 60) * p.wheelCircumferenceM);
  return r >= 1 && r <= 6 ? r : null;
}

/**
 * Smooths the physical-ratio estimate. Converges quickly at first, then slowly
 * so cadence noise doesn't make the resistance wobble. A big sustained change
 * (the rider moved the chain) re-enters fast mode.
 */
export class RatioEstimator {
  value: number;
  private samples = 0;
  private offCount = 0;
  constructor(initial = DEFAULT_PHYSICAL_RATIO) {
    this.value = initial;
  }
  update(r: number | null): number {
    if (r == null) return this.value;
    if (Math.abs(r - this.value) / this.value > 0.12) {
      if (++this.offCount >= 5) this.samples = 0; // chain moved
    } else {
      this.offCount = 0;
    }
    const alpha = this.samples < 10 ? 0.3 : 0.03;
    this.value += alpha * (r - this.value);
    this.samples++;
    return this.value;
  }
}
