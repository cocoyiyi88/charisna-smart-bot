export const homestayWeekdays = [1, 2, 3, 4, 5, 6, 0];
export const homestayTaskLimit = 20;
export const homestayTaskLength = 160;
export const homestayTitleLength = 80;
export const noHomestayTasks = 'Tidak ada pekerjaan kebersihan hari ini.';

export function formatHomestayChecklist({ title, items }, opening = '') {
  if (!items.length) return noHomestayTasks;
  const heading = opening ? opening + ' ' + title : title;
  return [heading, ...items.map((item, index) => (index + 1) + '. ' + item)].join('\n');
}
