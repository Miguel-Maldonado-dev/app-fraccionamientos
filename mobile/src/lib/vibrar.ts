import * as Haptics from 'expo-haptics'

/** Vibración breve de confirmación (apertura exitosa). */
export function vibrarApertura(): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
}
