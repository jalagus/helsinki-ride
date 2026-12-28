// Spots reported as wrong: their pictures, a note on each, and what came of them.
import { useEffect, useRef, useState } from 'react';
import { areaBy, type AreaId } from '../areas';
import type { Game } from '../game/Game';
import { issueOf, type Spot, timeOf } from '../report/spot';
import { store } from '../report/store';
import { Panel } from './Menus';

const why = (e: unknown) => (e instanceof Error ? e.message : 'something went wrong');

export interface Said { ok: boolean; text: string }
/** Keep what is seen now, and say how it went. */
export async function reportNow(game: Game): Promise<Said> {
  try { const { spot, picture } = await game.report(); await store.save(spot, picture); return { ok: true, text: 'Spot reported' }; } catch (e) { console.error(e); return { ok: false, text: `The spot was not saved: ${why(e)}` }; }
}

/** `fresh`: the newest has just been reported, so it gets the cursor. `failed`: why the last one could not be kept. */
export function Reports({ fresh, failed = '', onBack }: { fresh: boolean; failed?: string; onBack: () => void }) {
  const [spots, setSpots] = useState<Spot[] | null>(null), [problem, setProblem] = useState(failed), [gone, setGone] = useState<ReadonlySet<string>>(new Set()), leaving = useRef(gone);
  useEffect(() => { leaving.current = gone; }, [gone]);
  useEffect(() => { let live = true; store.list().then((l) => { if (live) setSpots(l); }, (e) => { if (live) { setSpots([]); setProblem(`The reports could not be read: ${why(e)}`); } }); return () => { live = false; }; }, []);
  // What was deleted can be taken back until the screen is left.
  useEffect(() => () => { for (const id of leaving.current) store.remove(id).catch(console.error); }, []);
  const mark = (id: string, on: boolean) => setGone((g) => { const n = new Set(g); if (on) n.add(id); else n.delete(id); return n; });
  // Each change after the one before it, or an old note could overwrite a new one.
  const queue = useRef(Promise.resolve());
  const write = (s: Spot, note: string) => { const n = { ...s, note }; setSpots((l) => l && l.map((q) => (q.id === s.id ? n : q))); queue.current = queue.current.then(() => store.save(n)).then(() => setProblem(''), (e: unknown) => setProblem(`The note was not saved: ${why(e)}`)); };
  return (
    <Panel title="Reported spots" wide onBack={onBack} first={!fresh}>
      {problem && <p className="problem" role="alert">{problem}</p>}
      {spots && !spots.length && !problem && <p>Nothing reported yet. When something looks wrong, press <kbd>B</kbd> while riding or walking, with the spot in the middle of the picture.</p>}
      {!store.collected && !!spots?.length && <p className="dim">These are kept in this browser only. Send one to GitHub to have it looked at: its picture is downloaded for you to drop into the message there. What you send is public.</p>}
      <ul className="reports">
        {spots?.map((s, i) => <li key={s.id} className={gone.has(s.id) ? 'gone' : undefined}>
          <Picture id={s.id} />
          <div>
            <strong>{s.street ?? 'Off the road'}, {areaBy(s.area as AreaId)?.name ?? s.area}</strong>
            <small>{timeOf(s.id).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}{s.outcome && ` · ${s.outcome === 'fixed' ? 'Fixed' : 'Nothing wrong found'}`}</small>
            {s.answer && <p>{s.answer}</p>}
            {gone.has(s.id) ? <p>Deleted. <button className="quiet" onClick={() => mark(s.id, false)}>Undo</button></p> : <>
              <input type="text" aria-label="What is wrong here?" placeholder="What is wrong here? (optional)" maxLength={1000} value={s.note ?? ''} autoFocus={fresh && !i} onChange={(e) => write(s, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onBack(); }} />
              <span className="row">{!store.collected && <button onClick={() => void send(s)}>Send to GitHub</button>}<button className="quiet" onClick={() => mark(s.id, true)}>Delete</button></span></>}
          </div>
        </li>)}
      </ul>
    </Panel>
  );
}

/** The window has to open within the click, or the browser stops it. */
async function send(s: Spot) {
  window.open(issueOf(s), '_blank', 'noopener');
  const url = await store.picture(s.id); if (!url) return;
  const a = document.createElement('a'); a.href = url; a.download = `${s.id}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Picture({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let live = true, mine: string | null = null; store.picture(id).then((u) => { mine = u; if (live) setUrl(u); else if (u?.startsWith('blob:')) URL.revokeObjectURL(u); }, console.error); return () => { live = false; if (mine?.startsWith('blob:')) URL.revokeObjectURL(mine); }; }, [id]);
  return url ? <img src={url} alt="" loading="lazy" /> : <span className="no-picture" />;
}
