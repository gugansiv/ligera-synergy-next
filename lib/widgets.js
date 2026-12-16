// Widget configuration is shared by the server, designer and player.
export const widgetCatalog=[
 {id:'weather',name:'Weather',icon:'☀',styles:12},
 {id:'clock',name:'Clock',icon:'◷',styles:6},
 {id:'date',name:'Date',icon:'▦',styles:4},
 {id:'qr',name:'QR code',icon:'▧',styles:1},
 {id:'announcement',name:'Announcements',icon:'≋',styles:1},
 {id:'countdown',name:'Countdown',icon:'◴',styles:1},
 {id:'news',name:'News feed',icon:'▤',styles:1},
 {id:'web',name:'Web content',icon:'◎',styles:1},
 {id:'logo',name:'Business logo',icon:'▣',styles:1}
];
export const positions=['top-left','top-right','bottom-left','bottom-right','banner'];
export const newsSources={bbc:'BBC News · UK',world:'BBC News · World',business:'BBC News · Business'};
export const weatherStyles=['Classic','Modern forecast','Minimal white','Advanced','Weather ticker','Vertical station','Weather & clock','Hourly temperature','Air quality','Astronomy','Rain probability','Smart information bar'];
export const clockStyles=['Digital','Minimal','Bold','Analogue','Clock & date','Information bar'];
export const dateStyles=['Long date','Short date','Weekday','Calendar card'];
export function httpsLink(s){if(typeof s!=='string'||s.length>512)return false;try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}}
const text=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const tz=v=>{try{return typeof v==='string'&&v.length<=80&&!!new Intl.DateTimeFormat('en',{timeZone:v});}catch{return false;}};
export function validWidgets(w){
 if(!w||typeof w!=='object'||Array.isArray(w))return false;
 if(Object.keys(w).some(k=>!['clock','date','countdown','news','web'].includes(k)))return false;
 for(const [k,v] of Object.entries(w)){
  if(!v||typeof v!=='object'||!positions.includes(v.position)||!['dark','light','glass'].includes(v.theme)||!['small','medium','large'].includes(v.size))return false;
  if(k==='clock'&&(!Number.isInteger(v.style)||v.style<1||v.style>6||!tz(v.timezone)||!['12','24'].includes(v.format)))return false;
  if(k==='date'&&(!Number.isInteger(v.style)||v.style<1||v.style>4||!tz(v.timezone)))return false;
  if(k==='countdown'&&(!text(v.label,80)||typeof v.target!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v.target)||!Number.isFinite(Date.parse(v.target))||new Date(v.target).toISOString()!==v.target))return false;
  if(k==='news'&&(!Object.hasOwn(newsSources,v.source)||v.licensed!==true))return false;
  if(k==='web'&&!httpsLink(v.url))return false;
 }
 return true;
}
export function cleanWidgets(w){
 return Object.fromEntries(Object.entries(w).map(([k,v])=>[k,{position:v.position,theme:v.theme,size:v.size,...(k==='clock'?{style:v.style,timezone:v.timezone,format:v.format}:k==='date'?{style:v.style,timezone:v.timezone}:k==='countdown'?{label:v.label.trim(),target:v.target}:k==='news'?{source:v.source,licensed:true}:{url:v.url})}]));
}
