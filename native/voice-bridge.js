/**
 * Contrato común para las integraciones nativas de voz.
 * Este módulo no inicia escucha permanente por sí solo.
 * En navegador/PWA informa que solo está disponible el flujo web existente.
 */
export function createNativeVoiceBridge() {
  const capacitor = globalThis.Capacitor;
  const native = Boolean(capacitor?.isNativePlatform?.());

  return {
    isNative: native,
    platform: capacitor?.getPlatform?.() || 'web',
    async requestActivation() {
      if (!native) {
        return { ok: false, reason: 'native-app-required' };
      }
      return { ok: false, reason: 'native-voice-plugin-not-installed' };
    },
    async stopListening() {
      return { ok: true, stopped: false, reason: 'native-voice-plugin-not-installed' };
    }
  };
}

export const nativeVoice = createNativeVoiceBridge();
