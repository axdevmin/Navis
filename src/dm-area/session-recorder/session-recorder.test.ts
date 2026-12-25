import { AudioChunk, ChunkUploader } from "./chunk-uploader";
import {
  createMuteDetector,
  pickMicrophone,
  toMicrophoneList,
} from "./microphone";

describe("détection du micro coupé", () => {
  it("signale un silence numérique prolongé, puis le retour du son", () => {
    const isMuted = createMuteDetector();
    expect(isMuted(0.01, false, 0)).toBe(false);
    expect(isMuted(0, false, 100)).toBe(false);
    expect(isMuted(0, false, 1000)).toBe(false);
    expect(isMuted(0, false, 1700)).toBe(true);
    expect(isMuted(0.01, false, 1800)).toBe(false);
  });

  it("ne confond pas une pièce calme avec un micro coupé", () => {
    const isMuted = createMuteDetector();
    for (let now = 0; now < 10000; now += 100) {
      expect(isMuted(0.0008, false, now)).toBe(false);
    }
  });

  it("suit aussitôt le système quand il annonce la coupure", () => {
    expect(createMuteDetector()(0, true, 0)).toBe(true);
  });
});

describe("choix du micro", () => {
  const devices = toMicrophoneList([
    { kind: "audioinput", deviceId: "default", label: "Default - MacBook" },
    { kind: "audioinput", deviceId: "mac", label: "MacBook Pro Microphone" },
    { kind: "audioinput", deviceId: "jabra", label: "Jabra SPEAK 510 USB" },
    { kind: "audiooutput", deviceId: "out", label: "Jabra SPEAK 510 USB" },
  ]);

  it("ne liste que les vrais micros", () => {
    expect(devices.map((device) => device.deviceId)).toEqual(["mac", "jabra"]);
  });
  it("propose le Jabra, sauf si un autre micro a été choisi", () => {
    expect(pickMicrophone(devices, null)?.deviceId).toBe("jabra");
    expect(pickMicrophone(devices, "mac")?.deviceId).toBe("mac");
    expect(pickMicrophone(devices, "debranche")?.deviceId).toBe("jabra");
    expect(pickMicrophone([], null)).toBe(null);
  });
});

describe("ChunkUploader", () => {
  const chunk = (sequence: number): AudioChunk => ({
    recordingId: "a",
    part: 0,
    sequence,
    blob: null as unknown as Blob,
    durationSeconds: 0,
  });

  it("garde l'ordre et renvoie après une coupure", async () => {
    const attempts: Array<number> = [];
    let failures = 2;
    const uploader = new ChunkUploader(
      async ({ sequence }) => {
        attempts.push(sequence);
        if (sequence === 1 && failures-- > 0) throw new Error("hors ligne");
        return "ok";
      },
      () => undefined,
      () => undefined,
      1
    );
    [0, 1, 2].forEach((sequence) => uploader.push(chunk(sequence)));
    await uploader.whenIdle();
    expect(attempts).toEqual([0, 1, 1, 1, 2]);
    expect(uploader.pending).toBe(0);
  });
});
