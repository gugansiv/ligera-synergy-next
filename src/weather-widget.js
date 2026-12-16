// Shared player and designer weather presentation; no external HTML or image requests.
export function weatherIcon(code,day=true){
  if(code===1000)return day?'☀️':'🌙';
  if(code===1003)return '⛅';
  if([1006,1009].includes(code))return '☁️';
  if([1030,1135,1147].includes(code))return '🌫️';
  if([1087,1273,1276,1279,1282].includes(code))return '⛈️';
  if([1066,1114,1117,1204,1207,1210,1213,1216,1219,1222,1225,1237,1249,1252,1255,1258,1261,1264].includes(code))return '🌨️';
  return code?'🌧️':'🌡️';
}
export function renderWeather(host,config,result,now=Date.now(),preview=false){
  if(!host)return;
  host.replaceChildren();host.hidden=true;
  if(!config)return;
  host.dataset.position=config.position;
  const data=result?.data;
  const age=now-(data?.fetchedAt||0);
  if(!data||age>3600000||age< -300000){
    if(preview){host.hidden=false;host.textContent=result?.status==='not-configured'?'Weather service not configured':result?.status==='unavailable'?'Weather unavailable':'Weather preview · '+config.location;}
    return;
  }
  const el=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;};
  const temp=n=>Math.round(n)+'°'+config.units.toUpperCase();
  const f=config.units==='f';
  const row=document.createElement('div');row.className='weather-current';
  row.append(el('span','weather-icon',weatherIcon(data.code,data.day)));
  const details=document.createElement('div');
  details.append(el('strong','weather-temperature',temp(f?data.tempF:data.tempC)),el('span','weather-place',data.location),el('span','weather-condition',data.condition));
  row.append(details);host.append(row);
  if(config.mode==='forecast'&&data.forecast?.length){
    const days=document.createElement('div');days.className='weather-days';
    for(const d of data.forecast){
      const item=document.createElement('div');
      const date=new Date(d.date+'T12:00:00Z');
      item.append(el('span','weather-day',Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(date):''),el('span','weather-icon',weatherIcon(d.code)),el('span','weather-range',temp(f?d.highF:d.highC)+' / '+temp(f?d.lowF:d.lowC)));
      days.append(item);
    }
    host.append(days);
  }
  host.append(el('small','weather-credit',(result.status==='stale'||age>900000?'Last update · ':'')+'WeatherAPI.com'));
  host.hidden=false;
}
