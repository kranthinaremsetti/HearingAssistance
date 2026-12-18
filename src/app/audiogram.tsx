
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
};

const FREQUENCIES = [250, 500, 1000, 2000, 4000, 6000, 8000];

type EarProfile = Record<number, string>;

const createEmptyProfile = (): EarProfile => ({
  250: '',
  500: '',
  1000: '',
  2000: '',
  4000: '',
  6000: '',
  8000: '',
});

export default function AudiogramScreen() {
  const [leftEar, setLeftEar] = useState<EarProfile>(
    createEmptyProfile()
  );

  const [rightEar, setRightEar] = useState<EarProfile>(
    createEmptyProfile()
  );

  const [message, setMessage] = useState('');

  useEffect(() => {
  const loadProfile = async () => {
  try {
    const savedProfile = await AsyncStorage.getItem(
      'hearingassist_audiogram'
    );

    if (savedProfile) {
      const parsed = JSON.parse(savedProfile);

      if (parsed.leftEar && parsed.rightEar) {
        setLeftEar({
          ...createEmptyProfile(),
          ...Object.fromEntries(
            FREQUENCIES.map(f => [
              f,
              String(parsed.leftEar[f] ?? ''),
            ])
          ),
        });

        setRightEar({
          ...createEmptyProfile(),
          ...Object.fromEntries(
            FREQUENCIES.map(f => [
              f,
              String(parsed.rightEar[f] ?? ''),
            ])
          ),
        });

        setMessage('Previously saved audiogram profile loaded.');
      }
    }
  } catch (error) {
    console.error('Error loading audiogram:', error);
    setMessage('Unable to load the saved audiogram profile.');
  }
};
  loadProfile();
}, []);

  const updateThreshold = (
    ear: 'left' | 'right',
    frequency: number,
    value: string
  ) => {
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

  const validateProfile = async () => {
  const leftValues = FREQUENCIES.map(f => leftEar[f]);
  const rightValues = FREQUENCIES.map(f => rightEar[f]);

  if (
    leftValues.some(v => v.trim() === '') ||
    rightValues.some(v => v.trim() === '')
  ) {
    setMessage('Please enter all 14 hearing thresholds.');
    return;
  }

  const allValues = [...leftValues, ...rightValues].map(Number);

  if (
    allValues.some(
      value => !Number.isInteger(value) || value < -10 || value > 120
    )
  ) {
    setMessage(
      'Enter valid whole-number thresholds between -10 and 120 dB HL.'
    );
    return;
  }

  try {
    await AsyncStorage.setItem(
      'hearingassist_audiogram',
      JSON.stringify({
        leftEar,
        rightEar,
      })
    );

    setMessage('Audiogram profile saved successfully!');
  } catch (error) {
    console.error('Error saving audiogram:', error);
    setMessage('Unable to save the audiogram profile.');
  }
};


  const clearProfile = () => {
  Alert.alert(
    'Clear Audiogram',
    'Are you sure you want to delete the saved hearing profile?',
    [
      {
        text: 'Cancel',
        style: 'cancel',
      },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            await AsyncStorage.removeItem('hearingassist_audiogram');

            setLeftEar(createEmptyProfile());
            setRightEar(createEmptyProfile());
            setMessage('Audiogram profile cleared.');
          } catch (error) {
            setMessage('Unable to clear audiogram profile.');
          }
        },
      },
    ]
  );
};


  const renderEarSection = (
    title: string,
    ear: 'left' | 'right',
    profile: EarProfile
  ) => (
    <View style={styles.earCard}>
      <View style={styles.earHeader}>
        <View
          style={[
            styles.earIndicator,
            { backgroundColor: ear === 'left' ? '#38A8F0' : '#EF777D' },
          ]}
        />
        <Text style={styles.earTitle}>{title}</Text>
        <Text style={styles.earLabel}>
          {ear === 'left' ? 'LEFT' : 'RIGHT'}
        </Text>
      </View>

      <View style={styles.tableHeader}>
        <Text style={styles.tableHeading}>Frequency</Text>
        <Text style={styles.tableHeading}>Threshold</Text>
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
              value={profile[frequency]}
              onChangeText={value =>
                updateThreshold(ear, frequency, value)
              }
              keyboardType="numbers-and-punctuation"
              placeholder="--"
              placeholderTextColor="#64748B"
              maxLength={4}
            />
            <Text style={styles.unit}>dB HL</Text>
          </View>
        </View>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.heading}>Audiogram Profile</Text>

        <Text style={styles.subtitle}>
          Enter hearing thresholds from an audiologist-provided audiogram.
        </Text>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>What is an audiogram?</Text>
          <Text style={styles.infoText}>
            An audiogram records the quietest sounds a person can hear
            at different frequencies. These values help describe
            hearing sensitivity in each ear.
          </Text>
        </View>

        {renderEarSection('Left Ear', 'left', leftEar)}

        {renderEarSection('Right Ear', 'right', rightEar)}

        <View style={styles.noteCard}>
          <Text style={styles.noteTitle}>Important</Text>
          <Text style={styles.noteText}>
            Use thresholds measured by a qualified audiologist.
            These entries do not themselves determine safe or
            clinically appropriate amplification.
          </Text>
        </View>

        <Pressable
          style={styles.saveButton}
          onPress={validateProfile}
        >
          <Text style={styles.saveButtonText}>
            Save Audiogram Profile
          </Text>
        </Pressable>

        <Pressable
  style={styles.clearButton}
  onPress={clearProfile}
>
  <Text style={styles.clearButtonText}>
    Clear Audiogram Profile
  </Text>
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
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 20,
    paddingBottom: 35,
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
    marginTop: 23,
    marginBottom: 22,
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
  earCard: {
    backgroundColor: COLORS.card,
    borderRadius: 19,
    padding: 17,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  earHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  earIndicator: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  earTitle: {
    fontSize: 17,
    color: COLORS.text,
    fontWeight: '800',
    flex: 1,
  },
  earLabel: {
    fontSize: 10,
    color: COLORS.secondary,
    letterSpacing: 1.5,
    fontWeight: '700',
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
    backgroundColor: '#0B1220',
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
  noteCard: {
    backgroundColor: '#302A20',
    borderRadius: 15,
    padding: 16,
    marginTop: 4,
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
