/** Marca BB — logo, nome do assistente e avatares (Web / Teams / WhatsApp). */
export const ASSISTANT_DISPLAY_NAME = 'BB - Pessoas';

export const BB_LOGO_PATH =
  'M0 122.21L14.79 112.36L29.57 122.21L0 141.92V122.21ZM141.95 19.71L127.17 29.56L112.39 19.71L141.96 0V19.71H141.95ZM141.95 94.62L70.98 141.93L0 94.62L84.28 38.44L99.06 48.29L31.04 93.63L72.44 121.23L91.66 108.42L76.88 98.57L112.37 74.92L141.94 94.63L141.95 94.62ZM0 47.31L70.98 0L141.95 47.31L57.67 103.49L42.89 93.63L110.9 48.29L69.5 20.69L50.28 33.5L65.07 43.35L29.58 67.01L0.0100098 47.3L0 47.31Z';

/**
 * SVG oficial da marca (viewBox 142×142).
 * @param {{ fill?: string, className?: string, height?: number, width?: number, ariaHidden?: boolean, extraClass?: string }} [opts]
 */
export function bbLogoSvg(opts = {}) {
  const {
    fill = 'var(--plata-navy)',
    className = 'bb-assistant-avatar__logo',
    height,
    width,
    ariaHidden = false,
    extraClass = '',
  } = opts;
  const cls = [className, extraClass].filter(Boolean).join(' ');
  const h = height != null ? ` height="${height}"` : '';
  const w = width != null ? ` width="${width}"` : '';
  const aria = ariaHidden ? ' aria-hidden="true"' : '';
  return `<svg class="${cls}" fill="none" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 142 142"${h}${w}${aria}><path fill-rule="evenodd" clip-rule="evenodd" d="${BB_LOGO_PATH}" fill="${fill}"></path></svg>`;
}

/** Sidebar e fundos claros */
export const BB_LOGO_NAV = bbLogoSvg({
  height: 20,
  width: 20,
  ariaHidden: true,
  extraClass: 'shrink-0',
});

/** Barra navy do card Plata.IA */
export const BB_LOGO_HEADER = bbLogoSvg({
  fill: '#FCFC30',
  height: 24,
  width: 24,
  ariaHidden: true,
  extraClass: 'shrink-0',
});

/** @param {string} sizeClass ex.: h-8 w-8 */
/** @param {string} [extraClass] */
export function bbAssistantAvatarHtml(sizeClass, extraClass = '') {
  const extra = extraClass ? ` ${extraClass}` : '';
  const logo = bbLogoSvg({ className: 'bb-assistant-avatar__logo' });
  return `<div class="bb-assistant-avatar ${sizeClass} rounded-full flex items-center justify-center shrink-0 overflow-hidden${extra}" style="background:#FCFC30" aria-hidden="true">${logo}</div>`;
}

export const BB_AVATAR_BUBBLE_TEAMS = bbAssistantAvatarHtml('h-7 w-7', 'mt-auto');
