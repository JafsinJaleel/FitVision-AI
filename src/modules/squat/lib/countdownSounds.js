let audioContext = null

function getAudioContext() {
  if (typeof window === 'undefined') {
    return null
  }
  if (!audioContext) {
    const Ctx = window.AudioContext ?? window.webkitAudioContext
    if (!Ctx) {
      return null
    }
    audioContext = new Ctx()
  }
  return audioContext
}

/**
 * @param {number} frequencyHz
 * @param {number} durationMs
 * @param {number} gainPeak
 */
function playTone(frequencyHz, durationMs, gainPeak) {
  const ctx = getAudioContext()
  if (!ctx) {
    return
  }
  if (ctx.state === 'suspended') {
    void ctx.resume()
  }

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(frequencyHz, now)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + durationMs / 1000 + 0.02)
}

/** Short tick for 3, 2, and 1. */
export function playCountdownTick() {
  playTone(880, 90, 0.12)
}

/** Distinct cue when the workout begins. */
export function playCountdownStart() {
  const ctx = getAudioContext()
  if (!ctx) {
    return
  }
  if (ctx.state === 'suspended') {
    void ctx.resume()
  }
  playTone(523, 100, 0.14)
  window.setTimeout(() => playTone(784, 140, 0.16), 110)
}

export function disposeCountdownAudio() {
  if (audioContext) {
    void audioContext.close()
    audioContext = null
  }
}