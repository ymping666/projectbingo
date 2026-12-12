import { useEffect, useRef, useState } from 'react';
import { shuffle } from '../lib/model';
import { track, type AnalyticsEvent } from '../lib/analytics';
import { withBase } from '../lib/url';

const templateId = 'conference-call-bingo';
const shareSource = 'conference-share';
const sessionKey = 'bingo-card-kit:conference:v1';
const sharePath = withBase(`/templates/${templateId}/?from=${shareSource}`);

function report(event: AnalyticsEvent) {
  const source =
    new URLSearchParams(location.search).get('from') === shareSource
      ? shareSource
      : undefined;
  track(
    event,
    { templateId, source },
    event === 'conference_share' ? undefined : event,
  );
}

export default function ConferenceBingo({
  words,
  printUrl,
}: {
  words: string[];
  printUrl: string;
}) {
  const [card, setCard] = useState<string[]>([]);
  const [marked, setMarked] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [copyLink, setCopyLink] = useState('');
  const seen = useRef(new Set<string>());
  const reported = useRef(new Set<AnalyticsEvent>());

  function reportOnce(event: AnalyticsEvent) {
    if (reported.current.has(event)) return;
    reported.current.add(event);
    try {
      const key = `${sessionKey}:${event}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {}
    report(event);
  }

  useEffect(() => {
    if (new URLSearchParams(location.search).get('from') === shareSource)
      reportOnce('conference_share_visit');
  }, []);

  function start() {
    const next = shuffle(words).slice(0, 8);
    next.splice(4, 0, '');
    setCard(next);
    setMarked([]);
    setMessage('');
  }

  function toggle(word: string) {
    if (marked.includes(word)) {
      setMarked(marked.filter((item) => item !== word));
      return;
    }
    setMarked([...marked, word]);
    seen.current.add(word);
    if (seen.current.size >= 2) reportOnce('conference_two_marks');
  }

  async function share() {
    const url = new URL(sharePath, location.origin).href;
    setMessage('');
    setCopyLink('');
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Conference Call Bingo', url });
        setMessage('Share link ready.');
      } else {
        await navigator.clipboard.writeText(url);
        setMessage('Link copied.');
      }
      report('conference_share');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setCopyLink(url);
    }
  }

  return (
    <section
      className="conference-game"
      aria-labelledby="conference-play-title"
    >
      <h2 id="conference-play-title">Play Conference Call Bingo</h2>
      {card.length === 0 ? (
        <button className="button primary" type="button" onClick={start}>
          Play on this phone
        </button>
      ) : (
        <>
          <p>
            Tap an event when it happens. Tap again to undo. Confirm any line
            with your group.
          </p>
          <div
            className="conference-board"
            aria-label="Your Conference Call Bingo card"
          >
            {card.map((word) =>
              word ? (
                <button
                  key={word}
                  type="button"
                  aria-pressed={marked.includes(word)}
                  onClick={() => toggle(word)}
                >
                  {word}
                </button>
              ) : (
                <span key="free" aria-label="Free space, already marked">
                  FREE
                </span>
              ),
            )}
          </div>
          <button
            className="text-button"
            type="button"
            onClick={() => {
              if (
                marked.length === 0 ||
                window.confirm('Start with a fresh card and clear your marks?')
              )
                start();
            }}
          >
            New card
          </button>
        </>
      )}
      <div className="related-links">
        <button
          className="text-button"
          type="button"
          onClick={() => void share()}
        >
          Share this game
        </button>
        <a href={printUrl} download data-sample-download={templateId}>
          Print cards
        </a>
      </div>
      {message && <p role="status">{message}</p>}
      {copyLink && (
        <label>
          Copy this link{' '}
          <input
            readOnly
            value={copyLink}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      )}
    </section>
  );
}
