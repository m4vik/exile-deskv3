export function craftTimestamp(step: string) {
 const match = step.trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):([0-5]\d)(?=\s|$)/);
 return match ? Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

export function youtubeVideoId(source: string) {
 try {
  const url = new URL(source.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const path = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (url.hostname === 'youtu.be' && path.length === 1) id = path[0];
  if (['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)) {
   if (url.pathname === '/watch') id = url.searchParams.get('v');
   else if (path.length === 2 && ['live','shorts','embed'].includes(path[0])) id = path[1];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
 } catch { return null; }
}

export function importedStep(text:string, time:unknown) {
 if (time === undefined || time === null || time === '') return text;
 if (typeof time === 'string' && craftTimestamp(time) !== null && /^(?:\d{1,3}:)?\d{1,2}:[0-5]\d$/.test(time.trim())) return time.trim() + '　' + text;
 if (typeof time !== 'number' || !Number.isSafeInteger(time) || time < 0 || time >= 3600000) throw Error('Таймкод шага должен быть в секундах или формате ММ:СС / ЧЧ:ММ:СС');
 const parts = [Math.floor(time/3600), Math.floor(time/60)%60, time%60];
 return parts.slice(parts[0] === 0 ? 1 : 0).map(n=>String(n).padStart(2,'0')).join(':') + '　' + text;
}
