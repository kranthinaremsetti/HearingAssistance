
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Link } from 'expo-router';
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

const FREQUENCIES = [250, 500, 1000, 1500 , 2000,3000, 4000, 6000, 8000];
const GRAPH_VALUES = [-10, 0, 20, 30 , 40, 60, 80, 100, 120];
const STORAGE_KEY = 'hearingassist_audiogram';
const GRAPH_HEIGHT = 220;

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
  (Math.log2(frequency / 250) / 5);

const getYPosition = (value: number) =>
  ((value + 10) / 130) * GRAPH_HEIGHT;

export default function AudiogramScreen() {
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

  const updateThreshold = (ear: Ear, frequency: number, value: string) => {
    if (value !== '' && !/^-?\d{0,3}$/.test(value)) {
      return;
    }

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
      setMessage('Please enter all 16 hearing thresholds.');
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
            left: x - 8,
            top: y - 9,
            borderColor: color,
          },
        ]}
      >
        <Text style={{ color, fontSize: 13, fontWeight: '900' }}>
          {ear === 'left' ? 'X' : 'O'}
        </Text>
      </View>
    );
  };

  const renderGraph = () => (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Audiogram Graph</Text>
      <Text style={styles.graphSubtitle}>
        Thresholds for both ears · dB HL
      </Text>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <Text style={{ color: COLORS.left, fontWeight: '900' }}>X</Text>
          <Text style={styles.legendText}>Left ear</Text>
        </View>

        <View style={styles.legendItem}>
          <Text style={{ color: COLORS.right, fontWeight: '900' }}>O</Text>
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
                { top: getYPosition(value) - 7 },
              ]}
            >
              {value}
            </Text>
          ))}
        </View>

        <View style={styles.graphArea}>
          <View
            style={styles.plot}
            onLayout={event => setGraphWidth(event.nativeEvent.layout.width)}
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

    {FREQUENCIES.map(frequency =>
      renderMarker('left', frequency, leftEar),
    )}

    {FREQUENCIES.map(frequency =>
      renderMarker('right', frequency, rightEar),
    )}
  </>
)}
          </View>

          <View style={styles.xAxis}>
            {FREQUENCIES.map(frequency => (
              <Text key={frequency} style={styles.xAxisLabel}>
                {frequency >= 1000
                  ? `${frequency / 1000}k`
                  : frequency}
              </Text>
            ))}
          </View>
        </View>
      </View>

      <Text style={styles.axisDescription}>
        Frequency (Hz) · Lower thresholds appear higher on the graph.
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
        <Text style={styles.heading}>Audiogram Profile</Text>

        <Text style={styles.subtitle}>
          Record hearing thresholds measured by an audiologist.
        </Text>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>What is an audiogram?</Text>
          <Text style={styles.infoText}>
            An audiogram records the quietest sounds a person can hear
            at different frequencies. It helps describe hearing
            sensitivity in each ear.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Hearing Thresholds</Text>
          <Text style={styles.graphSubtitle}>
            Select an ear and enter its measured values.
          </Text>

          <View style={styles.earTabs}>
            <Pressable
              onPress={() => setSelectedEar('left')}
              style={[
                styles.earTab,
                selectedEar === 'left' && styles.leftTabActive,
              ]}
            >
              <Text
                style={[
                  styles.earTabText,
                  selectedEar === 'left' && { color: COLORS.left },
                ]}
              >
                Left Ear  X
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setSelectedEar('right')}
              style={[
                styles.earTab,
                selectedEar === 'right' && styles.rightTabActive,
              ]}
            >
              <Text
                style={[
                  styles.earTabText,
                  selectedEar === 'right' && { color: COLORS.right },
                ]}
              >
                Right Ear  O
              </Text>
            </Pressable>
          </View>

          <View style={styles.tableHeader}>
            <Text style={styles.tableHeading}>Frequency</Text>
            <Text style={styles.tableHeading}>Threshold (dB HL)</Text>
          </View>

          {FREQUENCIES.map(frequency => (
            <View key={frequency} style={styles.frequencyRow}>
              <Text style={styles.frequencyText}>
                {frequency >= 1000
                  ? `${frequency / 1000} kHz`
                  : `${frequency} Hz`}
              </Text>

              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  value={activeProfile[frequency]}
                  onChangeText={value =>
                    updateThreshold(selectedEar, frequency, value)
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
          ))}

          <Text style={styles.inputHint}>
            Valid range: -10 to 120 dB HL
          </Text>
        </View>

        {renderGraph()}

        <View style={styles.noteCard}>
          <Text style={styles.noteTitle}>Important</Text>
          <Text style={styles.noteText}>
            Enter values only from an audiologist-provided audiogram.
            This profile is for recording and visualization. It does
            not independently determine safe or clinically appropriate
            amplification.
          </Text>
        </View>

        <Pressable
          style={[styles.saveButton, !loaded && { opacity: 0.5 }]}
          onPress={saveProfile}
          disabled={!loaded}
        >
          <Text style={styles.saveButtonText}>Save Audiogram Profile</Text>
        </Pressable>

        <Link href="/hearing-profile" asChild>
  <Pressable style={styles.saveButton}>
    <Text style={styles.saveButtonText}>
      Continue to Hearing Profile
    </Text>
  </Pressable>
</Link>


        <Pressable style={styles.clearButton} onPress={clearProfile}>
          <Text style={styles.clearButtonText}>Clear Audiogram Profile</Text>
        </Pressable>

        {message !== '' && (
          <View style={styles.messageCard}>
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
    padding: 20,
    paddingBottom: 40,
  },
  heading: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.secondary,
    marginTop: 9,
    lineHeight: 20,
  },
  infoCard: {
    backgroundColor: '#172D39',
    padding: 17,
    borderRadius: 17,
    marginTop: 22,
    marginBottom: 20,
  },
  infoTitle: {
    color: COLORS.primary,
    fontWeight: '800',
    fontSize: 15,
  },
  infoText: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 20,
    marginTop: 9,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 19,
    padding: 17,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: {
    fontSize: 17,
    color: COLORS.text,
    fontWeight: '800',
  },
  graphSubtitle: {
    fontSize: 12,
    color: COLORS.secondary,
    marginTop: 6,
    marginBottom: 16,
  },
  earTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    padding: 4,
    borderRadius: 12,
    marginBottom: 20,
  },
  earTab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 9,
  },
  leftTabActive: {
    backgroundColor: '#18334A',
  },
  rightTabActive: {
    backgroundColor: '#402A36',
  },
  earTabText: {
    color: COLORS.secondary,
    fontWeight: '700',
    fontSize: 13,
  },
  tableHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tableHeading: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '700',
  },
  frequencyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  frequencyText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 10,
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
  legend: {
    flexDirection: 'row',
    gap: 22,
    marginBottom: 15,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  legendText: {
    color: COLORS.secondary,
    fontSize: 11,
  },
  graphRow: {
    flexDirection: 'row',
  },
  yAxis: {
    width: 32,
    height: GRAPH_HEIGHT,
    position: 'relative',
  },
  axisLabel: {
    position: 'absolute',
    right: 5,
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
    borderWidth: 1,
    borderRadius: 10,
  },
  xAxis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 9,
  },
  xAxisLabel: {
    color: COLORS.secondary,
    fontSize: 9,
  },
  axisDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 15,
    textAlign: 'center',
  },
  noteCard: {
    backgroundColor: '#302A20',
    borderRadius: 15,
    padding: 16,
    marginBottom: 20,
  },
  noteTitle: {
    color: '#F5B942',
    fontWeight: '800',
    fontSize: 14,
  },
  noteText: {
    color: '#D6C6A6',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
  },
  saveButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  saveButtonText: {
    color: '#071923',
    fontWeight: '800',
    fontSize: 15,
  },
  clearButton: {
    marginTop: 12,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EF777D',
  },
  clearButtonText: {
    color: '#EF777D',
    fontWeight: '700',
    fontSize: 14,
  },
  messageCard: {
    marginTop: 13,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#20354C',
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
