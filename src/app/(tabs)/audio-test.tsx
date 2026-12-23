
import {
    requestRecordingPermissionsAsync,
    useAudioStream,
} from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';

export default function AudioTestScreen() {
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [actualSampleRate, setActualSampleRate] = useState(0);
  const [actualChannels, setActualChannels] = useState(0);
  const [bufferCount, setBufferCount] = useState(0);

  const bufferCountRef = useRef(0);

  const { stream, isStreaming } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: 'float32',
    onBuffer: () => {
      bufferCountRef.current += 1;

      // Update the screen every 10 buffers.
      if (bufferCountRef.current % 10 === 0) {
        setBufferCount(bufferCountRef.current);
      }
    },
  });

  useEffect(() => {
    return () => {
      stream.stop();
    };
  }, [stream]);

  const startCapture = async () => {
    try {
      setError('');
      setStarting(true);

      const permission = await requestRecordingPermissionsAsync();

      if (!permission.granted) {
        setError('Microphone permission was denied.');
        return;
      }

      setPermissionGranted(true);

      bufferCountRef.current = 0;
      setBufferCount(0);

      await stream.start();

      setActualSampleRate(stream.sampleRate);
      setActualChannels(stream.channels);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Unable to start microphone.'
      );
    } finally {
      setStarting(false);
    }
  };

  const stopCapture = () => {
    try {
      stream.stop();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Unable to stop microphone.'
      );
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Audio Engine Test</Text>
      <Text style={styles.subtitle}>
        Real-time microphone capture for HearingAssist
      </Text>

      <View style={styles.card}>
        <Text style={styles.label}>MICROPHONE STATUS</Text>

        <Text style={styles.status}>
          {isStreaming ? 'Microphone Active' : 'Not Recording'}
        </Text>

        <Text style={styles.description}>
          {isStreaming
            ? 'Capturing live microphone audio.'
            : 'Start capture to test microphone input.'}
        </Text>

        <Pressable
          style={[
            styles.button,
            isStreaming && styles.stopButton,
          ]}
          disabled={starting}
          onPress={isStreaming ? stopCapture : startCapture}
        >
          {starting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              {isStreaming ? 'Stop Capture' : 'Start Capture'}
            </Text>
          )}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>LIVE AUDIO STREAM</Text>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Sample Rate</Text>
          <Text style={styles.infoValue}>
            {actualSampleRate || '—'} Hz
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Channels</Text>
          <Text style={styles.infoValue}>
            {actualChannels || '—'}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>PCM Buffers Received</Text>
          <Text style={styles.infoValue}>
            {bufferCount}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Permission</Text>
          <Text style={styles.infoValue}>
            {permissionGranted ? 'Granted' : 'Not requested'}
          </Text>
        </View>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Text style={styles.note}>
        Microphone capture test only. Audio is not amplified, filtered,
        or played through the earbuds.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#081321',
    padding: 20,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: 'bold',
    marginTop: 20,
  },
  subtitle: {
    color: '#91A4B8',
    fontSize: 14,
    marginTop: 8,
    marginBottom: 25,
  },
  card: {
    backgroundColor: '#142438',
    borderRadius: 16,
    padding: 20,
    marginBottom: 18,
  },
  label: {
    color: '#7E9BB5',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  status: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '600',
    marginTop: 15,
  },
  description: {
    color: '#A8B9CA',
    marginTop: 8,
    fontSize: 13,
  },
  button: {
    backgroundColor: '#0D9488',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 22,
  },
  stopButton: {
    backgroundColor: '#DC5555',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  infoLabel: {
    color: '#A8B9CA',
    fontSize: 14,
  },
  infoValue: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  error: {
    color: '#FF7777',
    marginBottom: 15,
  },
  note: {
    color: '#8194A8',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 5,
  },
});
