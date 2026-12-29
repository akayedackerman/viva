// Sends 16-bit sound in 64 ms pieces. The audio context already runs at 16 kHz.
class Pcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.piece = new Int16Array(1024);
    this.at = 0;
  }
  process(inputs) {
    const sound = inputs[0][0];
    if (sound)
      for (const v of sound) {
        this.piece[this.at++] = Math.max(-1, Math.min(1, v)) * 32767;
        if (this.at === this.piece.length) {
          this.port.postMessage(this.piece.buffer.slice(0));
          this.at = 0;
        }
      }
    return true;
  }
}
registerProcessor("pcm", Pcm);
