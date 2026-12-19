import { OFFICIAL_EVENTS, getOfficialEventsForDate, getOfficialEventTypeLabel, type OfficialEvent } from "./official-events";
import { compareOfficialEventsForCalendar } from "./official-event-order";
import { getCalendarBoundaryLabel, getOfficialEventLastDate, getOfficialEventStatus } from "./official-event-status";
import { addDays, formatDateKey, getFrontlineForDate, getHousingCycle, isSameDate, type CalendarDate } from "./schedule";

export type CalendarFilter = "all" | "frontline" | "housing" | "official";
type CalendarProps = {
  today: CalendarDate;
  now: number | null;
  onSelect: (events: OfficialEvent[]) => void;
};

export function UpcomingHighlights({ today, now, onSelect }: CalendarProps) {
  const first = formatDateKey(today);
  const last = formatDateKey(addDays(today, 6));
  const highlights = OFFICIAL_EVENTS.flatMap((event) => {
    const start = event.start.slice(0, 10);
    const end = getOfficialEventLastDate(event);
    if (end < first || start > last || (!event.allDay && now !== null && Date.parse(event.end) <= now)) return [];
    const date = start >= first ? start : event.type === "maintenance" ? first : end;
    if (date > last) return [];
    const label = getCalendarBoundaryLabel(event, date) ?? getOfficialEventTypeLabel(event.type);
    return [{ event, date, label }];
  }).sort((a, b) => Number(b.event.type === "maintenance") - Number(a.event.type === "maintenance")
    || a.date.localeCompare(b.date) || compareOfficialEventsForCalendar(a.event, b.event)).slice(0, 2);

  if (!highlights.length) return null;
  return (
    <aside className="highlights" aria-label="今日から7日間の注目予定">
      <strong>今後7日間</strong>
      {highlights.map(({ event, date, label }) => (
        <button type="button" key={event.id} onClick={() => onSelect([event])} title={event.title}>
          <time dateTime={date}>{Number(date.slice(5, 7))}/{Number(date.slice(8))}</time>
          <b className={label === "終了" || event.type === "maintenance" ? "urgent" : ""}>{label}</b>
          <span>{event.title}</span>
        </button>
      ))}
    </aside>
  );
}

type WeekProps = CalendarProps & {
  dates: CalendarDate[];
  month: number;
  filter: CalendarFilter;
  highlight?: OfficialEvent | null;
  weekControl?: {
    split: boolean;
    list: boolean;
    open: boolean;
    pinned: boolean;
    enter: () => void;
    leave: () => void;
    toggle: () => void;
  };
  onSelectHousing: (housing: ReturnType<typeof getHousingCycle>) => void;
};

export function CalendarWeek({ dates, month, filter, today, now, onSelect, onSelectHousing, weekControl, highlight }: WeekProps) {
  const show = (category: CalendarFilter) => filter === "all" || filter === category;
  const todayIndex = now === null ? -1 : dates.findIndex(date => isSameDate(date, today));
  const days = dates.map(date => ({
    date, key: formatDateKey(date), map: getFrontlineForDate(date),
    events: show("official") ? getOfficialEventsForDate(date) : [],
    housing: getHousingCycle(date),
  }));
  // Clip each continuous period to this week, including dates outside the displayed month.
  const events = [...new Set(days.flatMap(day => day.events))].sort(compareOfficialEventsForCalendar);
  const fixed = (e: OfficialEvent) => e.type === "maintenance" || e.type === "patch";
  const count = weekControl?.list ? events.length : events.filter(e => !fixed(e)).length;
  const range = `${dates[0].month}/${dates[0].day}〜${dates[6].month}/${dates[6].day}`;
  const action = weekControl?.pinned ? (weekControl.split ? "固定解除" : "閉じる")
    : weekControl?.open ? "この週を固定" : "表示";
  const visible = weekControl && (weekControl.list || !weekControl.open) ? events.filter(fixed) : events;
  return (
    <div className={`calendar-week${weekControl?.open ? " expanded" : ""}`}
      onPointerMove={e => { if (e.pointerType === "mouse") weekControl?.enter(); }}
      onPointerLeave={weekControl?.leave}>
      <div className="week-days">
        {days.map(({ date, key, events, map }, index) => {
          const current = index === todayIndex;
          const contents = (
            <>
              <span className="day-number" aria-current={current ? "date" : undefined}>
                {current && <span className="today-label">今日</span>}{date.day}
              </span>
              {show("frontline") && <span className="map-name" data-frontline={map.id} title={map.name}>
                <span className="wide-name">{map.shortName}</span>
                <span className="compact-name">{map.id === "worqor" ? "ウォコ" : map.shortName}</span>
              </span>}
            </>
          );
          const className = `week-day${date.month !== month ? " outside" : ""}${current ? " current" : ""}${highlight && events.includes(highlight) ? " in-range" : ""}`;
          const label = `${current ? "今日、" : ""}${date.month}月${date.day}日${show("frontline") ? " " + map.name : ""}`;
          return events.length ? (
            <button key={key} type="button" className={className} onClick={() => onSelect(events)}
              aria-label={`${label}の公式予定${events.length}件を確認`}>{contents}</button>
          ) : <div key={key} className={className}>{contents}</div>;
        })}
      </div>
      {show("housing") && (
        <div className="week-tracks">
          {days.map(({ housing, key }, i) => {
            if (i > 0 && housing.phaseDay !== 1) return null;
            const span = Math.min(7 - i, housing.phaseLength - housing.phaseDay + 1);
            const label = housing.phase === "entry" ? "応募" : "結果発表";
            return (
              <button key={key} type="button" className={`track housing ${housing.phase}`}
                style={{ gridColumn: `${i + 1} / span ${span}` }}
                onClick={() => onSelectHousing(housing)} aria-haspopup="dialog"
                aria-label={`ハウジング ${housing.phaseLabel}（${housing.rangeLabel}）をカレンダーに追加`}
                title={`${housing.rangeLabel}　カレンダーに追加`}>
                <span className="track-text">
                  <span className="housing-prefix">ハウジング </span>{label === "応募" ? label : <>結果<span className="housing-suffix">発表</span></>}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {weekControl && (count > 0 || weekControl.list) && (
        <button className="week-toggle" type="button" aria-expanded={weekControl.open}
          aria-label={`${range}の公式予定${count}件を${action}`}
          onClick={weekControl.toggle}>
          <span className="chevron" aria-hidden="true" />公式予定 {count}件
          <span className="range">{range}</span>
          <span className="action">{action}</span>
        </button>
      )}
      {visible.length > 0 && (
        <div className="week-tracks">
          {visible.map(event => {
            const start = days.findIndex(day => day.events.includes(event));
            const end = days.findLastIndex(day => day.events.includes(event));
            const ending = getOfficialEventLastDate(event) === days[end].key && getOfficialEventStatus(event, now) === "終了間近";
            return (
              <button key={event.id} type="button" className={`track official ${event.type}`}
                style={{ gridColumn: `${start + 1} / ${end + 2}` }} onClick={() => onSelect([event])}
                title={event.title} aria-label={`${event.title}の詳細を開く${ending ? "（終了間近）" : ""}`}>
                <span className="track-text">
                  {ending && <b className="urgent">終了間近 </b>}
                  <span className="track-title">{event.title}</span>
                  <span className="short-title">{getOfficialEventTypeLabel(event.type)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {todayIndex >= 0 && (
        <span className="today-column" aria-hidden="true" style={{ left: `calc(100% * ${todayIndex} / 7)` }} />
      )}
    </div>
  );
}
