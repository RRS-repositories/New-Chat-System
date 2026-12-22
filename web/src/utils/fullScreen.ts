/**
 * Full screen for the call: the whole call screen fills the monitor (shared screen, people and the
 * controls together), never the bare video, which would hide Mute and the people in the call.
 */
type El = { requestFullscreen?: () => Promise<void> };
type Doc = { fullscreenElement: unknown; exitFullscreen?: () => Promise<void> };

/** Leaves full screen when anything is full screen; otherwise fills the monitor with `target`. */
export function toggleFullScreen(target: El | null, doc: Doc = document): void {
  if (doc.fullscreenElement) void doc.exitFullscreen?.().catch(() => {});
  else void target?.requestFullscreen?.().catch(() => {});
}

/** `target` is what fills the monitor right now. */
export const isFullScreen = (target: unknown, doc: Doc = document): boolean =>
  !!target && doc.fullscreenElement === target;
