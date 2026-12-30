// Fork (remote-mic): plays 16 kHz mono Int16 PCM from stdin into a virtual audio device while that
// device is the Mac's default input, then puts the previous input back.
//   orca-remote-mic play <device name> <state file>     stdin EOF or a signal ends it
//   orca-remote-mic restore <device name> <state file>  after a `play` that was killed outright
//   orca-remote-mic input                               prints the default input
// stdout: `ready`, `played <samples>`; failures: `error <code>` and a non-zero exit.
import AVFoundation
import CoreAudio

let sampleRate = 16_000.0
let idleLimitSeconds = 40.0

func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(
    mSelector: selector,
    mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain
  )
}
let system = AudioObjectID(kAudioObjectSystemObject)

func devices() -> [AudioObjectID] {
  var property = address(kAudioHardwarePropertyDevices)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(system, &property, 0, nil, &size) == noErr else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &property, 0, nil, &size, &ids) == noErr else { return [] }
  return ids
}
func text(_ id: AudioObjectID, _ selector: AudioObjectPropertySelector) -> String? {
  var property = address(selector)
  var size = UInt32(MemoryLayout<CFString?>.size)
  var value: Unmanaged<CFString>?
  guard AudioObjectGetPropertyData(id, &property, 0, nil, &size, &value) == noErr else { return nil }
  return value?.takeRetainedValue() as String?
}
func uid(_ id: AudioObjectID) -> String? { text(id, kAudioDevicePropertyDeviceUID) }
func defaultInput() -> AudioObjectID {
  var property = address(kAudioHardwarePropertyDefaultInputDevice)
  var size = UInt32(MemoryLayout<AudioObjectID>.size)
  var id = AudioObjectID(0)
  AudioObjectGetPropertyData(system, &property, 0, nil, &size, &id)
  return id
}
func setDefaultInput(_ id: AudioObjectID) -> Bool {
  var property = address(kAudioHardwarePropertyDefaultInputDevice)
  var next = id
  return AudioObjectSetPropertyData(
    system, &property, 0, nil, UInt32(MemoryLayout<AudioObjectID>.size), &next) == noErr
}
func say(_ line: String) { FileHandle.standardOutput.write((line + "\n").data(using: .utf8)!) }
func fail(_ code: String) -> Never {
  say("error \(code)")
  exit(1)
}

// A reader that went away must not kill the process before the input is back.
signal(SIGPIPE, SIG_IGN)

let arguments = CommandLine.arguments
let mode = arguments.count > 1 ? arguments[1] : ""
if mode == "input" {
  say(text(defaultInput(), kAudioObjectPropertyName) ?? "?")
  exit(0)
}
guard arguments.count == 4, mode == "play" || mode == "restore" else { fail("usage") }
let stateFile = URL(fileURLWithPath: arguments[3])
guard let virtualDevice = devices().first(where: { text($0, kAudioObjectPropertyName) == arguments[2] })
else { fail("no-device") }

func savedInput() -> AudioObjectID? {
  guard let saved = try? String(contentsOf: stateFile, encoding: .utf8) else { return nil }
  return devices().first { uid($0) == saved }
}
/// Puts the saved input back, unless someone picked another one meanwhile.
func restoreInput() {
  if defaultInput() == virtualDevice {
    guard let previous = savedInput(), setDefaultInput(previous) else { return }
  }
  try? FileManager.default.removeItem(at: stateFile)
}
if mode == "restore" {
  restoreInput()
  exit(0)
}

// Already the virtual device: a killed run left it so, and its state file still names the real one.
let before = defaultInput()
if before != virtualDevice {
  guard let previous = uid(before) else { fail("no-input") }
  do {
    try FileManager.default.createDirectory(
      at: stateFile.deletingLastPathComponent(), withIntermediateDirectories: true)
    try previous.write(to: stateFile, atomically: true, encoding: .utf8)
  } catch { fail("state-file") }
}

let work = DispatchQueue(label: "remote-mic")
var signals: [DispatchSourceSignal] = []
func finish(_ code: Int32) -> Never {
  restoreInput()
  exit(code)
}
for number in [SIGTERM, SIGINT, SIGHUP] {
  signal(number, SIG_IGN)
  let source = DispatchSource.makeSignalSource(signal: number, queue: work)
  source.setEventHandler { finish(0) }
  source.resume()
  signals.append(source)
}

guard setDefaultInput(virtualDevice) else {
  restoreInput()
  fail("set-input")
}

let engine = AVAudioEngine()
let player = AVAudioPlayerNode()
let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1)!
var output = virtualDevice
let selected = AudioUnitSetProperty(
  engine.outputNode.audioUnit!, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0,
  &output, UInt32(MemoryLayout<AudioObjectID>.size))
engine.attach(player)
engine.connect(player, to: engine.mainMixerNode, format: format)
do {
  guard selected == noErr else { throw NSError(domain: "remote-mic", code: Int(selected)) }
  try engine.start()
} catch {
  restoreInput()
  fail("engine")
}
player.play()

var played = 0
var pending = Data()
var lastInputAt = Date()
func play(_ data: Data) {
  pending.append(data)
  let count = pending.count / 2
  guard count > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count))
  else { return }
  buffer.frameLength = AVAudioFrameCount(count)
  let samples = buffer.floatChannelData![0]
  let bytes = [UInt8](pending)
  for index in 0..<count {
    let value = Int16(bitPattern: UInt16(bytes[index * 2]) | UInt16(bytes[index * 2 + 1]) << 8)
    samples[index] = Float(value) / 32768
  }
  pending = Data(bytes[(count * 2)...])
  player.scheduleBuffer(buffer, completionCallbackType: .dataPlayedBack) { _ in
    work.async {
      played += count
      say("played \(played)")
    }
  }
}

// A blocking read on its own thread: kqueue can miss the end of a pipe, and the end must never be missed.
Thread.detachNewThread {
  var bytes = [UInt8](repeating: 0, count: 65_536)
  while true {
    let count = read(STDIN_FILENO, &bytes, bytes.count)
    if count < 0 && errno == EINTR { continue }
    guard count > 0 else {
      work.async { finish(0) }
      return
    }
    let chunk = Data(bytes[0..<count])
    work.async {
      lastInputAt = Date()
      play(chunk)
    }
  }
}

// A stalled link is quiet for 15 s and what it left queued plays for as long; past that the host hangs.
let idle = DispatchSource.makeTimerSource(queue: work)
idle.schedule(deadline: .now() + 1, repeating: 1)
idle.setEventHandler { if Date().timeIntervalSince(lastInputAt) > idleLimitSeconds { finish(0) } }
idle.resume()

say("ready")
dispatchMain()
