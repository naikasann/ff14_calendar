"use client";

import { WeekAgenda } from "./week-agenda";
import { CalendarWeek, UpcomingHighlights, type CalendarFilter } from "./calendar-week";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { getOfficialEventLastDate, getOfficialEventStatus } from "./official-event-status";

import {
  OFFICIAL_EVENTS_UPDATED_AT,
  getCurrentPvpSeriesEvent,
  getOfficialEventTypeLabel,
  getUpcomingOfficialEvents,
  type OfficialEvent,
} from "./official-events";
import {
  formatCcRemaining,
  getCrystallineConflictSchedule,
} from "./cc-rotation";
import {
  CC_SEASON,
  addDays,
  formatDateKey,
  formatJapaneseDate,
  getCalendarDays,
  getFrontlineForDate,
  getHousingCycle,
  getJstToday,
  getMonthTitle,
  isSameDate,
  type CalendarDate,
} from "./schedule";


const WEEK_HOVER_MS = 220;
const WEEK_MODES = [["list", "週別リスト"], ["inline", "週を展開"], ["full", "全週を展開"]] as const;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

type CalendarEvent = {
  fileName: string;
  title: string;
  description: string;
  start: CalendarDate;
  endExclusive: CalendarDate;
  startDateTime?: string;
  endDateTime?: string;
};

function toIcsDate(date: CalendarDate): string {
  return formatDateKey(date).replaceAll("-", "");
}

function escapeIcsText(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll(";", "\\;").replaceAll(",", "\\,").replaceAll("\n", "\\n");
}

function toIcsDateTime(value: string): string {
  return `${value.slice(0, 10).replaceAll("-", "")}T${value.slice(11, 19).replaceAll(":", "")}`;
}

function parseDateKey(value: string): CalendarDate {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return { year, month, day };
}

function officialEventToCalendarEvent(event: OfficialEvent): CalendarEvent {
  return {
    fileName: `ff14-${event.id}`,
    title: `FF14 ${event.title}`,
    description: `${event.description}\n公式情報: ${event.url}`,
    start: parseDateKey(event.start),
    endExclusive: parseDateKey(event.end),
    startDateTime: event.allDay ? undefined : event.start,
    endDateTime: event.allDay ? undefined : event.end,
  };
}

function formatOfficialEventDate(event: OfficialEvent): string {
  const start = parseDateKey(event.start);
  if (event.allDay) {
    const last = parseDateKey(getOfficialEventLastDate(event));
    return `${start.month}/${start.day}${isSameDate(start, last) ? "" : `～${last.month}/${last.day}`}`;
  }
  const end = parseDateKey(event.end);
  const startTime = event.start.slice(11, 16);
  const endTime = event.end.slice(11, 16);
  const endDate = start.month === end.month && start.day === end.day ? "" : `${end.month}/${end.day} `;
  return `${start.month}/${start.day} ${startTime}–${endDate}${endTime}`;
}

function formatUpdatedAt(value: string | null): string {
  if (!value) return "未取得";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function downloadCalendarEvent(event: CalendarEvent) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Eorzea Schedule//FF14 Calendar//JA",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${toIcsDate(event.start)}-${event.fileName}@ff14-calendar`,
    `DTSTAMP:${stamp}`,
    event.startDateTime
      ? `DTSTART;TZID=Asia/Tokyo:${toIcsDateTime(event.startDateTime)}`
      : `DTSTART;VALUE=DATE:${toIcsDate(event.start)}`,
    event.endDateTime
      ? `DTEND;TZID=Asia/Tokyo:${toIcsDateTime(event.endDateTime)}`
      : `DTEND;VALUE=DATE:${toIcsDate(event.endExclusive)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(event.description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${event.fileName}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

function getGoogleCalendarUrl(event: CalendarEvent): string {
  const dates = event.startDateTime && event.endDateTime
    ? `${toIcsDateTime(event.startDateTime)}/${toIcsDateTime(event.endDateTime)}`
    : `${toIcsDate(event.start)}/${toIcsDate(event.endExclusive)}`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates,
    details: event.description,
  });
  if (event.startDateTime) params.set("ctz", "Asia/Tokyo");
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function Icon({ name }: { name: "left" | "right" | "external" | "calendar" | "home" | "sword" | "crystal" }) {
  const paths = {
    left: <path d="m15 18-6-6 6-6" />,
    right: <path d="m9 18 6-6-6-6" />,
    external: <><path d="M15 4h5v5M14 10l6-6M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" /></>,
    calendar: <path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z" />,
    home: <path d="m3 11 9-8 9 8M5 10v10h14V10M9 20v-6h6v6" />,
    crystal: <path d="M12 2 4 12l8 10 8-10-8-10Zm0 0-3 10 3 10 3-10-3-10ZM4 12h16" />,
    sword: <path d="m14 5 5-2-2 5-9 9-3 1 1-3 8-10ZM13 9l5 5M16 12l-7 7M7 17l-2 2" />,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24">{paths[name]}</svg>;
}

function Header() {
  return (
    <header className="site-header">
      <a className="brand" href="#top" aria-label="ページ上部へ">
        <span className="brand-mark"><Icon name="calendar" /></span>
        <span><strong>エオルゼア予定表</strong><small>FF14 PvP・ハウジング・公式イベント</small></span>
      </a>
      <nav aria-label="ページ内ナビゲーション">
        <a href="#today">今日</a><a href="#calendar">カレンダー</a><a href="#sources">公式情報</a>
      </nav>
      <span className="timezone-badge">日本時間</span>
    </header>
  );
}

const JST_TIME_FORMATTER = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function CrystallineConflictRotation() {
  const [currentTime, setCurrentTime] = useState<number | null>(null);

  useEffect(() => {
    const updateTime = () => setCurrentTime(Date.now());
    updateTime();
    const timer = window.setInterval(updateTime, 1_000);
    return () => window.clearInterval(timer);
  }, []);

  if (currentTime === null) {
    return <article className="summary-item cc-loading" aria-label="クリスタルコンフリクトのマップを計算中">マップ情報を計算中…</article>;
  }

  const now = new Date(currentTime);
  const schedule = getCrystallineConflictSchedule(now);
  const [current, next] = schedule;

  return (
    <article className="summary-item">
      <h2><Icon name="crystal" />クリスタルコンフリクト</h2>
      <strong title={current.map.name}>{current.map.shortName}</strong>
      <p>次は {JST_TIME_FORMATTER.format(next.startsAt)} {next.map.shortName}</p>
      <small>切り替えまで {formatCcRemaining(now, current.endsAt)}</small>
    </article>
  );
}

function TodayPanel({ today, now }: { today: CalendarDate; now: number | null }) {
  const frontline = getFrontlineForDate(today);
  const nextFrontline = getFrontlineForDate(addDays(today, 1));
  const housing = getHousingCycle(today);
  const pvpSeries = getCurrentPvpSeriesEvent(today);
  const schedule = now === null ? [] : getCrystallineConflictSchedule(new Date(now));

  return (
    <section className="today-section" id="today">
      <div className="section-heading">
        <h1>{now === null ? "今日の予定" : (
          <><span className="today-badge">今日</span><time dateTime={formatDateKey(today)}>{formatJapaneseDate(today)}</time></>
        )}</h1>
        <div className="live-pill"><span />自動更新</div>
      </div>
      <div className="overview-grid">
        <article className="summary-item" data-frontline={frontline.id}>
          <h2><Icon name="sword" />フロントライン</h2>
          <strong>{frontline.subtitle}</strong>
          <p>{frontline.name}</p>
          <small>次は 0:00 <span data-frontline={nextFrontline.id}>{nextFrontline.shortName}</span></small>
        </article>
        <article className="summary-item">
          <h2><Icon name="home" />ハウジング抽選</h2>
          <strong>{housing.phase === "entry" ? "応募受付中" : "結果発表中"}</strong>
          <p>{housing.phaseEnd.month}/{housing.phaseEnd.day} 23:59まで（{housing.phaseDay}日目 / {housing.phaseLength}日間）</p>
          <small>次回 {housing.nextPhaseLabel}　{housing.nextPhaseDateLabel}</small>
        </article>
        <CrystallineConflictRotation />
      </div>

      <details className="pvp-details">
        <summary>クリコンの時間割・シーズン {CC_SEASON.number} 情報{pvpSeries && "・PvPシリーズ"}</summary>
        <div className="cc-timeline" aria-label="今後7時間のマップ予定">
          <div className="cc-timeline-heading"><strong>今後7時間</strong><span>60分ごとに切り替え</span></div>
          <ol>
            {schedule.map((slot, index) => (
              <li className={index === 0 ? "active" : ""} key={`${slot.startsAt.toISOString()}-${slot.map.id}`}>
                <time>{JST_TIME_FORMATTER.format(slot.startsAt)}</time>
                <span>{slot.map.shortName}</span>
                {index === 0 && <small>現在</small>}
              </li>
            ))}
          </ol>
        </div>
        <p className="cc-calculation-note">※ 公式の順番と60分周期を、確認済みの基準時刻から計算しています。メンテナンス後などはゲーム内のコンテンツファインダーもご確認ください。</p>
        <article className="season-card">
          <div className="season-emblem"><span>CC</span><small>{CC_SEASON.number}</small></div>
          <div className="season-copy"><p className="eyebrow">クリスタルコンフリクト</p><h2>シーズン {CC_SEASON.number} 開催中</h2><p>{CC_SEASON.startedLabel} 開幕・終了日は公式発表待ち</p></div>
          <div className="season-dc"><span>日本ランクマッチ</span><strong>{CC_SEASON.jpDataCenter}</strong></div>
          <a className="official-link" href={CC_SEASON.officialUrl} target="_blank" rel="noreferrer">公式発表 <Icon name="external" /></a>
        </article>
        {pvpSeries && (
          <article className="pvp-series-card">
            <div><p className="eyebrow">PvPシリーズ</p><h2>{pvpSeries.title}</h2><p>シリーズ報酬の進行期間です。クリスタルコンフリクトのランクシーズンとは別の周期です。</p></div>
            <strong>{formatOfficialEventDate(pvpSeries)}まで</strong>
            <a className="official-link" href={pvpSeries.url} target="_blank" rel="noreferrer">公式発表 <Icon name="external" /></a>
          </article>
        )}
      </details>
    </section>
  );
}

function OfficialEventModal({ events, now, onClose }: { events: OfficialEvent[]; now: number | null; onClose: () => void }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const dateLabel = events.length === 1 ? formatOfficialEventDate(events[0]) : null;
  return (
    <div className="event-modal-backdrop" onMouseDown={onClose} role="presentation">
      <section className="event-modal" role="dialog" aria-modal="true" aria-labelledby="event-modal-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="event-modal-heading">
          <div><p className="eyebrow">公式予定の詳細</p><h2 id="event-modal-title">{events.length > 1 ? "この日の公式予定" : events[0].title}</h2>{dateLabel && <p>{dateLabel}</p>}</div>
          <button type="button" className="event-modal-close" onClick={onClose} autoFocus aria-label="詳細を閉じる">×</button>
        </div>
        <div className="event-modal-list">
          {events.map((event) => {
            const calendarEvent = officialEventToCalendarEvent(event);
            const status = getOfficialEventStatus(event, now);
            return (
              <article className={`event-modal-item ${event.type}`} key={event.id}>
                <div className="event-modal-item-heading"><span>{getOfficialEventTypeLabel(event.type)}</span><strong>{event.title}</strong></div>
                <time>{formatOfficialEventDate(event)}</time>
                {status && <span className={`event-status ${status === "終了間近" ? "ending" : "active"}`}>{status}</span>}
                <p>{event.description}</p>
                <div className="event-modal-actions">
                  <a href={event.url} target="_blank" rel="noreferrer">公式ページを見る <Icon name="external" /></a>
                  <button type="button" onClick={() => downloadCalendarEvent(calendarEvent)}>.icsで追加</button>
                  <a href={getGoogleCalendarUrl(calendarEvent)} target="_blank" rel="noreferrer">Googleカレンダー</a>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

type HousingPeriod = ReturnType<typeof getHousingCycle>;

function HousingCalendarActions({ housing }: { housing: HousingPeriod }) {
  const event: CalendarEvent = {
    fileName: `housing-${housing.phase}-${formatDateKey(housing.phaseStart)}`,
    title: `FF14 ハウジング：${housing.phaseLabel}`,
    description: `ハウジング土地抽選の${housing.phaseLabel}です。${housing.rangeLabel}`,
    start: housing.phaseStart,
    endExclusive: housing.nextPhaseDate,
  };
  return (
    <div className="export-event-buttons">
      <button className="calendar-add-button housing-add-button" type="button" onClick={() => downloadCalendarEvent(event)}>
        <Icon name="calendar" />.icsで追加
      </button>
      <a className="calendar-add-button google-calendar-button" href={getGoogleCalendarUrl(event)} target="_blank" rel="noreferrer">
        Googleカレンダーに追加<Icon name="external" />
      </a>
    </div>
  );
}

function HousingCalendarDialog({ housing, onClose }: { housing: HousingPeriod; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="housing-dialog" aria-labelledby="housing-dialog-title"
      onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="event-modal">
        <div className="event-modal-heading">
          <div>
            <p className="eyebrow">ハウジング抽選</p>
            <h2 id="housing-dialog-title">{housing.phaseLabel}をカレンダーに追加</h2>
          </div>
          <button type="button" className="event-modal-close" onClick={onClose} aria-label="閉じる">×</button>
        </div>
        <p className="housing-dates">
          <span>{formatJapaneseDate(housing.phaseStart)}</span> ～ <span>{formatJapaneseDate(housing.phaseEnd)}</span>
        </p>
        <p className="housing-hint">期間全体を終日予定として登録します（{housing.phaseLength}日間）。</p>
        <HousingCalendarActions housing={housing} />
        <p className="housing-hint">Googleカレンダーは開いた画面で「保存」を押してください。AppleカレンダーやOutlookには .ics を使えます。</p>
      </div>
    </dialog>
  );
}

function MonthCalendar({ today, now }: { today: CalendarDate; now: number | null }) {
  const [month, setMonth] = useState<CalendarDate>({ year: today.year, month: today.month, day: 1 });
  const [filter, setFilter] = useState<CalendarFilter>("all");
  const [selectedHousing, setSelectedHousing] = useState<HousingPeriod | null>(null);
  const [selectedOfficialEvents, setSelectedOfficialEvents] = useState<OfficialEvent[] | null>(null);
  const [mode, setMode] = useState<typeof WEEK_MODES[number][0]>("list");
  const [highlight, setHighlight] = useState<OfficialEvent | null>(null);
  const [narrow, setNarrow] = useState(false);
  const list = mode === "list" && filter === "all";
  const split = list && !narrow;
  const expandAll = mode === "full";
  useEffect(() => {
    const query = window.matchMedia("(max-width: 999px)");
    const change = () => setNarrow(query.matches);
    change();
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  const [hover, setHover] = useState<number | null>(null);
  const [pin, setPin] = useState<number | null>(null);
  const pending = useRef<number | undefined>(undefined);
  const last = useRef<number | null>(null);
  function leaveWeek() {
    window.clearTimeout(pending.current);
    last.current = null;
  }
  function clearWeek() {
    leaveWeek();
    setHover(null);
    setPin(null);
    setHighlight(null);
  }
  function enterWeek(index: number) {
    if ((list && narrow) || pin !== null || last.current === index || selectedOfficialEvents || selectedHousing) return;
    leaveWeek();
    last.current = index;
    pending.current = window.setTimeout(() => { setHighlight(null); setHover(index); }, WEEK_HOVER_MS);
  }
  useEffect(() => {
    clearWeek();
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[role="dialog"],dialog[open]')) clearWeek(); };
    window.addEventListener("keydown", escape);
    return () => { leaveWeek(); window.removeEventListener("keydown", escape); };
  }, [month, filter, mode, narrow]);
  useEffect(() => {
    setMonth({ year: today.year, month: today.month, day: 1 });
  }, [today.year, today.month]);
  const days = useMemo(() => getCalendarDays(month), [month]);
  const todayWeek = Math.floor(days.findIndex(d => isSameDate(d, today)) / 7);
  const selected = pin ?? hover;
  const active = selected !== null && selected < days.length / 7 ? selected : (split ? Math.max(0, todayWeek) : null);
  function toggleWeek(index: number) {
    leaveWeek();
    last.current = index;
    setHighlight(null);
    setHover(split ? index : null);
    setPin(pin === index ? null : index);
  }
  function agenda(index: number) {
    return <WeekAgenda key={formatDateKey(days[index * 7])} dates={days.slice(index * 7, index * 7 + 7)} today={today} split={split} pinned={pin === index}
      onToggle={() => toggleWeek(index)} onHighlight={setHighlight}
      onSelect={events => { leaveWeek(); setHighlight(null); setSelectedOfficialEvents(events); }} />;
  }
  const moveMonth = (amount: number) => {
    const next = new Date(Date.UTC(month.year, month.month - 1 + amount, 1));
    setMonth({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: 1 });
  };

  return (
    <section className="calendar-section" id="calendar">
      <UpcomingHighlights today={today} now={now} onSelect={setSelectedOfficialEvents} />
      <div className="calendar-toolbar">
        <h2 aria-live="polite">{getMonthTitle(month)}</h2>
        <div className="calendar-controls">
          <button type="button" className="month-button" onClick={() => moveMonth(-1)} aria-label="前の月"><Icon name="left" /></button>
          <button type="button" className="today-button" onClick={() => { clearWeek(); setMonth({ year: today.year, month: today.month, day: 1 }); }}>今日へ</button>
          <button type="button" className="month-button" onClick={() => moveMonth(1)} aria-label="次の月"><Icon name="right" /></button>
        </div>
        <div className="filter-row" role="group" aria-label="カレンダーの表示内容">
          {([["all", "すべて"], ["frontline", "フロントライン"], ["housing", "ハウジング"], ["official", "公式予定"]] as const).map(([value, label]) => (
            <button key={value} type="button" className={filter === value ? "active" : ""} onClick={() => setFilter(value)} aria-pressed={filter === value}>{label}</button>
          ))}
        </div>
      </div>

      <div className="week-options">
        <div className="modes" role="group" aria-label="公式予定の表示方法">
          {WEEK_MODES.map(([id, text]) => (
            <button key={id} type="button" aria-pressed={mode === id && filter === "all"}
              onClick={() => { setFilter("all"); setMode(id); clearWeek(); }}>{text}</button>
          ))}
        </div>
        {filter === "all" && !expandAll && <div className="week-hint">
          {split ? <>
            <span className="hint-mouse">週にマウスを置くと右の一覧が切り替わります。予定にマウスを置くと開催日が分かります。</span>
            <span className="hint-touch">「公式予定」をタップして右の一覧を切り替え</span>
          </> : list ? "各週の「公式予定」を押すと一覧が開きます。" : <>
            <span className="hint-mouse">週にマウスを置くと予定が開き、「公式予定」を押すと固定できます。</span>
            <span className="hint-touch">「公式予定」をタップして開閉</span>
          </>}
        </div>}
      </div>
      <div className={split ? "split-view" : list ? "stack-view" : ""}>
        <div className="calendar-shell" onPointerLeave={() => {leaveWeek(); if (!split) setHover(null);}}>
          <div className="weekday-row">{WEEKDAYS.map((day, index) => <div key={day} className={index === 0 ? "sunday" : index === 6 ? "saturday" : ""}>{day}</div>)}</div>
          <div className="calendar-grid">
            {Array.from({ length: days.length / 7 }, (_, index) => (
              <Fragment key={formatDateKey(days[index * 7])}>
                <CalendarWeek dates={days.slice(index * 7, index * 7 + 7)}
                  month={month.month} filter={filter} today={today} now={now} highlight={highlight}
                  weekControl={filter !== "all" || expandAll ? undefined : {
                    list, split, open: active === index, pinned: pin === index,
                    enter: () => enterWeek(index), leave: leaveWeek, toggle: () => toggleWeek(index),
                  }}
                  onSelect={events => {leaveWeek(); setSelectedOfficialEvents(events);}}
                  onSelectHousing={housing => {leaveWeek(); setSelectedHousing(housing);}} />
                {list && narrow && active === index && agenda(index)}
              </Fragment>
            ))}
          </div>
        </div>
        {split && agenda(active ?? 0)}
      </div>
      <p className="calendar-note">日付でその日の公式予定を確認できます。ハウジングの帯から応募・結果発表の期間をカレンダーに追加できます。</p>
      {selectedHousing && <HousingCalendarDialog housing={selectedHousing} onClose={() => setSelectedHousing(null)} />}
      {selectedOfficialEvents && <OfficialEventModal events={selectedOfficialEvents} now={now} onClose={() => setSelectedOfficialEvents(null)} />}
    </section>
  );
}

function Sources() {
  const sources = [
    ["フロントライン周期", "https://jp.finalfantasyxiv.com/lodestone/topics/detail/072b03a01b057707a9b9b6476c898c9ed3c7c4a4"],
    ["ハウジング抽選", "https://jp.finalfantasyxiv.com/lodestone/topics/detail/ffe05674f919dad5f4f13d443f2fd7067a3dc2b0"],
    ["クリコンマップ周期", "https://jp.finalfantasyxiv.com/lodestone/topics/detail/072b03a01b057707a9b9b6476c898c9ed3c7c4a4"],
    [`クリコンSeason ${CC_SEASON.number}`, CC_SEASON.officialUrl],
  ];
  return (
    <section className="sources-section" id="sources">
      <div><p className="eyebrow">公式情報</p><h2>正確な予定はゲーム内・公式情報もご確認ください</h2><p>メンテナンスやパッチにより、通常の周期が変更される場合があります。</p></div>
      <div className="source-links">{sources.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noreferrer">{label}<Icon name="external" /></a>)}</div>
    </section>
  );
}

function ScheduleGuides({ today }: { today: CalendarDate }) {
  const housing = getHousingCycle(today);
  const upcomingFrontlines = [1, 2, 3].map((daysLater) => {
    const date = addDays(today, daysLater);
    return { date, schedule: getFrontlineForDate(date) };
  });
  const firstHousingStart = housing.nextPhaseDate;
  const firstHousing = getHousingCycle(firstHousingStart);
  const secondHousingStart = addDays(firstHousingStart, firstHousing.phaseLength);
  const upcomingHousing = [
    { date: firstHousingStart, schedule: firstHousing },
    { date: secondHousingStart, schedule: getHousingCycle(secondHousingStart) },
  ];

  return (
    <section className="details-grid" aria-label="スケジュールガイド">
      <article className="detail-card">
        <div>
          <p className="eyebrow">フロントライン</p>
          <h3>フロントラインについて</h3>
          <p className="detail-description">大規模PvP「フロントライン」の本日のルールです。対象コンテンツは日本時間の毎日0:00に切り替わります。</p>
        </div>
        <div className="next-schedule">
          <strong>次回予定</strong>
          <ul>{upcomingFrontlines.map(({ date, schedule }) => <li key={formatDateKey(date)} data-frontline={schedule.id}><span>{date.month}/{date.day}</span>{schedule.name}（{schedule.subtitle}）</li>)}</ul>
        </div>
      </article>

      <article className="detail-card housing-detail">
        <div>
          <p className="eyebrow">ハウジング抽選</p>
          <h3>ハウジング抽選について</h3>
          <p className="detail-description">土地抽選は「応募5日間」と「結果発表4日間」の周期です。応募後は結果発表期間中に土地のサインボードで結果を確認します。</p>
        </div>
        <div className="next-schedule">
          <strong>次回予定</strong>
          <ul>{upcomingHousing.map(({ date, schedule }) => <li key={formatDateKey(date)}><span>{date.month}/{date.day}</span>{schedule.phaseLabel} 開始</li>)}</ul>
        </div>
      </article>
    </section>
  );
}

function CalendarExport({ today }: { today: CalendarDate }) {
  const frontline = getFrontlineForDate(today);
  const housing = getHousingCycle(today);
  const frontlineEvent: CalendarEvent = {
    fileName: `frontline-${formatDateKey(today)}`,
    title: `FF14 フロントライン：${frontline.name}`,
    description: `${frontline.name}（${frontline.subtitle}）。日本時間0:00に切り替わります。`,
    start: today,
    endExclusive: addDays(today, 1),
  };
  const officialEvents = getUpcomingOfficialEvents(today);

  return (
    <section className="calendar-export-section" id="calendar-export">
      <div>
        <p className="eyebrow">カレンダーへの登録</p>
        <h2>予定をカレンダーに追加</h2>
        <p>今日のフロントライン、または現在のハウジング抽選期間を登録できます。</p>
      </div>
      <div className="export-actions">
        <div className="export-event-group">
          <strong>本日のフロントライン</strong>
          <span data-frontline={frontline.id}>{frontline.name}（{frontline.subtitle}）</span>
          <div className="export-event-buttons">
            <button className="calendar-add-button" type="button" onClick={() => downloadCalendarEvent(frontlineEvent)}><Icon name="calendar" />.icsで追加</button>
            <a className="calendar-add-button google-calendar-button" href={getGoogleCalendarUrl(frontlineEvent)} target="_blank" rel="noreferrer">Googleカレンダーに追加<Icon name="external" /></a>
          </div>
        </div>
        <div className="export-event-group housing-export-group">
          <strong>現在のハウジング期間</strong>
          <span>{housing.phaseLabel}・{housing.rangeLabel}</span>
          <HousingCalendarActions housing={housing} />
        </div>
      </div>
      <div className="official-schedule-list">
        <div className="official-schedule-heading">
          <div><p className="eyebrow">公式予定</p><h3>開催中・今後の公式予定</h3></div>
          <small>最終確認：{formatUpdatedAt(OFFICIAL_EVENTS_UPDATED_AT)} JST</small>
        </div>
        {officialEvents.length > 0 ? officialEvents.map((event) => {
          const calendarEvent = officialEventToCalendarEvent(event);
          return (
            <article className={`official-schedule-item ${event.type}`} key={event.id}>
              <span className="official-type">{getOfficialEventTypeLabel(event.type)}</span>
              <div className="official-event-copy">
                <strong>{event.title}</strong><span>{formatOfficialEventDate(event)}</span>
              </div>
              <a className="official-source-button" href={event.url} target="_blank" rel="noreferrer" aria-label={`${event.title}の公式情報`}>公式<Icon name="external" /></a>
              <button className="compact-calendar-button" type="button" onClick={() => downloadCalendarEvent(calendarEvent)}>.ics</button>
              <a className="compact-calendar-button google" href={getGoogleCalendarUrl(calendarEvent)} target="_blank" rel="noreferrer">Google</a>
            </article>
          );
        }) : <p className="no-official-events">現在、今後のゲーム関連公式予定は取得されていません。</p>}
      </div>
      <p className="ics-note">※ Googleカレンダーは予定入力画面が開きます。内容を確認して「保存」を押してください。.icsはOutlookやAppleカレンダーでも利用できます。</p>
    </section>
  );
}

export default function Home() {
  const [today, setToday] = useState<CalendarDate>({ year: 2026, month: 8, day: 14 });
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let timer: number;
    const updateToday = () => {
      window.clearTimeout(timer);
      const current = new Date();
      setToday(getJstToday(current));
      setNow(current.getTime());
      timer = window.setTimeout(updateToday, 60_000 - current.getTime() % 60_000);
    };
    updateToday();
    window.addEventListener("pageshow", updateToday);
    document.addEventListener("visibilitychange", updateToday);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", updateToday);
      document.removeEventListener("visibilitychange", updateToday);
    };
  }, []);

  return (
    <main id="top">
      <div className="page-shell">
        <Header /><TodayPanel today={today} now={now} /><MonthCalendar today={today} now={now} /><CalendarExport today={today} /><Sources /><ScheduleGuides today={today} />
        <footer><span>エオルゼア予定表</span><p>FINAL FANTASY XIV 非公式ファンサイト</p><small>© SQUARE ENIX / 記載されている会社名・製品名は各社の商標または登録商標です。</small></footer>
      </div>
    </main>
  );
}
