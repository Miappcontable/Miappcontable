import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

export function createNativeVoiceBridge() {
  const capacitor = globalThis.Capacitor;
  const native = Boolean(capacitor?.isNativePlatform?.());
  return {
    isNative: native,
    platform: capacitor?.getPlatform?.() || 'web',
    SpeechRecognition: class NativeSpeechRecognition {
      constructor() {
        this.lang = 'es-CO'; this.continuous = false; this.interimResults = false;
        this.maxAlternatives = 1; this.onresult = null; this.onerror = null; this.onend = null;
        this.stopped = false; this.started = false;
      }
      async start() {
        this.stopped = false;
        try {
          const status = await SpeechRecognition.checkPermissions();
          if (status.speechRecognition !== 'granted') {
            const requested = await SpeechRecognition.requestPermissions();
            if (requested.speechRecognition !== 'granted') throw Object.assign(new Error('Permiso de micrófono denegado'), { code: 'not-allowed' });
          }
          if (this.stopped) return;
          this.started = true;
          const result = await SpeechRecognition.start({ language: this.lang || 'es-CO', maxResults: Math.max(1, Math.min(5, this.maxAlternatives || 1)), partialResults: false, popup: false });
          if (!this.stopped) {
            const transcript = result?.matches?.[0] || '';
            if (transcript && this.onresult) {
              const results = [[{ transcript, confidence: 0.9 }]];
              results[0].isFinal = true;
              this.onresult({ results, resultIndex: 0 });
            }
          }
          this.started = false; this.onend?.();
        } catch (error) {
          this.started = false;
          if (!this.stopped) this.onerror?.({ error: error?.code || (String(error?.message || '').toLowerCase().includes('permission') ? 'not-allowed' : 'network'), message: error?.message || String(error) });
          this.onend?.();
        }
      }
      async stop() { this.stopped = true; if (this.started) { try { await SpeechRecognition.stop(); } catch {} } }
      async abort() { return this.stop(); }
    },
    async requestPermissions() {
      const status = await SpeechRecognition.checkPermissions();
      return status.speechRecognition === 'granted' ? status : SpeechRecognition.requestPermissions();
    },
    async speak({ text, lang = 'es-CO', rate = 1, volume = 1 }) {
      await TextToSpeech.stop().catch(() => {});
      return TextToSpeech.speak({ text: String(text || ''), lang, rate: Math.max(0.5, Math.min(2, Number(rate) || 1)), pitch: 1, volume: Math.max(0, Math.min(1, Number(volume))), queueStrategy: 0 });
    },
    async stopSpeaking() { return TextToSpeech.stop(); }
  };
}
export const nativeVoice = createNativeVoiceBridge();
