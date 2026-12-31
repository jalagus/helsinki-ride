// What is on screen for the moment until the world can be seen, and in its place if something goes wrong.
import { Wordmark } from './Wordmark';

const DOWNLOAD = /fetch|network|could not load/i;
/** Could the same download work a moment later? Then nothing else has to be started again. */
export const isDownload = (e: unknown) => { const text = e instanceof Error ? e.message : String(e); return !/webgl/i.test(text) && DOWNLOAD.test(text); };
/** What went wrong, for someone who only wants to ride. */
export function explain(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/webgl/i.test(text)) return 'This browser cannot draw the game. Open it in the latest Chrome or Edge on a computer. If this is one of them, turn on graphics acceleration in its settings and start it again.';
  if (DOWNLOAD.test(text)) return 'The map could not be downloaded. Check the connection.';
  return `Something went wrong: ${text}`;
}

export function Loading({ error, stuck, leaving, note = 'Loading', onRetry }: { error: string | null; /** No button of ours would help. */ stuck?: boolean; leaving: boolean; /** What is going on, once it takes a while. */ note?: string; /** Without it the page is loaded again. */ onRetry?: () => void }) {
  return (
    <div className={leaving ? 'loading leaving' : 'loading'}>
      <Wordmark />
      {error ? <div className="loading-foot"><p role="alert">{error}</p>{!stuck && <button autoFocus onClick={onRetry ?? (() => location.reload())}>Try again</button>}</div>
        : <p className="loading-foot late" role="status">{note}</p>}
    </div>
  );
}
