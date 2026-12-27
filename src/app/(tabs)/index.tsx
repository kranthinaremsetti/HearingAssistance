
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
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
  getOutputDevice,
  hasAudioError,
  startHearingAudio,
  stopHearingAudio,
  type OutputDevice,
} from '../../services/hearingAudio';

const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
  warning: '#F5B942',
  danger: '#E76F6F',
  iconBg: '#203B48',
};

const PROFILE_KEY = 'hearingassist_fitting_profile';

export default function HomeScreen() {
  const router = useRouter();

  const [isActive, setIsActive] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [outputDevice, setOutputDevice] = useState<OutputDevice | null>(null);
  const [profileConfigured, setProfileConfigured] = useState(false);

  const refreshDevice = useCallback(async () => {
    try {
      const device = await getOutputDevice();
      setOutputDevice(device);
      return device;
    } catch (error) {
      console.error('Device detection failed:', error);
      setOutputDevice(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshDevice();

    const interval = setInterval(refreshDevice, 1500);

    return () => clearInterval(interval);
  }, [refreshDevice]);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;

      const loadProfile = async () => {
        try {
          const saved = await AsyncStorage.getItem(PROFILE_KEY);

          if (!mounted) return;

          if (!saved) {
            setProfileConfigured(false);
            return;
          }

          const profile = JSON.parse(saved);

          const isValidProfile = (gains: unknown) =>
            Array.isArray(gains) &&
            gains.length === 9 &&
            gains.every(
              value =>
                typeof value === 'number' &&
                Number.isFinite(value) &&
                value >= -12 &&
                value <= 12
            );

          setProfileConfigured(
            isValidProfile(profile.leftGains) &&
            isValidProfile(profile.rightGains)
          );
        } catch (error) {
          console.error('Profile loading failed:', error);
          setProfileConfigured(false);
        }
      };

      loadProfile();

      return () => {
        mounted = false;
      };
    }, [])
  );

  useEffect(() => {
    if (!isActive) return;

    let checking = false;

    const interval = setInterval(async () => {
      if (checking) return;
      checking = true;

      try {
        const hasError = await hasAudioError();

        if (hasError) {
          await stopHearingAudio();
          setIsActive(false);

          Alert.alert(
            'Audio Disconnected',
            'Your listening device was disconnected. Reconnect it and start assistance again.'
          );
        }
      } catch (error) {
        console.log('Audio status check failed:', error);
      } finally {
        checking = false;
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
        return;
      }

      const device = await refreshDevice();

      if (!device) {
        Alert.alert(
          'Connect Earphones',
          'Please connect Bluetooth, wired or USB-C earphones before starting hearing assistance.'
        );
        return;
      }

      const latestDevice = await getOutputDevice();

      if (!latestDevice) {
        setOutputDevice(null);

        Alert.alert(
          'Device Disconnected',
          'Please reconnect your earphones before starting assistance.'
        );
        return;
      }

      setOutputDevice(latestDevice);

      await startHearingAudio();
      setIsActive(true);
    } catch (error: any) {
      Alert.alert(
        'Audio Engine Error',
        error?.message || 'Unable to start audio assistance.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const connected = outputDevice !== null;

  const openProfile = () => router.push('/hearing-profile');
  const openSettings = () => router.push('/settings');
  const openAudiogram = () => router.push('/audiogram');

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>PERSONAL AUDIO EXPERIENCE</Text>
            <Text style={styles.heading}>HearingAssist</Text>
            <Text style={styles.welcome}>
              Your hearing, your way.
            </Text>
          </View>

          <View style={styles.logo}>
            <MaterialCommunityIcons
              name="ear-hearing"
              size={29}
              color={COLORS.primary}
            />
          </View>
        </View>

        <Text style={styles.subtitle}>
          Personalized audio assistance for everyday listening.
        </Text>

        {/* Connected Device */}
        <View style={styles.deviceCard}>
          <View style={styles.deviceIcon}>
            <MaterialCommunityIcons
              name="headphones"
              size={27}
              color={COLORS.primary}
            />
          </View>

          <View style={styles.deviceInfo}>
            <Text style={styles.deviceLabel}>LISTENING DEVICE</Text>

            <Text style={styles.deviceName} numberOfLines={1}>
              {connected
                ? outputDevice.name
                : 'No device connected'}
            </Text>

            <Text style={styles.deviceDescription}>
              {connected
                ? 'Ready for audio assistance'
                : 'Connect your earphones to continue'}
            </Text>
          </View>

          <View style={styles.connectionStatus}>
            <View
              style={[
                styles.connectionDot,
                connected && styles.connectedDot,
              ]}
            />
            <Text
              style={[
                styles.connectionText,
                connected && styles.connectedText,
              ]}
            >
              {connected ? 'Connected' : 'Offline'}
            </Text>
          </View>
        </View>

        {/* Main Assistance Card */}
        <View style={styles.mainCard}>
          <View
            style={[
              styles.soundCircle,
              isActive && styles.activeCircle,
            ]}
          >
            <MaterialCommunityIcons
              name="waveform"
              size={53}
              color={COLORS.primary}
            />
          </View>

          <Text style={styles.mainTitle}>
            {isActive ? 'Assistance is Active' : 'Ready to Listen?'}
          </Text>

          <Text style={styles.description}>
            {isActive
              ? 'Your personalized audio processing is running.'
              : connected
                ? 'Start your personalized hearing assistance.'
                : 'Connect an audio output device before starting.'}
          </Text>

          <Pressable
            onPress={handleAssistance}
            disabled={isProcessing || (!connected && !isActive)}
            style={({ pressed }) => [
              styles.startButton,
              isActive && styles.stopButton,
              (!connected && !isActive) && styles.disabledButton,
              pressed && styles.pressed,
            ]}
          >
            <MaterialCommunityIcons
              name={isActive ? 'stop-circle-outline' : 'play-circle-outline'}
              size={21}
              color={isActive ? COLORS.text : '#071923'}
            />

            <Text
              style={[
                styles.startButtonText,
                isActive && styles.stopButtonText,
              ]}
            >
              {isProcessing
                ? 'Please wait...'
                : isActive
                  ? 'Stop Assistance'
                  : 'Start Assistance'}
            </Text>
          </Pressable>

          <View style={styles.engineStatusContainer}>
            <View
              style={[
                styles.statusDot,
                isActive
                  ? styles.activeStatusDot
                  : connected
                    ? styles.readyStatusDot
                    : styles.offlineStatusDot,
              ]}
            />
            <Text style={styles.engineStatus}>
              {isActive
                ? 'AUDIO ENGINE RUNNING'
                : !connected
                  ? 'WAITING FOR DEVICE'
                  : profileConfigured
                    ? 'READY TO START'
                    : 'DEVICE CONNECTED · PROFILE NOT SET'}
            </Text>
          </View>
        </View>

        {/* Hearing Profile */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Your Hearing Profile</Text>

          <View
            style={[
              styles.profileBadge,
              profileConfigured
                ? styles.savedBadge
                : styles.pendingBadge,
            ]}
          >
            <Text
              style={[
                styles.profileBadgeText,
                profileConfigured
                  ? styles.savedText
                  : styles.pendingText,
              ]}
            >
              {profileConfigured ? 'SAVED' : 'NOT SET'}
            </Text>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.profileCard,
            pressed && styles.pressed,
          ]}
          onPress={openProfile}
        >
          <View style={styles.profileIcon}>
            <MaterialCommunityIcons
              name="tune-variant"
              size={25}
              color={COLORS.primary}
            />
          </View>

          <View style={styles.profileInfo}>
            <Text style={styles.profileTitle}>
              Personalized Fitting
            </Text>

            <Text style={styles.profileDescription}>
              {profileConfigured
                ? 'Manage your left and right ear settings.'
                : 'Set up your hearing profile and fitting adjustments.'}
            </Text>
          </View>

          <MaterialCommunityIcons
            name="chevron-right"
            size={25}
            color={COLORS.primary}
          />
        </Pressable>

        {/* Quick Access */}
        <Text style={styles.sectionTitleQuick}>Quick Access</Text>

        <View style={styles.quickAccessRow}>
          <Pressable
            style={({ pressed }) => [
              styles.quickCard,
              pressed && styles.pressed,
            ]}
            onPress={openAudiogram}
          >
            <View style={styles.quickIcon}>
              <MaterialCommunityIcons
                name="chart-bell-curve"
                size={25}
                color={COLORS.primary}
              />
            </View>

            <Text style={styles.quickTitle}>Audiogram</Text>
            <Text style={styles.quickDescription}>
              Hearing thresholds
            </Text>

            <MaterialCommunityIcons
              name="arrow-up-right"
              size={18}
              color={COLORS.secondary}
              style={styles.quickArrow}
            />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.quickCard,
              pressed && styles.pressed,
            ]}
            onPress={openSettings}
          >
            <View style={styles.quickIcon}>
              <MaterialCommunityIcons
                name="tune"
                size={25}
                color={COLORS.primary}
              />
            </View>

            <Text style={styles.quickTitle}>Audio Settings</Text>
            <Text style={styles.quickDescription}>
              Processing controls
            </Text>

            <MaterialCommunityIcons
              name="arrow-up-right"
              size={18}
              color={COLORS.secondary}
              style={styles.quickArrow}
            />
          </Pressable>
        </View>

        {/* Information */}
        <View style={styles.noteCard}>
          <View style={styles.noteHeader}>
            <MaterialCommunityIcons
              name="information-outline"
              size={20}
              color={COLORS.primary}
            />
            <Text style={styles.noteTitle}>
              Personalized listening
            </Text>
          </View>

          <Text style={styles.noteText}>
            Explore your hearing profile and audio preferences
            to customize your listening experience.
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
    paddingTop: 15,
    paddingBottom: 35,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  welcome: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 8,
  },
  logo: {
    width: 53,
    height: 53,
    borderRadius: 18,
    backgroundColor: '#193B45',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
    borderWidth: 1,
    borderColor: '#28665F',
  },
  subtitle: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 22,
  },
  deviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
  },
  deviceIcon: {
    width: 47,
    height: 47,
    borderRadius: 15,
    backgroundColor: COLORS.iconBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deviceInfo: {
    flex: 1,
    marginLeft: 13,
  },
  deviceLabel: {
    color: COLORS.secondary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  deviceName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  deviceDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 4,
  },
  connectionStatus: {
    alignItems: 'center',
    marginLeft: 7,
  },
  connectionDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.warning,
    marginBottom: 5,
  },
  connectedDot: {
    backgroundColor: COLORS.primary,
  },
  connectionText: {
    color: COLORS.warning,
    fontSize: 9,
    fontWeight: '700',
  },
  connectedText: {
    color: COLORS.primary,
  },
  mainCard: {
    backgroundColor: COLORS.card,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    padding: 24,
    marginTop: 19,
  },
  soundCircle: {
    width: 105,
    height: 105,
    borderRadius: 53,
    backgroundColor: '#193C46',
    borderWidth: 1,
    borderColor: '#28665F',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 19,
  },
  activeCircle: {
    backgroundColor: '#174B45',
    borderColor: COLORS.primary,
  },
  mainTitle: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: '800',
  },
  description: {
    color: COLORS.secondary,
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 9,
    marginBottom: 22,
  },
  startButton: {
    width: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 15,
    paddingVertical: 15,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 9,
  },
  stopButton: {
    backgroundColor: COLORS.danger,
  },
  disabledButton: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.75,
  },
  startButtonText: {
    color: '#071923',
    fontSize: 14,
    fontWeight: '800',
  },
  stopButtonText: {
    color: COLORS.text,
  },
  engineStatusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 17,
    gap: 7,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  activeStatusDot: {
    backgroundColor: COLORS.primary,
  },
  readyStatusDot: {
    backgroundColor: COLORS.primary,
  },
  offlineStatusDot: {
    backgroundColor: COLORS.warning,
  },
  engineStatus: {
    color: COLORS.secondary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 13,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  profileBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  savedBadge: {
    backgroundColor: '#163B38',
  },
  pendingBadge: {
    backgroundColor: '#40351F',
  },
  profileBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  savedText: {
    color: COLORS.primary,
  },
  pendingText: {
    color: COLORS.warning,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
  },
  profileIcon: {
    width: 47,
    height: 47,
    borderRadius: 15,
    backgroundColor: COLORS.iconBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileInfo: {
    flex: 1,
    marginLeft: 13,
    marginRight: 8,
  },
  profileTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  profileDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 5,
  },
  sectionTitleQuick: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 27,
    marginBottom: 13,
  },
  quickAccessRow: {
    flexDirection: 'row',
    gap: 12,
  },
  quickCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    minHeight: 145,
  },
  quickIcon: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: COLORS.iconBg,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 13,
  },
  quickTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  quickDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
  },
  quickArrow: {
    position: 'absolute',
    right: 13,
    top: 14,
  },
  noteCard: {
    backgroundColor: '#172D39',
    padding: 17,
    borderRadius: 17,
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#23424B',
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  noteTitle: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  noteText: {
    color: '#C0D0D8',
    fontSize: 11,
    lineHeight: 18,
    marginTop: 9,
  },
  footer: {
    color: '#64748B',
    fontSize: 9,
    textAlign: 'center',
    letterSpacing: 1,
    marginTop: 26,
  },
});
