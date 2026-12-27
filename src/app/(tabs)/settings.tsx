
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';
import { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getOutputDevice,
  setNoiseReductionEnabled,
  setWDRCEnabled,
  setWDRCParameters,
  type OutputDevice,
  type WDRCParameters,
} from '../../services/hearingAudio';

const COLORS = {
  background: '#0B1220',
  card: '#151F30',
  cardInner: '#101A2A',
  primary: '#24C8B5',
  text: '#F4F7FC',
  secondary: '#94A3B8',
  border: '#263449',
  warning: '#F5B942',
  blue: '#38A8F0',
  red: '#EF777D',
};

const SETTINGS_KEY = 'hearingassist_audio_settings';
const AUDIOGRAM_KEY = 'hearingassist_audiogram';

const FREQUENCIES = [
  '250', '500', '1000', '1500', '2000',
  '3000', '4000', '6000', '8000',
];

const DEFAULT_WDRC_PARAMETERS: WDRCParameters = {
  kneePoint: -30,
  ratio: 2,
  maxGain: 12,
  attack: 10,
  release: 100,
};

export default function SettingsScreen() {
  const [noiseReduction, setNoiseReduction] = useState(false);
  const [wdrcEnabled, setWdrcEnabled] = useState(true);

  const [wdrcParameters, setWdrcParameters] =
    useState<WDRCParameters>(DEFAULT_WDRC_PARAMETERS);

  const [outputDevice, setOutputDevice] = useState<OutputDevice | null>(null);
  const [leftConfigured, setLeftConfigured] = useState(false);
  const [rightConfigured, setRightConfigured] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadSettings = async () => {
      try {
        const saved = await AsyncStorage.getItem(SETTINGS_KEY);

        if (!mounted) return;

        if (saved) {
          const parsed = JSON.parse(saved);

          const savedNoiseReduction = parsed.noiseReduction ?? false;
          const savedWdrc = parsed.wdrcEnabled ?? true;

          const savedParameters: WDRCParameters = {
            ...DEFAULT_WDRC_PARAMETERS,
            ...(parsed.wdrcParameters ?? {}),
          };

          setWdrcParameters(savedParameters);
          setNoiseReduction(savedNoiseReduction);
          setWdrcEnabled(savedWdrc);

          await setWDRCParameters(savedParameters);
          await setNoiseReductionEnabled(savedNoiseReduction);
          await setWDRCEnabled(savedWdrc);
        } else {
          setWdrcParameters(DEFAULT_WDRC_PARAMETERS);
          setWdrcEnabled(true);

          await setWDRCParameters(DEFAULT_WDRC_PARAMETERS);
          await setWDRCEnabled(true);
        }

        const audiogram = await AsyncStorage.getItem(AUDIOGRAM_KEY);

        if (!mounted) return;

        if (audiogram) {
          const parsed = JSON.parse(audiogram);

          const isConfigured = (ear: Record<string, unknown>) =>
            FREQUENCIES.every(frequency => {
              const rawValue = ear?.[frequency];

              if (
                rawValue === undefined ||
                rawValue === null ||
                String(rawValue).trim() === ''
              ) {
                return false;
              }

              const value = Number(rawValue);

              return Number.isFinite(value) && value >= -10 && value <= 120;
            });

          setLeftConfigured(isConfigured(parsed.leftEar ?? {}));
          setRightConfigured(isConfigured(parsed.rightEar ?? {}));
        }
      } catch (error) {
        console.error('Error loading settings:', error);
      }
    };

    loadSettings();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const checkDevice = async () => {
      try {
        const device = await getOutputDevice();

        if (mounted) {
          setOutputDevice(device);
        }
      } catch (error) {
        console.error('Device detection failed:', error);
      }
    };

    checkDevice();

    const interval = setInterval(checkDevice, 2000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const saveSettings = async (
    noise: boolean,
    wdrc: boolean,
    wdrcParams: WDRCParameters = wdrcParameters
  ) => {
    try {
      await AsyncStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          noiseReduction: noise,
          wdrcEnabled: wdrc,
          wdrcParameters: wdrcParams,
        })
      );
    } catch (error) {
      console.error('Error saving settings:', error);
    }
  };

  const toggleNoiseReduction = async (value: boolean) => {
    try {
      await setNoiseReductionEnabled(value);
      setNoiseReduction(value);
      await saveSettings(value, wdrcEnabled);
    } catch (error) {
      console.error('Noise reduction update failed:', error);
    }
  };

  const toggleWDRC = async (value: boolean) => {
    try {
      await setWDRCEnabled(value);
      setWdrcEnabled(value);
      await saveSettings(noiseReduction, value);
    } catch (error) {
      console.error('WDRC update failed:', error);
    }
  };

  const updateWDRCParameter = (
    key: keyof WDRCParameters,
    value: number
  ) => {
    const updated = {
      ...wdrcParameters,
      [key]: value,
    };

    setWdrcParameters(updated);

    setWDRCParameters(updated).catch(error => {
      console.error('WDRC parameter update failed:', error);
    });
  };

  const saveWDRCParameter = (
    key: keyof WDRCParameters,
    value: number
  ) => {
    const updated = {
      ...wdrcParameters,
      [key]: value,
    };

    setWdrcParameters(updated);
    saveSettings(noiseReduction, wdrcEnabled, updated);
  };

  const renderToggle = (
    title: string,
    description: string,
    icon: keyof typeof MaterialCommunityIcons.glyphMap,
    value: boolean,
    onChange: (value: boolean) => void
  ) => (
    <View style={styles.settingRow}>
      <View style={styles.settingIcon}>
        <MaterialCommunityIcons
          name={icon}
          size={21}
          color={COLORS.primary}
        />
      </View>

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

  const renderWDRCSlider = (
    title: string,
    description: string,
    key: keyof WDRCParameters,
    min: number,
    max: number,
    step: number,
    unit: string
  ) => (
    <View style={styles.parameterContainer}>
      <View style={styles.parameterHeader}>
        <View style={styles.parameterTitleContainer}>
          <Text style={styles.parameterTitle}>{title}</Text>
          <Text style={styles.parameterDescription}>{description}</Text>
        </View>

        <View style={styles.valueBadge}>
          <Text style={styles.parameterValue}>
            {wdrcParameters[key].toFixed(key === 'ratio' ? 1 : 0)}
            {unit}
          </Text>
        </View>
      </View>

      <Slider
        style={styles.slider}
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={wdrcParameters[key]}
        onValueChange={value => updateWDRCParameter(key, value)}
        onSlidingComplete={value => saveWDRCParameter(key, value)}
        minimumTrackTintColor={COLORS.primary}
        maximumTrackTintColor="#334155"
        thumbTintColor={COLORS.primary}
      />

      <View style={styles.rangeRow}>
        <Text style={styles.rangeText}>{min}{unit}</Text>
        <Text style={styles.rangeText}>{max}{unit}</Text>
      </View>
    </View>
  );

  const renderEarStatus = (
    ear: string,
    configured: boolean,
    color: string
  ) => (
    <View style={styles.earStatus}>
      <View style={[styles.earIcon, { backgroundColor: `${color}18` }]}>
        <MaterialCommunityIcons
          name="ear-hearing"
          size={21}
          color={color}
        />
      </View>

      <View style={styles.earInfo}>
        <Text style={styles.earTitle}>{ear}</Text>
        <Text style={styles.earSubtitle}>
          {configured ? 'All thresholds entered' : 'Thresholds incomplete'}
        </Text>
      </View>

      <View
        style={[
          styles.statusBadge,
          configured ? styles.successBadge : styles.pendingBadge,
        ]}
      >
        <Text
          style={[
            styles.statusBadgeText,
            { color: configured ? COLORS.primary : COLORS.warning },
          ]}
        >
          {configured ? 'Ready' : 'Pending'}
        </Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>PERSONALIZATION</Text>
            <Text style={styles.title}>Settings</Text>
            <Text style={styles.subtitle}>
              Manage your audio preferences and device settings.
            </Text>
          </View>

          <View style={styles.headerIcon}>
            <MaterialCommunityIcons
              name="tune-variant"
              size={27}
              color={COLORS.primary}
            />
          </View>
        </View>

        {/* Audio Processing */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons
                name="waveform"
                size={20}
                color={COLORS.primary}
              />
            </View>

            <View>
              <Text style={styles.heading}>Audio Processing</Text>
              <Text style={styles.sectionSubtitle}>
                Control real-time audio adjustments
              </Text>
            </View>
          </View>

          {renderToggle(
            'Noise Reduction',
            'RNNoise-based suppression in the live audio pipeline.',
            'waveform',
            noiseReduction,
            toggleNoiseReduction
          )}

          <View style={styles.separator} />

          {renderToggle(
            'Dynamic Range Compression',
            'Adjusts amplification based on incoming sound levels.',
            'volume-equal',
            wdrcEnabled,
            toggleWDRC
          )}

          <View style={styles.separator} />

          <View style={styles.parameterSectionHeader}>
            <Text style={styles.parameterSectionTitle}>
              WDRC Parameters
            </Text>

            <View style={styles.experimentalBadge}>
              <Text style={styles.experimentalText}>EXPERIMENTAL</Text>
            </View>
          </View>

          {renderWDRCSlider(
            'Knee Point',
            'Compression threshold',
            'kneePoint',
            -50,
            -20,
            1,
            ' dBFS'
          )}

          {renderWDRCSlider(
            'Compression Ratio',
            'Amount of compression',
            'ratio',
            1,
            4,
            0.1,
            ':1'
          )}

          {renderWDRCSlider(
            'Maximum Gain',
            'Maximum applied gain',
            'maxGain',
            0,
            12,
            1,
            ' dB'
          )}

          {renderWDRCSlider(
            'Attack Time',
            'Response to increasing sound',
            'attack',
            5,
            50,
            1,
            ' ms'
          )}

          {renderWDRCSlider(
            'Release Time',
            'Recovery after sound decreases',
            'release',
            50,
            300,
            5,
            ' ms'
          )}

          <View style={styles.infoBox}>
            <MaterialCommunityIcons
              name="information-outline"
              size={18}
              color={COLORS.warning}
            />
            <Text style={styles.infoText}>
              These are experimental DSP parameters, not clinically
              prescribed hearing-aid settings. Changes are applied
              to the native audio engine.
            </Text>
          </View>
        </View>

        {/* Audiogram */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons
                name="chart-line"
                size={20}
                color={COLORS.primary}
              />
            </View>

            <View>
              <Text style={styles.heading}>Audiogram Profile</Text>
              <Text style={styles.sectionSubtitle}>
                Your saved hearing thresholds
              </Text>
            </View>
          </View>

          {renderEarStatus('Left Ear', leftConfigured, COLORS.blue)}

          <View style={styles.separator} />

          {renderEarStatus('Right Ear', rightConfigured, COLORS.red)}

          <Text style={styles.infoNote}>
            Your audiogram thresholds are used as reference information
            when generating your Hearing Profile.
          </Text>
        </View>

        {/* Output Device */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons
                name="headphones"
                size={20}
                color={COLORS.primary}
              />
            </View>

            <View>
              <Text style={styles.heading}>Audio Output Device</Text>
              <Text style={styles.sectionSubtitle}>
                Current listening device
              </Text>
            </View>
          </View>

          <View style={styles.deviceBox}>
            <View
              style={[
                styles.deviceIcon,
                {
                  backgroundColor: outputDevice
                    ? '#24C8B518'
                    : '#F5B94218',
                },
              ]}
            >
              <MaterialCommunityIcons
                name="headphones"
                size={27}
                color={outputDevice ? COLORS.primary : COLORS.warning}
              />
            </View>

            <View style={styles.deviceInfo}>
              <Text style={styles.deviceName} numberOfLines={1}>
                {outputDevice ? outputDevice.name : 'No output device'}
              </Text>

              <Text style={styles.deviceDescription}>
                {outputDevice
                  ? 'Audio output device detected'
                  : 'Connect Bluetooth, wired or USB-C earphones.'}
              </Text>
            </View>

            <View
              style={[
                styles.connectionDot,
                {
                  backgroundColor: outputDevice
                    ? COLORS.primary
                    : COLORS.warning,
                },
              ]}
            />
          </View>

          <View style={styles.connectionStatus}>
            <Text style={styles.connectionLabel}>Connection Status</Text>
            <Text
              style={[
                styles.connectionValue,
                { color: outputDevice ? COLORS.primary : COLORS.warning },
              ]}
            >
              {outputDevice ? 'Connected' : 'Disconnected'}
            </Text>
          </View>
        </View>

        {/* Prototype Information */}
        <View style={styles.notice}>
          <View style={styles.noticeHeader}>
            <MaterialCommunityIcons
              name="shield-alert-outline"
              size={20}
              color={COLORS.warning}
            />
            <Text style={styles.noticeTitle}>Prototype Information</Text>
          </View>

          <Text style={styles.noticeText}>
            HearingAssist is an experimental hearing-assistance prototype.
            The audio engine supports personalized EQ, Wide Dynamic Range
            Compression, digital peak limiting and RNNoise-based noise
            reduction. It is not a clinically validated hearing aid.
          </Text>
        </View>

        {/* Footer */}
        <View style={styles.footerContainer}>
          <MaterialCommunityIcons
            name="ear-hearing"
            size={15}
            color="#64748B"
          />
          <Text style={styles.footer}>
            HEARINGASSIST · AUDIO PREFERENCES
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
    paddingBottom: 35,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  eyebrow: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 7,
  },
  title: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
    maxWidth: 260,
  },
  headerIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: '#24C8B518',
    borderWidth: 1,
    borderColor: '#24C8B535',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    marginTop: 18,
    padding: 17,
    borderRadius: 20,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 19,
  },
  sectionIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: '#24C8B518',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  heading: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionSubtitle: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 4,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.cardInner,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  settingInfo: {
    flex: 1,
    paddingRight: 7,
  },
  settingTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  settingDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 4,
  },
  separator: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 13,
  },
  parameterSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 19,
  },
  parameterSectionTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },
  experimentalBadge: {
    backgroundColor: '#F5B94218',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  experimentalText: {
    color: COLORS.warning,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  parameterContainer: {
    marginBottom: 21,
  },
  parameterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  parameterTitleContainer: {
    flex: 1,
    paddingRight: 8,
  },
  parameterTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  parameterDescription: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 4,
  },
  valueBadge: {
    backgroundColor: '#24C8B518',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  parameterValue: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  slider: {
    width: '100%',
    height: 38,
    marginTop: 5,
  },
  rangeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rangeText: {
    color: '#64748B',
    fontSize: 9,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F5B94212',
    borderRadius: 12,
    padding: 12,
    marginTop: 2,
    gap: 9,
  },
  infoText: {
    color: '#D6C6A6',
    fontSize: 10,
    lineHeight: 16,
    flex: 1,
  },
  earStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  earIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  earInfo: {
    flex: 1,
  },
  earTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  earSubtitle: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 4,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  successBadge: {
    backgroundColor: '#24C8B518',
  },
  pendingBadge: {
    backgroundColor: '#F5B94218',
  },
  statusBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  infoNote: {
    color: COLORS.secondary,
    fontSize: 10,
    lineHeight: 16,
    marginTop: 15,
  },
  deviceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardInner,
    borderRadius: 14,
    padding: 12,
  },
  deviceIcon: {
    width: 45,
    height: 45,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  deviceInfo: {
    flex: 1,
    paddingRight: 8,
  },
  deviceName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  deviceDescription: {
    color: COLORS.secondary,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 4,
  },
  connectionDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  connectionStatus: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 15,
  },
  connectionLabel: {
    color: COLORS.secondary,
    fontSize: 10,
  },
  connectionValue: {
    fontSize: 10,
    fontWeight: '800',
  },
  notice: {
    backgroundColor: '#302A20',
    borderRadius: 16,
    padding: 16,
    marginTop: 18,
    borderWidth: 1,
    borderColor: '#59472B',
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  noticeTitle: {
    color: COLORS.warning,
    fontWeight: '800',
    fontSize: 12,
  },
  noticeText: {
    color: '#D6C6A6',
    fontSize: 10,
    lineHeight: 17,
    marginTop: 10,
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
    letterSpacing: 1,
    fontWeight: '700',
  },
});
