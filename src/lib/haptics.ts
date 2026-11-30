import { Platform, Vibration } from 'react-native';

export type HapticPattern = 'selection' | 'light' | 'success';

/**
 * Trigger subtle, non-intrusive haptic feedback on supported iOS/Android/web devices.
 * Always fails silently on unsupported browsers or desktop devices.
 */
export function triggerHaptic(pattern: HapticPattern = 'light'): void {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        const duration = pattern === 'success' ? [12, 28, 16] : pattern === 'selection' ? 6 : 10;
        navigator.vibrate(duration);
      }
      return;
    }

    if (pattern === 'success') {
      Vibration.vibrate([0, 12, 30, 16]);
    } else if (pattern === 'selection') {
      Vibration.vibrate(6);
    } else {
      Vibration.vibrate(10);
    }
  } catch {
    // Ignore on platforms where vibration is unavailable or blocked.
  }
}
