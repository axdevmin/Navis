/**
 * Le micro du MJ : choix du périphérique, niveau sonore et état « coupé ».
 *
 * L'enregistrement ne prend pas directement la piste du micro mais la sortie
 * d'un petit montage audio. On peut ainsi changer de micro, ou le débrancher
 * puis le rebrancher, sans interrompre le fichier en cours.
 */

export type MicrophoneDevice = { deviceId: string; label: string };

/**
 * - "live"  : du son arrive ;
 * - "muted" : micro coupé (signalé par le système, ou silence numérique
 *             complet — ce qu'envoie un Jabra dont on a pressé le bouton) ;
 * - "lost"  : micro débranché.
 */
export type MicrophoneStatus = "live" | "muted" | "lost";

/** Un micro ouvert dans une pièce calme capte toujours plus que ça (−74 dB). */
export const SILENCE_PEAK = 0.0002;
/** Durée de silence complet avant de déclarer le micro coupé. */
export const SILENCE_DELAY_MS = 1500;

/** Suit le niveau et déduit si le micro est coupé. */
export const createMuteDetector = () => {
  let silentSince: number | null = null;
  return (peak: number, isTrackMuted: boolean, now: number): boolean => {
    if (peak > SILENCE_PEAK) {
      silentSince = null;
      return isTrackMuted;
    }
    if (silentSince === null) {
      silentSince = now;
    }
    return isTrackMuted || now - silentSince >= SILENCE_DELAY_MS;
  };
};

/** « Default » et « Communications » doublent un vrai micro de la liste. */
export const toMicrophoneList = (
  devices: ReadonlyArray<Pick<MediaDeviceInfo, "kind" | "deviceId" | "label">>
): Array<MicrophoneDevice> => {
  const inputs = devices.filter(
    (device) => device.kind === "audioinput" && device.deviceId !== ""
  );
  const real = inputs.filter(
    (device) =>
      device.deviceId !== "default" && device.deviceId !== "communications"
  );
  return (real.length > 0 ? real : inputs).map((device, index) => ({
    deviceId: device.deviceId,
    label: device.label || `Micro ${index + 1}`,
  }));
};

/** Le dernier micro choisi, sinon un micro de table USB, sinon le premier. */
export const pickMicrophone = (
  devices: ReadonlyArray<MicrophoneDevice>,
  preferredId: string | null
): MicrophoneDevice | null =>
  devices.find((device) => device.deviceId === preferredId) ??
  devices.find((device) => /jabra/i.test(device.label)) ??
  devices.find((device) => /usb/i.test(device.label)) ??
  devices[0] ??
  null;

const openStream = (deviceId: string | null) =>
  navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : undefined),
      // Pensés pour un appel, ces traitements étouffent les voix éloignées du
      // micro et créent de faux silences.
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: true,
    },
  });

export class Microphone {
  readonly output: MediaStream;
  deviceId: string | null = null;
  status: MicrophoneStatus = "live";
  /** Niveau instantané, de 0 à 1. */
  level = 0;

  private context: AudioContext;
  private destination: MediaStreamAudioDestinationNode;
  private analyser: AnalyserNode;
  private samples: Float32Array;
  private source: MediaStreamAudioSourceNode | null = null;
  private track: MediaStreamTrack | null = null;
  private detectMute = createMuteDetector();
  private timer: number;
  private onStatusChange: (status: MicrophoneStatus) => void;
  private isClosed = false;

  constructor(onStatusChange: (status: MicrophoneStatus) => void) {
    this.onStatusChange = onStatusChange;
    this.context = new AudioContext();
    this.destination = this.context.createMediaStreamDestination();
    this.destination.channelCount = 1;
    this.output = this.destination.stream;
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 2048;
    this.samples = new Float32Array(this.analyser.fftSize);
    this.timer = window.setInterval(() => this.measure(), 100);
  }

  get isConnected() {
    return this.track !== null && this.track.readyState === "live";
  }

  /** Branche un micro ; remplace le précédent s'il y en avait un. */
  async connect(deviceId: string | null): Promise<void> {
    const stream = await openStream(deviceId);
    const track = stream.getAudioTracks()[0];
    if (this.isClosed) {
      track.stop();
      return;
    }
    await this.context.resume();
    this.disconnect();
    this.source = this.context.createMediaStreamSource(stream);
    this.source.connect(this.analyser);
    this.source.connect(this.destination);
    this.track = track;
    this.deviceId = track.getSettings().deviceId ?? deviceId;
    this.detectMute = createMuteDetector();
    track.addEventListener("ended", () => {
      // `stop()` n'émet pas cet événement : le micro a donc été débranché
      if (this.track === track) {
        this.level = 0;
        this.setStatus("lost");
      }
    });
    this.setStatus(track.muted ? "muted" : "live");
  }

  private disconnect() {
    this.source?.disconnect();
    this.track?.stop();
    this.source = null;
    this.track = null;
  }

  private measure() {
    if (!this.track || this.track.readyState === "ended") {
      return;
    }
    this.analyser.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const sample of this.samples) {
      peak = Math.max(peak, Math.abs(sample));
    }
    this.level = peak;
    const isMuted = this.detectMute(peak, this.track.muted, performance.now());
    this.setStatus(isMuted ? "muted" : "live");
  }

  private setStatus(status: MicrophoneStatus) {
    if (this.status !== status) {
      this.status = status;
      this.onStatusChange(status);
    }
  }

  close() {
    this.isClosed = true;
    window.clearInterval(this.timer);
    this.disconnect();
    this.context.close().catch(() => undefined);
  }
}
