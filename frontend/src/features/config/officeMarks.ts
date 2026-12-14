// The marks of the office suites, as GlimStone's generator draws them for its office catalog and Euro-Office as our
// own icon shows it, each with the colour its tile lights up in and the ink that holds on it. Every mark is a
// trademark of its owner, used only to name the suite it refers to.
import type { TileMark } from '@glimstone/core';

/** Collabora Online. Source: CollaboraOnline/online.mirror, browser/branding/themes/collabora-online-brand/images/toolbar-bg-logo.svg (Apache-2.0). */
const collabora: TileMark = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0.03 0.02 7.65 10.26"><g transform="translate(0,-286.68123)"><polygon points="17.914,44.893 17.358,44.386 17.258,20.718 17.772,20.172 30.958,32.599 " style="fill:var(--mark-cut, #ffffff)" transform="matrix(0.22178348,0,0,0.22178348,-3.8018229,284.62581)"/><polygon style="fill:var(--mark-ink, #5c2983);fill-opacity:1" points="30.958,32.599 30.379,33.145 17.914,44.893 28.654,55.638 51.742,32.55 28.561,9.362 17.763,20.162 17.772,20.172 30.379,32.053 " transform="matrix(0.22178348,0,0,0.22178348,-3.8018229,284.62581)"/><polygon points="29.864,32.599 17.358,44.386 17.258,20.718 " style="fill:var(--mark-cut, #c8c8c8)" transform="matrix(0.22178348,0,0,0.22178348,-3.8018229,284.62581)"/><polygon style="fill:var(--mark-ink, #2d0b47);fill-opacity:1" points="31.847,41.483 27.743,35.628 18.807,44.052 " transform="matrix(0.22178348,0,0,0.22178348,-3.8018229,284.62581)"/></g></svg>',
  tile: '#5c2983',
  ink: '#ffffff',
};

/** Euro-Office, the document with the twelve stars from our own icon for it (junkerderprovinz/unraid-apps, euro-office/icon.svg). */
const eurooffice: TileMark = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="88 60 336 392"><path d="M117.8,69.9h215.5l80.5,80.5v272.1c0,10.8-8.8,19.6-19.6,19.6H117.8c-10.8,0-19.6-8.8-19.6-19.6V89.5c0-10.8,8.8-19.6,19.6-19.6Z" fill="var(--mark-ink, #039)"/><path d="M333.3,69.9l80.5,80.5h-60.9c-10.8,0-19.6-8.8-19.6-19.6v-60.9h0Z" fill="var(--mark-ink, #6f8fd6)"/><path d="M265.8,139.5l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15ZM315.9,153l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15ZM352.5,189.6l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15ZM365.9,239.7l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15ZM352.5,289.7l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15ZM315.9,326.4l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15ZM265.8,339.8l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15ZM215.7,326.4l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15h0ZM179.1,289.7l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15h0ZM165.7,239.7l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15h0ZM179.1,189.6l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15h0ZM215.7,153l4.9,15h15.8l-12.8,9.3,4.9,15-12.8-9.3-12.8,9.3,4.9-15-12.8-9.3h15.8l4.9-15h0Z" fill="var(--mark-cut, #fc0)"/></svg>',
  tile: '#003399',
  ink: '#ffffff',
};

/** ONLYOFFICE. Source: ONLYOFFICE/document-server-integration, web/documentserver-example/nodejs/public/images/mobile-logo.svg (Apache-2.0). */
const onlyoffice: TileMark = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 22.5" fill="none"><path fill-rule="evenodd" clip-rule="evenodd" d="M10.5332 22.2243L0.632544 17.5921C-0.210848 17.1877 -0.210848 16.5627 0.632544 16.1951L4.07945 14.5775L10.4966 17.5921C11.34 17.9965 12.6967 17.9965 13.5034 17.5921L19.9206 14.5775L23.3675 16.1951C24.2108 16.5995 24.2108 17.2245 23.3675 17.5921L13.4668 22.2243C12.6967 22.592 11.34 22.592 10.5332 22.2243Z" fill="var(--mark-ink, #FF6F3D)"/><path fill-rule="evenodd" clip-rule="evenodd" d="M10.5011 16.4922L0.630617 11.8546C-0.210206 11.4497 -0.210206 10.824 0.630617 10.456L3.99391 8.87329L10.5011 11.9282C11.342 12.3331 12.6946 12.3331 13.4989 11.9282L20.0061 8.87329L23.3694 10.456C24.2102 10.8608 24.2102 11.4865 23.3694 11.8546L13.4989 16.4922C12.658 16.897 11.3054 16.897 10.5011 16.4922Z" fill="var(--mark-ink, #95C038)"/><path fill-rule="evenodd" clip-rule="evenodd" d="M10.5011 10.8195L0.630617 6.24863C-0.210206 5.84959 -0.210206 5.23289 0.630617 4.87013L10.5011 0.299281C11.342 -0.0997605 12.6946 -0.0997605 13.4989 0.299281L23.3694 4.87013C24.2102 5.26917 24.2102 5.88587 23.3694 6.24863L13.4989 10.8195C12.658 11.1822 11.3054 11.1822 10.5011 10.8195Z" fill="var(--mark-ink, #5DC0E8)"/></svg>',
  tile: '#ff6f3d',
  ink: '#ffffff',
};

/** Every mark, by the id an app addresses it with. */
export const OFFICE_MARKS = { collabora, eurooffice, onlyoffice } as const;


/** The names the suites go by, in the order they are offered. */
export const OFFICE_NAMES = { onlyoffice: 'OnlyOffice', eurooffice: 'Euro-Office', collabora: 'Collabora Online' } as const;
