import type { ServerMessage } from "../types";
import { socketUrl } from "./api";

const TRIES = 6;

/** The exam connection. If it drops, it reconnects and asks for the same question again. */
export class ExamSocket {
  private ws: WebSocket | null = null;
  private session: string | null = null;
  private failures = 0;
  private closed = false;
  private timer = 0;

  constructor(
    private start: Record<string, unknown>,
    private onMessage: (message: ServerMessage) => void,
    private onDrop: () => void,
  ) {
    this.connect();
  }

  private connect(): void {
    const ws = new WebSocket(socketUrl("/ws/exam"));
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify(this.session ? { type: "resume", session: this.session } : { type: "start", ...this.start }));
    ws.onmessage = ({ data }) => {
      if (this.closed || this.ws !== ws) return; // a question that arrives after leaving must not be spoken
      const message = JSON.parse(data) as ServerMessage;
      this.failures = 0;
      if (message.type === "session") this.session = message.id;
      this.onMessage(message);
    };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      if (++this.failures > TRIES) {
        this.onMessage({ type: "error", code: "session_lost" });
        return;
      }
      this.onDrop();
      this.timer = window.setTimeout(() => this.connect(), 400 * this.failures);
    };
  }

  send(type: "answer_start" | "answer_end" | "finish"): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type }));
  }

  sendAudio(pcm: ArrayBuffer): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(pcm);
  }

  /** Connects again, now with the profile that has just signed in, and goes on with the same question. */
  resume(): void {
    const old = this.ws;
    clearTimeout(this.timer);
    this.failures = 0;
    this.connect();
    old?.close();
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.ws?.close();
  }
}
