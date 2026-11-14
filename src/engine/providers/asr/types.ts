import type { TranscriptionResult } from "../../../contracts/interview";

export interface AsrProvider {
  transcribeAudio(blob: Blob): Promise<TranscriptionResult>;
}

export class VoiceHealthTracker {
  private failures = 0;

  get voiceEnabled(): boolean {
    return this.failures < 2;
  }

  recordSuccess(): void {
    this.failures = 0;
  }

  recordFailure(): void {
    this.failures += 1;
  }

  reset(): void {
    this.failures = 0;
  }
}
