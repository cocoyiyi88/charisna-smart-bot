const day=86400000;
const offset=7*3600000;

export function calendarRange(date:string,period:'day'|'week'|'month') {
  const selected=Date.parse(date+'T00:00:00+07:00');
  if (!Number.isFinite(selected)) return {start:NaN,end:NaN};
  const local=new Date(selected+offset);
  if (period==='month') {
    const year=local.getUTCFullYear();
    const month=local.getUTCMonth();
    return {start:Date.UTC(year,month,1)-offset,end:Date.UTC(year,month+1,1)-offset};
  }
  if (period==='week') {
    const start=selected-((local.getUTCDay()+6)%7)*day;
    return {start,end:start+7*day};
  }
  return {start:selected,end:selected+day};
}
