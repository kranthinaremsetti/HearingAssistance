import { NativeModules } from 'react-native';

const { HearingAudio } = NativeModules;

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