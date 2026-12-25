export type AudioChunk = {
  recordingId: string;
  part: number;
  sequence: number;
  blob: Blob;
  durationSeconds: number;
};

type SendResult =
  /** Reçu par le serveur. */
  | "ok"
  /** Réseau ou serveur indisponible : à renvoyer. */
  | "retry"
  /** Refusé pour de bon : insister bloquerait tous les morceaux suivants. */
  | "rejected";

/**
 * Envoie les morceaux un par un, dans l'ordre. Pendant une coupure réseau ils
 * attendent en mémoire et repartent dès le retour de la connexion.
 */
export class ChunkUploader {
  private queue: Array<AudioChunk> = [];
  private isRunning = false;
  private idleListeners: Array<() => void> = [];

  constructor(
    private send: (chunk: AudioChunk) => Promise<SendResult>,
    private onChange: (state: { pending: number; isStalled: boolean }) => void,
    private onRejected: () => void,
    private retryDelayMs = 3000
  ) {}

  get pending() {
    return this.queue.length;
  }

  push(chunk: AudioChunk) {
    this.queue.push(chunk);
    this.onChange({ pending: this.queue.length, isStalled: false });
    this.run();
  }

  /** Se résout quand tout ce qui était en attente est parti. */
  whenIdle(): Promise<void> {
    if (this.queue.length === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.idleListeners.push(resolve));
  }

  private async run() {
    if (this.isRunning) return;
    this.isRunning = true;
    while (this.queue.length > 0) {
      const result = await this.send(this.queue[0]).catch(
        () => "retry" as const
      );
      if (result === "retry") {
        this.onChange({ pending: this.queue.length, isStalled: true });
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
        continue;
      }
      if (result === "rejected") {
        this.onRejected();
      }
      this.queue.shift();
      this.onChange({ pending: this.queue.length, isStalled: false });
    }
    this.isRunning = false;
    this.idleListeners.splice(0).forEach((resolve) => resolve());
  }
}
