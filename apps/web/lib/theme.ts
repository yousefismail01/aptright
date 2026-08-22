/**
 * Three states, not two: follow the system, force light, force dark.
 *
 * A two-state toggle looks simpler and is worse. Someone whose phone switches to
 * dark at sunset wants the site to switch with it, and the moment they press a
 * two-state control they lose that forever without being told. "System" has to
 * be a place you can get back to.
 */
export type Theme = 'system' | 'light' | 'dark';

export const THEME_KEY = 'aptright:theme';

/**
 * Runs before first paint, inlined into <head>.
 *
 * WHY INLINE AND NOT A COMPONENT. Anything React renders happens after the
 * document has already painted, so a reader who chose dark would get a full
 * frame of white first -- the exact flash that makes people stop using a theme
 * toggle. This is small enough to inline and has to be.
 *
 * It fails silently on purpose. localStorage throws in private mode in some
 * browsers, and the correct outcome there is the system default rather than a
 * blank page from an uncaught error in <head>.
 */
export const THEME_SCRIPT = `(function(){try{
var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});
if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);
}catch(e){}})();`;
