/**
 * Which edition of the app is open. /dev is the full app; the root keeps the everyday set —
 * motion input with its modes, drawings and settings, and the forced-note templates — and
 * hides the special notes (11, filter, scribble, reel, shopping list, flipbook, fling list) and
 * their settings. Both share the same notes and settings (same origin); hiding only takes the
 * entries out of the menus.
 */
export const DEV = typeof location !== 'undefined' && /^\/dev(\/|$)/.test(location.pathname);
