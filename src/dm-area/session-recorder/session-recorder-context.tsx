import * as React from "react";
import { AudioChunk, ChunkUploader } from "./chunk-uploader";
import {
  Microphone,
  MicrophoneDevice,
  MicrophoneStatus,
  pickMicrophone,
  toMicrophoneList,
} from "./microphone";

/**
 * Au-delà, on passe à un nouveau fichier : un incident n'abîme alors qu'une
 * heure, et le pipeline remet les fichiers bout à bout.
 */
const PART_DURATION_S = 60 * 60;
/** Ce que l'on perd au pire si le navigateur plante. */
const CHUNK_DURATION_MS = 5000;
/** Large pour de la parole ; le pipeline recompresse à 32 kb/s. */
const AUDIO_BITS_PER_SECOND = 48000;
const MICROPHONE_STORAGE_KEY = "sessionRecorder.microphone";

const AUDIO_FORMATS = [
  { mimeType: "audio/webm;codecs=opus", extension: "webm" },
  { mimeType: "audio/mp4", extension: "m4a" },
];

export type RecordingCapture = {
  id: string;
  caption: string;
  offsetSeconds: number;
};

export type SessionRecording = {
  id: string;
  date: string;
  createdAt: number;
  durationSeconds: number;
  status: "recording" | "recorded" | "publishing" | "published" | "error";
  parts: Array<{ bytes: number }>;
  captures: Array<RecordingCapture>;
  publishedAs: string | null;
  error: string | null;
};

type Phase = "idle" | "starting" | "recording" | "paused" | "stopping";

type LocalFetch = (input: string, init?: RequestInit) => Promise<Response>;

type SessionRecorderContextValue = {
  phase: Phase;
  /** Enregistrement en cours dans cet onglet. */
  activeId: string | null;
  elapsedSeconds: number;
  microphoneStatus: MicrophoneStatus | null;
  microphones: Array<MicrophoneDevice>;
  microphoneId: string | null;
  microphoneError: string | null;
  getLevel: () => number;
  /** Morceaux qui attendent le retour du réseau. */
  isUploadStalled: boolean;
  hasLostAudio: boolean;
  recordings: Array<SessionRecording>;
  canPublish: boolean;
  openMicrophone: () => void;
  /** Relâche le micro s'il ne sert pas à enregistrer. */
  releaseMicrophone: () => void;
  selectMicrophone: (deviceId: string) => void;
  /** Avec un identifiant, poursuit une séance existante. */
  /** false : pas de micro, voir `microphoneError`. */
  start: (recordingId?: string) => Promise<boolean>;
  pause: () => void;
  resume: () => void;
  stop: () => Promise<void>;
  publish: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  addCapture: (
    image: Blob,
    params: { caption: string; offsetSeconds: number }
  ) => Promise<void>;
  updateCapture: (
    id: string,
    captureId: string,
    caption: string
  ) => Promise<void>;
  removeCapture: (id: string, captureId: string) => Promise<void>;
  loadCapture: (id: string, captureId: string) => Promise<Blob>;
};

const SessionRecorderContext =
  React.createContext<SessionRecorderContextValue | null>(null);

export const useSessionRecorder = (): SessionRecorderContextValue => {
  const value = React.useContext(SessionRecorderContext);
  if (value === null) {
    throw new Error("SessionRecorderProvider manquant.");
  }
  return value;
};

const toLocalDate = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const describeMicrophoneError = (error: unknown): string => {
  const name = (error as { name?: string } | null)?.name;
  if (name === "NotAllowedError") {
    return "Le navigateur n'a pas accès au micro. Autorisez-le dans les réglages du site, puis réessayez.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "Aucun micro détecté. Branchez-le, il apparaîtra ici.";
  }
  if (name === "NotReadableError") {
    return "Le micro est déjà utilisé par une autre application.";
  }
  return "Impossible d'ouvrir le micro.";
};

const getSupportedFormat = () =>
  AUDIO_FORMATS.find((format) =>
    window.MediaRecorder?.isTypeSupported(format.mimeType)
  );

/**
 * Enregistre la séance depuis le poste du MJ.
 *
 * À placer au-dessus de la connexion temps réel : une coupure réseau démonte
 * l'interface du MJ, et ne doit surtout pas arrêter l'enregistrement.
 */
export const SessionRecorderProvider: React.FC<{ fetch: LocalFetch }> = ({
  fetch: localFetch,
  children,
}) => {
  const [phase, setPhaseState] = React.useState<Phase>("idle");
  const phaseRef = React.useRef<Phase>("idle");
  const setPhase = (next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  };
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [microphoneStatus, setMicrophoneStatus] =
    React.useState<MicrophoneStatus | null>(null);
  const [microphones, setMicrophones] = React.useState<Array<MicrophoneDevice>>(
    []
  );
  const [microphoneId, setMicrophoneId] = React.useState<string | null>(null);
  const [microphoneError, setMicrophoneError] = React.useState<string | null>(
    null
  );
  const [isUploadStalled, setIsUploadStalled] = React.useState(false);
  const [hasLostAudio, setHasLostAudio] = React.useState(false);
  const [recordings, setRecordings] = React.useState<Array<SessionRecording>>(
    []
  );
  const [canPublish, setCanPublish] = React.useState(false);

  const fetchRef = React.useRef(localFetch);
  React.useEffect(() => {
    fetchRef.current = localFetch;
  });

  const request = React.useCallback(
    async (path: string, init?: RequestInit & { json?: unknown }) => {
      const { json, ...rest } = init ?? {};
      const response = await fetchRef.current(`/session-recordings${path}`, {
        ...rest,
        ...(json === undefined
          ? undefined
          : {
              body: JSON.stringify(json),
              headers: { "Content-Type": "application/json" },
            }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body?.error?.message ?? "Une erreur est survenue.");
      }
      return body.data;
    },
    []
  );

  const refresh = React.useCallback(async () => {
    const data = await request("");
    setRecordings(data.recordings);
    setCanPublish(data.canPublish);
  }, [request]);

  React.useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  const isPublishing = recordings.some((item) => item.status === "publishing");
  React.useEffect(() => {
    if (!isPublishing) return;
    const timer = window.setInterval(
      () => refresh().catch(console.error),
      2000
    );
    return () => window.clearInterval(timer);
  }, [isPublishing, refresh]);

  // --- Envoi des morceaux --------------------------------------------------
  const [uploader] = React.useState(
    () =>
      new ChunkUploader(
        async (chunk: AudioChunk) => {
          const response = await fetchRef.current(
            `/session-recordings/${chunk.recordingId}/parts/${chunk.part}/chunks/${chunk.sequence}?duration=${chunk.durationSeconds}`,
            {
              method: "PUT",
              body: chunk.blob,
              headers: { "Content-Type": "application/octet-stream" },
            }
          );
          if (response.ok) return "ok";
          return [404, 409, 413, 422].includes(response.status)
            ? "rejected"
            : "retry";
        },
        ({ isStalled }) => setIsUploadStalled(isStalled),
        () => setHasLostAudio(true)
      )
  );

  // --- Micro ---------------------------------------------------------------
  const microphoneRef = React.useRef<Microphone | null>(null);
  const connectingRef = React.useRef<Promise<boolean> | null>(null);

  const listMicrophones = React.useCallback(async () => {
    const devices = toMicrophoneList(
      await navigator.mediaDevices.enumerateDevices()
    );
    setMicrophones(devices);
    return devices;
  }, []);

  const openMicrophone = React.useCallback(
    async (deviceId?: string): Promise<boolean> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicrophoneError(
          "Le navigateur n'autorise le micro que sur une adresse https (ou localhost)."
        );
        return false;
      }
      if (!microphoneRef.current) {
        microphoneRef.current = new Microphone(setMicrophoneStatus);
      }
      const microphone = microphoneRef.current;
      try {
        const preferred =
          deviceId ?? window.localStorage.getItem(MICROPHONE_STORAGE_KEY);
        let target = pickMicrophone(await listMicrophones(), preferred);
        await microphone.connect(target?.deviceId ?? null);
        // Avant la première autorisation, le navigateur cache la liste des
        // micros : on la relit maintenant et on bascule sur le bon.
        target = pickMicrophone(await listMicrophones(), preferred);
        if (target && target.deviceId !== microphone.deviceId) {
          await microphone.connect(target.deviceId);
        }
        setMicrophoneId(microphone.deviceId);
        setMicrophoneStatus(microphone.status);
        setMicrophoneError(null);
        return true;
      } catch (error) {
        console.error(error);
        setMicrophoneError(describeMicrophoneError(error));
        return false;
      }
    },
    [listMicrophones]
  );

  /** Une ouverture à la fois : la suivante attend la fin de la précédente. */
  const connectMicrophone = React.useCallback(
    (deviceId?: string): Promise<boolean> => {
      const previous = connectingRef.current ?? Promise.resolve(true);
      const next = previous.then(() => openMicrophone(deviceId));
      connectingRef.current = next;
      next.finally(() => {
        if (connectingRef.current === next) {
          connectingRef.current = null;
        }
      });
      return next;
    },
    [openMicrophone]
  );

  const closeMicrophone = React.useCallback(() => {
    microphoneRef.current?.close();
    microphoneRef.current = null;
    setMicrophoneStatus(null);
  }, []);

  // Micro branché ou débranché. S'il avait été perdu, on le reprend dès son
  // retour ; à défaut, on ne bascule pas en douce sur un autre micro pendant
  // un enregistrement : c'est au MJ de choisir.
  React.useEffect(() => {
    const { mediaDevices } = navigator;
    if (!mediaDevices?.addEventListener) return;
    const listener = async () => {
      const devices = await listMicrophones();
      const microphone = microphoneRef.current;
      if (!microphone) return;
      if (phaseRef.current === "idle") {
        const target = pickMicrophone(
          devices,
          window.localStorage.getItem(MICROPHONE_STORAGE_KEY)
        );
        if (target && target.deviceId !== microphone.deviceId) {
          await connectMicrophone(target.deviceId);
        }
      } else if (
        microphone.status === "lost" &&
        devices.some((device) => device.deviceId === microphone.deviceId)
      ) {
        await connectMicrophone(microphone.deviceId ?? undefined);
      }
    };
    const onDeviceChange = () => {
      listener().catch(console.error);
    };
    mediaDevices.addEventListener("devicechange", onDeviceChange);
    return () =>
      mediaDevices.removeEventListener("devicechange", onDeviceChange);
  }, [connectMicrophone, listMicrophones]);

  // --- Enregistrement ------------------------------------------------------
  type ActivePart = {
    recorder: MediaRecorder;
    stopped: Promise<void>;
    startedAtElapsed: number;
  };
  const partRef = React.useRef<ActivePart | null>(null);
  const activeIdRef = React.useRef<string | null>(null);
  /** Durée déjà acquise, et instant depuis lequel le temps court. */
  const clockRef = React.useRef({ base: 0, since: null as null | number });
  const isRotatingRef = React.useRef(false);
  const nextRotationAttemptRef = React.useRef(0);

  const getElapsed = () => {
    const { base, since } = clockRef.current;
    return base + (since === null ? 0 : (Date.now() - since) / 1000);
  };

  const startPart = async (recordingId: string): Promise<ActivePart> => {
    const microphone = microphoneRef.current;
    const format = getSupportedFormat();
    if (!microphone || !format) {
      throw new Error("Ce navigateur ne sait pas enregistrer le son.");
    }
    const { part } = await request(`/${recordingId}/parts`, {
      method: "POST",
      json: { extension: format.extension },
    });
    const recorder = new MediaRecorder(microphone.output, {
      mimeType: format.mimeType,
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });
    let sequence = 0;
    recorder.addEventListener("dataavailable", (ev) => {
      if (ev.data.size === 0) return;
      uploader.push({
        recordingId,
        part,
        sequence: sequence++,
        blob: ev.data,
        durationSeconds: Math.round(getElapsed()),
      });
    });
    const stopped = new Promise<void>((resolve) =>
      recorder.addEventListener("stop", () => resolve())
    );
    recorder.start(CHUNK_DURATION_MS);
    return { recorder, stopped, startedAtElapsed: getElapsed() };
  };

  const rotatePart = async (recordingId: string) => {
    if (isRotatingRef.current || Date.now() < nextRotationAttemptRef.current) {
      return;
    }
    isRotatingRef.current = true;
    try {
      // Le nouveau fichier démarre avant l'arrêt de l'ancien : pas de trou.
      const next = await startPart(recordingId);
      const previous = partRef.current;
      if (phaseRef.current === "recording" && previous) {
        partRef.current = next;
        previous.recorder.stop();
      } else if (phaseRef.current === "paused" && previous) {
        next.recorder.pause();
        partRef.current = next;
        previous.recorder.stop();
      } else {
        next.recorder.stop();
      }
    } catch (error) {
      // hors ligne : le fichier en cours continue, on réessaie plus tard
      console.error(error);
      nextRotationAttemptRef.current = Date.now() + 60 * 1000;
    } finally {
      isRotatingRef.current = false;
    }
  };

  const isActive = phase === "recording" || phase === "paused";

  React.useEffect(() => {
    if (phase !== "recording") return;
    const timer = window.setInterval(() => {
      const elapsed = getElapsed();
      setElapsedSeconds(elapsed);
      const part = partRef.current;
      const recordingId = activeIdRef.current;
      if (
        part &&
        recordingId &&
        elapsed - part.startedAtElapsed >= PART_DURATION_S
      ) {
        rotatePart(recordingId);
      }
    }, 500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // L'ordinateur du MJ ne doit pas s'endormir au milieu de la partie.
  React.useEffect(() => {
    if (!isActive) return;
    let lock: { release: () => Promise<void> } | null = null;
    let isDisposed = false;
    const acquire = async () => {
      if (document.hidden) return;
      try {
        const next = await (navigator as any).wakeLock?.request("screen");
        if (isDisposed) {
          next?.release();
        } else {
          lock = next ?? null;
        }
      } catch (error) {
        console.warn("Mise en veille non bloquée", error);
      }
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      isDisposed = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release().catch(() => undefined);
    };
  }, [isActive]);

  const isBusy = phase !== "idle";
  React.useEffect(() => {
    if (!isBusy) return;
    const listener = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = "";
    };
    window.addEventListener("beforeunload", listener);
    return () => window.removeEventListener("beforeunload", listener);
  }, [isBusy]);

  // Déconnexion du MJ : on termine proprement ce qui est en cours.
  React.useEffect(
    () => () => {
      phaseRef.current = "idle";
      if (partRef.current && partRef.current.recorder.state !== "inactive") {
        partRef.current.recorder.stop();
      }
      microphoneRef.current?.close();
      microphoneRef.current = null;
    },
    []
  );

  const start = async (recordingId?: string) => {
    if (phaseRef.current !== "idle") return true;
    setPhase("starting");
    try {
      // le panneau est peut-être encore en train d'ouvrir le micro
      await connectingRef.current;
      if (!microphoneRef.current?.isConnected && !(await connectMicrophone())) {
        setPhase("idle");
        return false;
      }
      const recording: SessionRecording = recordingId
        ? recordings.find((item) => item.id === recordingId)
        : await request("", {
            method: "POST",
            json: { date: toLocalDate(new Date()) },
          });
      clockRef.current = { base: recording.durationSeconds, since: null };
      const part = await startPart(recording.id);
      clockRef.current.since = Date.now();
      partRef.current = part;
      activeIdRef.current = recording.id;
      setActiveId(recording.id);
      setElapsedSeconds(recording.durationSeconds);
      setHasLostAudio(false);
      setPhase("recording");
    } catch (error) {
      setPhase("idle");
      throw error;
    }
    refresh().catch(console.error);
    return true;
  };

  const pause = () => {
    if (phaseRef.current !== "recording") return;
    clockRef.current = { base: getElapsed(), since: null };
    partRef.current?.recorder.pause();
    setElapsedSeconds(clockRef.current.base);
    setPhase("paused");
  };

  const resume = () => {
    if (phaseRef.current !== "paused") return;
    partRef.current?.recorder.resume();
    clockRef.current.since = Date.now();
    setPhase("recording");
  };

  const stop = async () => {
    const part = partRef.current;
    const recordingId = activeIdRef.current;
    if (!part || !recordingId || phaseRef.current === "stopping") return;
    clockRef.current = { base: getElapsed(), since: null };
    setPhase("stopping");
    try {
      part.recorder.stop();
      await part.stopped;
      closeMicrophone();
      await uploader.whenIdle();
      await request(`/${recordingId}/finish`, { method: "POST" });
    } finally {
      partRef.current = null;
      activeIdRef.current = null;
      setActiveId(null);
      setPhase("idle");
      refresh().catch(console.error);
    }
  };

  const value: SessionRecorderContextValue = {
    phase,
    activeId,
    elapsedSeconds,
    microphoneStatus,
    microphones,
    microphoneId,
    microphoneError,
    getLevel: () => microphoneRef.current?.level ?? 0,
    isUploadStalled,
    hasLostAudio,
    recordings,
    canPublish,
    openMicrophone: () => {
      if (!microphoneRef.current) {
        connectMicrophone();
      }
    },
    releaseMicrophone: () => {
      if (phaseRef.current === "idle") {
        closeMicrophone();
      }
    },
    selectMicrophone: (deviceId) => {
      window.localStorage.setItem(MICROPHONE_STORAGE_KEY, deviceId);
      connectMicrophone(deviceId);
    },
    start,
    pause,
    resume,
    stop,
    publish: async (id) => {
      await request(`/${id}/publish`, { method: "POST" });
      await refresh();
    },
    remove: async (id) => {
      await request(`/${id}`, { method: "DELETE" });
      await refresh();
    },
    addCapture: async (image, { caption, offsetSeconds }) => {
      const id = activeIdRef.current;
      if (!id) {
        throw new Error("Aucun enregistrement en cours.");
      }
      await request(
        `/${id}/captures?offset=${Math.round(
          offsetSeconds
        )}&caption=${encodeURIComponent(caption)}`,
        {
          method: "POST",
          body: image,
          headers: { "Content-Type": "image/jpeg" },
        }
      );
      await refresh();
    },
    updateCapture: async (id, captureId, caption) => {
      await request(`/${id}/captures/${captureId}`, {
        method: "PATCH",
        json: { caption },
      });
      await refresh();
    },
    removeCapture: async (id, captureId) => {
      await request(`/${id}/captures/${captureId}`, { method: "DELETE" });
      await refresh();
    },
    loadCapture: async (id, captureId) => {
      const response = await fetchRef.current(
        `/session-recordings/${id}/captures/${captureId}`
      );
      if (!response.ok) throw new Error("Capture introuvable.");
      return response.blob();
    },
  };

  return (
    <SessionRecorderContext.Provider value={value}>
      {children}
    </SessionRecorderContext.Provider>
  );
};
