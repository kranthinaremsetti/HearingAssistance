
import { NativeModules } from 'react-native';

const { HearingAudio } = NativeModules;

const EQ_BAND_COUNT = 7;
const MIN_GAIN = -6;
const MAX_GAIN = 6;

export const EQ_FREQUENCIES = [
  250,
  500,
  1000,
  2000,
  4000,
  6000,
  8000,
];

export type EqGains = number[];

const validateGains = (gains: EqGains): void => {
  if (gains.length !== EQ_BAND_COUNT) {
    throw new Error('Exactly seven EQ gain values are required.');
  }

  const valid = gains.every(
    gain =>
      Number.isFinite(gain) &&
      gain >= MIN_GAIN &&
      gain <= MAX_GAIN,
  );

  if (!valid) {
    throw new Error('EQ gains must be between -6 dB and +6 dB.');
  }
};

const checkModule = (): void => {
  if (!HearingAudio) {
    throw new Error('Native HearingAudio module is unavailable.');
  }
};

export const startHearingAudio = async (): Promise<string> => {
  checkModule();
  return await HearingAudio.start();
};

export const stopHearingAudio = async (): Promise<string> => {
  checkModule();
  return await HearingAudio.stop();
};

// Existing API: applies the same EQ to both ears.
export const setEqGains = async (
  gains: EqGains,
): Promise<string> => {
  checkModule();
  validateGains(gains);

  return await HearingAudio.setEqGains(gains);
};

// New API: applies separate EQ settings to each ear.
export const setStereoEqGains = async (
  leftGains: EqGains,
  rightGains: EqGains,
): Promise<string> => {
  checkModule();

  validateGains(leftGains);
  validateGains(rightGains);

  return await HearingAudio.setStereoEqGains(
    leftGains,
    rightGains,
  );
};

export const hasAudioError = async (): Promise<boolean> => {
  checkModule();
  return await HearingAudio.hasAudioError();
};

export const setNoiseReductionEnabled = async (
  enabled: boolean,
): Promise<string> => {
  checkModule();
  return await HearingAudio.setNoiseReductionEnabled(enabled);
};