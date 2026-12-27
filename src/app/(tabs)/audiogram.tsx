
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
  left: '#38A8F0',
  right: '#EF777D',
};

const FREQUENCIES = [250, 500, 1000, 1500, 2000, 3000, 4000, 6000, 8000];
const GRAPH_VALUES = [-10, 0, 20, 30, 40, 60, 80, 100, 120];
const STORAGE_KEY = 'hearingassist_audiogram';
const GRAPH_HEIGHT = 240;

type EarProfile = Record<number, string>;
type Ear = 'left' | 'right';

const createEmptyProfile = (): EarProfile => ({
  250: '',
  500: '',
  1000: '',
  1500: '',
  2000: '',
  3000: '',
  4000: '',
  6000: '',
  8000: '',
});

const getXPosition = (frequency: number) =>
  Math.log2(frequency / 250) / 5;

const getYPosition = (value: number) =>
  ((value + 10) / 130) * GRAPH_HEIGHT;

export default function AudiogramScreen() {
  const router = useRouter();

  const [leftEar, setLeftEar] = useState<EarProfile>(createEmptyProfile());
  const [rightEar, setRightEar] = useState<EarProfile>(createEmptyProfile());
  const [selectedEar, setSelectedEar] = useState<Ear>('left');
  const [message, setMessage] = useState('');
  const [graphWidth, setGraphWidth] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);

        if (saved) {
          const parsed = JSON.parse(saved);

          if (parsed.leftEar && parsed.rightEar) {
            setLeftEar({
              ...createEmptyProfile(),
              ...Object.fromEntries(
                FREQUENCIES.map(f => [
                  f,
                  String(parsed.leftEar[f] ?? ''),
                ]),
              ),
            });

            setRightEar({
              ...createEmptyProfile(),
              ...Object.fromEntries(
                FREQUENCIES.map(f => [
                  f,
                  String(parsed.rightEar[f] ?? ''),
                ]),
              ),
            });

            setMessage('Saved audiogram loaded.');
          }
        }
      } catch (error) {
        console.error('Audiogram loading error:', error);
        setMessage('Unable to load saved audiogram.');
      } finally {
        setLoaded(true);
      }
    };

    loadProfile();
  }, []);

  const updateThreshold = (
    ear: Ear,
    frequency: number,
    value: string,
  ) => {
    if (value !== '' && !/^-?\d{0,3}$/.test(value)) return;

    if (ear === 'left') {
      setLeftEar(prev => ({ ...prev, [frequency]: value }));
    } else {
      setRightEar(prev => ({ ...prev, [frequency]: value }));
    }

    setMessage('');
  };

  const saveProfile = async () => {
    const leftValues = FREQUENCIES.map(f => leftEar[f]);
    const rightValues = FREQUENCIES.map(f => rightEar[f]);

    if (
      leftValues.some(v => v.trim() === '') ||
      rightValues.some(v => v.trim() === '')
    ) {
      setMessage('Please enter all 18 hearing thresholds.');
      return;
    }

    const values = [...leftValues, ...rightValues].map(Number);

    if (
      values.some(
        value =>
          !Number.isInteger(value) ||
          value < -10 ||
          value > 120,
      )
    ) {
      setMessage('Enter whole-number thresholds between -10 and 120 dB HL.');
      return;
    }

    try {
      await AsyncStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ leftEar, rightEar }),
      );

      setMessage('Audiogram profile saved successfully.');
    } catch (error) {
      console.error('Audiogram saving error:', error);
      setMessage('Unable to save audiogram profile.');
    }
  };

  const clearProfile = () => {
    Alert.alert(
      'Clear Audiogram',
      'Are you sure you want to delete the saved hearing profile?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            try {
              await AsyncStorage.removeItem(STORAGE_KEY);
              setLeftEar(createEmptyProfile());
              setRightEar(createEmptyProfile());
              setMessage('Audiogram profile cleared.');
            } catch (error) {
              setMessage('Unable to clear audiogram profile.');
            }
          },
        },
      ],
    );
  };

  const activeProfile = selectedEar === 'left' ? leftEar : rightEar;
  const activeColor = selectedEar === 'left' ? COLORS.left : COLORS.right;

  const filledCount = FREQUENCIES.filter(
    frequency => activeProfile[frequency].trim() !== '',
  ).length;

  const totalCount =
    FREQUENCIES.filter(f => leftEar[f].trim() !== '').length +
    FREQUENCIES.filter(f => rightEar[f].trim() !== '').length;

  const renderConnections = (ear: Ear, profile: EarProfile) => {
    const color = ear === 'left' ? COLORS.left : COLORS.right;

    const points = FREQUENCIES
      .map(frequency => ({
        frequency,
        value: Number(profile[frequency]),
        rawValue: profile[frequency],
      }))
      .filter(
        point =>
          point.rawValue.trim() !== '' &&
          Number.isFinite(point.value) &&
          point.value >= -10 &&
          point.value <= 120,
      )
      .map(point => ({
        x: getXPosition(point.frequency) * graphWidth,
        y: getYPosition(point.value),
        frequency: point.frequency,
      }));

    return points.slice(0, -1).map((point, index) => {
      const next = points[index + 1];

      const currentIndex = FREQUENCIES.indexOf(point.frequency);
      const nextIndex = FREQUENCIES.indexOf(next.frequency);

      if (nextIndex !== currentIndex + 1) return null;

      const dx = next.x - point.x;
      const dy = next.y - point.y;
      const length = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);

      return (
        <View
          key={`${ear}-line-${point.frequency}`}
          style={{
            position: 'absolute',
            left: (point.x + next.x) / 2 - length / 2,
            top: (point.y + next.y) / 2 - 1,
            width: length,
            height: 2,
            backgroundColor: color,
            transform: [{ rotate: `${angle}rad` }],
          }}
        />
      );
    });
  };

  const renderMarker = (
    ear: Ear,
    frequency: number,
    profile: EarProfile,
  ) => {
    const rawValue = profile[frequency];

    if (rawValue.trim() === '') return null;

    const value = Number(rawValue);

    if (!Number.isFinite(value) || value < -10 || value > 120) {
      return null;
    }

    const x = getXPosition(frequency) * graphWidth;
    const y = getYPosition(value);
    const color = ear === 'left' ? COLORS.left : COLORS.right;

    return (
      <View
        key={`${ear}-${frequency}`}
        style={[
          styles.marker,
          {
            left: x - 9,
            top: y - 9,
            borderColor: color,
          },
        ]}
      >
        <Text style={{ color, fontSize: 12, fontWeight: '900' }}>
          {ear === 'left' ? 'X' : 'O'}
        </Text>
      </View>
    );
  };

  const renderGraph = () => (
    <View style={styles.card}>
      <View style={styles.sectionHeadingRow}>
        <View>
          <Text style={styles.sectionTitle}>Audiogram Overview</Text>
          <Text style={styles.sectionSubtitle}>
            Hearing thresholds for both ears
          </Text>
        </View>

        <View style={styles.graphIcon}>
          <MaterialCommunityIcons
            name="chart-line"
            size={22}
            color={COLORS.primary}
          />
        </View>
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendSymbol, { borderColor: COLORS.left }]}>
            <Text style={{ color: COLORS.left, fontWeight: '900' }}>X</Text>
          </View>
          <Text style={styles.legendText}>Left ear</Text>
        </View>

        <View style={styles.legendItem}>
          <View style={[styles.legendSymbol, { borderColor: COLORS.right }]}>
            <Text style={{ color: COLORS.right, fontWeight: '900' }}>O</Text>
          </View>
          <Text style={styles.legendText}>Right ear</Text>
        </View>
      </View>

      <View style={styles.graphRow}>
        <View style={styles.yAxis}>
          {GRAPH_VALUES.map(value => (
            <Text
              key={value}
              style={[
                styles.axisLabel,
                { top: getYPosition(value) - 6 },
              ]}
            >
              {value}
            </Text>
          ))}
        </View>

        <View style={styles.graphArea}>
          <View
            style={styles.plot}
            onLayout={event =>
              setGraphWidth(event.nativeEvent.layout.width)
            }
          >
            {GRAPH_VALUES.map(value => (
              <View
                key={`horizontal-${value}`}
                style={[
                  styles.horizontalGrid,
                  { top: getYPosition(value) },
                ]}
              />
            ))}

            {FREQUENCIES.map(frequency => (
              <View
                key={`vertical-${frequency}`}
                style={[
                  styles.verticalGrid,
                  { left: `${getXPosition(frequency) * 100}%` },
                ]}
              />
            ))}

            {graphWidth > 0 && (
              <>
                {renderConnections('left', leftEar)}
                {renderConnections('right', rightEar)}

                {FREQUENCIES.map(f =>
                  renderMarker('left', f, leftEar),
                )}

                {FREQUENCIES.map(f =>
                  renderMarker('right', f, rightEar),
                )}
              </>
            )}
          </View>

          <View style={styles.xAxis}>
            {FREQUENCIES.map(frequency => (
              <Text
                key={frequency}
                style={[
                  styles.xAxisLabel,
                  {
                    position: 'absolute',
                    left: `${getXPosition(frequency) * 100}%`,
                    transform: [{ translateX: -12 }],
                  },
                ]}
              >
                {frequency >= 1000
                  ? `${frequency / 1000}k`
                  : frequency}
              </Text>
            ))}
          </View>
        </View>
      </View>

      <Text style={styles.axisDescription}>
        Frequency (Hz) · Threshold (dB HL)
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>HEARING ANALYSIS</Text>
            <Text style={styles.heading}>Audiogram</Text>
            <Text style={styles.subtitle}>
              Your hearing profile, visualized.
            </Text>
          </View>

          <View style={styles.headerIcon}>
            <MaterialCommunityIcons
              name="chart-bell-curve"
              size={29}
              color={COLORS.primary}
            />
          </View>
        </View>

        {/* Information */}
        <View style={styles.infoCard}>
          <View style={styles.infoIcon}>
            <MaterialCommunityIcons
              name="information-outline"
              size={22}
              color={COLORS.primary}
            />
          </View>

          <View style={styles.infoContent}>
            <Text style={styles.infoTitle}>About your audiogram</Text>
            <Text style={styles.infoText}>
              An audiogram records the quietest sounds you can hear
              at different frequencies. Enter the measurements
              provided by your audiologist.
            </Text>
          </View>
        </View>

        {/* Input card */}
        <View style={styles.card}>
          <View style={styles.sectionHeadingRow}>
            <View>
              <Text style={styles.sectionTitle}>Hearing Thresholds</Text>
              <Text style={styles.sectionSubtitle}>
                Enter measurements for each ear
              </Text>
            </View>

            <View style={styles.progressBadge}>
              <Text style={styles.progressText}>
                {totalCount}/18
              </Text>
            </View>
          </View>

          {/* Ear selector */}
          <View style={styles.earTabs}>
            <Pressable
              onPress={() => setSelectedEar('left')}
              style={[
                styles.earTab,
                selectedEar === 'left' && styles.leftTabActive,
              ]}
            >
              <View style={styles.earTabInner}>
                <View
                  style={[
                    styles.earIndicator,
                    { backgroundColor: COLORS.left },
                  ]}
                />
                <Text
                  style={[
                    styles.earTabText,
                    selectedEar === 'left' && { color: COLORS.left },
                  ]}
                >
                  Left Ear
                </Text>
                <Text
                  style={[
                    styles.earCount,
                    selectedEar === 'left' && { color: COLORS.left },
                  ]}
                >
                  {FREQUENCIES.filter(f => leftEar[f].trim() !== '').length}/9
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => setSelectedEar('right')}
              style={[
                styles.earTab,
                selectedEar === 'right' && styles.rightTabActive,
              ]}
            >
              <View style={styles.earTabInner}>
                <View
                  style={[
                    styles.earIndicator,
                    { backgroundColor: COLORS.right },
                  ]}
                />
                <Text
                  style={[
                    styles.earTabText,
                    selectedEar === 'right' && { color: COLORS.right },
                  ]}
                >
                  Right Ear
                </Text>
                <Text
                  style={[
                    styles.earCount,
                    selectedEar === 'right' && { color: COLORS.right },
                  ]}
                >
                  {FREQUENCIES.filter(f => rightEar[f].trim() !== '').length}/9
                </Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.inputIntro}>
            <Text style={styles.inputIntroTitle}>
              {selectedEar === 'left' ? 'Left ear measurements' : 'Right ear measurements'}
            </Text>
            <Text style={styles.inputIntroText}>
              {filledCount} of 9 frequencies completed
            </Text>
          </View>

          {FREQUENCIES.map(frequency => {
            const value = activeProfile[frequency];
            const isFilled = value.trim() !== '';

            return (
              <View key={frequency} style={styles.frequencyRow}>
                <View style={styles.frequencyInfo}>
                  <View
                    style={[
                      styles.frequencyDot,
                      { backgroundColor: activeColor },
                    ]}
                  />
                  <View>
                    <Text style={styles.frequencyText}>
                      {frequency >= 1000
                        ? `${frequency / 1000} kHz`
                        : `${frequency} Hz`}
                    </Text>
                    <Text style={styles.frequencyHint}>
                      {frequency} Hz
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.inputContainer,
                    isFilled && {
                      borderColor: activeColor,
                    },
                  ]}
                >
                  <TextInput
                    style={styles.input}
                    value={value}
                    onChangeText={next =>
                      updateThreshold(selectedEar, frequency, next)
                    }
                    keyboardType="numbers-and-punctuation"
                    placeholder="--"
                    placeholderTextColor="#64748B"
                    maxLength={4}
                    selectTextOnFocus
                  />
                  <Text style={styles.unit}>dB HL</Text>
                </View>
              </View>
            );
          })}

          <Text style={styles.inputHint}>
            Enter whole numbers between -10 and 120 dB HL.
          </Text>
        </View>

        {/* Graph */}
        {renderGraph()}

        {/* Safety note */}
        <View style={styles.noteCard}>
          <View style={styles.noteHeading}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={20}
              color="#F5B942"
            />
            <Text style={styles.noteTitle}>Important information</Text>
          </View>

          <Text style={styles.noteText}>
            Use measurements from an audiologist-provided audiogram.
            This screen records and visualizes thresholds; it does
            not independently determine safe or clinically appropriate
            amplification.
          </Text>
        </View>

        {/* Actions */}
        <Pressable
          style={[
            styles.saveButton,
            !loaded && styles.disabledButton,
          ]}
          onPress={saveProfile}
          disabled={!loaded}
        >
          <MaterialCommunityIcons
            name="content-save-outline"
            size={20}
            color="#071923"
          />
          <Text style={styles.saveButtonText}>
            Save Audiogram
          </Text>
        </Pressable>

        <Pressable
          style={styles.continueButton}
          onPress={() => router.push('/hearing-profile')}
        >
          <Text style={styles.continueButtonText}>
            Continue to Hearing Profile
          </Text>
          <MaterialCommunityIcons
            name="arrow-right"
            size={19}
            color={COLORS.primary}
          />
        </Pressable>

        <Pressable
          style={styles.clearButton}
          onPress={clearProfile}
        >
          <MaterialCommunityIcons
            name="trash-can-outline"
            size={18}
            color={COLORS.right}
          />
          <Text style={styles.clearButtonText}>
            Clear Audiogram
          </Text>
        </Pressable>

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

        <Text style={styles.footer}>
          HEARINGASSIST · AUDIOGRAM PROFILE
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
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 21,
  },
  headerText: {
    flex: 1,
  },
  eyebrow: {
    color: COLORS.primary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  heading: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '800',
    marginTop: 6,
  },
  subtitle: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 7,
  },
  headerIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: '#193B45',
    borderWidth: 1,
    borderColor: '#28665F',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#172D39',
    borderRadius: 18,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#23424B',
  },
  infoIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#203F49',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  infoContent: {
    flex: 1,
  },
  infoTitle: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  infoText: {
    color: '#C0D0D8',
    fontSize: 11,
    lineHeight: 18,
    marginTop: 6,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 21,
    padding: 17,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  sectionSubtitle: {
    color: COLORS.secondary,
    fontSize: 11,
    marginTop: 5,
  },
  progressBadge: {
    backgroundColor: '#193C43',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
  },
  progressText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  earTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    padding: 4,
    borderRadius: 13,
    marginTop: 20,
  },
  earTab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 10,
  },
  leftTabActive: {
    backgroundColor: '#18334A',
  },
  rightTabActive: {
    backgroundColor: '#402A36',
  },
  earTabInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  earIndicator: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  earTabText: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  earCount: {
    color: COLORS.secondary,
    fontSize: 10,
    fontWeight: '700',
  },
  inputIntro: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 21,
    marginBottom: 8,
  },
  inputIntroTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  inputIntroText: {
    color: COLORS.secondary,
    fontSize: 10,
  },
  frequencyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  frequencyInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  frequencyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  frequencyText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  frequencyHint: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 3,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 9,
  },
  input: {
    color: COLORS.text,
    width: 45,
    height: 39,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
  },
  unit: {
    color: COLORS.secondary,
    fontSize: 10,
    marginLeft: 3,
  },
  inputHint: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 13,
  },
  graphIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#193B45',
    justifyContent: 'center',
    alignItems: 'center',
  },
  legend: {
    flexDirection: 'row',
    gap: 20,
    marginTop: 20,
    marginBottom: 17,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  legendSymbol: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  legendText: {
    color: COLORS.secondary,
    fontSize: 11,
  },
  graphRow: {
    flexDirection: 'row',
  },
  yAxis: {
    width: 34,
    height: GRAPH_HEIGHT,
    position: 'relative',
  },
  axisLabel: {
    position: 'absolute',
    right: 6,
    color: COLORS.secondary,
    fontSize: 9,
  },
  graphArea: {
    flex: 1,
  },
  plot: {
    height: GRAPH_HEIGHT,
    position: 'relative',
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.secondary,
  },
  horizontalGrid: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#344257',
  },
  verticalGrid: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: '#344257',
  },
  marker: {
    position: 'absolute',
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderRadius: 10,
  },
  xAxis: {
    height: 25,
    position: 'relative',
    marginTop: 9,
  },
  xAxisLabel: {
    color: COLORS.secondary,
    fontSize: 9,
  },
  axisDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 13,
    textAlign: 'center',
  },
  noteCard: {
    backgroundColor: '#302A20',
    borderRadius: 17,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#51432B',
  },
  noteHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noteTitle: {
    color: '#F5B942',
    fontSize: 13,
    fontWeight: '800',
  },
  noteText: {
    color: '#D6C6A6',
    fontSize: 11,
    lineHeight: 18,
    marginTop: 9,
  },
  saveButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  disabledButton: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: '#071923',
    fontWeight: '800',
    fontSize: 14,
  },
  continueButton: {
    marginTop: 12,
    paddingVertical: 15,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 9,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  continueButtonText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  clearButton: {
    marginTop: 12,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    borderColor: '#75434A',
  },
  clearButtonText: {
    color: COLORS.right,
    fontWeight: '700',
    fontSize: 13,
  },
  messageCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 14,
    padding: 13,
    borderRadius: 12,
    backgroundColor: '#20354C',
  },
  messageText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 11,
    lineHeight: 17,
  },
  footer: {
    color: '#64748B',
    fontSize: 9,
    textAlign: 'center',
    letterSpacing: 1,
    marginTop: 25,
  },
});
