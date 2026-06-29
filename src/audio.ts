let audioCtx: AudioContext | null = null;
let isAudioMuted = false;

/**
 * Initializes and unlocks the AudioContext on user gesture.
 */
export function initAndUnlockAudio() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

/**
 * Sets the global mute state.
 */
export function setAudioMuteState(muted: boolean) {
  isAudioMuted = muted;
  if (!muted) {
    initAndUnlockAudio();
  }
}

/**
 * Generates an alarm-like beep sound using the Web Audio API synthesizer.
 */
export function playBeepAlert(times = 2, f1 = 880, f2 = 1200, intervalMs = 150) {
  if (isAudioMuted) return;
  
  try {
    initAndUnlockAudio();
    if (!audioCtx) return;

    let time = audioCtx.currentTime;
    
    for (let i = 0; i < times; i++) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.type = "sine";
      // Alternating pitch for dual-tone alarm effect
      osc.frequency.setValueAtTime(i % 2 === 0 ? f1 : f2, time);
      
      // High-frequency alert volume ramp
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(0.15, time + 0.02);
      gain.gain.setValueAtTime(0.15, time + 0.10);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      
      osc.start(time);
      osc.stop(time + 0.15);
      
      time += intervalMs / 1000;
    }
  } catch (error) {
    console.warn("Could not play dynamic audio beep:", error);
  }
}

/**
 * Speaks a custom warning phrase using HTML5 SpeechSynthesis.
 * Incorporates a throttle map to prevent overlapping or repeating the same warning too often.
 */
const speechThrottles: Record<string, number> = {};

export function speakWarning(phrase: string, throttleKey?: string, throttleMs = 8000) {
  if (isAudioMuted || !("speechSynthesis" in window)) return;
  
  const now = Date.now();
  if (throttleKey) {
    const lastSpoken = speechThrottles[throttleKey] || 0;
    if (now - lastSpoken < throttleMs) {
      return; // Throttled to avoid auditory fatigue
    }
    speechThrottles[throttleKey] = now;
  }
  
  try {
    window.speechSynthesis.cancel(); // Stop any pending speech immediately
    
    const utterance = new SpeechSynthesisUtterance(phrase);
    utterance.volume = 1.0;
    utterance.rate = 1.05; // Slightly faster for urgent alerts
    utterance.pitch = 1.0;
    
    // Select an English voice if available
    const voices = window.speechSynthesis.getVoices();
    const englishVoice = voices.find(v => v.lang.startsWith("en-") && v.name.includes("Google")) || 
                         voices.find(v => v.lang.startsWith("en-")) || 
                         voices[0];
                         
    if (englishVoice) {
      utterance.voice = englishVoice;
    }
    
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn("Speech synthesis failed:", err);
  }
}
