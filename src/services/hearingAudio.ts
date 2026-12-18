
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

export const startHearingAudio = async (): Promise<string> => {
  if (!HearingAudio) {
    throw new Error('Native HearingAudio module is unavailable.');
  }

  return await HearingAudio.start();
};

export const stopHearingAudio = async (): Promise<string> => {
  if (!HearingAudio) {
    throw new Error('Native HearingAudio module is unavailable.');
  }

  return await HearingAudio.stop();
};

export const setEqGains = async (
  gains: EqGains,
): Promise<string> => {
  if (!HearingAudio) {
    throw new Error('Native HearingAudio module is unavailable.');
  }

  if (gains.length !== EQ_BAND_COUNT) {
    throw new Error('Exactly seven EQ gain values are required.');
  }

  const validGains = gains.every(
    gain =>
      Number.isFinite(gain) &&
      gain >= MIN_GAIN &&
      gain <= MAX_GAIN,
  );

  if (!validGains) {
    throw new Error('EQ gains must be between -6 dB and +6 dB.');
  }

  return await HearingAudio.setEqGains(gains);
};
