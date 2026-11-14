export interface SpeechSpeaker {
  speak(text: string): Promise<void>;
  cancel(): void;
}

export class BrowserSpeechSynthesizer implements SpeechSpeaker {
  async speak(text: string): Promise<void> {
    if (!text.trim() || !globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) {
      return;
    }
    const synthesis = globalThis.speechSynthesis;
    synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    const voices = synthesis.getVoices();
    const voice =
      voices.find((item) => item.lang === "zh-CN" && item.localService) ??
      voices.find((item) => item.lang.toLowerCase().startsWith("zh"));
    if (voice) utterance.voice = voice;

    await new Promise<void>((resolve) => {
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      synthesis.speak(utterance);
    });
  }

  cancel(): void {
    globalThis.speechSynthesis?.cancel();
  }
}
