// Player settings kept in localStorage. Audio itself arrives in a later issue; the values are stored now.
const KEY = 'kageken.settings';
export function loadSettings(T) {
  try { return { sfx: T.sfx_default, music: T.music_default, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; }
  catch { return { sfx: T.sfx_default, music: T.music_default }; }
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: ignore */ } }
