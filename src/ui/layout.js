// Which layout fits the screen: `touch` on the body gives bigger buttons and
// words for fingers, with `tablet` (tools on the right, as on a computer) or
// `phone` (tools at the bottom, settings sliding up from there). `short` is a
// phone turned on its side.
import { setTouchWords } from '../core/i18n.js';

const PHONE_WIDTH = 640;
const SHORT_HEIGHT = 520;

let state = { touch: false, phone: false };

export const isTouch = () => state.touch;
export const isPhone = () => state.phone;

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);

// Phones and tablets, by name: some Android devices tell web pages that they
// have a mouse. Other computers: when a finger is all there is.
const madeForFingers = () => /Android/.test(navigator.userAgent) || isIOS() || matchMedia('(hover: none) and (pointer: coarse)').matches;

// `choice`: the layout setting ('auto' | 'mouse' | 'touch'). The desktop app
// keeps its own layout unless touch is chosen.
export function setupLayout(choice = 'auto') {
  const touch = choice === 'touch' || (choice !== 'mouse' && !!window.native?.web && madeForFingers());
  state = { touch, phone: false };
  setTouchWords(touch);
  document.body.classList.toggle('touch', touch);
  if (!touch) return;

  const root = document.documentElement;
  const body = document.body;
  const typing = () => body.classList.contains('typing');
  const fit = () => {
    state.phone = innerWidth < PHONE_WIDTH;
    body.classList.toggle('phone', state.phone);
    body.classList.toggle('tablet', !state.phone);
    // The on-screen keyboard makes the window low; that is not a turned phone.
    if (!typing()) body.classList.toggle('short', !state.phone && innerHeight < SHORT_HEIGHT);
    // Safari lays the keyboard over the page: keep to the part that shows.
    const vv = window.visualViewport;
    if (vv && Math.abs(vv.scale - 1) < 0.01) {
      root.style.setProperty('--app-height', `${Math.round(vv.height)}px`);
      root.style.setProperty('--keyboard', `${Math.max(0, Math.round(innerHeight - vv.height))}px`);
      if (vv.offsetTop) scrollTo(0, 0);
    }
  };
  addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  // Room for the keyboard while a text or number is being typed.
  const field = (el) => !!el?.matches?.('textarea, select, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file])');
  addEventListener('focusin', (e) => field(e.target) && !e.target.matches('select') && body.classList.add('typing'));
  addEventListener('focusout', () =>
    setTimeout(() => {
      if (field(document.activeElement)) return;
      body.classList.remove('typing');
      fit();
    }),
  );
  if (apple()) longPressMenus();
  // Safari zooms the whole page with two fingers unless told not to.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  fit();
}

const apple = () => /iPad|iPhone|iPod|Mac/.test(navigator.platform);

// Safari doesn't tell pages about a long press: open the menus of lists,
// cards and buttons the way other browsers do. (The 3D view has its own.)
function longPressMenus() {
  let timer = 0;
  let at = null;
  let opened = false;
  const stop = () => clearTimeout(timer);
  addEventListener('touchstart', (e) => {
    stop();
    opened = false;
    if (e.touches.length !== 1 || e.target.matches('canvas, input, textarea, select')) return;
    at = e.touches[0];
    timer = setTimeout(() => {
      const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: at.clientX, clientY: at.clientY });
      e.target.dispatchEvent(ev);
      opened = ev.defaultPrevented;
    }, 500);
  }, { passive: true });
  addEventListener('touchmove', (e) => Math.hypot(e.touches[0].clientX - at?.clientX, e.touches[0].clientY - at?.clientY) > 8 && stop(), { passive: true });
  addEventListener('touchcancel', stop);
  // The finger that opened the menu must not press what is under it as well.
  addEventListener('touchend', (e) => {
    stop();
    if (opened) e.preventDefault();
  }, { passive: false });
}

// Number fields bring up the keyboard with digits. (Not on an iPhone or iPad:
// it has no minus sign there. Nor in a design with variables: their names
// need letters.)
export function numberKeyboard(app) {
  if (!state.touch || apple() || Object.keys(app.variables || {}).length) return {};
  return { inputmode: 'decimal', enterkeyhint: 'done' };
}
