import { useEffect, useState, type RefObject } from 'react';

type Line = { time: number; text: string };

function parseLrc(content: string): Line[] {
  const lines: Line[] = [];
  const offsetMatch = content.match(/\[offset:([+-]?\d+)\]/i);
  const offset = Number(offsetMatch?.[1] ?? 0) / 1000;
  for (const raw of content.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const text = raw.replace(/\[\d+:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim();
    for (const stamp of stamps) {
      const fraction = Number('0.' + (stamp[3] ?? '0'));
      lines.push({ time: Math.max(0, Number(stamp[1]) * 60 + Number(stamp[2]) + fraction - offset), text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function Lyrics({ audioRef, playing, source }: {
  audioRef: RefObject<HTMLAudioElement>;
  playing: boolean;
  source: 'file' | 'synth';
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [index, setIndex] = useState(-1);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/music/lonely-christmas.lrc', { signal: controller.signal })
      .then(response => response.ok ? response.text() : '')
      .then(content => {
        const parsed = parseLrc(content);
        if (parsed.length) {
          setLines(parsed);
          setIndex(-1);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!playing || source !== 'file') return;
    let frame = 0;
    const update = () => {
      const time = audioRef.current?.currentTime ?? 0;
      let current = -1;
      for (let i = 0; i < lines.length && lines[i].time <= time; i++) current = i;
      setIndex(current);
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [audioRef, playing, source, lines]);

  return (
    <aside className="lyrics-panel">
      <label className="lyrics-upload">
        导入 LRC 歌词
        <input type="file" accept=".lrc,text/plain" onChange={async event => {
          const file = event.target.files?.[0];
          if (!file) return;
          try {
            const parsed = parseLrc(await file.text());
            setLines(parsed);
            setIndex(-1);
            setMessage(parsed.length ? '' : '未找到时间标签');
          } catch {
            setMessage('歌词读取失败');
          }
          event.target.value = '';
        }} />
      </label>
      {message && <p className="lyrics-next">{message}</p>}
      <div aria-live="off">
        {lines.length > 0 ? (
          <>
            <p className="lyrics-current">{lines[index]?.text || '♪'}</p>
            <p className="lyrics-next">{lines[index + 1]?.text ?? ''}</p>
          </>
        ) : <p className="lyrics-next">Lonely Christmas</p>}
      </div>
    </aside>
  );
}