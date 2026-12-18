
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';
import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EQ_FREQUENCIES, setEqGains } from '../services/hearingAudio';

const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
};

const SETTINGS_KEY = 'hearingassist_audio_settings';
const PROFILE_KEY = 'hearingassist_audiogram';
const EQ_KEY = 'hearingassist_eq_gains';

const DEFAULT_GAINS = [0, 0, 3, 0, 0, 0, 0];

export default function SettingsScreen() {
  const [noiseReduction, setNoiseReduction] = useState(true);
  const [speechEnhancement, setSpeechEnhancement] = useState(true);
  const [mode, setMode] = useState<'normal' | 'speech'>('normal');
  const [leftConfigured, setLeftConfigured] = useState(false);
  const [rightConfigured, setRightConfigured] = useState(false);

  const [eqGains, setEqGainsState] = useState<number[]>(DEFAULT_GAINS);
  const [eqStatus, setEqStatus] = useState('Loading equalizer...');
  const [eqError, setEqError] = useState('');

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const saved = await AsyncStorage.getItem(SETTINGS_KEY);

        if (saved) {
          const parsed = JSON.parse(saved);
          setNoiseReduction(parsed.noiseReduction ?? true);
          setSpeechEnhancement(parsed.speechEnhancement ?? true);
          setMode(parsed.mode ?? 'normal');
        }

        const profile = await AsyncStorage.getItem(PROFILE_KEY);

        if (profile) {
          const parsed = JSON.parse(profile);

          setLeftConfigured(
            !!parsed.leftEar &&
            Object.values(parsed.leftEar).every(
              value => String(value).trim() !== ''
            )
          );

          setRightConfigured(
            !!parsed.rightEar &&
            Object.values(parsed.rightEar).every(
              value => String(value).trim() !== ''
            )
          );
        }

        const savedGains = await AsyncStorage.getItem(EQ_KEY);

        let gains = DEFAULT_GAINS;

        if (savedGains) {
          const parsedGains = JSON.parse(savedGains);

          if (
            Array.isArray(parsedGains) &&
            parsedGains.length === 7 &&
            parsedGains.every(
              value =>
                typeof value === 'number' &&
                Number.isFinite(value) &&
                value >= -6 &&
                value <= 6
            )
          ) {
            gains = parsedGains;
          }
        }

        setEqGainsState(gains);

        try {
          await setEqGains(gains);
          setEqStatus('Equalizer settings ready');
        } catch (error) {
          setEqStatus('Native audio engine unavailable');
          setEqError(
            error instanceof Error
              ? error.message
              : 'Could not load equalizer settings.'
          );
        }
      } catch (error) {
        console.error('Error loading settings:', error);
      }
    };

    loadSettings();
  }, []);

  const saveSettings = async (
    noise: boolean,
    speech: boolean,
    selectedMode: 'normal' | 'speech'
  ) => {
    try {
      await AsyncStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          noiseReduction: noise,
          speechEnhancement: speech,
          mode: selectedMode,
        })
      );
    } catch (error) {
      console.error('Error saving settings:', error);
    }
  };

  const toggleNoiseReduction = (value: boolean) => {
    setNoiseReduction(value);
    saveSettings(value, speechEnhancement, mode);
  };

  const toggleSpeechEnhancement = (value: boolean) => {
    setSpeechEnhancement(value);
    saveSettings(noiseReduction, value, mode);
  };

  const selectMode = (value: 'normal' | 'speech') => {
    setMode(value);
    saveSettings(noiseReduction, speechEnhancement, value);
  };

  const updateEqGain = (index: number, value: number) => {
    const updated = [...eqGains];
    updated[index] = Math.round(value * 2) / 2;
    setEqGainsState(updated);
  };

  const applyEqGains = async (gains: number[]) => {
    try {
      setEqError('');

      await AsyncStorage.setItem(EQ_KEY, JSON.stringify(gains));
      await setEqGains(gains);

      setEqStatus('Equalizer settings applied');
    } catch (error) {
      setEqStatus('Could not apply equalizer settings');

      setEqError(
        error instanceof Error
          ? error.message
          : 'An error occurred while updating the equalizer.'
      );
    }
  };

  const resetEqualizer = async () => {
    const flatGains = [0, 0, 0, 0, 0, 0, 0];

    setEqGainsState(flatGains);
    await applyEqGains(flatGains);
  };

  const renderToggle = (
    title: string,
    description: string,
    value: boolean,
    onChange: (value: boolean) => void
  ) => (
    <View style={styles.settingRow}>
      <View style={styles.settingInfo}>
        <Text style={styles.settingTitle}>{title}</Text>
        <Text style={styles.settingDescription}>{description}</Text>
      </View>

      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: '#334155', true: '#167E75' }}
        thumbColor={value ? COLORS.primary : '#CBD5E1'}
      />
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.title}>Settings</Text>

        <Text style={styles.subtitle}>
          Manage your personalized hearing preferences.
        </Text>

        <View style={styles.card}>
          <Text style={styles.heading}>Audio Preferences</Text>

          {renderToggle(
            'Noise Reduction',
            'Noise reduction is a planned feature and is not connected to the audio engine yet.',
            noiseReduction,
            toggleNoiseReduction
          )}

          <View style={styles.separator} />

          {renderToggle(
            'Speech Enhancement',
            'Speech enhancement is a planned feature and is not connected to the audio engine yet.',
            speechEnhancement,
            toggleSpeechEnhancement
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.eqHeader}>
            <View style={styles.eqHeaderInfo}>
              <Text style={styles.heading}>Equalizer</Text>
              <Text style={styles.cardDescription}>
                Adjust the gain of each frequency band.
              </Text>
            </View>

            <Pressable
              style={styles.resetButton}
              onPress={resetEqualizer}
            >
              <Text style={styles.resetButtonText}>Reset</Text>
            </Pressable>
          </View>

          <View style={styles.eqScale}>
            <Text style={styles.scaleText}>-6 dB</Text>
            <Text style={styles.scaleText}>0 dB</Text>
            <Text style={styles.scaleText}>+6 dB</Text>
          </View>

          {EQ_FREQUENCIES.map((frequency, index) => (
            <View key={frequency} style={styles.eqBand}>
              <View style={styles.eqBandHeader}>
                <Text style={styles.frequencyText}>
                  {frequency >= 1000
                    ? `${frequency / 1000} kHz`
                    : `${frequency} Hz`}
                </Text>

                <Text style={styles.gainText}>
                  {eqGains[index] > 0 ? '+' : ''}
                  {eqGains[index].toFixed(1)} dB
                </Text>
              </View>

              <Slider
                style={styles.slider}
                minimumValue={-6}
                maximumValue={6}
                step={0.5}
                value={eqGains[index]}
                onValueChange={value => updateEqGain(index, value)}
                onSlidingComplete={() => applyEqGains(eqGains)}
                minimumTrackTintColor={COLORS.primary}
                maximumTrackTintColor="#475569"
                thumbTintColor={COLORS.primary}
              />
            </View>
          ))}

          <Text style={styles.eqStatus}>{eqStatus}</Text>

          {eqError ? (
            <Text style={styles.errorText}>{eqError}</Text>
          ) : null}

          <Text style={styles.eqNote}>
            Changes are sent to the audio engine when you release a slider.
            The available gain range is a prototype control, not a clinically
            calibrated hearing prescription.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.heading}>Processing Mode</Text>

          <Text style={styles.cardDescription}>
            Choose your preferred listening mode.
          </Text>

          <View style={styles.modeContainer}>
            <Pressable
              style={[
                styles.modeButton,
                mode === 'normal' && styles.selectedMode,
              ]}
              onPress={() => selectMode('normal')}
            >
              <Text
                style={[
                  styles.modeText,
                  mode === 'normal' && styles.selectedModeText,
                ]}
              >
                Normal
              </Text>

              <Text style={styles.modeDescription}>
                Balanced listening
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.modeButton,
                mode === 'speech' && styles.selectedMode,
              ]}
              onPress={() => selectMode('speech')}
            >
              <Text
                style={[
                  styles.modeText,
                  mode === 'speech' && styles.selectedModeText,
                ]}
              >
                Speech Focus
              </Text>

              <Text style={styles.modeDescription}>
                Speech-oriented
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.heading}>Audiogram Profiles</Text>

          <View style={styles.statusRow}>
            <Text style={styles.statusTitle}>Left Ear</Text>
            <Text style={styles.statusValue}>
              {leftConfigured ? 'Configured' : 'Not configured'}
            </Text>
          </View>

          <View style={styles.separator} />

          <View style={styles.statusRow}>
            <Text style={styles.statusTitle}>Right Ear</Text>
            <Text style={styles.statusValue}>
              {rightConfigured ? 'Configured' : 'Not configured'}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.heading}>Device Connection</Text>

          <View style={styles.statusRow}>
            <Text style={styles.statusTitle}>Bluetooth Earbuds</Text>
            <Text style={styles.offlineStatus}>Not connected</Text>
          </View>

          <Text style={styles.cardDescription}>
            Bluetooth device detection and connection will be implemented
            in a later stage.
          </Text>
        </View>

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Prototype Settings</Text>

          <Text style={styles.noticeText}>
            The equalizer controls are connected to the native audio engine.
            Noise reduction and speech enhancement are currently interface
            preferences only and do not modify live audio.
          </Text>
        </View>

        <Text style={styles.footer}>
          HEARINGASSIST · AUDIO PREFERENCES
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 20,
    paddingBottom: 35,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.secondary,
    marginTop: 8,
    lineHeight: 20,
  },
  card: {
    marginTop: 20,
    padding: 18,
    borderRadius: 18,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heading: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 16,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  settingInfo: {
    flex: 1,
    paddingRight: 12,
  },
  settingTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  settingDescription: {
    color: COLORS.secondary,
    fontSize: 11,
    marginTop: 5,
    lineHeight: 17,
  },
  separator: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 12,
  },
  cardDescription: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 2,
  },
  eqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  eqHeaderInfo: {
    flex: 1,
    paddingRight: 10,
  },
  resetButton: {
    backgroundColor: '#173B40',
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  resetButtonText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  eqScale: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
    marginBottom: 8,
  },
  scaleText: {
    color: COLORS.secondary,
    fontSize: 10,
  },
  eqBand: {
    marginTop: 12,
  },
  eqBandHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  frequencyText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  gainText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  slider: {
    width: '100%',
    height: 38,
  },
  eqStatus: {
    color: COLORS.primary,
    fontSize: 11,
    marginTop: 12,
    fontWeight: '700',
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 11,
    marginTop: 6,
  },
  eqNote: {
    color: COLORS.secondary,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 12,
  },
  modeContainer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  modeButton: {
    flex: 1,
    padding: 13,
    borderRadius: 13,
    backgroundColor: '#0B1220',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  selectedMode: {
    borderColor: COLORS.primary,
    backgroundColor: '#173B40',
  },
  modeText: {
    color: COLORS.text,
    fontWeight: '700',
    fontSize: 13,
  },
  selectedModeText: {
    color: COLORS.primary,
  },
  modeDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 6,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
  },
  statusValue: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  offlineStatus: {
    color: '#F5B942',
    fontSize: 11,
    fontWeight: '700',
  },
  notice: {
    backgroundColor: '#302A20',
    borderRadius: 15,
    padding: 16,
    marginTop: 18,
  },
  noticeTitle: {
    color: '#F5B942',
    fontWeight: '800',
    fontSize: 13,
  },
  noticeText: {
    color: '#D6C6A6',
    fontSize: 11,
    lineHeight: 18,
    marginTop: 7,
  },
  footer: {
    color: '#64748B',
    fontSize: 9,
    textAlign: 'center',
    letterSpacing: 1,
    marginTop: 25,
  },
});
