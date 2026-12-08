const zone={timeZone:'Asia/Jakarta'};
const formats={
  hari:new Intl.DateTimeFormat('id-ID',{...zone,weekday:'long'}),
  tanggal:new Intl.DateTimeFormat('id-ID',{...zone,dateStyle:'long'}),
  jam:new Intl.DateTimeFormat('id-ID',{...zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
};
const tokens=/{{\s*([\w]+)\s*}}/g;
export function invalidTokens(value) {
  return [...new Set([...value.matchAll(tokens)].map(match=>match[1]))]
    .filter(key=>key!=='nama_grup' && !Object.hasOwn(formats,key));
}
export function renderReminder(message,{name,time}) {
  return message.replace(tokens,(original,key)=>key==='nama_grup' ? name :
    Object.hasOwn(formats,key)?formats[key].format(time):original);
}
