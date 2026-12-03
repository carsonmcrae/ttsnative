/**
 * Purpose: AudioWorklet processor that sends mono PCM samples to the page, losslessly.
 * Scope: Copies the first input channel into batches of 4096 frames sent over the message port; on a
 *   "stop" message or at the optional maximum frame count it sends what is left, then "done".
 * Does NOT belong: Capture setup and encoding (src/lib/audio/pcmRecorder.ts).
 */
class PcmCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.buffer = new Float32Array(4096);
    this.filled = 0;
    this.stopped = false;
    this.capturing = !options.processorOptions?.deferStart;
    this.remaining = options.processorOptions?.maxFrames ?? Infinity;
    this.port.onmessage = (event) => {
      if (event.data === 'stop') this.stop();
      if (event.data === 'start') this.capturing = true;
      if (event.data === 'hold') this.capturing = false;
    };
  }

  stop() {
    if (this.stopped) return;
    this.flush();
    this.stopped = true;
    this.port.postMessage('done');
  }

  flush() {
    if (this.filled === 0) return;
    this.port.postMessage(this.buffer.slice(0, this.filled));
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && this.capturing && !this.stopped) {
      for (const value of channel) {
        this.buffer[this.filled] = value;
        this.filled += 1;
        if (this.filled === this.buffer.length) this.flush();
        this.remaining -= 1;
        if (this.remaining === 0) {
          this.stop();
          break;
        }
      }
    }
    return !this.stopped;
  }
}

registerProcessor('pcm-capture', PcmCapture);
