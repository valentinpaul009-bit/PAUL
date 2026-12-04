import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { addDaysIso, getLocalTodayDate } from '../utils/format.ts';

interface CalendarPickerProps {
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  openDays: number[];
  daysAhead: number;
}

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function CalendarPicker({
  selectedDate,
  onSelectDate,
  openDays,
  daysAhead,
}: CalendarPickerProps) {
  const today = useMemo(() => getLocalTodayDate(), []);
  const maxDate = useMemo(() => addDaysIso(today, daysAhead), [today, daysAhead]);

  const initialYearMonth = useMemo(() => {
    const base = selectedDate || today;
    const [y, m] = base.split('-').map(Number);
    return { year: y, month: m - 1 };
  }, [selectedDate, today]);

  const [viewYear, setViewYear] = useState(initialYearMonth.year);
  const [viewMonth, setViewMonth] = useState(initialYearMonth.month);

  // Quick upcoming open days strip for rapid mobile thumb selection
  const quickDates = useMemo(() => {
    const items: Array<{ iso: string; weekday: string; dayNum: string; isToday: boolean }> = [];
    for (let i = 0; i <= Math.min(daysAhead, 14); i += 1) {
      const iso = addDaysIso(today, i);
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
      const wd = dt.getUTCDay();
      if (!openDays.includes(wd)) continue;
      items.push({
        iso,
        weekday: i === 0 ? 'Hoje' : WEEKDAYS_PT[wd],
        dayNum: String(d).padStart(2, '0'),
        isToday: i === 0,
      });
      if (items.length >= 7) break;
    }
    return items;
  }, [today, daysAhead, openDays]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1, 12, 0, 0));
    const startOffset = firstOfMonth.getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0, 12, 0, 0)).getUTCDate();

    const cells: Array<{
      iso: string | null;
      day: number | null;
      enabled: boolean;
      isToday: boolean;
    }> = [];

    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ iso: null, day: null, enabled: false, isToday: false });
    }

    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const wd = new Date(Date.UTC(viewYear, viewMonth, d, 12, 0, 0)).getUTCDay();
      const inRange = iso >= today && iso <= maxDate;
      const isOpenDay = openDays.includes(wd);
      cells.push({
        iso,
        day: d,
        enabled: inRange && isOpenDay,
        isToday: iso === today,
      });
    }

    return cells;
  }, [viewYear, viewMonth, today, maxDate, openDays]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-4">
      {/* Quick Thumb Strip */}
      {quickDates.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {quickDates.map((item) => {
            const active = selectedDate === item.iso;
            return (
              <button
                key={item.iso}
                type="button"
                onClick={() => onSelectDate(item.iso)}
                className={`min-h-[56px] min-w-[64px] shrink-0 rounded-xl px-3 py-2 flex flex-col items-center justify-center border transition-all duration-150 ${
                  active
                    ? 'bg-[var(--brand-accent)] text-[#0A0A0C] border-[var(--brand-accent)] font-semibold'
                    : 'bg-[var(--brand-surface)] text-[var(--brand-text)] border-white/10 hover:border-[var(--brand-accent)]/50'
                }`}
              >
                <span
                  className={`text-[11px] leading-tight ${
                    active ? 'text-[#0A0A0C]/80' : 'text-[var(--brand-muted)]'
                  }`}
                >
                  {item.weekday}
                </span>
                <span className="text-base font-semibold tabular-nums mt-0.5">{item.dayNum}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Full Monthly Calendar */}
      <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold tracking-wide text-[var(--brand-text)]">
            {MONTHS_PT[viewMonth]} {viewYear}
          </h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Mês anterior"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/10 text-[var(--brand-muted)] hover:text-[var(--brand-text)] hover:border-white/25 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Próximo mês"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/10 text-[var(--brand-muted)] hover:text-[var(--brand-text)] hover:border-white/25 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {WEEKDAYS_PT.map((wd) => (
            <div key={wd} className="text-[11px] font-medium text-[var(--brand-muted)] py-1">
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {calendarCells.map((cell, idx) => {
            if (!cell.iso || cell.day === null) {
              return <div key={`empty-${idx}`} className="min-h-[44px]" />;
            }

            const isSelected = selectedDate === cell.iso;

            return (
              <button
                key={cell.iso}
                type="button"
                disabled={!cell.enabled}
                onClick={() => cell.iso && onSelectDate(cell.iso)}
                className={`min-h-[44px] rounded-xl text-sm tabular-nums font-medium flex flex-col items-center justify-center transition-all duration-150 ${
                  isSelected
                    ? 'bg-[var(--brand-accent)] text-[#0A0A0C] font-semibold shadow-sm'
                    : cell.enabled
                      ? 'text-[var(--brand-text)] hover:bg-white/10'
                      : 'text-[var(--brand-muted)]/30 cursor-not-allowed'
                }`}
              >
                <span>{cell.day}</span>
                {cell.isToday && !isSelected && (
                  <span className="w-1 h-1 rounded-full bg-[var(--brand-accent)] mt-0.5" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
