export function vidaaDisplay(display = {}, enabled = false) {
  return enabled ? {...display, orientation:'portrait', fit:'cover'} : display;
}
