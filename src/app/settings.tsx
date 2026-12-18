
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Switch,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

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

export default function SettingsScreen() {
  const [noiseReduction, setNoiseReduction] = useState(true);
  const [speechEnhancement, setSpeechEnhancement] = useState(true);
  const [mode, setMode] = useState<'normal' | 'speech'>('normal');
  const [leftConfigured, setLeftConfigured] = useState(false);
  const [rightConfigured, setRightConfigured] = useState(false);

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
            'Reduce unwanted background noise.',
            noiseReduction,
            toggleNoiseReduction
          )}

          <View style={styles.separator} />

          {renderToggle(
            'Speech Enhancement',
            'Prepare speech-focused processing.',
            speechEnhancement,
            toggleSpeechEnhancement
          )}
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
            These preferences are saved locally. They currently configure
            the app interface only and do not change live audio processing.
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
