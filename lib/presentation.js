// Each row describes a CSS grid area. Coordinates scale with the display.
export const layouts = {
  1: ['1fr', '1fr', '"main"'],
  '2a': ['1fr 3fr', '1fr', '"side main"'],
  '2b': ['3fr 1fr', '1fr', '"main side"'],
  '2c': ['1fr 1fr', '1fr', '"main side"'],
  '2d': ['1fr 1fr', '1fr', '"side main"'],
  'p-full': ['1fr','1fr','"main"'],
  'p-split': ['1fr','1fr 1fr','"main" "side"'],
  'p-offers': ['1fr','3fr 1fr','"main" "side"'],
  'p-three': ['1fr','1fr 1fr 1fr','"main" "side" "bottom"'],
  'p-header': ['1fr','1fr 4fr','"side" "main"'],
  'p-promo': ['1fr','1fr 3fr 1fr','"side" "main" "bottom"'],
  '2ap': ['1fr', '1fr', '"main"'],
  '2bp': ['1fr', '27fr 37fr', '"main" "side"'],
  '3a': ['1fr 3fr', '3fr 1fr', '"side main" "bottom bottom"'],
  '3b': ['3fr 1fr', '3fr 1fr', '"main side" "bottom bottom"'],
  '3c': ['1fr 3fr', '1fr 3fr', '"bottom bottom" "side main"'],
  '3d': ['3fr 1fr', '1fr 3fr', '"bottom bottom" "main side"'],
  '4a': ['1fr 3fr', '3fr 1fr', '"side main" "side bottom"'],
  '4b': ['3fr 1fr', '3fr 1fr', '"main side" "bottom side"'],
  '4c': ['1fr 3fr', '1fr 3fr', '"side bottom" "side main"'],
  '4d': ['3fr 1fr', '1fr 3fr', '"bottom side" "main side"'],
};
export const portraitLayouts=['p-full','p-split','p-offers','p-three','p-header','p-promo'];
export const layoutNames={'1':'Full screen','2a':'Left sidebar','2b':'Right sidebar','2c':'Equal split','2d':'Reverse split','3a':'Left sidebar + banner','3b':'Right sidebar + banner','3c':'Header + left sidebar','3d':'Header + right sidebar','4a':'Full-height left sidebar','4b':'Full-height right sidebar','4c':'Left sidebar + header','4d':'Right sidebar + header','2ap':'Legacy full screen','2bp':'Legacy vertical split','p-full':'Full screen','p-split':'Top & bottom','p-offers':'Main + offers','p-three':'Three sections','p-header':'Header + content','p-promo':'Promotional layout'};
export function layoutWeights(layout){
  return portraitLayouts.includes(layout)?layouts[layout][1].split(' ').map(x=>Number.parseFloat(x)):null;
}
export function validWeights(layout,weights){
  const defaults=layoutWeights(layout);
  return !!defaults&&Array.isArray(weights)&&weights.length===defaults.length&&weights.every(n=>Number.isInteger(n)&&n>=1&&n<=10);
}
export function displayGrid(display={}){
  const layout=Object.hasOwn(layouts,display.layout)?display.layout:'1';
  const [cols,rows,areas]=layouts[layout];
  return [cols,validWeights(layout,display.weights)?display.weights.map(n=>n+'fr').join(' '):rows,areas];
}
export function zones(layout) {
  return ['main', 'side', 'bottom'].filter((zone) => layouts[layout][2].includes(zone));
}
export function arrangeAdverts(items, ad, every) {
  if (!ad?.length || !items.length) return items;
  const result = [];
  let spot = 0;
  for (let i = 0; i < items.length; i++) {
    result.push(items[i]);
    if ((i + 1) % every === 0 || i === items.length - 1) result.push(ad[spot++ % ad.length]);
  }
  return result;
}
const london = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function activeRule(rule, instant) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    london.formatToParts(instant).map((p) => [p.type, p.value])
  );
  const time = hour + ':' + minute;
  const acrossMidnight = rule.start > rule.end;
  if (
    rule.start !== rule.end &&
    !(acrossMidnight
      ? time >= rule.start || time < rule.end
      : time >= rule.start && time < rule.end)
  )
    return false;
  const origin = new Date(
    Date.UTC(+year, +month - 1, +day - (acrossMidnight && time < rule.end ? 1 : 0))
  );
  const date = origin.toISOString().slice(0, 10);
  return (
    (!rule.from || date >= rule.from) &&
    (!rule.until || date <= rule.until) &&
    (!rule.days?.length || rule.days.includes(origin.getUTCDay()))
  );
}

// Café legacy playlists default to portrait and full coverage.
export function defaultPlaybackDisplay(saved, cafe = false) {
  const display = {layout:'1', fit:'cover', rotate:0, ...saved};
  if (cafe && !saved?.orientation && !display.rotate) {
    display.orientation = 'portrait';
    display.fit = 'cover';
  }
  return display;
}
export function playerGeometry(display = {}, width = 0, height = 0) {
  const orientation = display.orientation || 'auto';
  const explicit = [90,180,270].includes(display.rotate) ? display.rotate : 0;
  const rotation = display.fixedRotation === true ? explicit : explicit || (orientation === 'portrait' && width > height ? 90 : 0);
  const sideways = rotation % 180 !== 0;
  const logicalWidth = sideways ? height : width;
  const logicalHeight = sideways ? width : height;
  const fillViewport = orientation === 'portrait' && logicalHeight >= logicalWidth;
  return {rotation, sideways, orientation, fillViewport};
}

// Compute the stage in CSS pixels, independent of TV support for min() or dvw/dvh.
export function playerStageSize(geometry, width, height) {
  const w = geometry.sideways ? height : width;
  const h = geometry.sideways ? width : height;
  if (geometry.fillViewport || geometry.orientation === 'auto') return {width:w,height:h};
  const ratio = geometry.orientation === 'portrait' ? 9/16 : 16/9;
  return {width:Math.min(w,h*ratio),height:Math.min(h,w/ratio)};
}
