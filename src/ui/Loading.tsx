// What is on screen for the moment until the world can be seen, and in its place if something goes wrong.
import { Wordmark } from './Wordmark';

const DOWNLOAD = /fetch|network|could not load/i;
/** Could the same download work a moment later? Then nothing else has to be started again. */
export const isDownload = (e: unknown) => { const text = e instanceof Error ? e.message : String(e); return !/webgl/i.test(text) && DOWNLOAD.test(text); };
/** What went wrong, for someone who only wants to ride. */
export function explain(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/webgl/i.test(text)) return 'This browser cannot draw the game. Use Chrome or Edge, with graphics acceleration turned on in its settings.';
  if (DOWNLOAD.test(text)) return 'The map could not be downloaded. Check the connection.';
  return `Something went wrong: ${text}`;
}

export function Loading({ error, leaving, onRetry }: { error: string | null; leaving: boolean; /** Without it the page is loaded again. */ onRetry?: () => void }) {
  return (
    <div className={leaving ? 'loading leaving' : 'loading'}>
      <Wordmark />
      {error ? <div className="loading-foot"><p role="alert">{error}</p><button autoFocus onClick={onRetry ?? (() => location.reload())}>Try again</button></div>
        : <p className="loading-foot late" role="status">Loading</p>}
    </div>
  );
}
