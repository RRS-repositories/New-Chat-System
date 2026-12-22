/**
 * Live call notes in this browser: this person's own speech turned into text by the browser's
 * recognition (see dictation.ts) and handed to `send` in small batches. Nothing else in the call is
 * touched: the call's microphone, connections and sound are left as they are.
 *
 * It listens only while `setActive(true)` — the notes are on, this tab is in the call and the person
 * is not muted. Words the browser is still guessing are never sent; only settled sentences.
 */
import {
  DICTATION_LANG,
  Dictation,
  foregroundDictationBusy,
  recognitionMaker,
  watchForegroundDictation,
  type Recognition,
} from './dictation.ts';
import { dictationProblem } from '../utils/speechText.ts';

export type SpokenLine = { text: string; at: number };
type Timers = { setTimeout: (fn: () => void, ms: number) => any; clearTimeout: (h: any) => void };
type Options = {
  make?: (() => Recognition | null) | null;
  now?: () => number;
  timers?: Timers;
  flushMs?: number;
  retryMs?: number;
  onProblem?: (message: string) => void;
};

export const LINES_PER_BATCH = 10;
/** Problems that will not go away by trying again. */
const FINAL_PROBLEMS = new Set(
  ['not-allowed', 'audio-capture', 'language-not-supported'].map((code) => dictationProblem(code)),
);

export class CallTranscriber {
  private readonly send: (lines: SpokenLine[]) => void;
  private readonly make: (() => Recognition | null) | null;
  private readonly now: () => number;
  private readonly timers: Timers;
  private readonly flushMs: number;
  private readonly retryMs: number;
  private readonly onProblem: (message: string) => void;
  private active = false;
  /** Voice typing in the message box is running: listening waits for it. */
  private yielding = foregroundDictationBusy();
  private listening = false;
  private readonly unwatch: () => void;
  private dictation: Dictation | null = null;
  private queue: SpokenLine[] = [];
  private flushTimer: any = null;
  private retryTimer: any = null;

  constructor(send: (lines: SpokenLine[]) => void, options: Options = {}) {
    this.send = send;
    this.make = options.make === undefined ? recognitionMaker() : options.make;
    this.now = options.now ?? Date.now;
    this.timers = options.timers ?? {
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h),
    };
    this.flushMs = options.flushMs ?? 2000;
    this.retryMs = options.retryMs ?? 5000;
    this.onProblem = options.onProblem ?? (() => {});
    this.unwatch = watchForegroundDictation((busy) => {
      this.yielding = busy;
      this.update();
    });
  }

  get supported(): boolean {
    return this.make !== null;
  }

  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.update();
  }

  dispose(): void {
    this.setActive(false);
    this.unwatch();
  }

  private update() {
    const listen = this.active && !this.yielding;
    if (listen === this.listening) return;
    this.listening = listen;
    if (listen) this.listen();
    else this.quiet();
  }

  private listen() {
    if (!this.make) return;
    this.timers.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    // A fresh session each time: results that arrive late from an old one are ignored.
    const dictation: Dictation = new Dictation(
      {
        onText: (committed) => {
          if (this.dictation === dictation && committed) this.add(committed);
        },
        onListening: () => {},
        onProblem: (message) => {
          if (this.dictation !== dictation) return;
          this.onProblem(message);
          this.dictation = null;
          if (this.listening && !FINAL_PROBLEMS.has(message))
            this.retryTimer = this.timers.setTimeout(() => this.listening && this.listen(), this.retryMs);
        },
      },
      { make: this.make, now: this.now, maxMs: Infinity, background: true },
    );
    this.dictation = dictation;
    dictation.start(DICTATION_LANG);
  }

  private quiet() {
    this.timers.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const dictation = this.dictation;
    this.dictation = null;
    dictation?.stop();
    this.flushAll();
  }

  private add(text: string) {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    this.queue.push({ text: clean, at: this.now() });
    if (!this.flushTimer) this.flushTimer = this.timers.setTimeout(() => this.flush(), this.flushMs);
  }

  /** One batch now; the rest at the next tick. */
  private flush() {
    this.flushTimer = null;
    const batch = this.queue.splice(0, LINES_PER_BATCH);
    if (batch.length) this.send(batch);
    if (this.queue.length) this.flushTimer = this.timers.setTimeout(() => this.flush(), this.flushMs);
  }

  private flushAll() {
    this.timers.clearTimeout(this.flushTimer);
    this.flushTimer = null;
    while (this.queue.length) this.send(this.queue.splice(0, LINES_PER_BATCH));
  }
}
