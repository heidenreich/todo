# Browser technologies and open-source libraries for an interactive learn-to-play-guitar web app (state as of December 2026)

Method notes for the report writer:
- Library versions, last-release dates and licences below were read directly from the npm registry on 2026-12-14 (source links are `registry.npmjs.org/<package>`). "Last release" is the publish date of the `latest` dist-tag.
- GitHub star counts and npm download counts could NOT be retrieved in this session (api.github.com and api.npmjs.org were blocked by the session network policy; alphatab.net and web.dev could not be fetched directly either, so those are cited via search-result summaries). Popularity is therefore mostly a gap; do not invent star counts.
- Items in "Inferences" are my engineering judgement or background knowledge not verified against a source in this session; treat them as such.

## 1. Microphone input and real-time analysis (Web Audio, AudioWorklet, getUserMedia constraints, iOS Safari)

### Takeaway
Capturing a guitar through the mic and analysing it in an AudioWorklet is feasible in all current browsers, but iOS/iPadOS Safari remains the problem platform: turning off echo cancellation (which a tuner/pitch tracker wants) changes audio routing and volume, constraints are not always honoured, and there are open regressions in iOS 26-27. Plan for a per-platform audio set-up path and real-device testing rather than a single code path.

### Cited Findings
- A WebKit bug titled as an iOS 26.2-to-27 regression reports that with a mic stream open and echo cancellation ON, AudioWorklet playback (a 440 Hz tone) clicks/crackles; with `echoCancellation: false` it plays cleanly, but output moves to the receiver (earpiece) at much lower volume — [WebKit bug 326286](https://bugs.webkit.org/show_bug.cgi?id=326286)
- Long-standing iOS behaviour: when the mic is captured, non-MediaStream audio volume drops; users perceive "low volume" but since iOS 15 audio is routed to the earpiece instead of the speaker by default — [WebKit bug 236219](https://bugs.webkit.org/show_bug.cgi?id=236219); [WebKit bug 230902](https://bugs.webkit.org/show_bug.cgi?id=230902)
- The commonly cited workaround is the Audio Session API: set `navigator.audioSession.type = 'play-and-record'` before capture (and back to `playback` afterwards). Commenters report it helps in some cases but not reliably (audio still at ~50% for some) — [WebKit bug 236219](https://bugs.webkit.org/show_bug.cgi?id=236219); [WebKit bug 271305](https://bugs.webkit.org/show_bug.cgi?id=271305)
- A further workaround described by a bug reporter (their own experiment, not documented behaviour): reset session type to `'auto'` before capture, then set `'play-and-record'` to force iOS to re-route — [WebKit bug 282939](https://bugs.webkit.org/show_bug.cgi?id=282939)
- A 2026 WebKit bug reports that on iOS/iPadOS audio capture quality is degraded (including reduced sample rate) with or without `echoCancellation: false` — [WebKit bug 311451](https://bugs.webkit.org/show_bug.cgi?id=311451)
- Constraints are not always honoured: on Safari 26 for macOS a developer found `getUserMedia` ignores `channelCount` when echo cancellation is off — [Apple Developer Forums thread 804765](https://developer.apple.com/forums/thread/804765)
- An older, still-referenced WebKit bug: audio processing (a low-pass) could not be disabled on capture — [WebKit bug 192932](https://bugs.webkit.org/show_bug.cgi?id=192932)
- A separate report says `getUserMedia` fails to obtain the microphone on some iOS 26.x builds while video still works — [WebKit bug 319706](https://bugs.webkit.org/show_bug.cgi?id=319706)
- In iOS home-screen (standalone) web apps, capture permission has historically been re-prompted on route/hash changes and does not reliably persist across sessions; the stream can be stopped when the main route changes. Sources are 2020-2024 and no 2026 confirmation was found — [WebKit bug 215884](https://bugs.webkit.org/show_bug.cgi?id=215884); [Apple Developer Forums thread 788518](https://developer.apple.com/forums/thread/788518)
- AudioWorklet delivers audio in 128-sample render quanta; a working open-source pattern is to forward each 128-sample block into a WASM pitch tracker (pitchlite) — [sevagh/pitchlite listing](https://awesome.ecosyste.ms/projects/github.com%2Fsevagh%2Fpitchlite)
- Jonas Wagner's browser guitar tuner writes the DSP in Rust compiled to WebAssembly with a plain TypeScript UI — [29a.ch guitar tuner](https://29a.ch/2020/04/15/guitar-tuner)
- `standardized-audio-context` (cross-browser Web Audio shim), MIT, latest 25.3.77 published 2024-08-31 — [npm registry](https://registry.npmjs.org/standardized-audio-context)

### Inferences
- Recommended capture constraints for instrument analysis: `{ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }`, then read back `track.getSettings()` to see what was actually applied, because (per the bugs above) Safari may ignore some. Voice-oriented processing (AEC/NS/AGC) suppresses sustained tonal content and pumps levels, which harms both tuners and chord detection. (Background knowledge; not sourced this session.)
- Architecture that follows from the above: `getUserMedia` → `MediaStreamAudioSourceNode` → `AudioWorkletNode` that accumulates 128-sample quanta into a ring buffer (2048-4096 samples) and either runs DSP in-worklet (WASM) or posts frames to a Worker; UI reads results via `postMessage`/SharedArrayBuffer. SharedArrayBuffer requires cross-origin isolation (COOP/COEP headers), which complicates embedding third-party video iframes. (Background knowledge.)
- On iOS, the AEC-off/earpiece trade-off means the practical recommendation is: tell iPhone users to use headphones for play-along modes, set `navigator.audioSession.type = 'play-and-record'` before capture, create/resume the AudioContext inside a user gesture, and keep one long-lived mic stream for the whole SPA session rather than re-requesting per screen (reduces re-prompts and route flapping).
- All iOS browsers have historically used WebKit, so Chrome/Firefox on iOS inherit these issues. (Background knowledge; EU alternative-engine status not checked.)
- Do not resample assumptions: read `audioContext.sampleRate` (commonly 44.1 or 48 kHz; Bluetooth headset mic profiles can force far lower rates) and pass it to the detector.

### Gaps
- Could not fetch MDN/caniuse pages directly for AudioWorklet, `MediaTrackConstraints` or the Audio Session API, so exact first-supported versions are not cited here. (AudioWorklet has been in all major engines for years; verify exact numbers on caniuse.)
- No authoritative statement was found on whether the iOS 26.2-27 regression (bug 326286) has been fixed in the currently shipping iOS; check the bug before launch.
- No 2026-dated source on iOS standalone-PWA mic permission persistence.

## 2. Monophonic pitch detection for a tuner and single-note feedback

### Takeaway
Monophonic pitch detection for guitar is a solved problem in the browser: a time-domain method (McLeod/MPM or YIN) over a ~2048-4096-sample window in an AudioWorklet gives tuner-grade accuracy; avoid raw FFT-bin peak picking, which cannot resolve low E. `pitchy` (MIT, MPM) is the simplest permissive choice though it is no longer actively released; several popular alternatives have copyleft licences (pitchfinder GPL-3, Essentia.js AGPL-3, aubio GPL) that matter for a commercial app. Small neural models (SwiftF0) now run client-side via ONNX and are the option for noisy rooms.

### Cited Findings
Algorithms and physics limits
- FFT-magnitude tuners "jump" on low E (E2, ~82 Hz) because bin width is too coarse at that frequency; time-domain methods are recommended instead — [DEV: Why your Web Audio tuner sucks at low notes](https://dev.to/sendotltd/why-your-web-audio-tuner-sucks-at-low-notes-and-what-to-use-instead-of-fft-391h)
- To separate E2 from F2 with plain Fourier methods you need ~4.9 Hz resolution, equating to ~200 ms latency — [Leiden thesis, Jonckheere 2021-22](https://theses.liacs.nl/pdf/2021-2022-JonckheereLde.pdf)
- At 48 kHz an 8192-sample window gives ~6 Hz resolution, close to the low E-F spacing — [29a.ch guitar tuner](https://29a.ch/2020/04/15/guitar-tuner)
- A 4096-sample buffer at 44.1 kHz is ~93 ms of audio per frame and is sufficient for detection down to about 80 Hz — [DEV: Building a chromatic tuner in the browser](https://dev.to/alphashark/building-a-chromatic-tuner-in-the-browser-with-the-web-audio-api-4860)
- Practitioner rule of thumb: minimum achievable latency is about twice the period of the lowest pitch (so roughly 24 ms for 82 Hz, before buffering overheads) — [JUCE forum: lowest-latency real-time pitch detection](https://forum.juce.com/t/lowest-latency-real-time-pitch-detection/51741)
- DAFx-14 paper: a very-low-latency pitch tracker tested on real guitar recordings showed accuracy similar to YIN, using E2 (82.41 Hz) as the reference lowest note — [Derrien, DAFx-14](https://www.dafx14.fau.de/papers/dafx14_olivier_derrien_a_very_low_latency_pitch_.pdf)
- Conflicting practitioner opinions on MPM vs YIN: a JUCE forum commenter says McLeod "outperforms YIN a bit", especially for low latency without post-processing — [JUCE forum](https://forum.juce.com/t/lowest-latency-real-time-pitch-detection/51741); whereas the author of a C++ implementation lists "inaccuracy at low pitches" as an MPM weakness — [sevagh/pitch-detection README](https://github.com/sevagh/pitch-detection/blob/cc2e6678b80839ff2382baec007a28cb6b0d6b2d/README.md)
- A comparison study found pYIN and CREPE perform better than YIN overall — [arXiv 2206.14357](https://arxiv.org/pdf/2206.14357)
- CREPE operates on 1024-sample raw-audio frames (at 16 kHz) — [CREPE paper, arXiv 1802.06182](https://arxiv.org/pdf/1802.06182); it reaches >90% at 10-cent tolerance on some datasets but its ~22M parameters limit real-time deployment — [SwiftF0 paper](https://arxiv.org/html/2508.18440v1)
- SwiftF0 (2025): 95,842 parameters, ~42x faster than CREPE on CPU, 91.80% harmonic mean at 10 dB SNR (over 12 points better than CREPE in that test), range 46.875-2093.75 Hz (G1-C7, covers guitar) — [SwiftF0 paper](https://arxiv.org/html/2508.18440v1); its demo runs fully client-side with WebAssembly and ONNX, and it processes 5 s of audio in ~132 ms on CPU — [swift-f0 on PyPI](https://pypi.org/project/swift-f0/)
- PESTO (2025 journal version): self-supervised, VQT-frame-based, claims <10 ms latency and a released real-time streaming implementation; no browser/ONNX build was found — [arXiv 2508.01488](https://arxiv.org/abs/2508.01488)

Libraries (npm registry data, 2026-12-14)
- `pitchy` — McLeod Pitch Method, aimed at tuners; MIT; pure ES module since v4; `findPitch(input, sampleRate)` returns `[pitchHz, clarity 0-1]`; latest 4.1.0 published 2024-01-04 (no release in ~3 years; small, stable code) — [npm registry](https://registry.npmjs.org/pitchy); [GitHub](https://github.com/ianprime0509/pitchy). Download counts conflict between sources: 920/week on npm vs 6,254 on socket.dev — [npm](https://npmjs.com/package/pitchy); [socket.dev](https://socket.dev/npm/package/pitchy)
- `pitchfinder` — collection of algorithms (YIN, AMDF, dynamic wavelet, autocorrelation, McLeod); latest 2.3.4 published 2025-12-16; licence field is "GNU v3" (GPL — copyleft) — [npm registry](https://registry.npmjs.org/pitchfinder); [GitHub](https://github.com/peterkhayes/pitchfinder)
- `aubiojs` — WASM build of aubio; latest 0.2.1 published 2022-11-08; no licence field in the npm metadata (effectively stale) — [npm registry](https://registry.npmjs.org/aubiojs)
- `essentia.js` — WASM build of MTG's Essentia (pitch algorithms such as YIN/pYIN/Melodia, plus chroma/HPCP, onsets, etc.); AGPL-3.0; latest npm release 0.1.3 published 2021-06-24 (5+ years old) — [npm registry](https://registry.npmjs.org/essentia.js). The project itself warns it is "under rapid development" and some algorithms are not manually tested in JS; supports real-time and offline use — [Essentia.js site](https://essentia.upf.edu/essentiajs)
- `ml5` — friendly ML wrapper (its pitch detection is CREPE-based on TensorFlow.js); MIT; actively released: 1.5.1 on 2026-12-03 — [npm registry](https://registry.npmjs.org/ml5)
- `meyda` — audio feature extraction (RMS, spectral features, chroma, MFCC); MIT; latest 5.6.3 published 2024-04-21 — [npm registry](https://registry.npmjs.org/meyda)
- `cwilso/PitchDetect` — the classic autocorrelation demo many tutorials copy — [GitHub](https://github.com/cwilso/PitchDetect)
- `@chordbook/tuner` — small open-source browser tuner package (v0.0.3) — [GitHub](https://github.com/chordbook/tuner)
- `fft.js` — MIT, 4.0.4, last published 2021-01-11 (stable utility) — [npm registry](https://registry.npmjs.org/fft.js)

### Inferences
- Recommended tuner design: AudioWorklet ring buffer of 2048 samples (≈43-46 ms, ~3.5 periods of E2) or 4096 for extra stability, hop 512-1024, MPM/YIN with parabolic interpolation, gate on clarity (>~0.9) and RMS, median/EMA smoothing over a few frames. This gives cent-level resolution with ~50-100 ms perceived response — adequate for a tuner and for "did you play the right single note" checks at beginner tempos.
- For single-note exercise scoring, combine an onset detector (energy/spectral-flux) with the pitch tracker: use onset time for timing, and the pitch estimate taken ~30-60 ms after the onset for correctness (the attack transient is inharmonic and causes octave errors).
- Licence screening is essential: `pitchy` (MIT) or a self-written YIN/MPM (the algorithms are ~100 lines) are safe for a closed-source product; `pitchfinder` (GPL-3), Essentia.js (AGPL-3) and aubio (GPL-3 upstream) would impose copyleft obligations on client-side code that is shipped to users.
- Neural pitch models are unnecessary for a clean tuner but worth evaluating (SwiftF0 via onnxruntime-web WASM) for noisy environments or phone mics; CREPE-via-ml5 is heavier and offers little benefit over MPM for guitar.
- Drop-D or 7-string/bass support pushes the lowest f0 to ~73 Hz or ~41 Hz and needs proportionally longer windows.

### Gaps
- No head-to-head benchmark of YIN vs MPM vs CREPE/SwiftF0 specifically on guitar E2 with window sizes and latency was found; the report should state that this needs in-house testing.
- Licence of SwiftF0's weights/code and whether PESTO has a browser build were not confirmed.
- GitHub stars for all pitch libraries could not be fetched.

## 3. Polyphonic chord and strum recognition in the browser

### Takeaway
Open-vocabulary chord recognition from a phone/laptop mic is materially less reliable than single-note detection (research systems plateau around 80% on major/minor vocabularies on studio recordings), but a learning app does not need open recognition: because the app knows which chord it asked for, it can do chord *verification* — score the chroma of the strum against the expected chord's pitch classes — which is feasible client-side with simple DSP. No maintained, permissively licensed, drop-in "guitar chord recogniser" npm package exists; expect to build this in-house. Commercial apps (Yousician) use proprietary recognition and do not publish details.

### Cited Findings
Reliability of chord recognition in general
- State-of-the-art automatic chord estimation yields weighted chord symbol recall around 80% for a major/minor vocabulary, and MIREX results have stagnated — [arXiv 1911.04973](https://arxiv.org/pdf/1911.04973); a December 2025 thesis likewise reports a low performance ceiling — [arXiv 2512.22621](https://arxiv.org/pdf/2512.22621)
- The "majmin" metric only compares major, minor and no-chord labels; sevenths, sus, dim, aug are ignored — [arXiv 1911.04973](https://arxiv.org/pdf/1911.04973)
- Transients and noise decrease chroma-based recognition accuracy (hence harmonic/percussive separation in many systems) — [ISMIR 2009 paper](https://iris.unipa.it/retrieve/8e75700e-a2f1-4d1a-9721-40c3a7138528/ISMIR2009.pdf)
- Template-based approaches lack a good mechanism for "no chord" detection — [Harte, QMUL thesis 2010](https://qmro.qmul.ac.uk/xmlui/bitstream/handle/123456789/534/HARTETowardsAutomatic2010.pdf?sequence=1)
- Baseline technique: compare each frame's 12-bin chroma vector against 24 major/minor templates and pick the best match — [FMP notebooks, AudioLabs Erlangen](https://audiolabs-erlangen.de/resources/MIR/FMP/C5/C5S2_ChordRec_Templates.html)

Browser implementations and building blocks
- Stark & Plumbley (2009) real-time chord recognition has TypeScript ports: `chord-recognition` on npm (author notes it is not meant to be efficient; v1.0.7, last published 2023-03-05, no licence field) — [npm](https://npmjs.com/package/chord-recognition); [npm registry](https://registry.npmjs.org/chord-recognition); and the `akkorder` project — [listing](https://awesome.ecosyste.ms/projects/github.com%2Fstackswithans%2Fakkorder). Original C++: [adamstark/Chord-Detector-and-Chromagram](https://github.com/adamstark/Chord-Detector-and-Chromagram)
- Chordabra (based on Stark's work) scores a chord by the residual chromagram energy after ignoring the chord's expected tones, normalised by number of expected tones — effectively a per-target-chord match score — [Chordabra README](https://github.com/High5Apps/chordabra/blob/master/README.md)
- "𝄞watch" Chrome extension computes chroma in C++ compiled to WebAssembly and reports near-instant live chord detection — [author blog](https://samyooole.github.io/blog/jekyll/2024/07/18/swatch.html)
- Essentia.js provides HPCP/chroma and chord-detection algorithms in WASM, but is AGPL-3.0 and its last npm release is from 2021 — [Essentia.js](https://essentia.upf.edu/essentiajs); [npm registry](https://registry.npmjs.org/essentia.js); an ISMIR 2021 late-breaking demo covers real-time browser use — [ISMIR 2021 LBD](https://archives.ismir.net/ismir2021/latebreaking/000008.pdf)
- Spotify Basic Pitch: lightweight, instrument-agnostic polyphonic note transcription with pitch-bend (ICASSP 2022); GuitarSet is among its training data; "works best on one instrument at a time" — [spotify/basic-pitch](https://github.com/spotify/basic-pitch); [paper](https://arxiv.org/pdf/2203.09893)
- The official browser port `@spotify/basic-pitch` (TensorFlow.js) is Apache-2.0, but its only releases are from 2022 (latest 1.0.1 on 2022-08-05) — [npm registry](https://registry.npmjs.org/@spotify/basic-pitch); [spotify/basic-pitch-ts](https://github.com/spotify/basic-pitch-ts)
- `@tensorflow/tfjs` itself has not had a release since 4.22.0 on 2024-10-21 — [npm registry](https://registry.npmjs.org/@tensorflow/tfjs); `@magenta/music` (Onsets and Frames piano transcription in the browser) last released 2021-11-01 — [npm registry](https://registry.npmjs.org/@magenta/music)
- `onnxruntime-web` is actively released (1.31.1 on 2026-10-26, MIT) and supports a WebGPU execution provider (`import 'onnxruntime-web/webgpu'`) — [npm registry](https://registry.npmjs.org/onnxruntime-web); [ONNX Runtime WebGPU docs](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html)
- WebGPU is available in Safari 26 (macOS Tahoe 26, iOS 26, iPadOS 26, visionOS 26), making it available across all major browsers — [web.dev](https://web.dev/blog/webgpu-supported-major-browsers)

Commercial approach
- Yousician describes "proprietary audio recognition technology" that gives real-time feedback by listening through the device microphone — [Yousician About](https://yousician.com/about)
- A Yousician patent (US 12,347,408 B2, "Method for identifying a song") claims detecting playing activity in successive segments of live audio and detecting notes and/or chords from the real-time signal (a patent claim, not a description of production code) — [USPTO Gazette](https://patentsgazette.uspto.gov/week26/OG/html/1536-1/US12347408-20250701.html)
- Yousician support notes recognition problems when the guitar was tuned with a different tuner and when effects are used on electric guitar — [Yousician support](https://support.yousician.com/hc/en-us/articles/46277332028817-Guitar-sound-recognition-issues)
- Yousician's GuitarTuna Play uses audio recognition to auto-scroll chord sheets in time with the player (i.e. score-following against known content) — [Guitar World](https://www.guitarworld.com/news/yousician-guitartuna-play)

### Inferences
- Recommended approach is verification, not transcription: (1) onset/strum detector triggers analysis; (2) compute a tuned, log-frequency chroma over ~100-200 ms after the attack (skip the first ~30 ms); (3) score against the expected chord's pitch-class template plus a small set of "confusable" chords (e.g. C vs Am vs Em; G vs G7) and accept if the target wins with margin; (4) gate on RMS/no-chord. This is consistent with how commercial apps behave as score-followers (inferred from the patent language and GuitarTuna Play; Yousician's actual algorithms are not public).
- Chroma cannot tell voicings apart, cannot tell *which string* is muted or buzzing, and is weak at distinguishing chords that share most pitch classes (C vs Cmaj7, D vs Dsus2). Per-string feedback ("your B string is muted") needs either multi-pitch estimation (Basic Pitch-class model) or a guided "play each string one at a time" check using the monophonic tracker — the latter is far more reliable and is a sensible UX fallback.
- Basic Pitch in the browser is best suited to offline/after-the-fact analysis (e.g. "record a take, then review") rather than frame-by-frame live scoring; its TF.js port is unmaintained and TF.js itself is stagnant, so if a neural multi-pitch model is wanted, converting to ONNX and running under onnxruntime-web (WASM with SIMD/threads, or WebGPU) is the more future-proof route. This conversion path was not verified in this session.
- Strum direction (up vs down) and pattern recognition from audio alone is a research-grade problem; scoring strum *timing* via onsets is feasible, strum direction is not reliably so. (No source found — treat as an assumption to validate.)
- Tuning dependency (noted by Yousician support) implies the app should make the tuner a mandatory pre-lesson step and/or estimate global tuning offset to shift chroma bins.

### Gaps
- No source quantifying real-time guitar chord recognition accuracy from phone/laptop microphones in ordinary rooms was found.
- No public technical description of Yousician, Simply Guitar, Fender Play or Justin Guitar recognition pipelines was found beyond marketing copy and the patent.
- No maintained, permissively licensed browser chord-recognition library was identified; whether one exists on GitHub could not be exhaustively checked (GitHub API blocked).
- Basic Pitch accuracy on guitar (GuitarSet numbers) and its real-time factor in current browsers were not retrieved.

## 4. Timing: metronome scheduling, latency and rhythm scoring

### Takeaway
Sample-accurate metronome and backing playback are achievable by scheduling on the Web Audio clock with a short JS look-ahead loop; the hard part is round-trip latency for scoring the player's input. `AudioContext.outputLatency` is now available in all major engines (Safari since 18.4), but input latency is not exposed reliably, so rhythm scoring needs a one-time calibration step and forgiving tolerance windows — especially with Bluetooth headphones.

### Cited Findings
- The canonical technique ("A Tale of Two Clocks") is look-ahead scheduling: a coarse JS timer wakes periodically and schedules upcoming events precisely against `AudioContext.currentTime` — [web.dev: audio scheduling](https://web.dev/articles/audio-scheduling); reference implementation: [cwilso/metronome](https://github.com/cwilso/metronome)
- `AudioContext.outputLatency` (estimate of hardware output delay, intended to capture e.g. Bluetooth earbuds or USB interfaces) is supported in Chrome/Edge 102, Firefox 70 and Safari 18.4; Baseline "newly available" since March 2025 — [web.dev: audio output latency](https://web.dev/articles/audio-output-latency); [caniuse](https://caniuse.com/mdn-api_audiocontext_outputlatency); [MDN](https://developer.mozilla.org/docs/Web/API/AudioContext/outputLatency)
- `AudioContext.baseLatency` (processing latency of the context, not hardware) has been Baseline widely available since April 2021 (Safari 14.1 / iOS 14.5) — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/baseLatency); [caniuse](https://caniuse.com/mdn-api_audiocontext_baselatency)
- The `latencyHint` constructor option is tracked separately in caniuse and was a late addition in WebKit — [caniuse](https://caniuse.com/mdn-api_audiocontext_audiocontext_options_latencyhint_parameter); [WebKit bug 214258](https://bugs.webkit.org/show_bug.cgi?id=214258)
- WebKit discussion notes the latency value should report zero while the context is suspended or not allowed to play, and flags fingerprinting concerns — [webkit-dev thread](https://lists.webkit.org/archives/list/webkit-dev@lists.webkit.org/thread/4XHD7NVSKU7HPLYDXYEWYBRFMMZPKLBZ)
- Pitch/onset analysis adds its own delay: e.g. a 4096-sample window is ~93 ms of audio — [DEV: chromatic tuner](https://dev.to/alphashark/building-a-chromatic-tuner-in-the-browser-with-the-web-audio-api-4860)

### Inferences
- Typical parameters from the look-ahead pattern (widely quoted: ~25 ms timer interval, ~100 ms schedule-ahead) are from background knowledge of the article; web.dev could not be fetched this session to confirm exact numbers.
- Drive the visual cursor/metronome flash from `audioContext.currentTime - outputLatency` inside `requestAnimationFrame` (or `getOutputTimestamp()`), not from `setInterval`, so visuals match what is heard.
- Timestamp player onsets in the audio domain, not with `performance.now()` at message receipt: in the AudioWorklet, compute onset time as `currentFrame`/sampleRate of the block where it occurred; this removes main-thread jitter. The remaining unknown is constant offset = output latency + acoustic path + input (ADC/OS) latency. Measure it with a calibration routine (play clicks through the speaker, detect them in the mic — a loopback test — or ask the user to tap/strum along) and store per device/output route; re-calibrate when the output device changes (`devicechange` event).
- Scoring windows should be generous: for beginners something like ±50-80 ms "good" and ±120-150 ms "ok" after calibration; Bluetooth output (commonly 150-300 ms and variable) should trigger a warning recommending wired headphones or speakers. These numbers are engineering judgement, not sourced.
- Since `outputLatency` can read 0 when suspended and its accuracy varies by platform, treat it as an initial estimate that calibration refines.
- If speakers are used rather than headphones, the backing track/metronome bleeds into the mic with AEC disabled; mitigations: headphones, a visual-only or haptic metronome, spectral gating of known click frequencies, or onset detection restricted to guitar band.

### Gaps
- No source found giving measured browser round-trip latency figures per platform (Android Chrome in particular is historically high and variable) as of 2026.
- No source found on published tolerance windows used by commercial guitar apps.
- Whether any browser exposes input latency (`MediaTrackSettings.latency`) reliably in 2026 was not verified.

## 5. Tab and notation rendering and playback

### Takeaway
alphaTab is the clear first choice for a guitar app: it is the only actively maintained open-source library that both renders tab + standard notation from Guitar Pro files and plays them back (built-in SoundFont synth, or synced to external audio/video), under the permissive-ish MPL-2.0. VexFlow is the low-level engraving alternative if custom rendering is needed; OpenSheetMusicDisplay is for MusicXML sheet music; abcjs suits simple melodies in ABC.

### Cited Findings
- alphaTab: latest stable 1.9.0 published 2026-10-31 (1.10.0 alphas in November 2026); licence MPL-2.0 — [npm registry](https://registry.npmjs.org/@coderline/alphatab); [NuGet](https://www.nuget.org/packages/AlphaTab/); [GitHub](https://www.github.com/CoderLine/alphaTab)
- alphaTab reads Guitar Pro 3-8 (.gp3, .gp4, .gp5, .gpx, .gp), MusicXML and its own text format alphaTex (LaTeX-inspired, with a language server for editor assistance) — [alphaTab introduction](https://alphatab.net/docs/introduction); [Guitar Pro 3-5 format docs](https://alphatab.net/docs/formats/guitar-pro-3-5)
- alphaTab's MusicXML support is partial: its docs rate supported features at 36% (63/175) — [alphaTab MusicXML docs](https://alphatab.net/docs/formats/musicxml)
- alphaTab playback: built-in MIDI synthesizer (alphaSynth) using a SoundFont (e.g. `sonivox.sf2`, or `api.loadSoundFont(...)`), or playback "in sync with your own audio and video" (backing track / external media sync); runs on web (JS), .NET and Kotlin/Android — [alphaTab site](https://alphatab.net/); [alphaTab introduction](https://alphatab.net/docs/introduction)
- alphaTab 1.8.x notes include AudioWorklet playback fixes and a Vite plugin supporting Vite 8 — [alphaTab 1.8 release notes](https://alphatab.net/docs/releases/release1_8)
- VexFlow: MIT; latest 5.11.0 published 2026-11-24 (actively maintained; v5 line) — [npm registry](https://registry.npmjs.org/vexflow). A `vexflow4` package (4.2.6, 2024-08-26) exists for the legacy line — [npm registry](https://registry.npmjs.org/vexflow4)
- VexTab (text language for tab + notation on VexFlow): latest 7.1.1 published 2026-11-28; licence field is a custom `LicenseRef-LICENSE` (not a standard SPDX identifier — read the licence file before commercial use) — [npm registry](https://registry.npmjs.org/vextab)
- OpenSheetMusicDisplay (MusicXML renderer built on VexFlow): BSD-3-Clause; latest 3.0.0 published 2026-11-21 — [npm registry](https://registry.npmjs.org/opensheetmusicdisplay)
- abcjs (ABC notation rendering + built-in synth playback): MIT; latest 6.7.3 published 2026-11-18 — [npm registry](https://registry.npmjs.org/abcjs)
- `@stringsync/vexml` (MusicXML rendering on VexFlow, from a guitar-learning project): MIT; latest 2.5.0 published 2026-12-13 — [npm registry](https://registry.npmjs.org/@stringsync/vexml)
- Verovio (MEI/MusicXML engraving, WASM): LGPL-3.0-only; latest 6.4.1 published 2026-11-03 — [npm registry](https://registry.npmjs.org/verovio)

### Inferences
- alphaTab covers the lesson-player feature set in one dependency: tab + notation, playback cursor, tempo change (its synth re-renders MIDI at a new speed, so slow-down has no time-stretch artefacts), looping a bar range, count-in and metronome, per-track mute/solo. These specific features are from background knowledge of alphaTab's API and were not confirmed against the docs this session (alphatab.net could not be fetched directly) — the writer should hedge or verify.
- MPL-2.0 is file-level copyleft: using alphaTab unmodified in a proprietary app is fine; modifications to alphaTab's own files must be published. SoundFont files carry their own licences (check the bundled Sonivox font's terms before redistribution).
- Authoring pipeline options: write lessons in alphaTex (text, diff-able, generatable by scripts/LLMs) or author in Guitar Pro and ship `.gp` files. Copyright in song tabs is a separate content-licensing issue outside this technical scope.
- Because alphaTab exposes the score model and playback position, it can be the timing "source of truth" for note-by-note scoring (expected note/chord at time t) — pair it with the mic analysis pipeline.
- VexFlow/VexTab only make sense for bespoke small snippets (e.g. inline rhythm notation in theory lessons); OSMD is weak for guitar-specific tab; abcjs is ideal for very simple melody exercises and has its own audio.

### Gaps
- GitHub stars for alphaTab, VexFlow, OSMD, abcjs not retrieved.
- Exact details of alphaTab's external-audio sync feature (how sync points are authored, supported media) and whether it supports pitch-preserving slow-down of real audio backing tracks were not confirmed.
- Did not confirm which Guitar Pro features (e.g. GP8 audio tracks) alphaTab ignores.

## 6. Chord diagrams, fretboards, music theory and chord databases

### Takeaway
`svguitar` (chord-box SVGs) and `tonal` (music theory) are both MIT and very actively maintained and are the safe defaults. Most other diagram/fretboard libraries are stale (vexchords, react-chords, fretboard.js last released 2019-2022); they still work but should be vendored or replaced by a small custom SVG component. The usual open chord-fingering dataset is tombatossals/chords-db (MIT, npm package last published 2019).

### Cited Findings
- `svguitar` — SVG chord chart renderer; MIT; latest 2.11.1 published 2026-12-13 (actively maintained) — [npm registry](https://registry.npmjs.org/svguitar)
- `tonal` — music theory (notes, intervals, scales, chord naming/detection from note sets, keys); MIT; latest 6.19.1 published 2026-12-01 — [npm registry](https://registry.npmjs.org/tonal)
- `vexchords` — chord diagrams from the VexFlow author; MIT; single npm release 1.2.0 on 2019-03-31 (abandoned) — [npm registry](https://registry.npmjs.org/vexchords)
- `@moonwave99/fretboard.js` — interactive SVG fretboard (scales, CAGED, etc.); ISC; latest 0.2.13 published 2022-11-18 (stale) — [npm registry](https://registry.npmjs.org/@moonwave99/fretboard.js)
- `@tombatossals/react-chords` — React chord SVG component; MIT; latest 0.2.10 published 2019-10-23 (stale) — [npm registry](https://registry.npmjs.org/@tombatossals/react-chords)
- `@tombatossals/chords-db` — JSON chord fingering database (guitar, ukulele); MIT; latest npm 0.5.1 published 2019-11-02 — [npm registry](https://registry.npmjs.org/@tombatossals/chords-db)
- `@techies23/react-chords` — a more recent fork-style package; MIT; 1.0.7 published 2025-01-21 — [npm registry](https://registry.npmjs.org/@techies23/react-chords)
- `react-guitar` — interactive, playable React fretboard component; MIT; latest 1.1.3 published 2026-01-04 — [npm registry](https://registry.npmjs.org/react-guitar)
- `chord-fingering` — algorithmic fingering generation; GPL-3.0-only; last published 2022-01-28 — [npm registry](https://registry.npmjs.org/chord-fingering)

### Inferences
- A fretboard is a simple grid; for full control over animation (finger-by-finger reveal, highlighting detected notes live, left-handed mode) a custom SVG/Canvas component of a few hundred lines is lower-risk than depending on fretboard.js (unreleased since 2022). Use `tonal` for note/interval maths.
- For beginner content, a hand-curated chord set (the ~20-30 open and barre shapes actually taught, with finger numbers, muted/open strings and common-mistake notes) is better pedagogically than a generic database; chords-db can seed it. Check that its data includes finger numbers and barre info for the shapes needed (not verified this session).
- `tonal`'s chord detection from a set of pitch classes is useful glue between a chroma/multi-pitch front end and a chord name.
- alphaTab can also render chord diagrams embedded in scores (background knowledge, unverified).

### Gaps
- Stars/downloads not retrieved. Whether the chords-db GitHub repo has commits newer than its 2019 npm release was not checked.
- Did not survey Svelte/Vue-specific chord components.

## 7. Audio playback and synthesis (Tone.js, soundfonts, backing tracks, time-stretch, looping)

### Takeaway
For synthesised playback, alphaTab's built-in synth covers score playback; `smplr` (MIT, active) is the modern sampled-instrument library replacing the abandoned `soundfont-player`; Tone.js remains the general-purpose framework but its release cadence has slowed. For slowing down real audio backing tracks without pitch change, use an AudioWorklet time-stretcher — Signalsmith Stretch (MIT) is the permissive choice; Rubber Band builds are GPL; SoundTouch ports are LGPL/MPL.

### Cited Findings
- `tone` (Tone.js) — Web Audio framework (Transport, synths, samplers, effects, `GrainPlayer`/`PitchShift`); MIT; latest 15.1.22 published 2025-04-27 (no stable release in ~20 months) — [npm registry](https://registry.npmjs.org/tone)
- `smplr` — sampled instruments (soundfonts, sampler, piano, etc.) for Web Audio by the author of soundfont-player; MIT; latest 1.3.0 published 2026-11-30 — [npm registry](https://registry.npmjs.org/smplr)
- `soundfont-player` — MIT; last release 0.12.0 on 2020-01-27 (abandoned; superseded by smplr) — [npm registry](https://registry.npmjs.org/soundfont-player)
- `spessasynth_lib` — full SF2/SF3/DLS SoundFont MIDI synthesizer running in an AudioWorklet; Apache-2.0; latest 4.4.13 published 2026-12-07 (very active) — [npm registry](https://registry.npmjs.org/spessasynth_lib)
- `@tonejs/midi` (MIDI file parsing) — MIT; last published 2022-02-04 — [npm registry](https://registry.npmjs.org/@tonejs/midi); `html-midi-player` — BSD-2-Clause; 1.6.0 published 2025-07-06 — [npm registry](https://registry.npmjs.org/html-midi-player)
- `signalsmith-stretch` — official Web Audio release (WASM + AudioWorklet) of the Signalsmith Stretch C++ time-stretch/pitch-shift library; MIT; latest 1.3.2 published 2025-06-27 — [npm registry](https://registry.npmjs.org/signalsmith-stretch); [README](https://unpkg.com/signalsmith-stretch@1.3.2/README.md)
- `rubberband-wasm` — GPLv2; 3.3.0 published 2024-12-23 — [npm registry](https://registry.npmjs.org/rubberband-wasm); `rubberband-web` is a WASM AudioWorklet wrapper, GPL-2.0-or-later — [yarn listing](https://classic.yarnpkg.com/en/package/rubberband-web)
- `soundtouchjs` — LGPL-2.1; 0.3.0 published 2026-02-04 — [npm registry](https://registry.npmjs.org/soundtouchjs); `@soundtouchjs/audio-worklet` — MPL-2.0 per registry; 2.1.1 published 2026-08-03; exposes pitch (semitones) and rate controls; the project also ships a phase-vocoder worklet for extreme ratios — [npm registry](https://registry.npmjs.org/@soundtouchjs/audio-worklet); [npm page](https://www.npmjs.com/package/@soundtouchjs/audio-worklet)
- A side-by-side listening comparison of stretch engines (Bungee, Signalsmith, Rubber Band, SoundTouch, others) is published by the Bungee project (vendor-run; may be unrepresentative) — [Bungee comparison](https://bungee.parabolaresearch.com/compare)
- Superpowered offers a commercial WASM audio SDK with time-stretching — [Superpowered](https://superpowered.com/time-stretching)
- `wavesurfer.js` — waveform display with regions/looping UI; BSD-3-Clause; latest 8.1.2 published 2026-12-09 — [npm registry](https://registry.npmjs.org/wavesurfer.js)

### Inferences
- Simplest slow-down for recorded audio/video is the built-in media element: `HTMLMediaElement.playbackRate` with `preservesPitch = true` (browser's own time-stretcher; quality acceptable around 0.5x-1.5x, degrades beyond). Adequate for lesson videos and play-along tracks in an MVP; a dedicated stretcher (Signalsmith) is for higher quality or when audio must run inside the Web Audio graph on the same clock as the metronome and scoring. (Background knowledge; not sourced this session.)
- Media elements are not sample-accurately synchronised to the Web Audio clock; for scored play-along, decode the backing track to an `AudioBuffer` and play via `AudioBufferSourceNode` (native `loop`, `loopStart`, `loopEnd` give seamless looping) or a stretch worklet, so that everything shares `audioContext.currentTime`.
- Synthesised (MIDI/alphaTab) backing is the most flexible for a learning app: tempo change is artefact-free, any section loops cleanly, tracks can be muted, and file sizes are tiny (one SoundFont of a few MB, cacheable offline) compared with per-song audio.
- Tone.js is still a reasonable choice for a metronome/drum-pattern/ear-training engine, but given the slow release cadence and its size, a thin custom scheduler over raw Web Audio plus `smplr` for sampled guitar/drum sounds is a lean alternative. Avoid running two frameworks that each own an AudioContext — share a single context (iOS limits and gesture-unlock rules make multiple contexts painful).
- Licence watch: Rubber Band (GPL) and SoundTouch (LGPL) need care in a closed-source bundle; Signalsmith (MIT) avoids the problem.

### Gaps
- No independent quality/CPU benchmark of browser time-stretchers on guitar material was extracted.
- Did not verify current Tone.js maintenance activity on GitHub (pre-release tags, commits) — only the npm `latest` tag.
- SoundFont licensing (e.g. FluidR3, GeneralUser GS, Sonivox) not researched.

## 8. Web MIDI and other inputs; video delivery for lessons

### Takeaway
Web MIDI works in Chromium browsers and Firefox but still not in Safari on macOS or any iOS browser, so MIDI (MIDI guitars, pedals, foot controllers) can only be an optional enhancement. The microphone (or a USB audio interface, which appears as an ordinary audio input) is the universal input. Lesson video is best delivered as adaptive HLS via a managed video platform, with native HLS on Safari and hls.js elsewhere.

### Cited Findings
- Safari (macOS and iOS) has no native Web MIDI support through at least Safari 26.x; a third-party macOS extension ("Web MIDI for Safari", Safari 18.4+) adds it in userland — [caniuse: Web MIDI](https://caniuse.com/webmidi); [caniuse: MIDIOutput](https://caniuse.com/mdn-api_midioutput)
- The WebKit implementation bug was filed in 2013 and is still status NEW — [WebKit bug 107250](https://bugs.webkit.org/show_bug.cgi?id=107250)
- Chrome has supported Web MIDI since version 43 and Firefox since 108 — [MDN Web MIDI API](https://developer.mozilla.org/docs/Web/API/Web_MIDI_API); spec is a W3C Working Draft — [W3C Web MIDI](https://www.w3.org/TR/2024/WD-webmidi-20241116)
- `webmidi` (WEBMIDI.js wrapper) — Apache-2.0; latest 3.3.1 published 2026-09-15 — [npm registry](https://registry.npmjs.org/webmidi)
- Video players: `hls.js` — Apache-2.0, 1.7.5 published 2026-12-08; `shaka-player` — Apache-2.0, 5.3.8 published 2026-12-11; `video.js` — Apache-2.0, 10.9.0 published 2026-12-11 (all actively maintained) — [hls.js registry](https://registry.npmjs.org/hls.js); [shaka registry](https://registry.npmjs.org/shaka-player); [video.js registry](https://registry.npmjs.org/video.js)
- alphaTab can play a score in sync with external audio/video, enabling tab that follows a lesson video — [alphaTab site](https://alphatab.net/)

### Inferences
- Electric guitar via a USB audio interface is just another `audioinput` device (`enumerateDevices()` + `deviceId` constraint) and gives a far cleaner signal than a laptop mic; offer an input-device picker and an input level meter. On iOS, class-compliant USB-C interfaces are selected by the OS route rather than freely by the page. (Background knowledge.)
- MIDI guitars/hex pickups are too niche to design around; Web MIDI's most realistic use is a foot pedal for hands-free "next/repeat" — but keyboard/Bluetooth page-turner pedals (which emit key events) work everywhere including iOS and are the better hands-free input. Voice commands via Web Speech API and camera-based hand tracking (MediaPipe) are possible but out of MVP scope.
- Video delivery options: (a) managed platforms (Mux, Cloudflare Stream, Bunny Stream, Vimeo, api.video) providing HLS renditions, signed URLs and a player; (b) self-hosted HLS on object storage + CDN with hls.js/Shaka; (c) YouTube embeds (free, but ads/branding, limited control of looping/speed, and iframe embedding conflicts with cross-origin isolation if SharedArrayBuffer/WASM threads are used). For slow-motion technique demos, `playbackRate` with `preservesPitch` and A-B loop on a `<video>` element are sufficient. Vendor names are background knowledge, not researched this session.
- Offline video in a PWA is impractical at scale (storage quotas, HLS caching complexity, DRM); keep video online-only and make interactive exercises offline-capable.

### Gaps
- Video platform pricing/features not researched (outside the open-source/client-side focus).
- Firefox for Android Web MIDI behaviour and permission prompts not checked.
- Web Bluetooth / BLE-MIDI support not researched.

## 9. Front-end stack, offline/PWA and microphone privacy

### Takeaway
All required audio analysis can run entirely on-device (JS/WASM in an AudioWorklet or Worker), so the app can truthfully promise that microphone audio never leaves the browser — a meaningful privacy and cost advantage. A TypeScript SPA built with Vite, with the audio engine isolated from the UI framework and shipped as a PWA, is the sensible default; iOS constraints (permissions, audio session, routing) are the main reason to consider a thin native wrapper later.

### Cited Findings
- alphaTab ships an official Vite plugin (supports Vite 8), which matters because it needs its worker/worklet and font/soundfont assets wired into the bundler — [alphaTab 1.8 release notes](https://alphatab.net/docs/releases/release1_8)
- `vite-plugin-pwa` — MIT; latest 2.0.0 published 2026-10-03; `workbox-window` — MIT; 7.4.1 published 2026-05-04 (both maintained) — [vite-plugin-pwa registry](https://registry.npmjs.org/vite-plugin-pwa); [workbox-window registry](https://registry.npmjs.org/workbox-window)
- Client-side ML is practical: onnxruntime-web (WASM and WebGPU EPs) is actively released, and WebGPU is now in all major browsers including Safari 26 — [npm registry](https://registry.npmjs.org/onnxruntime-web); [web.dev](https://web.dev/blog/webgpu-supported-major-browsers)
- SwiftF0's demo is an example of privacy-preserving, fully client-side inference ("your audio stays private") — [swift-f0 on PyPI](https://pypi.org/project/swift-f0/)
- iOS standalone web apps have a history of repeated capture-permission prompts and stream termination on route change — [WebKit bug 215884](https://bugs.webkit.org/show_bug.cgi?id=215884)
- `AudioContext.outputLatency` was debated in WebKit partly on fingerprinting grounds — an example of audio APIs being privacy-sensitive surface — [webkit-dev thread](https://lists.webkit.org/archives/list/webkit-dev@lists.webkit.org/thread/4XHD7NVSKU7HPLYDXYEWYBRFMMZPKLBZ)

### Inferences
- Stack recommendation: TypeScript + Vite; UI framework is a free choice (React has the most ready-made music components, e.g. react-guitar; Svelte/Solid give lighter bundles) — the key design rule is to keep the audio engine (AudioContext, worklets, scheduler, detectors) in a framework-agnostic module with its own state, and have UI subscribe at ≤60 Hz, so React re-renders never touch audio timing. Render high-frequency visuals (tuner needle, scrolling tab highlights) with Canvas/SVG driven by `requestAnimationFrame`, not component state.
- DSP in WASM (Rust or C++) or plain TS: MPM/YIN and chroma are cheap enough for plain TypeScript inside an AudioWorklet; WASM becomes worthwhile for neural models and time-stretching.
- `getUserMedia` requires a secure context (HTTPS) and a user gesture/permission prompt; if the app is embedded in an iframe it needs `allow="microphone"`, and a `Permissions-Policy: microphone=(self)` header should restrict it. Ask for the mic at the moment of need with a pre-prompt explaining why; show a persistent "listening" indicator; stop tracks (`track.stop()`) when leaving practice screens so the browser's recording indicator turns off. (Standard platform behaviour; not sourced this session.)
- Privacy posture: process audio in-memory only, never upload or persist raw audio by default; store only derived results (scores, timings). If recordings are ever offered ("listen back to your take"), keep them local (IndexedDB/OPFS) unless the user explicitly shares. This simplifies GDPR/COPPA exposure, which matters if children use the app. Legal analysis is out of scope here.
- PWA/offline: precache app shell, WASM, worklet scripts, SoundFont and lesson JSON/alphaTex/GP files via Workbox; store progress in IndexedDB with background sync. Worklet module URLs and WASM must be same-origin and in the precache manifest. Cross-origin isolation (COOP/COEP) is required for WASM threads/SharedArrayBuffer and affects third-party embeds — decide early.
- iOS risk management: Safari's audio-session quirks, absence of Web MIDI, and PWA permission behaviour mean a Capacitor (WKWebView) wrapper does not fix audio-engine limitations (same WebKit), so a native audio module would be the escape hatch if iOS web audio proves inadequate. Validate on real iPhones early with a spike: mic + simultaneous playback + AEC off + speaker vs headphones.
- Browser support matrix to state in the report: full feature set on desktop Chrome/Edge/Firefox/Safari and Android Chrome; iOS Safari supported with caveats (routing/volume when mic is active, constraints not always honoured, no Web MIDI).

### Gaps
- No engineering blog from a commercial browser-based guitar-learning product describing their front-end stack was found.
- iOS PWA storage quotas/eviction policy as of iOS 26/27 not checked.
- No sourced data on low-end Android device performance for AudioWorklet + WASM analysis.

## Summary table of recommended choices (synthesis of the sections above; rationale is inference, facts cited in sections)

| Need | Recommended | Licence / status (npm, Dec 2026) | Avoid / caveat |
|---|---|---|---|
| Mic capture + analysis | getUserMedia (AEC/NS/AGC off) → AudioWorklet (+WASM/Worker) | Web platform | iOS routing/volume bugs; verify applied constraints |
| Tuner / single-note pitch | `pitchy` (MPM) or own YIN/MPM; evaluate SwiftF0 for noise | MIT, 4.1.0 (2024) | pitchfinder = GPL-3; essentia.js = AGPL-3, stale npm; aubiojs stale |
| Chord checking | In-house chroma + expected-chord verification, onset-gated | — | Open-vocabulary recognition ~80% majmin at best in research; TF.js Basic Pitch port unmaintained since 2022 |
| ML runtime (if needed) | `onnxruntime-web` (WASM/WebGPU) | MIT, 1.31.1 (Oct 2026) | `@tensorflow/tfjs` last release Oct 2024 |
| Tab/notation + playback | `@coderline/alphatab` | MPL-2.0, 1.9.0 (Oct 2026) | MusicXML support only ~36% of features |
| Low-level engraving | `vexflow` | MIT, 5.11.0 (Nov 2026) | VexTab has a non-standard licence |
| MusicXML sheet music | `opensheetmusicdisplay` | BSD-3, 3.0.0 (Nov 2026) | Not guitar-tab focused |
| Chord diagrams | `svguitar` | MIT, 2.11.1 (Dec 2026) | vexchords, react-chords abandoned (2019) |
| Music theory | `tonal` | MIT, 6.19.1 (Dec 2026) | — |
| Chord data | `@tombatossals/chords-db` as seed + curated set | MIT, npm 2019 | Unmaintained on npm |
| Sampled instruments | `smplr` (or `spessasynth_lib` for full SF2 MIDI) | MIT / Apache-2.0, both active | soundfont-player abandoned (2020) |
| Scheduling/metronome | Web Audio clock look-ahead scheduler (custom or Tone.js Transport) | Tone.js MIT, last stable Apr 2025 | Never time audio with setInterval alone |
| Time-stretch of real audio | `preservesPitch` on media element (MVP); `signalsmith-stretch` worklet | MIT, 1.3.2 (2025) | Rubber Band GPL; SoundTouch LGPL |
| MIDI input | `webmidi` as optional enhancement | Apache-2.0, 3.3.1 (Sep 2026) | No Safari/iOS support |
| Video | HLS via managed host; native on Safari, `hls.js` elsewhere | Apache-2.0, active | Offline video impractical |
| Build/PWA | Vite + TypeScript + `vite-plugin-pwa` | MIT, active | COOP/COEP vs third-party embeds |
