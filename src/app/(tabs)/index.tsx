
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  hasAudioError,
  startHearingAudio,
  stopHearingAudio,
} from '../../services/hearingAudio';
const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
  warning: '#F5B942',
};

export default function HomeScreen() {
  const router = useRouter();
  const [isActive, setIsActive] = useState(false);
  const [noiseReduction, setNoiseReduction] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  useEffect(() => {
  if (!isActive) return;

  const interval = setInterval(async () => {
    try {
      const hasError = await hasAudioError();

      if (hasError) {
        clearInterval(interval);

        await stopHearingAudio();

        setIsActive(false);

        Alert.alert(
          'Audio Disconnected',
          'Your audio device was disconnected. Reconnect your earbuds and start assistance again.'
        );
      }
    } catch (error) {
      console.log('Audio status check failed:', error);
    }
  }, 500);

  return () => clearInterval(interval);
}, [isActive]);
  const handleAssistance = async () => {
    if (isProcessing) return;

    setIsProcessing(true);

    try {
      if (isActive) {
        await stopHearingAudio();
        setIsActive(false);
      } else {
        await startHearingAudio();
        setIsActive(true);
      }
    } catch (error: any) {
      Alert.alert(
        'Audio Engine Error',
        error?.message || 'Unable to start audio assistance.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>
              PERSONAL HEARING ASSISTANT
            </Text>
            <Text style={styles.heading}>HearingAssist</Text>
          </View>

          <View style={styles.logo}>
            <Text style={styles.logoText}>HA</Text>
          </View>
        </View>

        {/* Bluetooth Status */}
        {/* Audio Engine Status */}
<View style={styles.connectionCard}>
  <View style={styles.connectionIcon}>
    <Text style={styles.bluetooth}>♫</Text>
  </View>

  <View style={styles.connectionInfo}>
    <Text style={styles.cardTitle}>Audio assistance</Text>
    <Text style={styles.muted}>
      {isActive ? 'Audio engine running' : 'Audio engine stopped'}
    </Text>
  </View>

  <View style={styles.statusBadge}>
    <View
      style={[
        styles.statusDot,
        isActive && { backgroundColor: COLORS.primary },
      ]}
    />
    <Text
      style={[
        styles.statusText,
        isActive && { color: COLORS.primary },
      ]}
    >
      {isActive ? 'Active' : 'Inactive'}
    </Text>
  </View>
</View>

        {/* Main Assistance Card */}
        <View style={styles.mainCard}>
          <Text style={styles.sectionLabel}>
            HEARING ASSISTANCE
          </Text>

          <View style={styles.soundCircle}>
            <Text style={styles.soundIcon}>〰</Text>
          </View>

          <Text style={styles.mainTitle}>
            {isActive ? 'Assistance Active' : 'Hear your world'}
          </Text>

          <Text style={styles.description}>
            {isActive
              ? 'Audio engine is running.'
              : 'Personalized sound enhancement based on your hearing profile.'}
          </Text>

          <Pressable
            style={[
              styles.startButton,
              isActive && styles.stopButton,
              isProcessing && { opacity: 0.6 },
            ]}
            onPress={handleAssistance}
            disabled={isProcessing}
          >
            <Text style={styles.startButtonText}>
              {isProcessing
                ? 'Please wait...'
                : isActive
                ? 'Stop Assistance'
                : 'Start Assistance'}
            </Text>
          </Pressable>

          <Text style={styles.demoNote}>
            {isActive ? 'AUDIO ENGINE ACTIVE' : 'READY TO START'}
          </Text>
        </View>
{/* Hearing Profiles */}
<View style={styles.sectionHeader}>
  <Text style={styles.sectionTitle}>Hearing Profile</Text>
  <Text style={styles.sectionAction}>Personalized</Text>
</View>

<Pressable
  onPress={() => router.push('/hearing-profile')}
  style={({ pressed }) => [
    styles.earRow,
    pressed && { opacity: 0.7 },
  ]}
>
  <View style={styles.earCard}>
    <Text style={styles.earEmoji}>◖</Text>
    <Text style={styles.earTitle}>Left Ear</Text>
    <Text style={styles.muted}>Configure profile</Text>
  </View>

  <View style={styles.earCard}>
    <Text style={styles.earEmoji}>◗</Text>
    <Text style={styles.earTitle}>Right Ear</Text>
    <Text style={styles.muted}>Configure profile</Text>
  </View>
</Pressable>
        {/* Audio Controls */}
        <Text style={[styles.sectionTitle, styles.audioHeading]}>
          Audio Enhancement
        </Text>

        <View style={styles.controlCard}>
          <View>
            <Text style={styles.cardTitle}>Noise Reduction</Text>
            <Text style={styles.muted}>
              Background noise control
            </Text>
          </View>

          <Pressable
            style={[
              styles.toggle,
              noiseReduction && styles.toggleActive,
            ]}
            onPress={() => setNoiseReduction(!noiseReduction)}
          >
            <View
              style={[
                styles.toggleCircle,
                noiseReduction && styles.toggleCircleActive,
              ]}
            />
          </Pressable>
        </View>

        {/* Bottom Information */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>
            Your hearing, your settings.
          </Text>
          <Text style={styles.muted}>
            Configure your audiogram to personalize sound amplification.
          </Text>
        </View>

        <Text style={styles.footer}>
          HEARINGASSIST · PERSONALIZED AUDIO TECHNOLOGY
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
    paddingTop: 12,
    paddingBottom: 28,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 25,
  },
  greeting: {
    fontSize: 10,
    letterSpacing: 2,
    color: COLORS.primary,
    fontWeight: '700',
  },
  heading: {
    fontSize: 27,
    fontWeight: '800',
    color: COLORS.text,
    marginTop: 5,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#193B45',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoText: {
    color: COLORS.primary,
    fontWeight: '900',
    fontSize: 17,
  },
  connectionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
  },
  connectionIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: '#20354C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bluetooth: {
    color: COLORS.primary,
    fontSize: 25,
  },
  connectionInfo: {
    flex: 1,
    marginLeft: 12,
  },
  cardTitle: {
    color: COLORS.text,
    fontWeight: '700',
    fontSize: 14,
  },
  muted: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 5,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#332B22',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 20,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 5,
    backgroundColor: COLORS.warning,
    marginRight: 6,
  },
  statusText: {
    color: COLORS.warning,
    fontSize: 11,
    fontWeight: '700',
  },
  mainCard: {
    backgroundColor: COLORS.card,
    borderRadius: 24,
    padding: 23,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 26,
  },
  sectionLabel: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
  },
  soundCircle: {
    width: 105,
    height: 105,
    borderRadius: 55,
    backgroundColor: '#193C46',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#28665F',
  },
  soundIcon: {
    color: COLORS.primary,
    fontSize: 53,
  },
  mainTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: COLORS.text,
  },
  description: {
    color: COLORS.secondary,
    textAlign: 'center',
    lineHeight: 21,
    fontSize: 13,
    marginTop: 10,
    marginBottom: 23,
  },
  startButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 16,
    width: '100%',
    alignItems: 'center',
  },
  stopButton: {
    backgroundColor: '#D65B5B',
  },
  startButtonText: {
    color: '#071923',
    fontSize: 15,
    fontWeight: '800',
  },
  demoNote: {
    color: COLORS.secondary,
    fontSize: 9,
    letterSpacing: 1.5,
    marginTop: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 13,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },
  sectionAction: {
    fontSize: 11,
    color: COLORS.primary,
  },
  earRow: {
    flexDirection: 'row',
    gap: 13,
  },
  earCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    padding: 17,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  earEmoji: {
    fontSize: 27,
    color: COLORS.primary,
    marginBottom: 10,
  },
  earTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  audioHeading: {
    marginTop: 25,
    marginBottom: 13,
  },
  controlCard: {
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 17,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggle: {
    width: 48,
    height: 27,
    borderRadius: 20,
    backgroundColor: '#475569',
    justifyContent: 'center',
    padding: 3,
  },
  toggleActive: {
    backgroundColor: COLORS.primary,
  },
  toggleCircle: {
    height: 21,
    width: 21,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  toggleCircleActive: {
    alignSelf: 'flex-end',
  },
  infoCard: {
    marginTop: 18,
    padding: 17,
    borderRadius: 17,
    backgroundColor: '#172D39',
  },
  infoTitle: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  footer: {
    color: '#64748B',
    textAlign: 'center',
    fontSize: 9,
    letterSpacing: 1,
    marginTop: 25,
  },
});
