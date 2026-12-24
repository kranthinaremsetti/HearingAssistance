
export const NAL_R_FREQUENCIES = [
  250,
  500,
  1000,
  1500,
  2000,
  3000,
  4000,
  6000,
  8000,
] as const;

export const CONVENTIONAL_NAL_R_FREQUENCIES = [
  250,
  500,
  1000,
  1500,
  2000,
  3000,
  4000,
  6000,
] as const;

export type NalRTargets = {
  correctionFactor: number;
  targets: Record<number, number>;
};

type EarThresholds = Record<string, string | number>;

const NAL_R_CONSTANTS: Record<number, number> = {
  250: -17,
  500: -8,
  1000: 1,
  1500: 1,
  2000: -1,
  3000: -2,
  4000: -2,
  6000: -2,
  8000: -2,
};

const getThreshold = (
  thresholds: EarThresholds,
  frequency: number
): number | null => {
  const rawValue = thresholds[String(frequency)];

  if (
    rawValue === undefined ||
    String(rawValue).trim() === ''
  ) {
    return null;
  }

  const value = Number(rawValue);

  if (
    !Number.isFinite(value) ||
    value < -10 ||
    value > 120
  ) {
    return null;
  }

  return value;
};

export const calculateNalRTargets = (
  thresholds: EarThresholds
): NalRTargets | null => {
  const h500 = getThreshold(thresholds, 500);
  const h1000 = getThreshold(thresholds, 1000);
  const h2000 = getThreshold(thresholds, 2000);

  if (
    h500 === null ||
    h1000 === null ||
    h2000 === null
  ) {
    return null;
  }

  const correctionFactor =
    0.05 * (h500 + h1000 + h2000);

  const targets: Record<number, number> = {};

  for (const frequency of NAL_R_FREQUENCIES) {
    const threshold = getThreshold(thresholds, frequency);

    if (threshold === null) {
      return null;
    }

    const target =
      correctionFactor +
      0.31 * threshold +
      NAL_R_CONSTANTS[frequency];

    targets[frequency] = Number(target.toFixed(1));
  }

  return {
    correctionFactor: Number(correctionFactor.toFixed(1)),
    targets,
  };
};


export const NAL_R_EQ_FREQUENCIES = [
  250,
  500,
  1000,
  1500,
  2000,
  3000,
  4000,
  6000,
  8000,
] as const;

export const convertNalRToRelativeEq = (
  targets: Record<number, number>
): Record<number, number> | null => {
  const referenceTarget = targets[1000];

  if (!Number.isFinite(referenceTarget)) {
    return null;
  }

  const eqGains: Record<number, number> = {};

  for (const frequency of NAL_R_EQ_FREQUENCIES) {
    const target = targets[frequency];

    if (!Number.isFinite(target)) {
      return null;
    }

    eqGains[frequency] = Number(
      (target - referenceTarget).toFixed(1)
    );
  }

  return eqGains;
};
