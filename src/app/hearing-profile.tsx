
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';
import { router } from 'expo-router';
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
import {
  NAL_R_FREQUENCIES,
  calculateNalRTargets,
  convertNalRToRelativeEq,
} from '../services/nalR';

const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  inner: '#101A2A',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
  blue: '#38A8F0',
  red: '#EF777D',
  warning: '#F5B942',
};

const AUDIOGRAM_KEY = 'hearingassist_audiogram';
const FITTING_KEY = 'hearingassist_fitting_profile';
const NAL_R_EQ_SCALE = 0.25;

type EarThresholds = Record<string, string>;
type Gains = number[];

type Audiogram = {
  leftEar: EarThresholds;
  rightEar: EarThresholds;
};

const DEFAULT_GAINS: Gains = [0, 0, 0, 0, 0, 0, 0, 0, 0];

const isValidGains = (value: unknown): value is Gains =>
  Array.isArray(value) &&
  value.length === EQ_FREQUENCIES.length &&
  value.every(
    item =>
      typeof item === 'number' &&
      Number.isFinite(item) &&
      item >= -12 &&
      item <= 12,
  );

const migrateGains = (value: unknown): Gains | null => {
  if (isValidGains(value)) return value;

  if (
    Array.isArray(value) &&
    value.length === 7 &&
    value.every(
      item =>
        typeof item === 'number' &&
        Number.isFinite(item) &&
        item >= -12 &&
        item <= 12,
    )
  ) {
    return [
      value[0],
      value[1],
      value[2],
      0,
      value[3],
      0,
      value[4],
      value[5],
      value[6],
    ];
  }

  return null;
};

const formatFrequency = (frequency: number) =>
  frequency >= 1000
    ? `${frequency / 1000} kHz`
    : `${frequency} Hz`;

const isCompleteAudiogram = (data: Audiogram | null) => {
  if (!data?.leftEar || !data?.rightEar) return false;

  return [data.leftEar, data.rightEar].every(ear =>
    NAL_R_FREQUENCIES.every(frequency => {
      const raw = ear[String(frequency)];

      if (raw === undefined || raw === null || String(raw).trim() === '') {
        return false;
      }

      const value = Number(raw);

      return (
        Number.isInteger(value) &&
        value >= -10 &&
        value <= 120
      );
    }),
  );
};

export default function HearingProfileScreen() {
  const [audiogram, setAudiogram] = useState<Audiogram | null>(null);

  const [leftGains, setLeftGains] = useState<Gains>([...DEFAULT_GAINS]);
  const [rightGains, setRightGains] = useState<Gains>([...DEFAULT_GAINS]);

  const [basedOnAudiogram, setBasedOnAudiogram] = useState(false);
  const [selectedEar, setSelectedEar] = useState<'left' | 'right'>('left');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [message, setMessage] = useState('');
  const [profileExists, setProfileExists] = useState(false);

  const [nalRLeftTargets, setNalRLeftTargets] =
    useState<Record<number, number> | null>(null);

  const [nalRRightTargets, setNalRRightTargets] =
    useState<Record<number, number> | null>(null);

  const [nalRLeftCorrectionFactor, setNalRLeftCorrectionFactor] =
    useState<number | null>(null);

  const [nalRRightCorrectionFactor, setNalRRightCorrectionFactor] =
    useState<number | null>(null);

  const [nalRLeftEq, setNalRLeftEq] =
    useState<Record<number, number> | null>(null);

  const [nalRRightEq, setNalRRightEq] =
    useState<Record<number, number> | null>(null);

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

          const migratedLeft = migrateGains(parsed.leftGains);
          const migratedRight = migrateGains(parsed.rightGains);

          if (migratedLeft && migratedRight) {
            setLeftGains(migratedLeft);
            setRightGains(migratedRight);
            setProfileExists(true);

            setBasedOnAudiogram(parsed.basedOnAudiogram ?? false);

            if (
              parsed.leftGains.length === 7 ||
              parsed.rightGains.length === 7
            ) {
              await AsyncStorage.setItem(
                FITTING_KEY,
                JSON.stringify({
                  ...parsed,
                  leftGains: migratedLeft,
                  rightGains: migratedRight,
                }),
              );
            }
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

  const currentGains =
    selectedEar === 'left' ? leftGains : rightGains;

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

    setBasedOnAudiogram(false);
    setProfileExists(false);
    setMessage('Adjustment changed. Save the profile before applying it.');
  };

  const generateFromAudiogram = () => {
    if (!isCompleteAudiogram(audiogram)) {
      setMessage(
        'Complete and save all audiogram frequencies for both ears first.',
      );
      return;
    }

    try {
      setGenerating(true);
      setMessage('');
      
      if (!audiogram) {
  setMessage('Please save the audiogram first.');
  return;
}

const leftResult = calculateNalRTargets(audiogram.leftEar);
const rightResult = calculateNalRTargets(audiogram.rightEar);

      if (!leftResult || !rightResult) {
        setMessage(
          'Could not calculate targets. Please check your audiogram data.',
        );
        return;
      }

      const leftEq = convertNalRToRelativeEq(leftResult.targets);
      const rightEq = convertNalRToRelativeEq(rightResult.targets);

      if (!leftEq || !rightEq) {
        setMessage('Could not convert NAL-R targets into relative EQ values.');
        return;
      }

      setNalRLeftEq(leftEq);
      setNalRRightEq(rightEq);

      setNalRLeftTargets(leftResult.targets);
      setNalRRightTargets(rightResult.targets);

      setNalRLeftCorrectionFactor(leftResult.correctionFactor);
      setNalRRightCorrectionFactor(rightResult.correctionFactor);

      setMessage('NAL-R targets calculated successfully for both ears.');
    } catch (error) {
      console.error('Unable to calculate NAL-R targets:', error);
      setMessage('Could not calculate NAL-R targets.');
    } finally {
      setGenerating(false);
    }
  };

  const useNalRDerivedEq = () => {
    if (!nalRLeftEq || !nalRRightEq) {
      setMessage('Calculate NAL-R targets first.');
      return;
    }

    const convertToEngineGains = (
      values: Record<number, number>,
    ): Gains =>
      EQ_FREQUENCIES.map(frequency => {
        const relativeValue = values[frequency];
        const scaledValue = relativeValue * NAL_R_EQ_SCALE;
        const limitedValue = Math.max(-12, Math.min(12, scaledValue));

        return Math.round(limitedValue * 2) / 2;
      });

    setLeftGains(convertToEngineGains(nalRLeftEq));
    setRightGains(convertToEngineGains(nalRRightEq));

    setBasedOnAudiogram(true);
    setProfileExists(false);

    setMessage(
      'Experimental NAL-R-derived EQ loaded for both ears. Save before applying.',
    );
  };

  const saveProfile = async () => {
    if (!isCompleteAudiogram(audiogram)) {
      setMessage('Save a complete audiogram before creating a fitting profile.');
      return;
    }

    try {
      setSaving(true);
      setMessage('');

      const fittingProfile = {
        leftGains,
        rightGains,
        basedOnAudiogram,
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

      setMessage('Left and right adjustments sent to the stereo audio engine.');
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

    setBasedOnAudiogram(false);
    setProfileExists(false);

    setMessage('Selected ear reset. Save the profile to keep this change.');
  };

  const renderSectionHeader = (
    icon: keyof typeof MaterialCommunityIcons.glyphMap,
    title: string,
    subtitle: string,
  ) => (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionIcon}>
        <MaterialCommunityIcons
          name={icon}
          size={21}
          color={COLORS.primary}
        />
      </View>

      <View style={styles.sectionHeaderText}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );

  const renderStatus = (
    label: string,
    configured: boolean,
    color: string,
  ) => (
    <View style={styles.earStatus}>
      <View style={[styles.earDot, { backgroundColor: color }]} />
      <Text style={styles.earStatusLabel}>{label}</Text>

      <View
        style={[
          styles.statusBadge,
          configured ? styles.readyBadge : styles.pendingBadge,
        ]}
      >
        <Text
          style={[
            styles.statusText,
            { color: configured ? COLORS.primary : COLORS.warning },
          ]}
        >
          {configured ? 'Complete' : 'Incomplete'}
        </Text>
      </View>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading hearing profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const completeAudiogram = isCompleteAudiogram(audiogram);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>PERSONALIZED AUDIO</Text>
            <Text style={styles.heading}>Hearing Profile</Text>
            <Text style={styles.subtitle}>
              Your audiogram-based fitting and individual ear adjustments.
            </Text>
          </View>

          <View style={styles.headerIcon}>
            <MaterialCommunityIcons
              name="ear-hearing"
              size={29}
              color={COLORS.primary}
            />
          </View>
        </View>

        {/* Audiogram Summary */}
        <View style={styles.card}>
          {renderSectionHeader(
            'chart-line',
            'Audiogram Summary',
            'Saved hearing threshold information',
          )}

          <View style={styles.audiogramStatus}>
            <View style={styles.audiogramStatusTop}>
              <MaterialCommunityIcons
                name={completeAudiogram ? 'check-circle' : 'alert-circle-outline'}
                size={22}
                color={completeAudiogram ? COLORS.primary : COLORS.warning}
              />

              <Text
                style={[
                  styles.audiogramStatusTitle,
                  {
                    color: completeAudiogram
                      ? COLORS.primary
                      : COLORS.warning,
                  },
                ]}
              >
                {completeAudiogram
                  ? 'Complete audiogram available'
                  : 'Audiogram requires attention'}
              </Text>
            </View>

            <Text style={styles.audiogramDescription}>
              {completeAudiogram
                ? 'Your saved left and right ear thresholds are ready for NAL-R target calculation.'
                : 'Complete all required frequency thresholds for both ears and save them from the Audiogram screen.'}
            </Text>
          </View>

          <View style={styles.earStatusContainer}>
            {renderStatus(
              'Left Ear',
              !!audiogram?.leftEar &&
                NAL_R_FREQUENCIES.every(f => {
                  const value = Number(audiogram.leftEar[String(f)]);
                  return (
                    audiogram.leftEar[String(f)] !== undefined &&
                    Number.isInteger(value) &&
                    value >= -10 &&
                    value <= 120
                  );
                }),
              COLORS.blue,
            )}

            <View style={styles.separator} />

            {renderStatus(
              'Right Ear',
              !!audiogram?.rightEar &&
                NAL_R_FREQUENCIES.every(f => {
                  const value = Number(audiogram.rightEar[String(f)]);
                  return (
                    audiogram.rightEar[String(f)] !== undefined &&
                    Number.isInteger(value) &&
                    value >= -10 &&
                    value <= 120
                  );
                }),
              COLORS.red,
            )}
          </View>
        </View>

        {/* NAL-R */}
        <View style={styles.generateCard}>
          {renderSectionHeader(
            'calculator-variant-outline',
            'NAL-R Calculation',
            'Frequency-specific REIG target estimation',
          )}

          <Text style={styles.description}>
            Calculate NAL-R targets from your saved audiogram. Results are
            calculated separately for the left and right ears.
          </Text>

          <Pressable
            style={[
              styles.primaryButton,
              (!completeAudiogram || generating) && styles.disabledButton,
            ]}
            disabled={!completeAudiogram || generating}
            onPress={generateFromAudiogram}
          >
            {generating ? (
              <ActivityIndicator color="#071923" />
            ) : (
              <MaterialCommunityIcons
                name="calculator-variant"
                size={19}
                color="#071923"
              />
            )}

            <Text style={styles.primaryButtonText}>
              {generating ? 'Calculating...' : 'Calculate NAL-R Targets'}
            </Text>
          </Pressable>

          {nalRLeftCorrectionFactor !== null &&
            nalRRightCorrectionFactor !== null && (
              <View style={styles.correctionContainer}>
                <View style={styles.correctionItem}>
                  <Text style={styles.correctionLabel}>Left correction X</Text>
                  <Text style={styles.correctionValue}>
                    {nalRLeftCorrectionFactor.toFixed(1)} dB
                  </Text>
                </View>

                <View style={styles.correctionItem}>
                  <Text style={styles.correctionLabel}>Right correction X</Text>
                  <Text style={styles.correctionValue}>
                    {nalRRightCorrectionFactor.toFixed(1)} dB
                  </Text>
                </View>
              </View>
            )}
        </View>

        {/* REIG Comparison */}
        {nalRLeftTargets && nalRRightTargets && (
          <View style={styles.card}>
            {renderSectionHeader(
              'chart-box-outline',
              'NAL-R REIG Results',
              'Calculated targets in dB REIG',
            )}

            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeading, styles.frequencyColumn]}>
                Frequency
              </Text>
              <Text style={styles.tableHeading}>Left</Text>
              <Text style={styles.tableHeading}>Right</Text>
            </View>

            {NAL_R_FREQUENCIES.map(frequency => (
              <View key={frequency} style={styles.resultRow}>
                <Text style={[styles.frequencyText, styles.frequencyColumn]}>
                  {formatFrequency(frequency)}
                </Text>

                <Text style={styles.leftResult}>
                  {nalRLeftTargets[frequency].toFixed(1)}
                </Text>

                <Text style={styles.rightResult}>
                  {nalRRightTargets[frequency].toFixed(1)}
                </Text>
              </View>
            ))}

            <View style={styles.infoBox}>
              <MaterialCommunityIcons
                name="information-outline"
                size={18}
                color={COLORS.warning}
              />
              <Text style={styles.infoBoxText}>
                REIG targets are not direct digital EQ gains. The 8000 Hz
                value is an extension, and acoustic calibration is required
                before clinical interpretation.
              </Text>
            </View>

            <Pressable
              style={styles.secondaryButton}
              onPress={useNalRDerivedEq}
            >
              <MaterialCommunityIcons
                name="tune-variant"
                size={18}
                color={COLORS.primary}
              />
              <Text style={styles.secondaryButtonText}>
                Use NAL-R-derived EQ
              </Text>
            </Pressable>
          </View>
        )}

        {/* Fitting Adjustments */}
        <View style={styles.card}>
          {renderSectionHeader(
            'tune-vertical',
            'Fitting Adjustments',
            'Nine-band personalized EQ controls',
          )}

          <View style={styles.earSelector}>
            <Pressable
              style={[
                styles.earButton,
                selectedEar === 'left' && styles.selectedEarButton,
              ]}
              onPress={() => setSelectedEar('left')}
            >
              <MaterialCommunityIcons
                name="ear-hearing"
                size={17}
                color={selectedEar === 'left' ? '#071923' : COLORS.secondary}
              />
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
              <MaterialCommunityIcons
                name="ear-hearing"
                size={17}
                color={selectedEar === 'right' ? '#071923' : COLORS.secondary}
              />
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

          <View style={styles.selectedEarInfo}>
            <View
              style={[
                styles.earDot,
                {
                  backgroundColor:
                    selectedEar === 'left' ? COLORS.blue : COLORS.red,
                },
              ]}
            />
            <Text style={styles.selectedEarInfoText}>
              Adjusting {selectedEar === 'left' ? 'left' : 'right'} ear
            </Text>

            <Text style={styles.bandCount}>9 BANDS</Text>
          </View>

          {EQ_FREQUENCIES.map((frequency, index) => (
            <View key={frequency} style={styles.gainRow}>
              <View style={styles.gainHeader}>
                <View>
                  <Text style={styles.frequencyText}>
                    {formatFrequency(frequency)}
                  </Text>
                  <Text style={styles.bandSubtitle}>
                    Band {index + 1}
                  </Text>
                </View>

                <View style={styles.gainBadge}>
                  <Text style={styles.gainValue}>
                    {currentGains[index] > 0 ? '+' : ''}
                    {currentGains[index].toFixed(1)} dB
                  </Text>
                </View>
              </View>

              <Slider
                minimumValue={-12}
                maximumValue={12}
                step={0.5}
                value={currentGains[index]}
                minimumTrackTintColor={COLORS.primary}
                maximumTrackTintColor="#334155"
                thumbTintColor={COLORS.primary}
                onValueChange={value => updateGain(index, value)}
              />

              <View style={styles.sliderLabels}>
                <Text style={styles.sliderLabel}>-12 dB</Text>
                <Text style={styles.sliderLabel}>0 dB</Text>
                <Text style={styles.sliderLabel}>+12 dB</Text>
              </View>
            </View>
          ))}

          <Pressable
            style={styles.resetButton}
            onPress={resetSelectedEar}
          >
            <MaterialCommunityIcons
              name="restore"
              size={17}
              color={COLORS.secondary}
            />
            <Text style={styles.resetButtonText}>
              Reset {selectedEar === 'left' ? 'Left' : 'Right'} Ear
            </Text>
          </Pressable>
        </View>

        {/* Safety */}
        <View style={styles.warningCard}>
          <View style={styles.warningHeader}>
            <MaterialCommunityIcons
              name="shield-alert-outline"
              size={21}
              color={COLORS.warning}
            />
            <Text style={styles.warningTitle}>Important Safety Note</Text>
          </View>

          <Text style={styles.warningText}>
            NAL-R REIG targets are not equivalent to digital equalizer gains.
            The relationship between these targets and the actual sound
            delivered by your TWS earbuds must be established through
            acoustic calibration. These experimental controls are not a
            clinically validated hearing-aid fitting. This prototype is
            not a certified medical device.
          </Text>
        </View>

        {/* Save and Apply */}
        <View style={styles.actionCard}>
          <View style={styles.actionHeader}>
            <Text style={styles.actionTitle}>Your Fitting Profile</Text>

            <View
              style={[
                styles.profileBadge,
                profileExists ? styles.profileSaved : styles.profileUnsaved,
              ]}
            >
              <Text
                style={[
                  styles.profileBadgeText,
                  { color: profileExists ? COLORS.primary : COLORS.warning },
                ]}
              >
                {profileExists ? 'SAVED' : 'UNSAVED'}
              </Text>
            </View>
          </View>

          <Text style={styles.actionDescription}>
            Save your left and right ear adjustments before sending them
            to the stereo audio engine.
          </Text>

          <Pressable
            style={[
              styles.primaryButton,
              (!completeAudiogram || saving) && styles.disabledButton,
            ]}
            disabled={!completeAudiogram || saving}
            onPress={saveProfile}
          >
            {saving ? (
              <ActivityIndicator color="#071923" />
            ) : (
              <MaterialCommunityIcons
                name="content-save-outline"
                size={19}
                color="#071923"
              />
            )}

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
            {applying ? (
              <ActivityIndicator color={COLORS.primary} />
            ) : (
              <MaterialCommunityIcons
                name="play-circle-outline"
                size={20}
                color={COLORS.primary}
              />
            )}

            <Text style={styles.applyButtonText}>
              {applying ? 'Applying...' : 'Apply to Audio Engine'}
            </Text>
          </Pressable>

          <Pressable
  style={styles.homeButton}
  onPress={() => router.replace('/')}
>
  <MaterialCommunityIcons
    name="home"
    size={20}
    color={COLORS.primary}
  />
  <Text style={styles.homeButtonText}>Back to Home</Text>
</Pressable>
        </View>

        {message !== '' && (
          <View style={styles.messageCard}>
            <MaterialCommunityIcons
              name="information-outline"
              size={18}
              color={COLORS.primary}
            />
            <Text style={styles.messageText}>{message}</Text>
          </View>
        )}

        <View style={styles.footerContainer}>
          <MaterialCommunityIcons
            name="ear-hearing"
            size={15}
            color="#64748B"
          />
          <Text style={styles.footer}>
            HEARINGASSIST · HEARING PROFILE
          </Text>
        </View>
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
    fontSize: 12,
  },
  homeButton: {
  height: 54,
  borderRadius: 16,
  borderWidth: 1,
  borderColor: COLORS.primary,
  backgroundColor: '#102A32',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  marginTop: 12,
  marginBottom: 24,
},
homeButtonText: {
  color: COLORS.primary,
  fontSize: 15,
  fontWeight: '700',
},
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerText: {
    flex: 1,
    paddingRight: 10,
  },
  eyebrow: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.7,
    marginBottom: 7,
  },
  heading: {
    color: COLORS.text,
    fontSize: 27,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
  },
  headerIcon: {
    width: 55,
    height: 55,
    borderRadius: 17,
    backgroundColor: '#24C8B518',
    borderWidth: 1,
    borderColor: '#24C8B535',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
    marginBottom: 17,
  },
  generateCard: {
    backgroundColor: '#142B36',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#27645F',
    padding: 17,
    marginBottom: 17,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 17,
  },
  sectionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#24C8B518',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  sectionHeaderText: {
    flex: 1,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionSubtitle: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 4,
  },
  audiogramStatus: {
    backgroundColor: COLORS.inner,
    padding: 13,
    borderRadius: 13,
  },
  audiogramStatusTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  audiogramStatusTitle: {
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
  },
  audiogramDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 9,
  },
  earStatusContainer: {
    marginTop: 16,
  },
  earStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  earDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginRight: 9,
  },
  earStatusLabel: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  readyBadge: {
    backgroundColor: '#24C8B518',
  },
  pendingBadge: {
    backgroundColor: '#F5B94218',
  },
  statusText: {
    fontSize: 9,
    fontWeight: '800',
  },
  separator: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 13,
  },
  description: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginBottom: 15,
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  primaryButtonText: {
    color: '#071923',
    fontSize: 12,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.45,
  },
  correctionContainer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  correctionItem: {
    flex: 1,
    backgroundColor: '#0B2029',
    padding: 11,
    borderRadius: 11,
  },
  correctionLabel: {
    color: COLORS.secondary,
    fontSize: 9,
  },
  correctionValue: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 5,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tableHeading: {
    color: COLORS.secondary,
    fontSize: 10,
    fontWeight: '800',
    flex: 1,
    textAlign: 'right',
  },
  frequencyColumn: {
    flex: 1.3,
    textAlign: 'left',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  frequencyText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  leftResult: {
    color: COLORS.blue,
    flex: 1,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'right',
  },
  rightResult: {
    color: COLORS.red,
    flex: 1,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'right',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F5B94212',
    borderRadius: 11,
    padding: 11,
    gap: 8,
    marginTop: 14,
  },
  infoBoxText: {
    color: '#D6C6A6',
    fontSize: 10,
    lineHeight: 16,
    flex: 1,
  },
  secondaryButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.primary,
    paddingVertical: 13,
    marginTop: 14,
  },
  secondaryButtonText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  earSelector: {
    flexDirection: 'row',
    backgroundColor: COLORS.inner,
    padding: 4,
    borderRadius: 12,
    marginBottom: 17,
  },
  earButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  selectedEarButton: {
    backgroundColor: COLORS.primary,
  },
  earButtonText: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '800',
  },
  selectedEarText: {
    color: '#071923',
  },
  selectedEarInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.inner,
    padding: 11,
    borderRadius: 10,
    marginBottom: 8,
  },
  selectedEarInfoText: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: '700',
    flex: 1,
  },
  bandCount: {
    color: COLORS.secondary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  gainRow: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  gainHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bandSubtitle: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 4,
  },
  gainBadge: {
    backgroundColor: '#24C8B518',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  gainValue: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  sliderLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sliderLabel: {
    color: COLORS.secondary,
    fontSize: 9,
  },
  resetButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    paddingVertical: 12,
    marginTop: 17,
  },
  resetButtonText: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '800',
  },
  warningCard: {
    backgroundColor: '#302A20',
    borderRadius: 16,
    padding: 16,
    marginBottom: 17,
    borderWidth: 1,
    borderColor: '#59472B',
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 10,
  },
  warningTitle: {
    color: COLORS.warning,
    fontSize: 12,
    fontWeight: '800',
  },
  warningText: {
    color: '#D6C6A6',
    fontSize: 10,
    lineHeight: 17,
  },
  actionCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
  },
  actionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actionTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  profileBadge: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  profileSaved: {
    backgroundColor: '#24C8B518',
  },
  profileUnsaved: {
    backgroundColor: '#F5B94218',
  },
  profileBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  actionDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    lineHeight: 17,
    marginTop: 10,
    marginBottom: 16,
  },
  applyButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#1C3448',
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 15,
    marginTop: 11,
  },
  applyButtonText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  messageCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    backgroundColor: '#20354C',
    borderRadius: 12,
    padding: 13,
    marginTop: 15,
  },
  messageText: {
    color: COLORS.text,
    fontSize: 11,
    lineHeight: 18,
    flex: 1,
  },
  footerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
    marginTop: 25,
  },
  footer: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
  },
});
