import type { AiTutorCommand } from '../../../shared/types';

export const TUTOR_COMMAND_EVENT = 'echospeak:tutor-command';

export function dispatchTutorCommand(cmd: AiTutorCommand): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<AiTutorCommand>(TUTOR_COMMAND_EVENT, { detail: cmd }));
}

export function subscribeTutorCommand(handler: (cmd: AiTutorCommand) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<AiTutorCommand>;
    if (custom.detail) {
      handler(custom.detail);
    }
  };
  window.addEventListener(TUTOR_COMMAND_EVENT, listener);
  return () => window.removeEventListener(TUTOR_COMMAND_EVENT, listener);
}

/**
 * Build a destination URL (path + query string) for a navigate/page command
 * so the target page can immediately apply parameters even on fresh mount.
 */
export function buildCommandRouteUrl(cmd: AiTutorCommand): string | null {
  const basePath = cmd.path?.trim();
  if (!basePath) return null;

  const qs = new URLSearchParams();
  const p = cmd.params;
  if (p) {
    if (p.step) qs.set('step', String(p.step));
    if (p.category) qs.set('category', p.category);
    if (p.difficulty) qs.set('difficulty', p.difficulty);
    if (p.playlist_id) qs.set('playlist', p.playlist_id);
    if (p.auto_play || p.action === 'play') qs.set('autoplay', '1');
  }

  const query = qs.toString();
  return query ? `${basePath}?${query}` : basePath;
}
