import { getOfficialEventsForDate, getOfficialEventTypeLabel, type OfficialEvent } from "./official-events";
import { getOfficialEventLastDate } from "./official-event-status";
import { formatDateKey, type CalendarDate } from "./schedule";

type AgendaProps = {
  dates: CalendarDate[];
  today: CalendarDate;
  pinned: boolean;
  split: boolean;
  onToggle: () => void;
  onHighlight: (event: OfficialEvent | null) => void;
  onSelect: (events: OfficialEvent[]) => void;
};

function shortDate(key: string) {
  return Number(key.slice(5, 7)) + "/" + Number(key.slice(8, 10));
}

export function WeekAgenda({ dates, today, pinned, split, onToggle, onHighlight, onSelect }: AgendaProps) {
  const first = formatDateKey(dates[0]), last = formatDateKey(dates[6]);
  const current = formatDateKey(today);
  const items = [...new Set(dates.flatMap(getOfficialEventsForDate))].map(event => {
    const start = event.start.slice(0, 10), end = getOfficialEventLastDate(event);
    const begins = start >= first, ends = end <= last;
    const kind = event.type === "maintenance" || event.type === "patch" ? 0 : begins || ends ? 1 : 2;
    const date = begins ? start : end;
    const label = start === end ? (start === current ? "本日" : "当日開催") :
      begins && ends ? "期間限定" : ends ? "終了" : begins ? "開始" : "継続";
    const period = shortDate(start) + (start === end ? "" : " – " + shortDate(end));
    const clock = event.allDay ? "" : start === end ? event.start.slice(11, 16) + "–" + event.end.slice(11, 16) :
      ends ? event.end.slice(11, 16) + "まで" : begins ? event.start.slice(11, 16) + "から" : "";
    return { event, date, kind, label, period, clock };
  }).sort((a, b) => a.kind - b.kind || a.date.localeCompare(b.date) || a.event.start.localeCompare(b.event.start));

  return (
    <aside className="agenda" aria-label="週の公式予定">
      <div className="agenda-head">
        <div><small>{first <= current && current <= last ? "今週" : "選択した週"}の公式予定 · {items.length}件</small>
          <h3>{shortDate(first)}<span> – </span>{shortDate(last)}</h3></div>
        <button type="button" aria-pressed={split ? pinned : undefined} onClick={onToggle}>{!split ? "閉じる" : pinned ? "固定解除" : "週を固定"}</button>
      </div>
      {!items.length && <p className="empty-agenda">この週の公式予定はありません。</p>}
      {items.map(({ event, kind, label, period, clock }, i) => (
        <div key={event.id}>
          {i > 0 && kind === 2 && items[i-1].kind !== 2 && <h4>前の週から継続</h4>}
          <button type="button" className="agenda-item" onClick={() => onSelect([event])} aria-haspopup="dialog"
            onPointerEnter={() => onHighlight(event)} onPointerLeave={() => onHighlight(null)}
            onFocus={() => onHighlight(event)} onBlur={() => onHighlight(null)}>
            <span className="agenda-meta">
              <b className={kind === 0 || label === "終了" ? "ending" : ""}>{kind === 1 ? label : getOfficialEventTypeLabel(event.type)}</b>
              <span>{period}</span>{clock && <span>{clock}</span>}
            </span>
            <span className="agenda-name">{event.title}</span>
          </button>
        </div>
      ))}
    </aside>
  );
}
