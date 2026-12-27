
import { NativeModules } from 'react-native';

const { HearingAudio } = NativeModules;

const EQ_BAND_COUNT = 9;
const MIN_GAIN = -12;
const MAX_GAIN = 12;

export const EQ_FREQUENCIES = [
  250,
  500,
  1000,
  1500,
  2000,
  3000,
  4000,
  6000,
  8000,
];

export type EqGains = number[];
export type WDRCParameters = {
  kneePoint: number;
  ratio: number;
  maxGain: number;
  attack: number;
  release: number;
};
export type OutputDevice = {
  id: number;
  name: string;
  type: string;
};
const validateGains = (gains: EqGains): void => {
  if (!Array.isArray(gains) || gains.length !== EQ_BAND_COUNT) {
    throw new Error('Exactly nine EQ gain values are required.');
  }

  const valid = gains.every(
    gain =>
      Number.isFinite(gain) &&
      gain >= MIN_GAIN &&
      gain <= MAX_GAIN,
  );

  if (!valid) {
    throw new Error('EQ gains must be between -12 dB and +12 dB.');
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

export const setWDRCEnabled = async (
  enabled: boolean,
): Promise<string> => {
  checkModule();
  return await HearingAudio.setWDRCEnabled(enabled);
};

export const setWDRCParameters = async (
  params: WDRCParameters,
): Promise<string> => {
  checkModule();

  const { kneePoint, ratio, maxGain, attack, release } = params;

  const values = [kneePoint, ratio, maxGain, attack, release];

if (
  !values.every(Number.isFinite) ||
  kneePoint < -50 || kneePoint > -20 ||
  ratio < 1 || ratio > 4 ||
  maxGain < 0 || maxGain > 12 ||
  attack < 5 || attack > 50 ||
  release < 50 || release > 300
) {
    throw new Error('WDRC parameters are outside allowed ranges.');
  }

  return await HearingAudio.setWDRCParameters(
    kneePoint,
    ratio,
    maxGain,
    attack,
    release,
  );
};
export const getOutputDevice = async (): Promise<OutputDevice | null> => {
  checkModule();
  return await HearingAudio.getOutputDevice();
};