// GhostRollAudioController.ts
// Owns the two non-spatial one-shot SFX for Ghost Roll: the soft end-of-step chime
// (StepChime.wav) and the quiet pinch confirmation tap (ButtonTap.wav). Both use
// LowLatency playback because they react to input. Counters let tests verify plays
// even when an AudioComponent is unwired.

import { LOG_PREFIX } from "./GhostRollSceneContracts";

@component
export class GhostRollAudioController extends BaseScriptComponent {
  @input @allowUndefined @hint("AudioComponent playing StepChime.wav") chimeAudio!: AudioComponent;
  @input @allowUndefined @hint("AudioComponent playing ButtonTap.wav") tapAudio!: AudioComponent;
  @input @widget(new SliderWidget(0, 1, 0.05)) chimeVolume: number = 0.8;
  @input @widget(new SliderWidget(0, 1, 0.05)) tapVolume: number = 0.35;

  private chimeCount: number = 0;
  private tapCount: number = 0;

  onAwake(): void {
    this.configure(this.chimeAudio, this.chimeVolume, "chimeAudio");
    this.configure(this.tapAudio, this.tapVolume, "tapAudio");
  }

  playChime(): void {
    this.chimeCount++;
    this.restartAndPlay(this.chimeAudio);
  }

  playTap(): void {
    this.tapCount++;
    this.restartAndPlay(this.tapAudio);
  }

  getChimeCount(): number {
    return this.chimeCount;
  }

  getTapCount(): number {
    return this.tapCount;
  }

  private isWired(c: AudioComponent): boolean {
    return !!c && !isNull(c);
  }

  private configure(c: AudioComponent, volume: number, label: string): void {
    if (!this.isWired(c)) {
      print(`${LOG_PREFIX} GhostRollAudio: ${label} not wired`);
      return;
    }
    try {
      c.playbackMode = Audio.PlaybackMode.LowLatency;
    } catch (e) {
      print(`${LOG_PREFIX} GhostRollAudio: could not set LowLatency on ${label}: ${e}`);
    }
    c.volume = volume;
  }

  private restartAndPlay(c: AudioComponent): void {
    if (!this.isWired(c)) {
      return;
    }
    try {
      if (c.isPlaying()) {
        c.stop(false);
      }
      c.play(1);
    } catch (e) {
      print(`${LOG_PREFIX} GhostRollAudio: play failed: ${e}`);
    }
  }
}
