'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'Asia/Singapore'];

export interface AvailabilityRecord {
  id?: string;
  dayOfWeek: number;
  specificDate?: string | null;
  startTime: string;
  endTime: string;
  timezone: string;
  isActive: boolean;
  isBlocked?: boolean;
  label?: string | null;
}

interface Props {
  initialAvailability: AvailabilityRecord[];
  onSaved: () => void;
  toast: (t: { title: string; message?: string; variant?: 'default' | 'success' | 'error' | 'warning' }) => void;
}

function toIsoDate(year: number, monthIndex: number, day: number) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function AvailabilityManager({ initialAvailability, onSaved, toast }: Props) {
  const [mode, setMode] = useState<'week' | 'date' | 'month'>('week');
  const [timezone, setTimezone] = useState(initialAvailability[0]?.timezone || 'Asia/Kolkata');
  const [saving, setSaving] = useState(false);

  // Recurring weekly slots (specificDate == null)
  const [weeklySlots, setWeeklySlots] = useState<AvailabilityRecord[]>(() =>
    initialAvailability
      .filter((a) => !a.specificDate)
      .map((a) => ({
        dayOfWeek: a.dayOfWeek,
        startTime: a.startTime,
        endTime: a.endTime,
        timezone: a.timezone || 'Asia/Kolkata',
        isActive: a.isActive ?? true,
        isBlocked: false,
      })),
  );

  // Custom date overrides (specificDate != null)
  const [customDates, setCustomDates] = useState<AvailabilityRecord[]>(() =>
    initialAvailability
      .filter((a) => !!a.specificDate)
      .map((a) => ({
        dayOfWeek: a.dayOfWeek,
        specificDate: a.specificDate!,
        startTime: a.startTime,
        endTime: a.endTime,
        timezone: a.timezone || 'Asia/Kolkata',
        isActive: a.isActive ?? true,
        isBlocked: a.isBlocked ?? false,
        label: a.label || '',
      })),
  );

  // New custom date form
  const todayStr = new Date().toISOString().slice(0, 10);
  const [newDate, setNewDate] = useState(todayStr);
  const [newStart, setNewStart] = useState('10:00');
  const [newEnd, setNewEnd] = useState('18:00');
  const [newBlocked, setNewBlocked] = useState(false);
  const [newLabel, setNewLabel] = useState('');

  // Month calendar cursor
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayStr);

  // Weekly helpers
  const toggleDay = (day: number) => {
    const exists = weeklySlots.some((s) => s.dayOfWeek === day);
    if (exists) {
      setWeeklySlots((prev) => prev.filter((s) => s.dayOfWeek !== day));
    } else {
      setWeeklySlots((prev) => [
        ...prev,
        { dayOfWeek: day, startTime: '10:00', endTime: '22:00', timezone, isActive: true, isBlocked: false },
      ]);
    }
  };

  const addSlotForDay = (day: number) => {
    setWeeklySlots((prev) => [
      ...prev,
      { dayOfWeek: day, startTime: '18:00', endTime: '22:00', timezone, isActive: true, isBlocked: false },
    ]);
  };

  const updateSlot = (idx: number, field: 'startTime' | 'endTime', value: string) => {
    setWeeklySlots((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s)));
  };

  const removeSlot = (idx: number) => {
    setWeeklySlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyPreset = (days: number[], startTime: string, endTime: string) => {
    setWeeklySlots(
      days.map((dayOfWeek) => ({
        dayOfWeek,
        startTime,
        endTime,
        timezone,
        isActive: true,
        isBlocked: false,
      })),
    );
  };

  const persist = async (nextWeekly: AvailabilityRecord[], nextCustom: AvailabilityRecord[], successMsg: string) => {
    setSaving(true);
    try {
      await apiFetch('/influencers/availability', {
        method: 'PUT',
        body: JSON.stringify({
          slots: nextWeekly.map((s) => ({
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            timezone,
            isActive: true,
          })),
          customDates: nextCustom.map((d) => ({
            dayOfWeek: d.dayOfWeek,
            specificDate: d.specificDate,
            startTime: d.isBlocked ? '00:00' : d.startTime,
            endTime: d.isBlocked ? '23:59' : d.endTime,
            timezone,
            isActive: true,
            isBlocked: !!d.isBlocked,
            label: d.label || null,
          })),
        }),
      });
      toast({ title: successMsg, variant: 'success' });
      onSaved();
    } catch (e: any) {
      toast({ title: 'Could not save availability', message: e.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const addCustomDateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDate) return;
    if (!newBlocked && newStart >= newEnd) {
      toast({ title: 'End time must be after start time', variant: 'error' });
      return;
    }
    const dayOfWeek = new Date(`${newDate}T12:00:00`).getDay();
    const filtered = customDates.filter((d) => d.specificDate !== newDate);
    const updated = [
      ...filtered,
      {
        dayOfWeek,
        specificDate: newDate,
        startTime: newBlocked ? '00:00' : newStart,
        endTime: newBlocked ? '23:59' : newEnd,
        timezone,
        isActive: true,
        isBlocked: newBlocked,
        label: newLabel.trim(),
      },
    ].sort((a, b) => (a.specificDate || '').localeCompare(b.specificDate || ''));

    setCustomDates(updated);
    setNewLabel('');
    await persist(weeklySlots, updated, `Saved schedule for ${newDate}`);
  };

  const deleteCustomDate = async (dateStr: string) => {
    const updated = customDates.filter((d) => d.specificDate !== dateStr);
    setCustomDates(updated);
    await persist(weeklySlots, updated, `Removed override for ${dateStr}`);
  };

  // Calendar grid generation
  const calDays = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startPad = first.getDay();
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ dateStr: string; day: number; dayOfWeek: number } | null> = [];
    for (let i = 0; i < startPad; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      cells.push({
        dateStr: toIsoDate(calYear, calMonth, d),
        day: d,
        dayOfWeek: new Date(calYear, calMonth, d).getDay(),
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const monthLabel = new Date(calYear, calMonth, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const prevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else setCalMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else setCalMonth((m) => m + 1);
  };

  const selectCalDate = (dateStr: string) => {
    setSelectedCalDate(dateStr);
    setNewDate(dateStr);
    const existing = customDates.find((d) => d.specificDate === dateStr);
    if (existing) {
      setNewStart(existing.startTime);
      setNewEnd(existing.endTime);
      setNewBlocked(!!existing.isBlocked);
      setNewLabel(existing.label || '');
    } else {
      setNewStart('10:00');
      setNewEnd('18:00');
      setNewBlocked(false);
      setNewLabel('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + View Mode Switcher */}
      <div className="card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-lg flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-indigo-500" /> Custom Availability Schedule
          </h2>
          <p className="text-xs text-[rgb(var(--fg-muted))] mt-0.5">
            Set your recurring weekly hours, override specific dates & times, or manage your full month calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="input-field !w-auto !py-1.5 text-xs"
            aria-label="Timezone"
          >
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
          <div className="inline-flex rounded-xl bg-[rgb(var(--surface-muted))] p-1 border border-[rgb(var(--border))]">
            {[
              { id: 'week', label: 'Week' },
              { id: 'date', label: 'Custom Date' },
              { id: 'month', label: 'Month' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id as any)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  mode === m.id ? 'bg-[rgb(var(--surface))] shadow text-indigo-500' : 'text-[rgb(var(--fg-muted))]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* MODE 1: WEEKLY SCHEDULE */}
      {mode === 'week' && (
        <div className="card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyPreset([1, 2, 3, 4, 5], '10:00', '19:00')}
                className="btn-secondary !py-1.5 !px-3 text-xs"
              >
                Mon–Fri (10–19)
              </button>
              <button
                type="button"
                onClick={() => applyPreset([0, 1, 2, 3, 4, 5, 6], '10:00', '22:00')}
                className="btn-secondary !py-1.5 !px-3 text-xs"
              >
                Every Day (10–22)
              </button>
              <button
                type="button"
                onClick={() => applyPreset([0, 1, 2, 3, 4, 5, 6], '18:00', '23:00')}
                className="btn-secondary !py-1.5 !px-3 text-xs"
              >
                Evenings (18–23)
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => persist(weeklySlots, customDates, 'Weekly schedule saved!')}
              className="btn-primary !py-2 text-xs"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Weekly Schedule'}
            </button>
          </div>

          <div className="divide-y divide-[rgb(var(--border))]">
            {DAYS.map((dayName, dayIdx) => {
              const daySlots = weeklySlots
                .map((s, idx) => ({ ...s, idx }))
                .filter((s) => s.dayOfWeek === dayIdx);
              const enabled = daySlots.length > 0;

              return (
                <div key={dayName} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-center gap-3 w-44 shrink-0 pt-1">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => toggleDay(dayIdx)}
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                        enabled ? 'bg-emerald-500' : 'bg-slate-400/50 dark:bg-slate-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform ${
                          enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <span className={`text-sm font-semibold ${enabled ? '' : 'text-[rgb(var(--fg-muted))]'}`}>
                      {dayName}
                    </span>
                  </div>

                  {!enabled ? (
                    <p className="text-xs text-[rgb(var(--fg-muted))] pt-1.5 flex-1">Unavailable</p>
                  ) : (
                    <div className="flex-1 space-y-2">
                      {daySlots.map((slot) => (
                        <div key={slot.idx} className="flex flex-wrap items-center gap-2">
                          <Clock className="h-3.5 w-3.5 text-[rgb(var(--fg-muted))]" />
                          <input
                            type="time"
                            value={slot.startTime}
                            onChange={(e) => updateSlot(slot.idx, 'startTime', e.target.value)}
                            className="input-field !w-auto !py-1.5 text-xs"
                          />
                          <span className="text-xs text-[rgb(var(--fg-muted))]">to</span>
                          <input
                            type="time"
                            value={slot.endTime}
                            onChange={(e) => updateSlot(slot.idx, 'endTime', e.target.value)}
                            className="input-field !w-auto !py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => removeSlot(slot.idx)}
                            className="btn-ghost !p-1.5 text-rose-500"
                            title="Remove slot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addSlotForDay(dayIdx)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-500 hover:underline"
                      >
                        <Plus className="h-3 w-3" /> Add another time slot
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODE 2: CUSTOM DATE & TIME */}
      {mode === 'date' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={addCustomDateRule} className="card p-6 space-y-4">
            <h3 className="font-bold text-base flex items-center gap-2">
              <Calendar className="h-4 w-4 text-indigo-500" /> Add / Edit Specific Date
            </h3>
            <div>
              <label className="text-xs font-semibold block mb-1">Select Date</label>
              <input
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[rgb(var(--surface-muted))]">
              <button
                type="button"
                onClick={() => setNewBlocked(false)}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  !newBlocked ? 'bg-[rgb(var(--surface))] shadow text-emerald-500' : 'text-[rgb(var(--fg-muted))]'
                }`}
              >
                Custom Hours
              </button>
              <button
                type="button"
                onClick={() => setNewBlocked(true)}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  newBlocked ? 'bg-[rgb(var(--surface))] shadow text-rose-500' : 'text-[rgb(var(--fg-muted))]'
                }`}
              >
                Mark Day Off
              </button>
            </div>

            {!newBlocked && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold block mb-1">Start Time</label>
                  <input type="time" required value={newStart} onChange={(e) => setNewStart(e.target.value)} className="input-field" />
                </div>
                <div>
                  <label className="text-xs font-semibold block mb-1">End Time</label>
                  <input type="time" required value={newEnd} onChange={(e) => setNewEnd(e.target.value)} className="input-field" />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold block mb-1">Note / Label (optional)</label>
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Live AMA session, Travelling"
                className="input-field"
              />
            </div>

            <button type="submit" disabled={saving} className="btn-primary w-full">
              <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Date Override'}
            </button>
          </form>

          <div className="card p-6">
            <h3 className="font-bold text-base mb-4">Your Custom Date Overrides ({customDates.length})</h3>
            {customDates.length === 0 ? (
              <p className="text-xs text-[rgb(var(--fg-muted))]">
                No specific date overrides yet. Pick a date on the left to add special hours or block a day off.
              </p>
            ) : (
              <div className="divide-y divide-[rgb(var(--border))] text-xs">
                {customDates.map((d) => (
                  <div key={d.specificDate} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-sm">
                        {d.specificDate}
                        <span
                          className={`ml-2 badge text-[10px] ${
                            d.isBlocked ? 'bg-rose-500/15 text-rose-500' : 'bg-indigo-500/15 text-indigo-500'
                          }`}
                        >
                          {d.isBlocked ? 'Day Off' : `${d.startTime} – ${d.endTime}`}
                        </span>
                      </p>
                      {d.label && <p className="text-[rgb(var(--fg-muted))] mt-0.5">{d.label}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteCustomDate(d.specificDate!)}
                      className="btn-ghost !p-1.5 text-rose-500"
                      title="Delete override"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: MONTH CALENDAR */}
      {mode === 'month' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card p-6">
            <div className="flex items-center justify-between mb-4">
              <button type="button" onClick={prevMonth} className="btn-secondary !p-2">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h3 className="font-bold text-lg">{monthLabel}</h3>
              <button type="button" onClick={nextMonth} className="btn-secondary !p-2">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[rgb(var(--fg-muted))] mb-2">
              {SHORT_DAYS.map((d) => <div key={d}>{d}</div>)}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calDays.map((cell, i) => {
                if (!cell) return <div key={`pad-${i}`} className="h-16" />;
                const override = customDates.find((d) => d.specificDate === cell.dateStr);
                const hasWeekly = weeklySlots.some((s) => s.dayOfWeek === cell.dayOfWeek);
                const isSelected = selectedCalDate === cell.dateStr;
                const isToday = cell.dateStr === todayStr;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => selectCalDate(cell.dateStr)}
                    className={`h-16 rounded-xl border p-1.5 text-left flex flex-col justify-between transition ${
                      isSelected
                        ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-500/10'
                        : override?.isBlocked
                        ? 'border-rose-500/40 bg-rose-500/10'
                        : override
                        ? 'border-indigo-500/40 bg-indigo-500/5'
                        : 'border-[rgb(var(--border))] hover:bg-[rgb(var(--surface-muted))]'
                    }`}
                  >
                    <span className={`text-xs font-bold ${isToday ? 'text-indigo-500' : ''}`}>{cell.day}</span>
                    {override?.isBlocked ? (
                      <span className="text-[9px] font-bold text-rose-500 truncate">Off</span>
                    ) : override ? (
                      <span className="text-[9px] font-bold text-indigo-500 truncate">{override.startTime}</span>
                    ) : hasWeekly ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    ) : (
                      <span className="text-[9px] text-[rgb(var(--fg-muted))]">—</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-[rgb(var(--fg-muted))]">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Weekly schedule</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" /> Custom hours</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" /> Day off</span>
            </div>
          </div>

          {/* Side editor for clicked date */}
          <form onSubmit={addCustomDateRule} className="card p-5 space-y-4 h-fit">
            <div>
              <p className="text-[11px] font-semibold uppercase text-indigo-500">Selected Date</p>
              <h4 className="text-lg font-extrabold">{selectedCalDate}</h4>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[rgb(var(--surface-muted))]">
              <button
                type="button"
                onClick={() => setNewBlocked(false)}
                className={`rounded-lg py-1.5 text-xs font-bold ${!newBlocked ? 'bg-[rgb(var(--surface))] shadow text-emerald-500' : 'text-[rgb(var(--fg-muted))]'}`}
              >
                Available
              </button>
              <button
                type="button"
                onClick={() => setNewBlocked(true)}
                className={`rounded-lg py-1.5 text-xs font-bold ${newBlocked ? 'bg-[rgb(var(--surface))] shadow text-rose-500' : 'text-[rgb(var(--fg-muted))]'}`}
              >
                Day Off
              </button>
            </div>

            {!newBlocked && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold block mb-1">From</label>
                  <input type="time" value={newStart} onChange={(e) => setNewStart(e.target.value)} className="input-field !py-1.5 text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold block mb-1">To</label>
                  <input type="time" value={newEnd} onChange={(e) => setNewEnd(e.target.value)} className="input-field !py-1.5 text-xs" />
                </div>
              </div>
            )}

            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Note (optional)"
              className="input-field !py-2 text-xs"
            />

            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="btn-primary flex-1 !py-2 text-xs">
                Save Date
              </button>
              {customDates.some((d) => d.specificDate === selectedCalDate) && (
                <button
                  type="button"
                  onClick={() => deleteCustomDate(selectedCalDate)}
                  className="btn-secondary !py-2 !px-3 text-xs text-rose-500"
                >
                  Clear
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
