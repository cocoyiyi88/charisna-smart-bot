export const weeklyHomestayTag: string;
export const weekdayNames: readonly string[];
export function weeklySlot(epoch: number): { day: number; time: string };
export function advanceWeeklyOccurrence(epoch: number, now: number): number;
export function nextWeeklyOccurrence(weekday: number, time: string, now: number): number | null;
