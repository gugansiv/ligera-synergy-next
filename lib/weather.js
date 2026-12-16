// Commercial-use weather provider. The key remains server-side.
const TTL=15*60*1000,MAX_STALE=60*60*1000,cache=new Map(),pending=new Map();
export function validWeather(value){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.location==='string'&&value.location.trim().length>=2&&value.location.length<=100&&/^[\p{L}\p{N}\s,.'-]+$/u.test(value.location)&&(value.style===undefined||(Number.isInteger(value.style)&&value.style>=1&&value.style<=12))&&['c','f'].includes(value.units)&&['current','forecast'].includes(value.mode)&&['top-left','top-right','bottom-left','bottom-right','banner','top-banner'].includes(value.position);
}
const finite=n=>typeof n==='number'&&Number.isFinite(n);
export function normaliseWeather(data,now=Date.now()){
  const c=data?.current,l=data?.location;
  if(!finite(c?.temp_c)||!finite(c?.temp_f)||typeof c?.condition?.text!=='string'||typeof l?.name!=='string')throw Error('Invalid weather response.');
  const updated=finite(c.last_updated_epoch)?c.last_updated_epoch*1000:now;
  return {location:l.name.slice(0,80),timezone:(()=>{try{return typeof l.tz_id==='string'&&new Intl.DateTimeFormat('en',{timeZone:l.tz_id})?l.tz_id:'Europe/London';}catch{return 'Europe/London';}})(),tempC:c.temp_c,tempF:c.temp_f,condition:c.condition.text.slice(0,80),code:Number(c.condition.code)||0,day:c.is_day===1,updated,fetchedAt:now,humidity:finite(c.humidity)?c.humidity:null,windMph:finite(c.wind_mph)?c.wind_mph:null,windKph:finite(c.wind_kph)?c.wind_kph:null,uv:finite(c.uv)?c.uv:null,feelsC:finite(c.feelslike_c)?c.feelslike_c:null,feelsF:finite(c.feelslike_f)?c.feelslike_f:null,pm25:finite(c.air_quality?.pm2_5)?c.air_quality.pm2_5:null,pm10:finite(c.air_quality?.pm10)?c.air_quality.pm10:null,aqi:finite(c.air_quality?.['us-epa-index'])?c.air_quality['us-epa-index']:null,astronomy:data.forecast?.forecastday?.[0]?.astro?Object.fromEntries(['sunrise','sunset','moon_phase'].map(k=>[k,String(data.forecast.forecastday[0].astro[k]||'').slice(0,40)])):null,hourly:(data.forecast?.forecastday||[]).flatMap(d=>d.hour||[]).filter(h=>finite(h.time_epoch)&&h.time_epoch*1000>=now-3600000&&finite(h.temp_c)&&finite(h.temp_f)).slice(0,12).map(h=>({time:String(h.time||'').slice(-5),tempC:h.temp_c,tempF:h.temp_f,rain:finite(h.chance_of_rain)?h.chance_of_rain:null})),forecast:(data.forecast?.forecastday||[]).slice(0,3).filter(d=>typeof d.date==='string'&&finite(d.day?.maxtemp_c)&&finite(d.day?.mintemp_c)&&finite(d.day?.maxtemp_f)&&finite(d.day?.mintemp_f)).map(d=>({date:d.date,highC:d.day.maxtemp_c,lowC:d.day.mintemp_c,highF:d.day.maxtemp_f,lowF:d.day.mintemp_f,condition:String(d.day.condition?.text||'').slice(0,80),code:Number(d.day.condition?.code)||0}))};
}
export async function getWeather(location,{fetcher=fetch,key=process.env.WEATHER_API_KEY,now=Date.now()}={}){
  if(!validWeather({location,units:'c',mode:'current',position:'top-left'}))throw Error('Choose a valid city or postcode.');
  if(!key)return {status:'not-configured'};
  const k=location.trim().toLowerCase(),old=cache.get(k);
  if(old&&now<old.next)return old.result;
  if(pending.has(k))return pending.get(k);
  if(pending.size>=20)return {status:'unavailable'};
  const work=(async()=>{
    let result;
    try{
      const url=new URL('https://api.weatherapi.com/v1/forecast.json');
      url.search=new URLSearchParams({key,q:location.trim(),days:'3',aqi:'yes',alerts:'no'}).toString();
      const res=await fetcher(url,{signal:AbortSignal.timeout(4500),redirect:'error'});
      if(!res.ok)throw Error('Weather provider unavailable.');
      const data=normaliseWeather(await res.json(),now);
      result={status:'ok',data};
    }catch{
      result=old?.result.data&&now-old.result.data.fetchedAt<=MAX_STALE?{status:'stale',data:old.result.data}:{status:'unavailable'};
    }
    cache.delete(k);cache.set(k,{result,next:now+(result.status==='ok'?TTL:60000)});
    while(cache.size>128)cache.delete(cache.keys().next().value);
    return result;
  })();
  pending.set(k,work);
  try{return await work;}finally{pending.delete(k);}
}
