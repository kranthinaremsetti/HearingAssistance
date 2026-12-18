
import { NativeTabs } from 'expo-router/native-tabs';

export default function AppTabs() {
  return (
    <NativeTabs
      tintColor="#24C8B5"
      backgroundColor="#0B1220"
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="house.fill"
          md="home"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="audiogram">
        <NativeTabs.Trigger.Label>Audiogram</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="waveform.path"
          md="graphic_eq"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="audio-test">
        <NativeTabs.Trigger.Label>Audio Test</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="mic.fill"
          md="mic"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="gearshape.fill"
          md="settings"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
