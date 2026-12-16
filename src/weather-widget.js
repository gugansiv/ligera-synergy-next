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
  const style=Number(config.style)||1;host.dataset.style=String(style);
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
  if((config.mode==='forecast'||[2,6,12].includes(style))&&data.forecast?.length&&![8,9,10,11].includes(style)){
    const days=document.createElement('div');days.className='weather-days';
    for(const d of data.forecast){
      const item=document.createElement('div');
      const date=new Date(d.date+'T12:00:00Z');
      item.append(el('span','weather-day',Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}).format(date):''),el('span','weather-icon',weatherIcon(d.code)),el('span','weather-range',temp(f?d.highF:d.highC)+' / '+temp(f?d.lowF:d.lowC)));
      days.append(item);
    }
    host.append(days);
  }
  if(style===4){
    const metrics=el('div','weather-metrics','');
    const add=(label,value)=>{if(value!==null&&value!==undefined)metrics.append(el('span','weather-metric',label+' '+value));};
    add('Humidity',data.humidity==null?null:data.humidity+'%');add('Wind',(f?data.windMph:data.windKph)==null?null:Math.round(f?data.windMph:data.windKph)+(f?' mph':' km/h'));add('UV',data.uv);add('Feels like',(f?data.feelsF:data.feelsC)==null?null:temp(f?data.feelsF:data.feelsC));host.append(metrics);
  }
  if([7,12].includes(style))host.prepend(el('strong','weather-clock',new Intl.DateTimeFormat('en-GB',{timeZone:data.timezone||'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(now))),el('span','weather-date',new Intl.DateTimeFormat('en-GB',{timeZone:data.timezone||'Europe/London',weekday:'short',day:'numeric',month:'short'}).format(new Date(now))));
  if([8,11].includes(style)){
    const hours=(data.hourly||[]).filter(h=>style===8||h.rain!=null).slice(0,6);
    const values=hours.map(h=>style===8?(f?h.tempF:h.tempC):h.rain);
    if(values.length){
      const chart=el('div','weather-hourly',''),min=style===8?Math.min(...values)-2:0,max=style===8?Math.max(...values)+2:100;
      chart.append(el('strong','weather-heading',style===8?'Hourly temperature':'Chance of rain'));
      const bars=el('div','weather-bars','');
      for(let i=0;i<values.length;i++){const bar=el('div','weather-bar',''),fill=el('i','weather-fill','');fill.style.height=Math.max(5,Math.min(100,100*(values[i]-min)/(max-min)))+'%';bar.append(el('span','weather-bar-value',style===8?temp(values[i]):values[i]+'%'),fill,el('small','weather-hour',hours[i].time));bars.append(bar);}
      chart.append(bars);host.append(chart);
    }else host.append(el('small','weather-detail','Hourly data unavailable'));
  }
  if(style===9){
    host.append(el('strong','weather-heading','Air quality'));
    if(data.aqi!=null)host.append(el('span','weather-aqi','US EPA category '+data.aqi+' / 6'));
    if(data.pm25!=null)host.append(el('span','weather-detail','PM2.5 '+data.pm25.toFixed(1)+' µg/m³'));
    if(data.pm10!=null)host.append(el('span','weather-detail','PM10 '+data.pm10.toFixed(1)+' µg/m³'));
    if(data.aqi==null&&data.pm25==null&&data.pm10==null)host.append(el('small','weather-detail','Air quality unavailable on this plan or location'));
  }
  if(style===10){
    host.append(el('strong','weather-heading','Sun & moon'));
    const a=data.astronomy;
    if(a){for(const [label,v] of [['Sunrise',a.sunrise],['Sunset',a.sunset],['Moon',a.moon_phase]])if(v)host.append(el('span','weather-detail',label+' · '+v));}
    else host.append(el('small','weather-detail','Astronomy data unavailable'));
  }
  host.append(el('small','weather-credit',(result.status==='stale'||age>900000?'Last update · ':'')+'WeatherAPI.com'));
  host.hidden=false;
}
