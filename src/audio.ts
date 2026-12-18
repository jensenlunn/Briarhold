// Sound, in the manner of an old game: short dry recordings, each play pitched a little by chance.
//
//   samples ─▶ gain (its loudness, falls off with distance) ─▶ panner (left or right of the eye) ─┐
//   loops (wind, torch) ─▶ gain ──────────────────────────────────────────────────────────────────┼─▶ master
//   the song (an <audio> element, streamed) ─▶ gain ──────────────────────────────────────────────┘     │
//                                                                             speakers ◀── compressor ◀─┘
//
// A browser only lets a page make sound once the player has touched it: nothing exists before unlock().
// The files are in public/audio (sources in its CREDITS.md): mono 22 kHz recordings, low-fi on purpose.

const AUDIO_PATH = `${import.meta.env.BASE_URL}audio/`

// Each sound: its takes (one is picked by chance) and the gain it is played at. The files are levelled by
// family (steps and loops -32 LUFS, the hit -24, voices -22.5): the gains set how loud each is in the game.
const SOUNDS = {
  stepGrass: { files: ['step-grass-1', 'step-grass-2', 'step-grass-3', 'step-grass-4'], volume: 1.8 },
  stepGravel: { files: ['step-gravel-1', 'step-gravel-2', 'step-gravel-3', 'step-gravel-4'], volume: 1.8 },
  land: { files: ['land'], volume: 1.2 },
  swing: { files: ['swing'], volume: 1 },
  hit: { files: ['hit'], volume: 1.3 },
  hurt: { files: ['hurt'], volume: 1 },
  down: { files: ['down'], volume: 1 },
  heal: { files: ['heal'], volume: 0.5 },
  club: { files: ['club'], volume: 1.1 },
  goblinAlert: { files: ['goblin-alert-1', 'goblin-alert-2'], volume: 0.9 },
  goblinHurt: { files: ['goblin-hurt-1', 'goblin-hurt-2'], volume: 0.9 },
  goblinDeath: { files: ['goblin-death'], volume: 1 },
  goblinIdle: { files: ['goblin-idle-1', 'goblin-idle-2'], volume: 0.6 },
}
export type SoundName = keyof typeof SOUNDS

// Loops that never stop. The wind is as loud as the gust that passes: from `calm` of its volume to all of it.
const WIND = { file: 'wind', volume: 1.3, calm: 0.35 }
const TORCH = { file: 'torch', volume: 0.65 }
// the song is mastered loud (-11.7 LUFS): it plays under the game, at about -28
const SONG = { url: `${AUDIO_PATH}music.mp3`, volume: 0.15 }

// how much the pitch of a sample differs from play to play: 0.12 is 6% up or down
const PITCH_SPREAD = 0.12
// a sound this far from the eye is half as loud, metres; past HEARING_RANGE it is not played
const HALF_LOUD_DISTANCE = 7
const HEARING_RANGE = 45
// how far to one side a sound beside the eye is heard, 0..1
const PAN_MOST = 0.7
// seconds the wind takes to follow a gust
const WIND_EASE_SECONDS = 0.6
// mute ramp time constant, seconds
const MUTE_EASE_SECONDS = 0.015

const ALL_SAMPLE_FILES = [...new Set([...Object.values(SOUNDS).flatMap((sound) => sound.files), WIND.file, TORCH.file])]

export function buildAudio() {
  const closing = new AbortController()
  addEventListener('pagehide', () => closing.abort(), { once: true })
  const rawBuffers = new Map<string, Promise<ArrayBuffer | undefined>>()
  const buffers = new Map<string, AudioBuffer>()
  const ear = { x: 0, z: 0, yaw: 0 }
  // all of these exist once the player has touched the page
  let live: { context: AudioContext; master: GainNode; wind: GainNode; song: HTMLAudioElement } | undefined
  let muted = false
  let songFailed = false
  let preloaded = false

  // A sound that fails to load is only missing: the game goes on without it.
  const missing = (error: unknown) => {
    if (!closing.signal.aborted) console.warn('sound not loaded:', error)
  }

  const fetchRaw = (file: string) => {
    let pending = rawBuffers.get(file)
    if (!pending) {
      pending = fetch(`${AUDIO_PATH}${file}.wav`, { signal: closing.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`${file}.wav: ${response.status}`)
          return response.arrayBuffer()
        })
        .catch((error) => {
          missing(error)
          return undefined
        })
      rawBuffers.set(file, pending)
    }
    return pending
  }

  const playSong = (song: HTMLAudioElement) => {
    if (songFailed || !song.paused) return
    song.play().catch((error) => {
      // Autoplay refusal can be retried on the next gesture; media/network failures stop retrying.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) songFailed = true
    })
  }

  const start = () => {
    const context = new AudioContext()
    const master = context.createGain()
    master.gain.value = muted ? 0 : 1
    // a pack that cries out at once is held under full level and never clips
    master.connect(context.createDynamicsCompressor()).connect(context.destination)
    const gain = (volume: number) => {
      const node = context.createGain()
      node.gain.value = volume
      node.connect(master)
      return node
    }
    const wind = gain(WIND.volume * WIND.calm)
    const torch = gain(TORCH.volume)

    // the song goes through the graph, not through the element's own volume: iOS ignores that
    const song = new Audio(SONG.url)
    song.loop = true
    song.addEventListener('error', () => {
      songFailed = true
    }, { once: true })
    context.createMediaElementSource(song).connect(gain(SONG.volume))

    const load = async (file: string) => {
      const raw = await fetchRaw(file)
      if (!raw || closing.signal.aborted) return false
      // Slice before decodeAudioData so the cached ArrayBuffer is never detached if reused.
      buffers.set(file, await context.decodeAudioData(raw.slice(0)))
      return true
    }
    const loop = ({ file, into }: { file: string; into: GainNode }) => {
      const buffer = buffers.get(file)
      if (!buffer) return
      const source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(into)
      source.start()
    }
    for (const file of Object.values(SOUNDS).flatMap((sound) => sound.files)) load(file).catch(missing)
    load(WIND.file)
      .then((ok) => ok && loop({ file: WIND.file, into: wind }))
      .catch(missing)
    load(TORCH.file)
      .then((ok) => ok && loop({ file: TORCH.file, into: torch }))
      .catch(missing)
    return { context, master, wind, song }
  }

  // a tab that is not seen makes no sound
  document.addEventListener('visibilitychange', () => {
    if (!live) return
    if (document.hidden) {
      live.song.pause()
      void live.context.suspend()
      return
    }
    void live.context.resume()
    playSong(live.song)
  })

  return {
    /** Fetches raw audio bytes during boot so first-interaction SFX decode immediately on unlock(). */
    preload() {
      if (preloaded) return Promise.resolve()
      preloaded = true
      return Promise.all(ALL_SAMPLE_FILES.map((file) => fetchRaw(file))).then(() => {})
    },
    /** Call from every key, click and touch: the first one starts the sound, a later one wakes it again. */
    unlock() {
      live ??= start()
      if (live.context.state === 'suspended') void live.context.resume()
      // refused until the browser counts a touch as one: the next touch asks again
      playSong(live.song)
    },
    /** Where the eye is and how hard the wind blows there, 0..1. Once a frame. */
    update({ x, z, yaw, gust }: { x: number; z: number; yaw: number; gust: number }) {
      Object.assign(ear, { x, z, yaw })
      if (!live) return
      const volume = WIND.volume * (WIND.calm + (1 - WIND.calm) * gust)
      live.wind.gain.setTargetAtTime(volume, live.context.currentTime, WIND_EASE_SECONDS)
    },
    /**
     * Plays one take of a sound. volume and rate scale its own. at: where in the world it is made (it is then
     * quieter with distance and heard to one side); without it the sound is the player's own. delay: seconds.
     */
    play({ sound, volume = 1, rate = 1, at, delay = 0 }: { sound: SoundName; volume?: number; rate?: number; at?: { x: number; z: number }; delay?: number }) {
      if (!live || live.context.state !== 'running') return
      const { files, volume: own } = SOUNDS[sound]
      const buffer = buffers.get(files[Math.floor(Math.random() * files.length)])
      if (!buffer) return
      let loudness = own * volume
      let side = 0
      if (at) {
        const dx = at.x - ear.x
        const dz = at.z - ear.z
        const distance = Math.hypot(dx, dz)
        if (distance > HEARING_RANGE) return
        loudness /= 1 + (distance / HALF_LOUD_DISTANCE) ** 2
        // the eye looks along (-sin yaw, -cos yaw): its right is (cos yaw, -sin yaw)
        if (distance > 0) side = ((dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / distance) * PAN_MOST
      }
      const { context, master } = live
      const source = context.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = rate * (1 + (Math.random() - 0.5) * PITCH_SPREAD)
      const gain = context.createGain()
      gain.gain.value = loudness
      const panner = context.createStereoPanner()
      panner.pan.value = side
      source.connect(gain).connect(panner).connect(master)
      source.start(context.currentTime + delay)
    },
    /** Turns all sound off or on again. Returns whether it is off now. */
    toggleMute() {
      muted = !muted
      if (live) live.master.gain.setTargetAtTime(muted ? 0 : 1, live.context.currentTime, MUTE_EASE_SECONDS)
      return muted
    },
    /** Returns whether audio is currently muted. */
    isMuted() {
      return muted
    },
  }
}
