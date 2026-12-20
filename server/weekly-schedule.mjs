const minute = 60_000;
const day = 1_440 * minute;
const week = 7 * day;
const wibOffset = 420 * minute;
export const weeklyHomestayTag = 'homestay-weekly';
export const archivedWeeklyHomestayTag = 'homestay-weekly-archived';
export const weekdayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function weeklySlot(epoch) {
  const local = new Date(epoch + wibOffset);
  return { day: local.getUTCDay(), time: local.toISOString().slice(11, 16) };
}

export function advanceWeeklyOccurrence(epoch, now) {
  return epoch > now ? epoch : epoch + (Math.floor((now - epoch) / week) + 1) * week;
}

export function nextWeeklyOccurrence(weekday, time, now) {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 || typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hour, minutes] = time.split(':').map(Number);
  const localMidnight = Math.floor((now + wibOffset) / day) * day;
  const distance = (weekday - weeklySlot(now).day + 7) % 7;
  const candidate = localMidnight - wibOffset + distance * day + (hour * 60 + minutes) * minute;
  return advanceWeeklyOccurrence(candidate, now);
}
