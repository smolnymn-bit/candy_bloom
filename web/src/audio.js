/* Original procedural music and sound effects. No network or audio assets required. */
(function (root) {
  'use strict';
  let context = null, master = null, musicBus = null, sfxBus = null;
  let musicOn = false, soundOn = true, visible = true, volume = .55;
  let timer = null, nextTime = 0, step = 0, unlockBound = false, currentTrack = 'bloom';
  const musicNodes = new Set();
  const AudioContextClass = () => root.AudioContext || root.webkitAudioContext;

  // The first track is the original Candy Bloom loop, preserved note for note.
  const TRACKS = {
    bloom: {
      step: 60 / 88 / 2,
      chords: [
        [261.63, 329.63, 392.00, 493.88],
        [220.00, 261.63, 329.63, 392.00],
        [174.61, 220.00, 261.63, 329.63],
        [196.00, 246.94, 293.66, 392.00]
      ],
      bass: [130.81, 110.00, 87.31, 98.00],
      melody: [
        659.25, null, 783.99, 659.25, 523.25, null, 587.33, 659.25,
        587.33, null, 523.25, 493.88, 440.00, null, 523.25, 587.33,
        698.46, null, 659.25, 523.25, 493.88, null, 440.00, 493.88,
        587.33, null, 659.25, 783.99, 659.25, null, 523.25, null
      ],
      lead: 'sine', pad: 'sine', bassWave: 'triangle'
    },
    moon: {
      step: 60 / 72 / 2,
      chords: [
        [293.66, 349.23, 440.00, 523.25],
        [220.00, 261.63, 329.63, 392.00],
        [174.61, 220.00, 261.63, 349.23],
        [196.00, 246.94, 293.66, 369.99]
      ],
      bass: [146.83, 110.00, 87.31, 98.00],
      melody: [
        587.33, null, null, 698.46, null, 523.25, null, null,
        440.00, null, 523.25, null, 659.25, null, null, 493.88,
        698.46, null, null, 587.33, null, 440.00, null, null,
        523.25, null, 659.25, null, 587.33, null, null, null
      ],
      lead: 'sine', pad: 'sine', bassWave: 'sine'
    },
    pop: {
      step: 60 / 120 / 2,
      chords: [
        [261.63, 329.63, 392.00, 523.25],
        [349.23, 440.00, 523.25, 698.46],
        [293.66, 369.99, 440.00, 587.33],
        [392.00, 493.88, 587.33, 783.99]
      ],
      bass: [130.81, 174.61, 146.83, 196.00],
      melody: [
        523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.00, 698.46,
        523.25, 659.25, 783.99, 1046.50, 880.00, 783.99, 659.25, 587.33,
        587.33, 739.99, 880.00, 739.99, 659.25, 783.99, 987.77, 783.99,
        783.99, 987.77, 1174.66, 987.77, 783.99, 659.25, 587.33, 523.25
      ],
      lead: 'triangle', pad: 'sine', bassWave: 'triangle'
    }
  };
  const track = () => TRACKS[currentTrack] || TRACKS.bloom;
  // The header sound control is a master mute: keep the music preference, but
  // do not schedule or leave audible music nodes while sound is disabled.
  const canPlayMusic = () => musicOn && soundOn && visible;

  function ensure() {
    if (context) return context;
    const AC = AudioContextClass();
    if (!AC) return null;
    try {
      context = new AC();
      master = context.createGain();
      master.gain.value = soundOn ? volume : 0;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = .01;
      compressor.release.value = .25;
      master.connect(compressor);
      compressor.connect(context.destination);
      musicBus = context.createGain();
      musicBus.gain.value = .34;
      musicBus.connect(master);
      sfxBus = context.createGain();
      sfxBus.gain.value = .7;
      sfxBus.connect(master);
      const delay = context.createDelay(1);
      delay.delayTime.value = .23;
      const feedback = context.createGain();
      feedback.gain.value = .16;
      const wet = context.createGain();
      wet.gain.value = .13;
      musicBus.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(master);
      return context;
    } catch (_) {
      context = null;
      return null;
    }
  }

  function resume() {
    if (!context) return Promise.resolve(false);
    if (context.state === 'suspended') return context.resume().then(() => true).catch(() => false);
    return Promise.resolve(context.state === 'running');
  }

  function note(freq, when, duration, type, level, destination) {
    const c = ensure();
    if (!c || !destination || !freq) return;
    const osc = c.createOscillator(), gain = c.createGain(), filter = c.createBiquadFilter();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, when);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(type === 'triangle' ? 1100 : 2100, when);
    filter.Q.value = .35;
    gain.gain.setValueAtTime(.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, level), when + .025);
    gain.gain.exponentialRampToValueAtTime(.0001, when + duration);
    osc.connect(filter); filter.connect(gain); gain.connect(destination);
    osc.start(when); osc.stop(when + duration + .05);
    if (destination === musicBus) {
      musicNodes.add(osc);
      osc.onended = () => musicNodes.delete(osc);
    }
  }

  function scheduleStep(i, when) {
    const t = track();
    const chord = t.chords[Math.floor(i / 8) % t.chords.length];
    if (i % 8 === 0) {
      chord.forEach((freq, j) => note(freq, when + j * .025, 2.5, t.pad, .022, musicBus));
      note(chord[0] / 2, when, 2.2, t.bassWave, .032, musicBus);
    }
    if (i % 2 === 0) note(t.bass[Math.floor(i / 8) % t.bass.length], when, .48, t.bassWave, .038, musicBus);
    const noteFreq = t.melody[i % t.melody.length];
    if (noteFreq) note(noteFreq, when, .34, t.lead, .032, musicBus);
    if (i % 4 === 2) note(chord[2] * 2, when, .18, t.lead, .009, musicBus);
  }

  function schedule() {
    if (!context || !canPlayMusic() || context.state !== 'running') return;
    while (nextTime < context.currentTime + .45) {
      scheduleStep(step, nextTime);
      nextTime += track().step;
      step = (step + 1) % 32;
    }
  }

  function start() {
    if (!canPlayMusic() || timer) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    nextTime = c.currentTime + .06;
    step = 0;
    timer = root.setInterval(schedule, 100);
    schedule();
  }

  function stop() {
    if (timer) root.clearInterval(timer);
    timer = null;
    musicNodes.forEach(node => { try { node.stop(); } catch (_) {} });
    musicNodes.clear();
  }

  function bindUnlock() {
    if (unlockBound) return;
    unlockBound = true;
    const unlock = () => { ensure(); resume().then(() => { if (canPlayMusic()) start(); }); };
    root.document.addEventListener('pointerdown', unlock, { once: true });
    root.document.addEventListener('keydown', unlock, { once: true });
  }

  function init(options = {}) {
    if (options.track && TRACKS[options.track]) currentTrack = options.track;
    soundOn = options.sound !== false;
    setVolume(options.volume == null ? .55 : options.volume);
    bindUnlock();
    setMusic(!!options.music);
  }

  function setMusic(on) {
    musicOn = !!on;
    if (!canPlayMusic()) { stop(); return; }
    ensure(); bindUnlock();
    resume().then(ok => { if (ok && canPlayMusic()) start(); });
  }

  function setTrack(id) {
    if (!TRACKS[id]) return false;
    if (id !== currentTrack) { currentTrack = id; stop(); step = 0; }
    if (canPlayMusic()) {
      ensure(); bindUnlock();
      resume().then(ok => { if (ok && canPlayMusic()) start(); });
    }
    return true;
  }

  function setVisible(on) {
    visible = !!on;
    if (!canPlayMusic()) stop();
    else resume().then(ok => { if (ok && canPlayMusic()) start(); });
  }

  function setSound(on) {
    soundOn = !!on;
    if (master && context) {
      master.gain.cancelScheduledValues(context.currentTime);
      if (soundOn) master.gain.setTargetAtTime(volume, context.currentTime, .01);
      else master.gain.setValueAtTime(0, context.currentTime);
    }
    if (!soundOn) { stop(); return; }
    if (canPlayMusic()) {
      ensure(); bindUnlock();
      resume().then(ok => { if (ok && canPlayMusic()) start(); });
    }
  }
  function setVolume(value) {
    volume = Math.max(0, Math.min(1, Number(value) || 0));
    if (master && context) {
      master.gain.cancelScheduledValues(context.currentTime);
      if (soundOn) master.gain.setTargetAtTime(volume, context.currentTime, .03);
      else master.gain.setValueAtTime(0, context.currentTime);
    }
  }

  function sfx(kind) {
    if (!soundOn) return;
    const c = ensure();
    if (!c) return;
    const play = () => {
      if (!soundOn || !sfxBus) return;
      const t = c.currentTime + .01;
      const playNote = (freq, delay, duration, type = 'sine', level = .055) => note(freq, t + delay, duration, type, level, sfxBus);
      if (kind === 'select') playNote(520, 0, .08, 'sine', .04);
      if (kind === 'invalid') playNote(180, 0, .15, 'triangle', .045);
      if (kind === 'match') { playNote(660, 0, .13); playNote(880, .07, .15); }
      if (kind === 'combo') { playNote(784, 0, .12); playNote(1046, .09, .18); playNote(1318, .18, .2); }
      if (kind === 'win') [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => playNote(freq, i * .11, .3, 'sine', .05));
      if (kind === 'auto') { playNote(659.25, 0, .12, 'triangle', .05); playNote(880, .09, .16, 'triangle', .05); playNote(1174.66, .18, .24, 'sine', .055); }
      if (kind === 'victory') {
        // A longer original fanfare: rising melody, warm chord and a bright ending.
        [523.25, 659.25, 783.99, 1046.5, 987.77, 1174.66, 1318.51].forEach((freq, i) => playNote(freq, i * .13, .42, 'triangle', .06));
        [261.63, 329.63, 392, 523.25].forEach(freq => playNote(freq, .52, 1.15, 'sine', .035));
        playNote(1567.98, .98, .75, 'sine', .045);
      }
      if (kind === 'gift') { playNote(784, 0, .15); playNote(1175, .1, .22); }
    };
    if (c.state === 'suspended') resume().then(ok => { if (ok) play(); }); else play();
  }

  function getState() {
    return { supported: !!AudioContextClass(), context: context ? context.state : 'none', music: musicOn, playing: !!timer, sound: soundOn, volume, track: currentTrack, tracks: Object.keys(TRACKS) };
  }

  root.CandyAudio = { init, sfx, setMusic, setTrack, setVisible, setSound, setVolume, unlock: () => { ensure(); resume(); }, getState };
})(window);
