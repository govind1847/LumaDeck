import { Haptics, ImpactStyle } from '@capacitor/haptics';

/**
 * Triggers a light tactile impact via @capacitor/haptics on native devices,
 * falling back cleanly to the Web Vibration API in mobile browsers.
 */
export async function triggerLightHaptic() {
  try {
    if (window.LumaDevice) return window.LumaDevice.tap();
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
    } catch {
      // No-op when haptics are unavailable
    }
  }
}
