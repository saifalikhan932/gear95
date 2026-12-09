import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNativeApp } from './nativeFile';

export async function hapticTap(style: 'light' | 'medium' = 'light'): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await Haptics.impact({
      style: style === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light,
    });
  } catch {
    // Ignore on unsupported devices/web
  }
}

export async function hapticNotify(type: 'success' | 'warning' = 'success'): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await Haptics.notification({
      type: type === 'warning' ? NotificationType.Warning : NotificationType.Success,
    });
  } catch {
    // Ignore on unsupported devices/web
  }
}
