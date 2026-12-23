
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';
import { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    EQ_FREQUENCIES,
    setStereoEqGains,
} from '../services/hearingAudio';

const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
};

const AUDIOGRAM_KEY = 'hearingassist_audiogram';
const FITTING_KEY = 'hearingassist_fitting_profile';

type EarThresholds = Record<string, string>;
type Gains = number[];

type Audiogram = {
  leftEar: EarThresholds;
  rightEar: EarThresholds;
};

const DEFAULT_GAINS: Gains = [0, 0, 0, 0, 0, 0, 0];

const isValidGains = (value: unknown): value is Gains =>
  Array.isArray(value) &&
  value.length === EQ_FREQUENCIES.length &&
  value.every(
    item =>
      typeof item === 'number' &&
      Number.isFinite(item) &&
      item >= -6 &&
      item <= 6,
  );

const getThreshold = (value: unknown): number | null => {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  if (String(value).trim() === '') return null;

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < -10 || parsed > 120) {
    return null;
  }

  return parsed;
};

// Experimental prototype mapping only.
// This is NOT NAL-NL2, DSL, or a clinically validated prescription.
const calculateExperimentalGains = (
  thresholds: EarThresholds,
): Gains | null => {
  const gains: Gains = [];

  for (const frequency of EQ_FREQUENCIES) {
    const threshold = getThreshold(thresholds[String(frequency)]);

    if (threshold === null) {
      return null;
    }

    const experimentalGain = Math.max(
      0,
      Math.min(6, (threshold - 20) * 0.08),
    );

    gains.push(Math.round(experimentalGain * 2) / 2);
  }

  return gains;
};

const formatFrequency = (frequency: number) =>
  frequency >= 1000
    ? `${frequency / 1000} kHz`
    : `${frequency} Hz`;

export default function HearingProfileScreen() {
  const [audiogram, setAudiogram] = useState<Audiogram | null>(null);
  const [leftGains, setLeftGains] = useState<Gains>([
    ...DEFAULT_GAINS,
  ]);
  const [rightGains, setRightGains] = useState<Gains>([
    ...DEFAULT_GAINS,
  ]);
  const [selectedEar, setSelectedEar] = useState<'left' | 'right'>('left');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState('');
  const [profileExists, setProfileExists] = useState(false);
  const [generatedFromAudiogram, setGeneratedFromAudiogram] =
    useState(false);

  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      try {
        const [savedAudiogram, savedFitting] = await Promise.all([
          AsyncStorage.getItem(AUDIOGRAM_KEY),
          AsyncStorage.getItem(FITTING_KEY),
        ]);

        if (!mounted) return;

        if (savedAudiogram) {
          const parsed = JSON.parse(savedAudiogram);

          if (parsed.leftEar && parsed.rightEar) {
            setAudiogram(parsed);
          }
        }

        if (savedFitting) {
          const parsed = JSON.parse(savedFitting);

          if (
            isValidGains(parsed.leftGains) &&
            isValidGains(parsed.rightGains)
          ) {
            setLeftGains(parsed.leftGains);
            setRightGains(parsed.rightGains);
            setProfileExists(true);
            setGeneratedFromAudiogram(
              parsed.basedOnAudiogram === true,
            );
          }
        }
      } catch (error) {
        console.error('Unable to load hearing profile:', error);

        if (mounted) {
          setMessage('Could not load the saved hearing profile.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadData();

    return () => {
      mounted = false;
    };
  }, []);

  const updateGain = (index: number, value: number) => {
    const rounded = Math.round(value * 2) / 2;

    if (selectedEar === 'left') {
      setLeftGains(previous =>
        previous.map((gain, i) => (i === index ? rounded : gain)),
      );
    } else {
      setRightGains(previous =>
        previous.map((gain, i) => (i === index ? rounded : gain)),
      );
    }

    setProfileExists(false);
    setMessage('Adjustment changed. Save the profile before applying it.');
  };

  const generateFromAudiogram = () => {
    if (!audiogram) {
      setMessage('Save an audiogram before generating adjustments.');
      return;
    }

    try {
      setGenerating(true);
      setMessage('');

      const calculatedLeft = calculateExperimentalGains(
        audiogram.leftEar,
      );

      const calculatedRight = calculateExperimentalGains(
        audiogram.rightEar,
      );

      if (!calculatedLeft || !calculatedRight) {
        setMessage(
          'Some audiogram values are missing or invalid. Complete all seven frequencies for both ears and save the audiogram again.',
        );
        return;
      }

      setLeftGains(calculatedLeft);
      setRightGains(calculatedRight);
      setGeneratedFromAudiogram(true);
      setProfileExists(false);

      setMessage(
        'Experimental adjustments generated for both ears. Review the values, then save your profile before applying it.',
      );
    } catch (error) {
      console.error('Unable to generate adjustments:', error);
      setMessage('Could not generate adjustments from the audiogram.');
    } finally {
      setGenerating(false);
    }
  };

  const saveProfile = async () => {
    if (!audiogram) {
      setMessage('Save a complete audiogram before creating a fitting profile.');
      return;
    }

    try {
      setSaving(true);
      setMessage('');

      const fittingProfile = {
        leftGains,
        rightGains,
        basedOnAudiogram: generatedFromAudiogram,
        updatedAt: new Date().toISOString(),
      };

      await AsyncStorage.setItem(
        FITTING_KEY,
        JSON.stringify(fittingProfile),
      );

      setProfileExists(true);
      setMessage('Hearing fitting profile saved successfully.');
    } catch (error) {
      console.error('Unable to save fitting profile:', error);
      setMessage('Could not save the fitting profile.');
    } finally {
      setSaving(false);
    }
  };

  const applyProfile = async () => {
    if (!profileExists) {
      setMessage('Save the fitting profile before applying it.');
      return;
    }

    try {
      setApplying(true);
      setMessage('');

      await setStereoEqGains(leftGains, rightGains);

      setMessage(
        'Left and right adjustments sent to the stereo audio engine.',
      );
    } catch (error) {
      console.error('Unable to apply fitting profile:', error);

      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not apply fitting adjustments.',
      );
    } finally {
      setApplying(false);
    }
  };

  const resetSelectedEar = () => {
    if (selectedEar === 'left') {
      setLeftGains([...DEFAULT_GAINS]);
    } else {
      setRightGains([...DEFAULT_GAINS]);
    }

    setProfileExists(false);
    setMessage('Selected ear reset. Save the profile to keep this change.');
  };

  const currentGains =
    selectedEar === 'left' ? leftGains : rightGains;

  const currentThresholds =
    selectedEar === 'left'
      ? audiogram?.leftEar
      : audiogram?.rightEar;

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>
            Loading hearing profile...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.heading}>Hearing Profile</Text>

        <Text style={styles.subtitle}>
          Review your audiogram and manage separate fitting adjustments
          for each ear.
        </Text>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Audiogram data</Text>

          {audiogram ? (
            <>
              <Text style={styles.successText}>
                Audiogram data found
              </Text>

              <Text style={styles.infoText}>
                Your saved left and right ear thresholds are displayed
                below. These are measurement values, not audio gain
                settings.
              </Text>

              <View style={styles.thresholdHeader}>
                <Text style={styles.thresholdHeading}>Frequency</Text>
                <Text style={styles.thresholdHeading}>Threshold</Text>
              </View>

              {EQ_FREQUENCIES.map(frequency => {
                const value =
                  currentThresholds?.[String(frequency)] ?? '--';

                return (
                  <View key={frequency} style={styles.thresholdRow}>
                    <Text style={styles.frequencyText}>
                      {formatFrequency(frequency)}
                    </Text>

                    <Text style={styles.thresholdValue}>
                      {value} dB HL
                    </Text>
                  </View>
                );
              })}
            </>
          ) : (
            <Text style={styles.warningText}>
              No saved audiogram was found. Complete and save the
              Audiogram screen first.
            </Text>
          )}
        </View>

        <View style={styles.generateCard}>
          <Text style={styles.sectionTitle}>
            Audiogram-based adjustments
          </Text>

          <Text style={styles.infoText}>
            Generate separate experimental EQ targets from the saved
            thresholds for your left and right ears. The prototype
            mapping is limited to 0 to +6 dB and is not a clinical
            hearing-aid prescription.
          </Text>

          <Pressable
            style={[
              styles.generateButton,
              (!audiogram || generating) && styles.disabledButton,
            ]}
            disabled={!audiogram || generating}
            onPress={generateFromAudiogram}
          >
            <Text style={styles.generateButtonText}>
              {generating
                ? 'Generating...'
                : 'Generate Adjustments from Audiogram'}
            </Text>
          </Pressable>

          {generatedFromAudiogram && (
            <Text style={styles.successText}>
              Adjustments generated from audiogram data
            </Text>
          )}
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>
            Fitting adjustments
          </Text>

          <Text style={styles.infoText}>
            Review the seven EQ targets for each ear. You can also
            adjust them manually.
          </Text>

          <View style={styles.earSelector}>
            <Pressable
              style={[
                styles.earButton,
                selectedEar === 'left' && styles.selectedEarButton,
              ]}
              onPress={() => setSelectedEar('left')}
            >
              <Text
                style={[
                  styles.earButtonText,
                  selectedEar === 'left' && styles.selectedEarText,
                ]}
              >
                Left Ear
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.earButton,
                selectedEar === 'right' && styles.selectedEarButton,
              ]}
              onPress={() => setSelectedEar('right')}
            >
              <Text
                style={[
                  styles.earButtonText,
                  selectedEar === 'right' && styles.selectedEarText,
                ]}
              >
                Right Ear
              </Text>
            </Pressable>
          </View>

          {EQ_FREQUENCIES.map((frequency, index) => (
            <View key={frequency} style={styles.gainRow}>
              <View style={styles.gainHeader}>
                <Text style={styles.frequencyText}>
                  {formatFrequency(frequency)}
                </Text>

                <Text style={styles.gainValue}>
                  {currentGains[index] > 0 ? '+' : ''}
                  {currentGains[index].toFixed(1)} dB
                </Text>
              </View>

              <Slider
                minimumValue={-6}
                maximumValue={6}
                step={0.5}
                value={currentGains[index]}
                minimumTrackTintColor={COLORS.primary}
                maximumTrackTintColor="#334155"
                thumbTintColor={COLORS.primary}
                onValueChange={value => updateGain(index, value)}
              />

              <View style={styles.sliderLabels}>
                <Text style={styles.sliderLabel}>-6 dB</Text>
                <Text style={styles.sliderLabel}>0 dB</Text>
                <Text style={styles.sliderLabel}>+6 dB</Text>
              </View>
            </View>
          ))}

          <Pressable
            style={styles.resetButton}
            onPress={resetSelectedEar}
          >
            <Text style={styles.resetButtonText}>
              Reset {selectedEar === 'left' ? 'Left' : 'Right'} Ear
            </Text>
          </Pressable>
        </View>

        <View style={styles.resultsCard}>
          <Text style={styles.sectionTitle}>
            Generated EQ targets
          </Text>

          <Text style={styles.infoText}>
            These are the exact gain values currently prepared for
            the stereo audio engine.
          </Text>

          <View style={styles.thresholdHeader}>
            <Text style={styles.thresholdHeading}>Frequency</Text>
            <Text style={styles.thresholdHeading}>Left</Text>
            <Text style={styles.thresholdHeading}>Right</Text>
          </View>

          {EQ_FREQUENCIES.map((frequency, index) => (
            <View key={frequency} style={styles.resultRow}>
              <Text style={styles.frequencyText}>
                {formatFrequency(frequency)}
              </Text>

              <Text style={styles.resultValue}>
                {leftGains[index] > 0 ? '+' : ''}
                {leftGains[index].toFixed(1)} dB
              </Text>

              <Text style={styles.resultValue}>
                {rightGains[index] > 0 ? '+' : ''}
                {rightGains[index].toFixed(1)} dB
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>
            Important safety note
          </Text>

          <Text style={styles.warningText}>
            These controls are experimental tone adjustments, not a
            clinically prescribed hearing-aid fitting. Audiogram
            thresholds in dB HL cannot be directly converted into
            equalizer gain in dB. This prototype uses an arbitrary
            bounded mapping for demonstration only. It does not
            implement NAL-NL2 or DSL. Use audiologist guidance and
            keep playback at a comfortable, low volume.
          </Text>
        </View>

        <Pressable
          style={[
            styles.primaryButton,
            (!audiogram || saving) && styles.disabledButton,
          ]}
          disabled={!audiogram || saving}
          onPress={saveProfile}
        >
          <Text style={styles.primaryButtonText}>
            {saving ? 'Saving...' : 'Save Hearing Profile'}
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.applyButton,
            (!profileExists || applying) && styles.disabledButton,
          ]}
          disabled={!profileExists || applying}
          onPress={applyProfile}
        >
          <Text style={styles.applyButtonText}>
            {applying ? 'Applying...' : 'Apply to Audio Engine'}
          </Text>
        </Pressable>

        {message !== '' && (
          <View style={styles.messageCard}>
            <Text style={styles.messageText}>{message}</Text>
          </View>
        )}

        <Text style={styles.footer}>
          HEARINGASSIST · HEARING PROFILE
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
    paddingBottom: 40,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: COLORS.secondary,
    marginTop: 12,
  },
  heading: {
    color: COLORS.text,
    fontSize: 27,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 22,
  },
  sectionCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
    marginBottom: 18,
  },
  generateCard: {
    backgroundColor: '#142B36',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#27645F',
    padding: 17,
    marginBottom: 18,
  },
  resultsCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
    marginBottom: 18,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 10,
  },
  infoText: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
    marginBottom: 12,
  },
  successText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },
  warningText: {
    color: '#E8C98D',
    fontSize: 12,
    lineHeight: 19,
  },
  thresholdHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: 10,
    marginTop: 12,
  },
  thresholdHeading: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '700',
  },
  thresholdRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  frequencyText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
  },
  thresholdValue: {
    color: COLORS.secondary,
    fontSize: 13,
  },
  earSelector: {
    flexDirection: 'row',
    backgroundColor: '#0B1220',
    padding: 4,
    borderRadius: 12,
    marginTop: 12,
    marginBottom: 18,
  },
  earButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: 'center',
  },
  selectedEarButton: {
    backgroundColor: COLORS.primary,
  },
  earButtonText: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  selectedEarText: {
    color: '#071923',
  },
  gainRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  gainHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gainValue: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  sliderLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sliderLabel: {
    color: COLORS.secondary,
    fontSize: 10,
  },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  resultValue: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '700',
    minWidth: 48,
    textAlign: 'right',
  },
  generateButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
  },
  generateButtonText: {
    color: '#071923',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  resetButton: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 16,
  },
  resetButtonText: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  warningCard: {
    backgroundColor: '#302A20',
    borderRadius: 15,
    padding: 16,
    marginBottom: 18,
  },
  warningTitle: {
    color: '#F5B942',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 7,
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 13,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#071923',
    fontSize: 14,
    fontWeight: '800',
  },
  applyButton: {
    backgroundColor: '#1C3448',
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 13,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 12,
  },
  applyButtonText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.45,
  },
  messageCard: {
    backgroundColor: '#20354C',
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  messageText: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 19,
  },
  footer: {
    color: '#64748B',
    fontSize: 9,
    textAlign: 'center',
    letterSpacing: 1,
    marginTop: 25,
  },
});
