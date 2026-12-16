// Local calibration is scoped to a paired screen; no credentials are stored here.
export function cleanCalibration(value) {
  const result = {};
  if (['auto','portrait','landscape'].includes(value?.orientation)) result.orientation = value.orientation;
  if ([0,90,180,270].includes(value?.rotation)) result.rotation = value.rotation;
  if (['cover','contain','fill'].includes(value?.fit)) result.fit = value.fit;
  return result;
}
export function calibratedDisplay(display = {}, local = {}) {
  const settings = cleanCalibration(local);
  return {
    ...display,
    ...(settings.orientation ? {orientation: settings.orientation} : {}),
    ...(settings.fit ? {fit: settings.fit} : {}),
    ...(Object.hasOwn(settings,'rotation') ? {rotate:settings.rotation, fixedRotation:true} : {}),
  };
}
const keyFor = id => 'ligera.calibration.v1:' + id;
export function readCalibration(storage, id) {
  if (!id) return {};
  try { return cleanCalibration(JSON.parse(storage.getItem(keyFor(id)))); }
  catch { return {}; }
}
export function writeCalibration(storage, id, value) {
  if (!id) return false;
  try {
    const clean = cleanCalibration(value);
    if (Object.keys(clean).length) storage.setItem(keyFor(id), JSON.stringify(clean));
    else storage.removeItem(keyFor(id));
    return true;
  } catch { return false; }
}
