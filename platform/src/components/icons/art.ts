// PlayBound interface artwork, drawn in the same illustrated style as the menu
// icons (navIcons): ink outline, two flat tones, cream highlight.
// Each export is the inner markup of a 32x32 SVG whose root sets an ink stroke
// (#101b32, width 1.8, round joins). Simple controls such as arrows and ticks
// use currentColor so they follow the text beside them.
// platform/src/components/icons/art.ts and launcher/renderer/iconArt.js are
// identical copies; launcher/renderer/uiIcons.test.mjs keeps them so.
export const plus =
  '<path fill="none" stroke-width="6.4" d="M16 6v20M6 16h20"/><path fill="none" stroke="currentColor" stroke-width="4" d="M16 6v20M6 16h20"/>';
export const minus =
  '<path fill="none" stroke-width="6.4" d="M6 16h20"/><path fill="none" stroke="currentColor" stroke-width="4" d="M6 16h20"/>';
export const x =
  '<path fill="none" stroke-width="6.4" d="M8 8l16 16M24 8 8 24"/><path fill="none" stroke="currentColor" stroke-width="4" d="M8 8l16 16M24 8 8 24"/>';
export const check =
  '<path fill="none" stroke-width="6.4" d="M5 17l7 7L27 8"/><path fill="none" stroke="currentColor" stroke-width="4" d="M5 17l7 7L27 8"/>';
export const chevronDown =
  '<path fill="none" stroke-width="6.4" d="M7 12l9 9 9-9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M7 12l9 9 9-9"/>';
export const chevronUp =
  '<path fill="none" stroke-width="6.4" d="M7 20l9-9 9 9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M7 20l9-9 9 9"/>';
export const chevronLeft =
  '<path fill="none" stroke-width="6.4" d="M20 7l-9 9 9 9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M20 7l-9 9 9 9"/>';
export const chevronRight =
  '<path fill="none" stroke-width="6.4" d="M12 7l9 9-9 9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M12 7l9 9-9 9"/>';
export const arrowLeft =
  '<path fill="none" stroke-width="6.4" d="M27 16H6m9-9-9 9 9 9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M27 16H6m9-9-9 9 9 9"/>';
export const arrowRight =
  '<path fill="none" stroke-width="6.4" d="M5 16h21m-9-9 9 9-9 9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M5 16h21m-9-9 9 9-9 9"/>';
export const arrowUp =
  '<path fill="none" stroke-width="6.4" d="M16 27V6m-9 9 9-9 9 9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M16 27V6m-9 9 9-9 9 9"/>';
export const arrowDown =
  '<path fill="none" stroke-width="6.4" d="M16 5v21m-9-9 9 9 9-9"/><path fill="none" stroke="currentColor" stroke-width="4" d="M16 5v21m-9-9 9 9 9-9"/>';
export const arrowUpRight =
  '<path fill="none" stroke-width="6.4" d="M8 24 23 9M11 8h13v13"/><path fill="none" stroke="currentColor" stroke-width="4" d="M8 24 23 9M11 8h13v13"/>';
export const arrowDownRight =
  '<path fill="none" stroke-width="6.4" d="M8 8l15 15M24 11v13H11"/><path fill="none" stroke="currentColor" stroke-width="4" d="M8 8l15 15M24 11v13H11"/>';
export const arrowUpDown =
  '<path fill="none" stroke-width="5.8" d="M10 26V7m-6 6 6-6 6 6M22 6v19m-6-6 6 6 6-6"/><path fill="none" stroke="currentColor" stroke-width="3.4" d="M10 26V7m-6 6 6-6 6 6M22 6v19m-6-6 6 6 6-6"/>';
export const maximize =
  '<path fill="none" stroke-width="6.4" d="M12 5H5v7M20 5h7v7M12 27H5v-7M20 27h7v-7"/><path fill="none" stroke="currentColor" stroke-width="4" d="M12 5H5v7M20 5h7v7M12 27H5v-7M20 27h7v-7"/>';
export const minimize =
  '<path fill="none" stroke-width="6.4" d="M12 5v7H5M20 5v7h7M12 27v-7H5M20 27v-7h7"/><path fill="none" stroke="currentColor" stroke-width="4" d="M12 5v7H5M20 5v7h7M12 27v-7H5M20 27v-7h7"/>';
export const externalLink =
  '<path fill="none" stroke-width="6" d="M18 5h9v9M26 6 14 18M12 8H5v19h19v-7"/><path fill="none" stroke="currentColor" stroke-width="3.6" d="M18 5h9v9M26 6 14 18M12 8H5v19h19v-7"/>';
export const ellipsis =
  '<circle cx="6" cy="16" r="3.2" fill="currentColor"/><circle cx="16" cy="16" r="3.2" fill="currentColor"/><circle cx="26" cy="16" r="3.2" fill="currentColor"/>';
export const loader =
  '<path fill="none" stroke-width="6" d="M28 16A12 12 0 1 1 16 4"/><path fill="none" stroke="currentColor" stroke-width="3.6" d="M28 16A12 12 0 1 1 16 4"/>';
export const pause =
  '<path fill="currentColor" d="M7 5h6v22H7ZM19 5h6v22h-6Z"/>';
export const ratingStar =
  '<path fill="currentColor" d="M16 1l4.7 9 10 1.7-7.3 7.4L25 30l-9-5-9 5 1.6-10.9L1.3 11.7 11 10Z"/>';
export const play =
  '<path fill="#ffbd48" d="M7 5q0-4 4-2l16 11q3 2 0 4L11 29q-4 2-4-2Z"/><path fill="#ff693b" stroke="none" d="M8.3 21 27.5 15.2q.8 1-.8 2L10.5 27.7q-2.2 1.1-2.2-1Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M11 8v7"/>';
export const download =
  '<path fill="#3777ee" d="M3 19h6v4h14v-4h6v8q0 3-3 3H6q-3 0-3-3Z"/><path fill="#69cbff" stroke="none" d="M4.5 20.5h3v4h17v-4h3v3.5h-23Z"/><path fill="#ffbd48" d="M12 2h8v9h6L16 22 6 11h6Z"/><path fill="#ff693b" stroke="none" d="M16 20.5V11h7.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M14.5 5v5"/>';
export const upload =
  '<path fill="#3777ee" d="M3 19h6v4h14v-4h6v8q0 3-3 3H6q-3 0-3-3Z"/><path fill="#69cbff" stroke="none" d="M4.5 20.5h3v4h17v-4h3v3.5h-23Z"/><path fill="#46f4da" d="M12 20h8v-8h6L16 1 6 12h6Z"/><path fill="#119bae" stroke="none" d="M16 19h3v-8.5h4.5L16 3Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M10 10l4-4.5"/>';
export const search =
  '<path fill="none" stroke-width="7.4" d="M20.5 20.5 27 27"/><path fill="none" stroke="#ffbd48" stroke-width="4.4" d="M21 21l6 6"/><circle cx="13" cy="13" r="10.5" fill="#3777ee"/><circle cx="13" cy="13" r="6.8" fill="#69cbff" stroke="none"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M9 13q0-4 4-4"/>';
export const trash =
  '<path fill="#ff7389" d="M6 10h20l-2 18q-.3 2-2 2H10q-1.7 0-2-2Z"/><path fill="#d93d5c" stroke="none" d="M17 11h7.8l-1.9 17q-.2 1-1 1H17Z"/><path fill="#ff7389" d="M12 6V4q0-2 2-2h4q2 0 2 2v2h6q2 0 2 2v3H4V8q0-2 2-2Z"/><path fill="none" stroke-width="2.4" d="M13 15v9m6-9v9"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M7 8.5h7"/>';
export const copy =
  '<path fill="#7352df" d="M11 3h15q3 0 3 3v15q0 3-3 3H11Z"/><path fill="#b39aff" d="M6 8h12q3 0 3 3v15q0 3-3 3H6q-3 0-3-3V11q0-3 3-3Z"/><path fill="none" stroke-width="2.4" d="M8 19h8m-8 5h5"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M7 12h6"/>';
export const sparkles =
  '<path fill="#ffbd48" d="M13 4l3.5 8.5L25 16l-8.5 3.5L13 28l-3.5-8.5L1 16l8.5-3.5Z"/><path fill="#ff693b" stroke="none" d="M13 26v-7l3-3 6.5 0-7 2.8Z"/><path fill="#46f4da" d="M25 1l1.7 4.3L31 7l-4.3 1.7L25 13l-1.7-4.3L19 7l4.3-1.7Z"/><path fill="#b39aff" d="M25 20l1.4 3.6L30 25l-3.6 1.4L25 30l-1.4-3.6L20 25l3.6-1.4Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M10.5 14l1.5-3.5"/>';
export const shield =
  '<path fill="#69cbff" d="M3 6 16 1l13 5v8q0 11-13 17Q3 25 3 14Z"/><path fill="#3777ee" stroke="none" d="M16 2.5 27.8 7v7Q27.8 24 16 29.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M7 13V9l5-2"/>';
export const shieldCheck =
  '<path fill="#46f4da" d="M3 6 16 1l13 5v8q0 11-13 17Q3 25 3 14Z"/><path fill="#119bae" stroke="none" d="M16 2.5 27.8 7v7Q27.8 24 16 29.5Z"/><path fill="none" stroke-width="5.8" d="M10 15.5l4.5 4.5 8-9"/><path fill="none" stroke="#fff8df" stroke-width="3.2" d="M10 15.5l4.5 4.5 8-9"/>';
export const shieldAlert =
  '<path fill="#ffbd48" d="M3 6 16 1l13 5v8q0 11-13 17Q3 25 3 14Z"/><path fill="#ff693b" stroke="none" d="M16 2.5 27.8 7v7Q27.8 24 16 29.5Z"/><path fill="none" stroke-width="4" d="M16 9v7M16 21.5v.1"/>';
export const circleCheck =
  '<circle cx="16" cy="16" r="13.5" fill="#46f4da"/><path fill="#119bae" stroke="none" d="M28 13a12.3 12.3 0 0 1-24 6q12 6 24-6Z"/><path fill="none" stroke-width="5.8" d="M10 16.5l4.5 4.5 8-9"/><path fill="none" stroke="#fff8df" stroke-width="3.2" d="M10 16.5l4.5 4.5 8-9"/>';
export const circleX =
  '<circle cx="16" cy="16" r="13.5" fill="#ff7389"/><path fill="#d93d5c" stroke="none" d="M28 13a12.3 12.3 0 0 1-24 6q12 6 24-6Z"/><path fill="none" stroke-width="5.8" d="M11.5 11.5l9 9m0-9-9 9"/><path fill="none" stroke="#fff8df" stroke-width="3.2" d="M11.5 11.5l9 9m0-9-9 9"/>';
export const circleAlert =
  '<circle cx="16" cy="16" r="13.5" fill="#ffbd48"/><path fill="#ff693b" stroke="none" d="M28 13a12.3 12.3 0 0 1-24 6q12 6 24-6Z"/><path fill="none" stroke-width="4" d="M16 8.5V17M16 22.8v.1"/>';
export const triangleAlert =
  '<path fill="#ffbd48" d="M13 4q3-5 6 0l11 20q2 5-3 5H5q-5 0-3-5Z"/><path fill="#ff693b" stroke="none" d="M28.7 24.5q1.3 3.2-2 3.2H5.5q-2 0-2.5-1.2 14 1 20-13Z"/><path fill="none" stroke-width="4" d="M16 11v7M16 23.5v.1"/>';
export const info =
  '<circle cx="16" cy="16" r="13.5" fill="#69cbff"/><path fill="#3777ee" stroke="none" d="M28 13a12.3 12.3 0 0 1-24 6q12 6 24-6Z"/><path fill="none" stroke-width="4" d="M16 15.5V23M16 9.2v.1"/>';
export const help =
  '<circle cx="16" cy="16" r="13.5" fill="#b39aff"/><path fill="#7352df" stroke="none" d="M28 13a12.3 12.3 0 0 1-24 6q12 6 24-6Z"/><path fill="none" stroke-width="3.4" d="M11.5 12q.5-4 4.5-4t4.5 3.8q0 2.7-4.5 4.7v1.5M16 23.5v.1"/>';
export const ban =
  '<circle cx="16" cy="16" r="13.5" fill="#ff7389"/><circle cx="16" cy="16" r="11" fill="#d93d5c" stroke="none"/><circle cx="16" cy="16" r="6.5" fill="#101b32"/><path fill="none" stroke-width="6.2" d="M8.5 8.5l15 15"/><path fill="none" stroke="#ff7389" stroke-width="3.6" d="M8.5 8.5l15 15"/>';
export const gift =
  '<path fill="#ff7389" d="M4 14h24v13q0 3-3 3H7q-3 0-3-3Z"/><path fill="#d93d5c" stroke="none" d="M16 15h11v12q0 2-2 2h-9Z"/><path fill="#ff7389" d="M3 9h26v6H3Z"/><path fill="#ffbd48" d="M13 9h6v21h-6Z"/><path fill="#ffbd48" d="M16 9Q5 9 7 4q3-5 9 5 6-10 9-5 2 5-9 5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5.5 11.5h4"/>';
export const monitor =
  '<path fill="#3777ee" d="M12 23h8l1 7H11Z"/><path fill="#69cbff" d="M4 3h24q3 0 3 3v15q0 3-3 3H4q-3 0-3-3V6q0-3 3-3Z"/><path fill="#3777ee" stroke="none" d="M4.5 21 13 6h15v15Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5 11V7h4"/>';
export const monitorPlay =
  '<path fill="#69cbff" d="M12 23h8l1 7H11Z"/><path fill="#69cbff" d="M4 3h24q3 0 3 3v15q0 3-3 3H4q-3 0-3-3V6q0-3 3-3Z"/><path fill="#101b32" d="M5 7h22v13H5Z"/><path fill="#ffbd48" stroke="none" d="M12.5 8.5v10l9-5Z"/>';
export const monitorCheck =
  '<path fill="#69cbff" d="M12 23h8l1 7H11Z"/><path fill="#69cbff" d="M4 3h24q3 0 3 3v15q0 3-3 3H4q-3 0-3-3V6q0-3 3-3Z"/><path fill="#101b32" d="M5 7h22v13H5Z"/><path fill="none" stroke="#46f4da" stroke-width="3" d="M11 13.5l3.5 3.5 6.5-7"/>';
export const laptop =
  '<path fill="#69cbff" d="M7 5h18q2 0 2 2v15H5V7q0-2 2-2Z"/><path fill="#3777ee" stroke="none" d="M9 20.5 16 8h8.5v12.5Z"/><path fill="#b39aff" d="M1 22h30v2q0 3-3 3H4q-3 0-3-3Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M8 12V8h3"/>';
export const smartphone =
  '<path fill="#46f4da" d="M10 1h12q3 0 3 3v24q0 3-3 3H10q-3 0-3-3V4q0-3 3-3Z"/><path fill="#119bae" stroke="none" d="M10 25 22 7v18Z"/><path fill="none" stroke-width="2" d="M14 28h4"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M10.5 10V5"/>';
export const radio =
  '<path fill="none" stroke-width="5.6" d="M8 6q-7 9 0 18M24 6q7 9 0 18"/><path fill="none" stroke="#69cbff" stroke-width="3" d="M8 6q-7 9 0 18M24 6q7 9 0 18"/><path fill="none" stroke-width="5.2" d="M12.5 10.5q-3.5 4.5 0 9m7-9q3.5 4.5 0 9"/><path fill="none" stroke="#46f4da" stroke-width="2.6" d="M12.5 10.5q-3.5 4.5 0 9m7-9q3.5 4.5 0 9"/><circle cx="16" cy="15" r="3.2" fill="#ffbd48"/>';
export const wifi =
  '<path fill="none" stroke-width="6.2" d="M3 12q13-11 26 0"/><path fill="none" stroke="#69cbff" stroke-width="3.6" d="M3 12q13-11 26 0"/><path fill="none" stroke-width="6.2" d="M8 18q8-7 16 0"/><path fill="none" stroke="#46f4da" stroke-width="3.6" d="M8 18q8-7 16 0"/><circle cx="16" cy="25" r="3.6" fill="#ffbd48"/>';
export const activity =
  '<path fill="none" stroke-width="6.4" d="M2 17h6l4-11 7 20 4-9h7"/><path fill="none" stroke="#46f4da" stroke-width="3.8" d="M2 17h6l4-11 7 20 4-9h7"/>';
export const network =
  '<path fill="none" stroke-width="4.6" d="M16 11v5M6 22v-6h20v6"/><path fill="none" stroke="#fff8df" stroke-width="2" d="M16 11v5M6 22v-6h20v6"/><path fill="#ffbd48" d="M10 2h12v9H10Z"/><path fill="#46f4da" d="M1 21h10v9H1Z"/><path fill="#b39aff" d="M21 21h10v9H21Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M13 5h4"/>';
export const globe =
  '<circle cx="16" cy="16" r="13.5" fill="#69cbff"/><path fill="#46f4da" stroke="none" d="M7 7q5-4 9-3l1 5-5 2v4l-5 1-3-1q0-5 3-8ZM19 15l6-2 3 3q0 5-4 8l-4-2Z"/><path fill="#3777ee" stroke="none" d="M9 26q3-4 7-1l2 3q-5 1-9-2Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M20 6q3 1 4.5 3.5"/>';
export const cloud =
  '<path fill="#69cbff" d="M8 26q-7 0-7-6.5T8 13q1-8 8.5-8t8.5 7q6 .5 6 7t-6.5 7Z"/><path fill="#3777ee" stroke="none" d="M4 23q12 2 24-7 3 8-4 8.5H8q-2.5 0-4-1.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M11 13q1-4 5-4"/>';
export const cloudDownload =
  '<g transform="translate(0 -3)"><path fill="#69cbff" d="M8 26q-7 0-7-6.5T8 13q1-8 8.5-8t8.5 7q6 .5 6 7t-6.5 7Z"/><path fill="#3777ee" stroke="none" d="M4 23q12 2 24-7 3 8-4 8.5H8q-2.5 0-4-1.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M11 12q1-3 4-3"/></g><path fill="#ffbd48" d="M13 14h6v7h5l-8 9-8-9h5Z"/>';
export const logIn =
  '<path fill="#7352df" d="M14 2h12q3 0 3 3v22q0 3-3 3H14Z"/><path fill="#b39aff" stroke="none" d="M15.5 3.5H22V28.5h-6.5Z"/><path fill="#ffbd48" d="M10 9l9 7-9 7v-4H1v-6h9Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M4 15h5"/>';
export const logOut =
  '<path fill="#7352df" d="M18 2H6Q3 2 3 5v22q0 3 3 3h12Z"/><path fill="#b39aff" stroke="none" d="M10 3.5h6.5v25H10Z"/><path fill="#ff7389" d="M21 9l10 7-10 7v-4h-9v-6h9Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M14.5 15h6"/>';
export const zap =
  '<path fill="#ffbd48" d="M19 1 4 18h9l-2 13 17-18H18Z"/><path fill="#ff693b" stroke="none" d="M13 28l1.7-10L26 14.3Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M11 13.5 15 9"/>';
export const book =
  '<path fill="#69cbff" d="M16 7Q10 2 2 4v21q8-2 14 3Z"/><path fill="#46f4da" d="M16 7q6-5 14-3v21q-8-2-14 3Z"/><path fill="#119bae" stroke="none" d="M17 27V18l12-5v11q-7-1.5-12 3Z"/><path fill="none" stroke-width="2" d="M6 11q3 0 6 1.5M6 17q3 0 6 1.5"/>';
export const mail =
  '<path fill="#69cbff" d="M4 5h24q3 0 3 3v16q0 3-3 3H4q-3 0-3-3V8q0-3 3-3Z"/><path fill="#3777ee" stroke="none" d="M2.5 24.5 16 14l13.5 10.5q-.5 1.2-2 1.2h-23q-1.5 0-2-1.2Z"/><path fill="#fff8df" d="M3 6l13 11L29 6Z"/>';
export const inbox =
  '<path fill="#b39aff" d="M7 4h18l6 14v8q0 3-3 3H4q-3 0-3-3v-8Z"/><path fill="#7352df" d="M1 18h8l2 5h10l2-5h8v8q0 3-3 3H4q-3 0-3-3Z"/><path fill="#ffbd48" stroke="none" d="M13 7h6v5h4l-7 7-7-7h4Z"/>';
export const sliders =
  '<path fill="none" stroke-width="5.2" d="M3 7h26"/><path fill="none" stroke="#69cbff" stroke-width="2.6" d="M3 7h26"/><path fill="none" stroke-width="5.2" d="M3 16h26"/><path fill="none" stroke="#69cbff" stroke-width="2.6" d="M3 16h26"/><path fill="none" stroke-width="5.2" d="M3 25h26"/><path fill="none" stroke="#69cbff" stroke-width="2.6" d="M3 25h26"/><circle cx="21" cy="7" r="3.7" fill="#ffbd48"/><circle cx="10" cy="16" r="3.7" fill="#ff7389"/><circle cx="20" cy="25" r="3.7" fill="#46f4da"/>';
export const bug =
  '<path fill="none" stroke-width="2.8" d="M7 10 3 7m4 10H2m5 6-4 4M25 10l4-3m-4 10h5m-5 6 4 4"/><path fill="none" stroke="#46f4da" stroke-width="1.3" d="M7 10 3 7m4 10H2m5 6-4 4M25 10l4-3m-4 10h5m-5 6 4 4"/><circle cx="16" cy="8" r="5.5" fill="#119bae"/><path fill="#46f4da" d="M16 10q9 0 9 9t-9 11q-9-2-9-11t9-9Z"/><path fill="#119bae" stroke="none" d="M16 11q8 0 8 8t-8 9.8Z"/><path fill="none" stroke-width="1.8" d="M16 11v18"/>';
export const clock =
  '<circle cx="16" cy="16" r="13.5" fill="#69cbff"/><circle cx="16" cy="16" r="9.8" fill="#fff8df" stroke="none"/><path fill="none" stroke-width="2.8" d="M16 9v7.5l5 3"/>';
export const timer =
  '<path fill="#ff7389" d="M12 1h8v5h-8Z"/><circle cx="16" cy="18" r="12.5" fill="#ff7389"/><circle cx="16" cy="18" r="9" fill="#fff8df" stroke="none"/><path fill="none" stroke-width="2.8" d="M16 12v6.5l4 2.5"/>';
export const history =
  '<path fill="none" stroke-width="6" d="M5 9a13 13 0 1 1-2 8"/><path fill="none" stroke="#ffbd48" stroke-width="3.4" d="M5 9a13 13 0 1 1-2 8"/><path fill="#ffbd48" d="M2 3v10h10Z"/><path fill="none" stroke-width="5" d="M16 9.5v7l5 3"/><path fill="none" stroke="#69cbff" stroke-width="2.8" d="M16 9.5v7l5 3"/>';
export const wrench =
  '<path fill="#69cbff" d="M29 8a8.5 8.5 0 0 1-11 10L9 28.5a4 4 0 0 1-6-5.5L13.5 14A8.5 8.5 0 0 1 24 3l-5 5 1 4 4 1Z"/><path fill="#3777ee" stroke="none" d="M28.5 10.5a7.5 7.5 0 0 1-11 6L8 27.5a3 3 0 0 1-4 0L15 17q6 .5 13.5-6.5Z"/><circle cx="6.5" cy="25.5" r="1.3" fill="#101b32" stroke="none"/>';
export const newspaper =
  '<path fill="#b39aff" d="M22 9h8v16q0 3-3 3h-5Z"/><path fill="#fff8df" d="M4 3h18q2 0 2 2v20q0 3 3 3H5q-3 0-3-3V5q0-2 2-2Z"/><path fill="#ff7389" stroke="none" d="M6 7h13v6H6Z"/><path fill="none" stroke-width="2" d="M6.5 17h12m-12 5h12"/>';
export const user =
  '<path fill="#ff693b" d="M5 29q0-11 11-11t11 11q0 1-1 1H6q-1 0-1-1Z"/><circle cx="16" cy="10" r="7.5" fill="#ffbd48"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M12.5 9q.5-3 3.5-3"/>';
export const userPlus =
  '<path fill="#119bae" d="M1 29q0-11 11-11t11 11q0 1-1 1H2q-1 0-1-1Z"/><circle cx="12" cy="10" r="7.5" fill="#46f4da"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M8.5 9q.5-3 3.5-3"/><path fill="none" stroke-width="5.4" d="M25.5 11v9m-4.5-4.5h9"/><path fill="none" stroke="#ffbd48" stroke-width="2.8" d="M25.5 11v9m-4.5-4.5h9"/>';
export const userMinus =
  '<path fill="#119bae" d="M1 29q0-11 11-11t11 11q0 1-1 1H2q-1 0-1-1Z"/><circle cx="12" cy="10" r="7.5" fill="#46f4da"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M8.5 9q.5-3 3.5-3"/><path fill="none" stroke-width="5.4" d="M21 15.5h9"/><path fill="none" stroke="#ff7389" stroke-width="2.8" d="M21 15.5h9"/>';
export const crown =
  '<path fill="#ffbd48" d="M3 26 1 8l8 6 7-11 7 11 8-6-2 18Z"/><path fill="#ff693b" stroke="none" d="M4.5 24.5 4 20q14 2 25-9l-1.5 13.5Z"/><circle cx="16" cy="18.5" r="2.4" fill="#46f4da"/><circle cx="8" cy="19.5" r="1.5" fill="#ff7389"/><circle cx="24" cy="19.5" r="1.5" fill="#ff7389"/>';
export const cpu =
  '<path fill="none" stroke-width="3.6" d="M10 2v28M16 2v28M22 2v28M2 10h28M2 16h28M2 22h28"/><path fill="none" stroke="#ffbd48" stroke-width="1.5" d="M10 2.5v27M16 2.5v27M22 2.5v27M2.5 10h27M2.5 16h27M2.5 22h27"/><path fill="#46f4da" d="M8 6h16q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V8q0-2 2-2Z"/><path fill="#119bae" stroke="none" d="M8 24.5 24.5 8v16.5Z"/><path fill="#101b32" d="M12 12h8v8h-8Z"/>';
export const send =
  '<path fill="#69cbff" d="M30 2 1 13l10 5 5 12Z"/><path fill="#3777ee" stroke="none" d="M28 4.5 16 27l-4-9.5Z"/><path fill="none" stroke-width="1.8" d="M28.5 3.5 11 18"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M7 13.5l8-3"/>';
export const trophy =
  '<path fill="none" stroke-width="5" d="M8 7H3q0 8 7 9M24 7h5q0 8-7 9"/><path fill="none" stroke="#ff693b" stroke-width="2.2" d="M8 7H3q0 8 7 9M24 7h5q0 8-7 9"/><path fill="#ff693b" d="M13 18h6l1 7h3v5H9v-5h3Z"/><path fill="#ffbd48" d="M7 2h18v8q0 10-9 11Q7 20 7 10Z"/><path fill="#ff693b" stroke="none" d="M18 3.5h5.5V10q0 7.5-5.5 9.2Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M10.5 6v5"/>';
export const medal =
  '<path fill="#69cbff" d="M7 1h7l5 11-7 3Z"/><path fill="#ff7389" d="M25 1h-7l-5 11 7 3Z"/><circle cx="16" cy="20" r="10" fill="#ffbd48"/><path fill="#ff693b" stroke="none" d="M25 18a9 9 0 0 1-17.5 5q9 3 17.5-5Z"/><path fill="#fff8df" d="M16 14l1.8 3.8 4 .5-3 2.9.8 4.1-3.6-2-3.6 2 .8-4.1-3-2.9 4-.5Z"/>';
export const award =
  '<path fill="#ff7389" d="M9 17l-3 14 10-5 10 5-3-14Z"/><path fill="#d93d5c" stroke="none" d="M16 18h6l2.5 10.5L16 24.3Z"/><circle cx="16" cy="12" r="10.5" fill="#ffbd48"/><circle cx="16" cy="12" r="7" fill="#ff693b" stroke="none"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M9.5 12q0-6 6-6.5"/><path fill="#fff8df" stroke="none" d="M16 7.5l1.5 3 3.3.4-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.4Z"/>';
export const image =
  '<path fill="#69cbff" d="M5 3h22q3 0 3 3v20q0 3-3 3H5q-3 0-3-3V6q0-3 3-3Z"/><circle cx="22" cy="10" r="3.3" fill="#ffbd48" stroke="none"/><path fill="#46f4da" d="M3 24l9-11 8 9 4-4 5 5v3q0 2-2 2H5q-2 0-2-2Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M6 7h6"/>';
export const images =
  '<path fill="#b39aff" d="M9 1h19q3 0 3 3v17q0 3-3 3H9Z"/><path fill="#69cbff" d="M4 7h18q3 0 3 3v17q0 3-3 3H4q-3 0-3-3V10q0-3 3-3Z"/><circle cx="18.5" cy="13" r="2.7" fill="#ffbd48" stroke="none"/><path fill="#46f4da" d="M2 26l7-9 6 7 4-4 5 5v2q0 2-2 2H4q-2 0-2-2Z"/>';
export const film =
  '<path fill="#b39aff" d="M4 4h24q3 0 3 3v18q0 3-3 3H4q-3 0-3-3V7q0-3 3-3Z"/><path fill="#7352df" stroke="none" d="M9 27V22L23 5h5q2 0 2 2v18q0 2-2 2Z"/><path fill="#101b32" d="M9 5h14v22H9Z"/><path fill="none" stroke-width="3.2" d="M5 9v.1M5 16v.1M5 23v.1M27 9v.1M27 16v.1M27 23v.1"/><path fill="#ffbd48" stroke="none" d="M13 11v10l8-5Z"/>';
export const clapperboard =
  '<path fill="#b39aff" d="M2 13h28v14q0 3-3 3H5q-3 0-3-3Z"/><path fill="#7352df" stroke="none" d="M4 28.5 28.5 15V27q0 1.5-1.5 1.5Z"/><path fill="#fff8df" d="M1 7 28 1l1.5 6L2.5 13Z"/><path fill="none" stroke-width="3" d="M9 5.5l4 4.5M18 3.5l4 4.5"/><path fill="#ffbd48" stroke="none" d="M13 17v9l7-4.5Z"/>';
export const building =
  '<path fill="#69cbff" d="M5 2h15q2 0 2 2v26H3V4q0-2 2-2Z"/><path fill="#b39aff" d="M22 12h7q1 0 1 1v17h-8Z"/><path fill="#ffbd48" d="M10 23h5v7h-5Z"/><path fill="none" stroke-width="3.2" d="M8 8h.1M12.5 8h.1M17 8h.1M8 13h.1M12.5 13h.1M17 13h.1M8 18h.1M17 18h.1M26 17h.1M26 22h.1"/>';
export const terminal =
  '<path fill="#b39aff" d="M4 3h24q3 0 3 3v20q0 3-3 3H4q-3 0-3-3V6q0-3 3-3Z"/><path fill="#101b32" d="M4 9h24v17H4Z"/><path fill="none" stroke="#46f4da" stroke-width="2.8" d="M9 13l5 4.5L9 22"/><path fill="none" stroke="#ffbd48" stroke-width="2.8" d="M17 22h6"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5 6h5"/>';
export const key =
  '<path fill="#ff693b" d="M15 13h15v6h-3v5h-5v-5h-7Z"/><circle cx="10" cy="16" r="8.7" fill="#ffbd48"/><circle cx="9" cy="16" r="2.9" fill="#101b32"/><path fill="#ffbd48" stroke="none" d="M17 14.5h11.5v1.7H17Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M4.5 14q1-3.5 4-4.5"/>';
export const hardDrive =
  '<path fill="#69cbff" d="M2 18 6 5h20l4 13v9H2Z"/><path fill="#3777ee" d="M2 17h28v9q0 2-2 2H4q-2 0-2-2Z"/><circle cx="24" cy="22.5" r="2.1" fill="#46f4da" stroke="none"/><path fill="none" stroke="#fff8df" stroke-width="2" d="M6 22.5h8"/>';
export const database =
  '<path fill="#3777ee" d="M3 7v18q0 5 13 5t13-5V7Z"/><path fill="#69cbff" stroke="none" d="M4.3 13q2.7 4 11.7 4t11.7-4v5q-2.7 4-11.7 4T4.3 18Z"/><path fill="#46f4da" d="M16 2q13 0 13 5t-13 5T3 7t13-5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M8 7q2-2 7-2"/>';
export const megaphone =
  '<path fill="#ff693b" d="M7 19h7l2 9q0 2-2 2h-3q-1.5 0-2-1.5Z"/><path fill="#ffbd48" d="M10 10 25 2v24l-15-6H5q-4 0-4-5t4-5Z"/><path fill="#ff693b" stroke="none" d="M11 18.5 23.5 14v9.8Z"/><path fill="#ff7389" d="M25 2q3 0 3 12t-3 12-3-12 3-12Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5 13h5"/>';
export const cart =
  '<path fill="none" stroke-width="5.2" d="M1 4h5l4 17h16"/><path fill="none" stroke="#b39aff" stroke-width="2.4" d="M1.5 4H6l4 17h15.5"/><path fill="#ffbd48" d="M7 8h23l-3 11H10Z"/><path fill="#ff693b" stroke="none" d="M11 17.5 28 10.5l-2 7Z"/><circle cx="12" cy="27" r="3" fill="#46f4da"/><circle cx="24" cy="27" r="3" fill="#46f4da"/>';
export const bag =
  '<path fill="#ff7389" d="M5 10h22l2 17q0 3-3 3H6q-3 0-3-3Z"/><path fill="#d93d5c" stroke="none" d="M17 11.5h8.8L27.5 27q0 1.5-1.5 1.5h-9Z"/><path fill="none" stroke-width="4.8" d="M10.5 14V9q0-6.5 5.5-6.5T21.5 9v5"/><path fill="none" stroke="#ffbd48" stroke-width="2.2" d="M10.5 14V9q0-6.5 5.5-6.5T21.5 9v5"/>';
export const store =
  '<path fill="#fff8df" d="M4 13h24v14q0 3-3 3H7q-3 0-3-3Z"/><path fill="#69cbff" d="M8 18h7v7H8Z"/><path fill="#ff693b" d="M18 18h6v12h-6Z"/><path fill="#ff7389" d="M5 3h22l4 10q0 4-3.8 4T23.5 14q0 3-3.7 3T16 14q0 3-3.7 3T8.5 14q0 3-3.7 3T1 13Z"/><path fill="#fff8df" stroke="none" d="M11 4h4l-.7 10q-.5 2-2.3 2T9.5 14Z"/><path fill="#fff8df" stroke="none" d="M20 4h4l1.5 9-1 1.5Z"/>';
export const share =
  '<path fill="none" stroke-width="5" d="M9 16 23 7M9 16l14 9"/><path fill="none" stroke="#fff8df" stroke-width="2.2" d="M9 16 23 7M9 16l14 9"/><circle cx="8" cy="16" r="5.5" fill="#46f4da"/><circle cx="24" cy="7" r="5" fill="#ffbd48"/><circle cx="24" cy="25" r="5" fill="#ff7389"/>';
export const flag =
  '<path fill="none" stroke-width="5.2" d="M6 3v27"/><path fill="none" stroke="#fff8df" stroke-width="2.4" d="M6 3.5v26"/><path fill="#ff7389" d="M7 4q6-4 11 0t11 0v14q-6 4-11 0T7 18Z"/><path fill="#d93d5c" stroke="none" d="M8.5 17V13q5 2 10-1t9-2v7q-5 2.5-9.5-1T8.5 17Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M10 6.5q3-1.5 5-.5"/>';
export const eye =
  '<path fill="#fff8df" d="M1 16Q7 5 16 5t15 11q-6 11-15 11T1 16Z"/><circle cx="16" cy="16" r="7" fill="#69cbff"/><circle cx="16" cy="16" r="3.5" fill="#101b32" stroke="none"/><circle cx="18" cy="14" r="1.3" fill="#fff8df" stroke="none"/>';
export const eyeOff =
  '<path fill="#fff8df" d="M1 16Q7 5 16 5t15 11q-6 11-15 11T1 16Z"/><circle cx="16" cy="16" r="7" fill="#69cbff"/><circle cx="16" cy="16" r="3.5" fill="#101b32" stroke="none"/><circle cx="18" cy="14" r="1.3" fill="#fff8df" stroke="none"/><path fill="none" stroke-width="5.6" d="M5 4l22 24"/><path fill="none" stroke="#ff7389" stroke-width="3" d="M5 4l22 24"/>';
export const lock =
  '<path fill="none" stroke-width="6" d="M9 16v-6q0-7 7-7t7 7v6"/><path fill="none" stroke="#fff8df" stroke-width="2.9" d="M9 16v-6q0-7 7-7t7 7v6"/><path fill="#ffbd48" d="M6 14h20q2 0 2 2v12q0 2-2 2H6q-2 0-2-2V16q0-2 2-2Z"/><path fill="#ff693b" stroke="none" d="M5.5 26q14 0 21-10v12q0 .7-.7.7H6.2q-.7 0-.7-.7Z"/><path fill="none" stroke-width="3.6" d="M16 20.5v4"/>';
export const pencil =
  '<path fill="#ffbd48" d="M22 2q2-2 4 0l4 4q2 2 0 4L12 28l-10 2 2-10Z"/><path fill="#ff693b" stroke="none" d="M27.5 11 12 26.5 9 23.5 24.5 8Z"/><path fill="#ff7389" d="M22 2q2-2 4 0l4 4q2 2 0 4l-3 3-8-8Z"/><path fill="#fff8df" d="M4 20l8 8-10 2Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M9.5 17.5l7-7"/>';
export const scale =
  '<path fill="none" stroke-width="5" d="M16 4v23M5 8h22M9 28.5h14"/><path fill="none" stroke="#ffbd48" stroke-width="2.4" d="M16 4v23M5 8h22M9 28.5h14"/><path fill="#46f4da" d="M6 9l5 10q0 4-5 4t-5-4Z"/><path fill="#b39aff" d="M26 9l5 10q0 4-5 4t-5-4Z"/>';
export const flame =
  '<path fill="#ff693b" d="M17 1q1 6 6 10t5 9q0 11-12 11T4 20q0-6 4-10 1 4 4 5Q11 6 17 1Z"/><path fill="#ffbd48" stroke="none" d="M16.5 14q1 4 3.5 6t2 4.5q-1 5-6 5t-6-5.5q0-3 2.5-5 .5 2 2 2.5 0-4 2-7.5Z"/>';
export const rocket =
  '<path fill="#ff693b" d="M8 20q-6 1-6 10 9 0 10-6Z"/><path fill="#ff7389" d="M12 11q-7-1-10 7l7 1ZM21 20q1 7-7 10l-1-7Z"/><path fill="#fff8df" d="M30 2q-13-1-20 13l-2 4 5 5 4-2Q31 15 30 2Z"/><path fill="#69cbff" stroke="none" d="M29 5q0 9-12.5 16L13 22.5l-2.5-2.5Q22 17 29 5Z"/><circle cx="20.5" cy="11.5" r="3.2" fill="#3777ee"/>';
export const lightbulb =
  '<path fill="#ffbd48" d="M16 1q11 0 11 10 0 5-3 8t-3 5H11q0-2-3-5t-3-8Q5 1 16 1Z"/><path fill="#ff693b" stroke="none" d="M20 22.5q0-2 3-5t2.5-7.5Q23 17 11.5 20q1 1.5 1 2.5Z"/><path fill="#b39aff" d="M11 23h10v4q0 4-5 4t-5-4Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M9 10q1-4 5-5"/>';
export const volume =
  '<path fill="#46f4da" d="M2 11h6l9-8v26l-9-8H2Z"/><path fill="#119bae" stroke="none" d="M3.5 19.5 15.5 13v12.8l-7-6.3Z"/><path fill="none" stroke-width="5.4" d="M22 11q3 5 0 10"/><path fill="none" stroke="#ffbd48" stroke-width="2.8" d="M22 11q3 5 0 10"/><path fill="none" stroke-width="5.4" d="M26.5 7q5 9 0 18"/><path fill="none" stroke="#69cbff" stroke-width="2.8" d="M26.5 7q5 9 0 18"/>';
export const volumeOff =
  '<path fill="#46f4da" d="M2 11h6l9-8v26l-9-8H2Z"/><path fill="#119bae" stroke="none" d="M3.5 19.5 15.5 13v12.8l-7-6.3Z"/><path fill="none" stroke-width="5.4" d="M22 12l7 8m0-8-7 8"/><path fill="none" stroke="#ff7389" stroke-width="2.8" d="M22 12l7 8m0-8-7 8"/>';
export const folder =
  '<path fill="#b39aff" d="M2 26V7q0-3 3-3h7l4 4h11q3 0 3 3v15q0 3-3 3H5q-3 0-3-3Z"/><path fill="#46f4da" d="M2 13h28v13q0 3-3 3H5q-3 0-3-3Z"/><path fill="#119bae" stroke="none" d="M3.5 25q16 0 25-10v11q0 1.5-1.5 1.5H5q-1.5 0-1.5-1.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M6 16.5h8"/>';
export const folderPlus =
  '<path fill="#b39aff" d="M2 26V7q0-3 3-3h7l4 4h11q3 0 3 3v15q0 3-3 3H5q-3 0-3-3Z"/><path fill="#46f4da" d="M2 13h28v13q0 3-3 3H5q-3 0-3-3Z"/><path fill="#119bae" stroke="none" d="M3.5 25q16 0 25-10v11q0 1.5-1.5 1.5H5q-1.5 0-1.5-1.5Z"/><path fill="none" stroke-width="5.4" d="M16 16v9m-4.5-4.5h9"/><path fill="none" stroke="#ffbd48" stroke-width="2.8" d="M16 16v9m-4.5-4.5h9"/>';
export const folderSearch =
  '<path fill="#b39aff" d="M2 26V7q0-3 3-3h7l4 4h11q3 0 3 3v15q0 3-3 3H5q-3 0-3-3Z"/><path fill="#46f4da" d="M2 13h28v13q0 3-3 3H5q-3 0-3-3Z"/><path fill="#119bae" stroke="none" d="M3.5 25q16 0 25-10v11q0 1.5-1.5 1.5H5q-1.5 0-1.5-1.5Z"/><path fill="none" stroke-width="5.6" d="M24.5 25.5 29 30"/><path fill="none" stroke="#ffbd48" stroke-width="3" d="M25 26l4 4"/><circle cx="20" cy="21" r="6" fill="#fff8df"/><circle cx="20" cy="21" r="3.5" fill="#69cbff" stroke="none"/>';
export const archive =
  '<path fill="#fff8df" d="M4 11h24v16q0 3-3 3H7q-3 0-3-3Z"/><path fill="#ffbd48" d="M3 3h26q1 0 1 1v8H2V4q0-1 1-1Z"/><path fill="#ff693b" stroke="none" d="M3.5 8h25v2.5h-25Z"/><path fill="none" stroke-width="3.6" d="M12 18h8"/>';
export const compass =
  '<circle cx="16" cy="16" r="13.5" fill="#b39aff"/><circle cx="16" cy="16" r="10" fill="#fff8df" stroke="none"/><path fill="#ff7389" d="M22.5 9.5 18.5 18 13.5 14Z"/><path fill="#69cbff" d="M9.5 22.5 13.5 14l5 4Z"/>';
export const bot =
  '<path fill="none" stroke-width="4" d="M16 9V4"/><circle cx="16" cy="4" r="2.7" fill="#ff7389"/><path fill="#b39aff" d="M4 15H1v8h3M28 15h3v8h-3"/><path fill="#69cbff" d="M8 8h16q4 0 4 4v13q0 4-4 4H8q-4 0-4-4V12q0-4 4-4Z"/><path fill="#101b32" d="M8 13h16v7H8Z"/><circle cx="12" cy="16.5" r="1.9" fill="#46f4da" stroke="none"/><circle cx="20" cy="16.5" r="1.9" fill="#46f4da" stroke="none"/><path fill="none" stroke-width="2.2" d="M12 24.5h8"/>';
export const file =
  '<path fill="#fff8df" d="M7 1h13l7 7v20q0 3-3 3H7q-3 0-3-3V4q0-3 3-3Z"/><path fill="#69cbff" d="M20 1l7 7h-7Z"/><path fill="none" stroke-width="2.2" d="M9 14h13M9 19h13M9 24h8"/><path fill="none" stroke="#b39aff" stroke-width="2.6" d="M9.5 8h5"/>';
export const scroll =
  '<path fill="#fff8df" d="M8 2h17q4 0 4 5h-5v18q0 5-4 5H8q4 0 4-5V7q0-5-4-5Z"/><path fill="#ffbd48" d="M8 2q4 0 4 5v2H4V7q0-5 4-5ZM8 30q-5 0-5-5h13q0 5 4 5Z"/><path fill="none" stroke-width="2.2" d="M16 11h4m-4 5h4m-4 5h4"/>';
export const save =
  '<path fill="#b39aff" d="M5 2h18l7 7v18q0 3-3 3H5q-3 0-3-3V5q0-3 3-3Z"/><path fill="#7352df" stroke="none" d="M4 28 28.5 12v15q0 1.5-1.5 1.5H5Z"/><path fill="#69cbff" d="M9 2h12v8H9Z"/><path fill="#fff8df" d="M7 17h18v13H7Z"/><path fill="none" stroke-width="2" d="M11 21.5h10m-10 4h6M17.5 4.5v2.5"/>';
export const phone =
  '<path fill="#46f4da" d="M8 2l5 7-3 4q2 6 9 9l4-3 7 5q-1 7-7 6Q4 26 2 9 1 3 8 2Z"/><path fill="#119bae" stroke="none" d="M28.5 25q-1 4.5-5.5 3.6Q12 26 6 17q5 7 13 7l4-3Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5.5 9q0-2.5 2-3.5"/>';
export const party =
  '<path fill="#b39aff" d="M2 30 10 10l12 12Z"/><path fill="#ffbd48" stroke="none" d="M6.5 19l2-5 9.5 9.5-5 2ZM4 25l1.2-3 5 5-3 1.2Z"/><path fill="none" stroke-width="5" d="M17 13q-1-6 3-9"/><path fill="none" stroke="#ff7389" stroke-width="2.4" d="M17 13q-1-6 3-9"/><path fill="none" stroke-width="5" d="M21 17q5-4 9 0"/><path fill="none" stroke="#46f4da" stroke-width="2.4" d="M21 17q5-4 9 0"/><circle cx="26" cy="7" r="2.6" fill="#ffbd48"/><circle cx="12" cy="4" r="2" fill="#69cbff"/><circle cx="28" cy="25" r="2" fill="#ff693b"/>';
export const listChecks =
  '<path fill="none" stroke-width="5.2" d="M2.5 8l3 3L11 5M2.5 23l3 3 5.5-6"/><path fill="none" stroke="#46f4da" stroke-width="2.6" d="M2.5 8l3 3L11 5M2.5 23l3 3 5.5-6"/><path fill="none" stroke-width="5.8" d="M17 8h12M17 23h12"/><path fill="none" stroke="#69cbff" stroke-width="3.2" d="M17 8h12M17 23h12"/>';
export const list =
  '<circle cx="5" cy="7" r="2.9" fill="#ffbd48"/><circle cx="5" cy="16" r="2.9" fill="#ff7389"/><circle cx="5" cy="25" r="2.9" fill="#46f4da"/><path fill="none" stroke-width="5.6" d="M13 7h16M13 16h16M13 25h16"/><path fill="none" stroke="#69cbff" stroke-width="3" d="M13 7h16M13 16h16M13 25h16"/>';
export const mapPin =
  '<path fill="#ff7389" d="M16 1q11 0 11 11 0 8-11 19Q5 20 5 12 5 1 16 1Z"/><path fill="#d93d5c" stroke="none" d="M25.5 10q1 8-9.5 18.7Q11 24 8.5 19 20 20 25.5 10Z"/><circle cx="16" cy="12" r="4.4" fill="#fff8df"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M9 10q1-4 5-5"/>';
export const map =
  '<path fill="#46f4da" d="M2 6l9-3 10 4 9-3v22l-9 3-10-4-9 3Z"/><path fill="#119bae" stroke="none" d="M11.5 4.5 20.5 8v19.3l-9-3.7Z"/><path fill="none" stroke-width="1.6" d="M11 3.5v21M21 7.5v21"/><path fill="#ff7389" d="M16 7q6 0 6 6 0 4-6 9-6-5-6-9 0-6 6-6Z"/><circle cx="16" cy="13" r="2" fill="#fff8df" stroke="none"/>';
export const music =
  '<path fill="none" stroke-width="6" d="M11 24V6l16-3v18"/><path fill="none" stroke="#b39aff" stroke-width="3.2" d="M11 24V6l16-3v18"/><path fill="none" stroke-width="5.4" d="M11 9l16-3"/><path fill="none" stroke="#b39aff" stroke-width="4.2" d="M11 8.5l16-3"/><circle cx="8" cy="25" r="4.9" fill="#ff7389"/><circle cx="24" cy="22" r="4.9" fill="#ffbd48"/>';
export const headphones =
  '<path fill="none" stroke-width="6.4" d="M5 20v-4Q5 4 16 4t11 12v4"/><path fill="none" stroke="#b39aff" stroke-width="3.6" d="M5 20v-4Q5 4 16 4t11 12v4"/><path fill="#46f4da" d="M2 17h5q3 0 3 3v7q0 3-3 3H5q-3 0-3-3Z"/><path fill="#46f4da" d="M30 17h-5q-3 0-3 3v7q0 3 3 3h2q3 0 3-3Z"/><path fill="#119bae" stroke="none" d="M3.5 24h5v3q0 1.5-1.5 1.5H5q-1.5 0-1.5-1.5ZM28.5 24h-5v3q0 1.5 1.5 1.5h2q1.5 0 1.5-1.5Z"/>';
export const mic =
  '<path fill="none" stroke-width="5" d="M6 14q0 10 10 10t10-10M16 24v5M10 29.5h12"/><path fill="none" stroke="#ffbd48" stroke-width="2.3" d="M6 14q0 10 10 10t10-10M16 24v5M10 29.5h12"/><path fill="#ff7389" d="M16 1q6 0 6 6v7q0 6-6 6t-6-6V7q0-6 6-6Z"/><path fill="#d93d5c" stroke="none" d="M16 2.5q4.5 0 4.5 4.5v7q0 4.5-4.5 4.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M13 7v3"/>';
export const bomb =
  '<path fill="none" stroke-width="4.6" d="M20 9q3-7 8-4"/><path fill="none" stroke="#fff8df" stroke-width="2" d="M20 9q3-7 8-4"/><circle cx="13" cy="19" r="11.5" fill="#3777ee"/><path fill="#69cbff" stroke="none" d="M4 17q1-7 9-8.2 8 .2 9.8 8.2Q14 11 4 17Z"/><circle cx="28" cy="5" r="2.8" fill="#ffbd48"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M7.5 17q1-3 4-4"/>';
export const crosshair =
  '<circle cx="16" cy="16" r="11" fill="#ff7389"/><circle cx="16" cy="16" r="6.8" fill="#101b32"/><path fill="none" stroke-width="5" d="M16 1v9M16 22v9M1 16h9M22 16h9"/><path fill="none" stroke="#fff8df" stroke-width="2.4" d="M16 2v7M16 23v7M2 16h7M23 16h7"/><circle cx="16" cy="16" r="2.4" fill="#ffbd48" stroke="none"/>';
export const target =
  '<circle cx="15" cy="17" r="13" fill="#ff7389"/><circle cx="15" cy="17" r="9" fill="#fff8df" stroke="none"/><circle cx="15" cy="17" r="5.5" fill="#ff7389" stroke="none"/><path fill="none" stroke-width="4" d="M15 17 26 6"/><path fill="#ffbd48" d="M22 6l5-5 1 4 3 1-5 5h-4Z"/>';
export const factory =
  '<path fill="#b39aff" d="M22 2h6l2 16H20Z"/><path fill="#69cbff" d="M2 14l9-5v6l9-6v6h10v15H2Z"/><path fill="#3777ee" stroke="none" d="M3.5 24h25v4.5h-25Z"/><path fill="none" stroke-width="3.4" d="M8 21h3m4 0h3m4 0h3"/>';
export const landmark =
  '<path fill="#ffbd48" d="M16 1l14 8v4H2V9Z"/><path fill="#ff693b" stroke="none" d="M4 11.5 28 9.7v1.8Z"/><path fill="#fff8df" d="M5 13h5v12H5ZM13.5 13h5v12h-5ZM22 13h5v12h-5Z"/><path fill="#b39aff" d="M2 25h28v5H2Z"/>';
export const mountain =
  '<path fill="#3777ee" d="M12 28 21 9l10 19Z"/><path fill="#69cbff" d="M1 28 12 4l12 24Z"/><path fill="#fff8df" d="M12 4l5 10-3 2-2-2-2 2-3-1Z"/>';
export const orbit =
  '<circle cx="16" cy="16" r="7" fill="#ffbd48"/><path fill="#ff693b" stroke="none" d="M22 14q0 7.3-6.5 7.7-3 0-4.5-2.2Q18 20 22 14Z"/><g transform="rotate(-25 16 16)"><path fill="none" stroke-width="5" d="M9 13.5Q1 15 1.5 17.5 4 20.5 16 20.5t14.5-3Q31 15 23 13.5"/><path fill="none" stroke="#b39aff" stroke-width="2.4" d="M9 13.5Q1 15 1.5 17.5 4 20.5 16 20.5t14.5-3Q31 15 23 13.5"/></g><circle cx="27" cy="6" r="2.6" fill="#46f4da"/>';
export const pill =
  '<g transform="rotate(45 16 16)"><path fill="#ff7389" d="M16 8h7q8 0 8 8t-8 8h-7Z"/><path fill="#fff8df" d="M16 8H9q-8 0-8 8t8 8h7Z"/><path fill="#d93d5c" stroke="none" d="M17.5 19h11.7q-1.5 3.5-6.2 3.5h-5.5Z"/><path fill="none" stroke="#69cbff" stroke-width="1.8" d="M6 13.5q1-1.5 4-1.5"/></g>';
export const radar =
  '<circle cx="16" cy="16" r="13.5" fill="#119bae"/><circle cx="16" cy="16" r="10" fill="#101b32" stroke="none"/><path fill="none" stroke="#119bae" stroke-width="1.8" d="M16 9.5a6.5 6.5 0 1 0 6.5 6.5"/><path fill="#46f4da" d="M16 16 22 5a13 13 0 0 1 6 7Z"/><circle cx="11" cy="19" r="1.8" fill="#ffbd48" stroke="none"/><circle cx="16" cy="16" r="1.8" fill="#46f4da" stroke="none"/>';
export const skull =
  '<path fill="#fff8df" d="M16 2q13 0 13 13 0 6-5 8v6H8v-6q-5-2-5-8Q3 2 16 2Z"/><path fill="#b39aff" stroke="none" d="M27 14q-1 7-6 8.5v5h-4V23Q25 21 27 14Z"/><circle cx="10.5" cy="15" r="3.4" fill="#101b32" stroke="none"/><circle cx="21.5" cy="15" r="3.4" fill="#101b32" stroke="none"/><path fill="none" stroke-width="2.2" d="M16 19.5v1M13 25.5v3M19 25.5v3"/>';
export const snowflake =
  '<path fill="none" stroke-width="5.4" d="M16 3v26M4.7 9.5l22.6 13M27.3 9.5l-22.6 13"/><path fill="none" stroke="#69cbff" stroke-width="2.8" d="M16 3v26M4.7 9.5l22.6 13M27.3 9.5l-22.6 13"/><path fill="none" stroke-width="3.9" d="M12.5 5.5 16 9l3.5-3.5M12.5 26.5 16 23l3.5 3.5"/><path fill="none" stroke="#fff8df" stroke-width="1.9" d="M12.5 5.5 16 9l3.5-3.5M12.5 26.5 16 23l3.5 3.5"/>';
export const train =
  '<path fill="#ff7389" d="M10 2h12q6 0 6 6v14q0 4-4 4H8q-4 0-4-4V8q0-6 6-6Z"/><path fill="#69cbff" d="M8 7h16v8H8Z"/><path fill="#d93d5c" stroke="none" d="M5.5 21.5h21q0 3-2.5 3H8q-2.5 0-2.5-3Z"/><circle cx="10" cy="19.5" r="1.9" fill="#ffbd48" stroke="none"/><circle cx="22" cy="19.5" r="1.9" fill="#ffbd48" stroke="none"/><path fill="none" stroke-width="2.6" d="M9 26l-4 4.5M23 26l4 4.5"/>';
export const truck =
  '<path fill="#ffbd48" d="M1 6h18v18H1Z"/><path fill="#ff693b" stroke="none" d="M2.5 17h15v5.5h-15Z"/><path fill="#69cbff" d="M19 11h6l6 7v6H19Z"/><path fill="#fff8df" stroke="none" d="M21.5 13.5H24l3 4h-5.5Z"/><circle cx="8" cy="25" r="3.9" fill="#b39aff"/><circle cx="24" cy="25" r="3.9" fill="#b39aff"/>';
export const columns =
  '<path fill="#69cbff" d="M4 3h10v26H4q-2 0-2-2V5q0-2 2-2Z"/><path fill="#b39aff" d="M18 3h10q2 0 2 2v22q0 2-2 2H18Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5 7h5M21 7h5"/>';
export const handshake =
  '<path fill="#69cbff" d="M1 8l6-3 5 4-5 11-6-1Z"/><path fill="#ff7389" d="M31 8l-6-3-5 4 5 11 6-1Z"/><path fill="#ffbd48" d="M7 9l7-2 3 2 7-1 3 10-9 8q-3 2-5-1l-8-7Z"/><path fill="none" stroke-width="2" d="M17 9l-5 5q2 3 6-1l7 6M14 21l3 3"/>';
export const heart =
  '<path fill="#ff7389" d="M16 29Q1 19 1 11q0-8 7.5-8Q14 3 16 8q2-5 7.5-5Q31 3 31 11q0 8-15 18Z"/><path fill="#d93d5c" stroke="none" d="M16 27.2Q6 20.5 3.5 14.5 18 24 29.4 9.5 30 18 16 27.2Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5.5 10q.3-3 3.2-3.5"/>';
export const shapes =
  '<path fill="#ffbd48" d="M16 1l7 12H9Z"/><circle cx="8.5" cy="23.5" r="6.5" fill="#46f4da"/><path fill="#b39aff" d="M19 17h11v13H19Z"/>';
export const sofa =
  '<path fill="#b39aff" d="M8 5h16q4 0 4 4v10H4V9q0-4 4-4Z"/><path fill="#7352df" d="M4 13q3 0 3 3v3h18v-3q0-3 3-3t3 3v7q0 3-3 3H4q-3 0-3-3v-7q0-3 3-3Z"/><path fill="none" stroke-width="3" d="M6 26.5V29m20-2.5V29"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M9 9h6"/>';
export const coins =
  '<circle cx="20" cy="12" r="10.5" fill="#ff693b"/><circle cx="20" cy="12" r="7.5" fill="#ffbd48" stroke="none"/><circle cx="11" cy="20" r="10.5" fill="#ffbd48"/><circle cx="11" cy="20" r="7" fill="#ff693b" stroke="none"/><path fill="none" stroke="#fff8df" stroke-width="2.6" d="M11 16v8"/>';
export const grid =
  '<path fill="#46f4da" d="M3 3h11v11H3Z"/><path fill="#ffbd48" d="M18 3h11v11H18Z"/><path fill="#b39aff" d="M3 18h11v11H3Z"/><path fill="#ff7389" d="M18 18h11v11H18Z"/>';
export const link =
  '<g transform="rotate(-45 16 16)"><path fill="none" stroke-width="6" d="M14 11H8q-6 0-6 5t6 5h6"/><path fill="none" stroke="#46f4da" stroke-width="3.4" d="M14 11H8q-6 0-6 5t6 5h6"/><path fill="none" stroke-width="6" d="M18 11h6q6 0 6 5t-6 5h-6"/><path fill="none" stroke="#ffbd48" stroke-width="3.4" d="M18 11h6q6 0 6 5t-6 5h-6"/><path fill="none" stroke-width="5.2" d="M11 16h10"/><path fill="none" stroke="#fff8df" stroke-width="2.6" d="M11 16h10"/></g>';
export const box =
  '<path fill="#ffbd48" d="M16 1l14 7v16l-14 7-14-7V8Z"/><path fill="#ff693b" stroke="none" d="M16.5 15.5 28.7 9.3v14L16.5 29.5Z"/><path fill="#fff8df" d="M16 1l14 7-14 7L2 8Z"/><path fill="#ff7389" d="M9 4.5 23 11.5v6l-4 2v-6L5 6.5Z"/><path fill="none" stroke-width="1.8" d="M16 20v10"/>';
export const infinity =
  '<path fill="none" stroke-width="6.4" d="M16 16q-4-6-8.5-6T2.5 16t5 6 8.5-6 8.5-6 5 6-5 6-8.5-6Z"/><path fill="none" stroke="#46f4da" stroke-width="3.8" d="M16 16q-4-6-8.5-6T2.5 16t5 6 8.5-6 8.5-6 5 6-5 6-8.5-6Z"/>';
export const barChart =
  '<path fill="#69cbff" d="M3 17h7v13H3Z"/><path fill="#ffbd48" d="M12.5 9h7v21h-7Z"/><path fill="#46f4da" d="M22 2h7v28h-7Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M15 12.5v5M24.5 5.5v6"/>';
export const mouse =
  '<path fill="#69cbff" d="M16 1q10 0 10 10v10q0 10-10 10T6 21V11Q6 1 16 1Z"/><path fill="#b39aff" d="M16 1q10 0 10 10v2H16Z"/><path fill="none" stroke-width="1.8" d="M6 13h20M16 2v11"/><path fill="#ffbd48" d="M14 6h4v6h-4Z"/>';
export const plug =
  '<path fill="none" stroke-width="5.4" d="M11 2v8M21 2v8"/><path fill="none" stroke="#fff8df" stroke-width="2.6" d="M11 3v7M21 3v7"/><path fill="none" stroke-width="5.4" d="M16 23v8"/><path fill="none" stroke="#b39aff" stroke-width="2.6" d="M16 23v7"/><path fill="#46f4da" d="M5 9h22v5q0 11-11 11T5 14Z"/><path fill="#119bae" stroke="none" d="M25.5 13q0 10.5-9.5 10.5-4 0-6.5-2Q20 20 25.5 13Z"/>';
export const bell =
  '<circle cx="16" cy="27" r="3.8" fill="#ff7389"/><path fill="#ffbd48" d="M16 2q9 0 9 10 0 7 4 11 0 2-2 2H5q-2 0-2-2 4-4 4-11Q7 2 16 2Z"/><path fill="#ff693b" stroke="none" d="M5 23.5Q20 22 23.5 12q0 7 3.5 11.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M10.5 11q.5-4 3.5-5"/>';
export const pin =
  '<path fill="none" stroke-width="4.8" d="M16 19v11"/><path fill="none" stroke="#fff8df" stroke-width="2.2" d="M16 19v10.5"/><path fill="#ff7389" d="M9 1h14v4l-2 1 1 7q4 2 4 7H6q0-5 4-7l1-7-2-1Z"/><path fill="#d93d5c" stroke="none" d="M17 2.5h4.5v1.6l-2.2 1.2 1.2 8.7q3.2 1.6 3.8 4.5H17Z"/>';
export const gitPullRequest =
  '<path fill="none" stroke-width="5" d="M8 11v11M24 21v-8q0-5-5-5h-4"/><path fill="none" stroke="#b39aff" stroke-width="2.4" d="M8 11v11M24 21v-8q0-5-5-5h-4"/><path fill="#b39aff" d="M17 3v10l-6-5Z"/><circle cx="8" cy="7" r="4.3" fill="#46f4da"/><circle cx="8" cy="25" r="4.3" fill="#46f4da"/><circle cx="24" cy="25" r="4.3" fill="#ffbd48"/>';
export const keyboard =
  '<path fill="#b39aff" d="M4 6h24q3 0 3 3v14q0 3-3 3H4q-3 0-3-3V9q0-3 3-3Z"/><path fill="#7352df" stroke="none" d="M2.5 21h27v2q0 1.5-1.5 1.5H4q-1.5 0-1.5-1.5Z"/><path fill="none" stroke-width="3" d="M7 11.5h.1M13 11.5h.1M19 11.5h.1M25 11.5h.1M7 16.5h.1M13 16.5h.1M19 16.5h.1M25 16.5h.1M11 21.5h10"/>';
export const pointer =
  '<path fill="#46f4da" d="M4 2l24 10-10 4-4 12Z"/><path fill="#119bae" stroke="none" d="M15 24.5 6.5 5l10.3 9.8Z"/>';
export const touch =
  '<path fill="#fff8df" d="M12 16V5q0-3 3-3t3 3v8l8 2q3 1 3 4l-2 8q-1 3-4 3h-7q-2 0-4-2l-7-8q0-4 4-3Z"/><path fill="#b39aff" stroke="none" d="M27.3 20l-1.8 6.5q-.7 2-2.5 2h-7q-1.5 0-3-1.5 10 1 14.3-7Z"/><path fill="none" stroke-width="4.6" d="M8 7q-2-4 2-6M22 7q2-4-2-6"/><path fill="none" stroke="#ffbd48" stroke-width="2" d="M8 7q-2-4 2-6M22 7q2-4-2-6"/>';
export const qr =
  '<path fill="#fff8df" d="M4 1h24q3 0 3 3v24q0 3-3 3H4q-3 0-3-3V4q0-3 3-3Z"/><path fill="none" stroke-width="2.6" d="M6 6h6v6H6ZM20 6h6v6h-6ZM6 20h6v6H6Z"/><path fill="none" stroke-width="2.6" d="M17 6v5M17 16h9M17 21v5M22 21h4v5"/>';
export const languages =
  '<path fill="#69cbff" d="M4 1h14q3 0 3 3v14q0 3-3 3H4q-3 0-3-3V4q0-3 3-3Z"/><path fill="#ffbd48" d="M14 11h14q3 0 3 3v14q0 3-3 3H14q-3 0-3-3V14q0-3 3-3Z"/><path fill="none" stroke-width="2.4" d="M16 26l5-11 5 11M18 22.5h6"/><path fill="none" stroke-width="2" d="M5 7h7M8.5 5v2q0 4-4 6"/>';
export const refresh =
  '<path fill="none" stroke-width="6" d="M5 14Q7 5 16 5q6 0 9 4"/><path fill="none" stroke="#46f4da" stroke-width="3.4" d="M5 14Q7 5 16 5q6 0 9 4"/><path fill="none" stroke-width="6" d="M27 18q-2 9-11 9-6 0-9-4"/><path fill="none" stroke="#ffbd48" stroke-width="3.4" d="M27 18q-2 9-11 9-6 0-9-4"/><path fill="#46f4da" d="M28 2v11H17Z"/><path fill="#ffbd48" d="M4 30V19h11Z"/>';
export const shuffle =
  '<path fill="none" stroke-width="5.8" d="M2 9h5q5 0 9 7t9 7"/><path fill="none" stroke="#46f4da" stroke-width="3.2" d="M2 9h5q5 0 9 7t9 7"/><path fill="none" stroke-width="5.8" d="M2 23h5q5 0 9-7t9-7"/><path fill="none" stroke="#ffbd48" stroke-width="3.2" d="M2 23h5q5 0 9-7t9-7"/><path fill="#46f4da" d="M23 17l8 6-8 6Z"/><path fill="#ffbd48" d="M23 3l8 6-8 6Z"/>';
export const repeat =
  '<path fill="none" stroke-width="5.8" d="M5 16v-3q0-6 6-6h12"/><path fill="none" stroke="#46f4da" stroke-width="3.2" d="M5 16v-3q0-6 6-6h12"/><path fill="none" stroke-width="5.8" d="M27 16v3q0 6-6 6H9"/><path fill="none" stroke="#ffbd48" stroke-width="3.2" d="M27 16v3q0 6-6 6H9"/><path fill="#46f4da" d="M22 1l8 6-8 6Z"/><path fill="#ffbd48" d="M10 19l-8 6 8 6Z"/>';
export const plane =
  '<path fill="#69cbff" d="M16 1q3 0 3 5v5l12 8v4l-12-4v6l4 3v3l-7-2-7 2v-3l4-3v-6L1 23v-4l12-8V6q0-5 3-5Z"/><path fill="#3777ee" stroke="none" d="M16 2.5q1.5.5 1.5 3.5v6l12 8v.8L17.5 17v9l4 3-5.5-1.5Z"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M14.7 6v5"/>';
export const wheel =
  '<circle cx="16" cy="16" r="14" fill="#ff7389"/><circle cx="16" cy="16" r="9.3" fill="#101b32"/><path fill="none" stroke-width="6" d="M6 14.5h20M16 17v9"/><path fill="none" stroke="#69cbff" stroke-width="3.4" d="M4.5 14.5h23M16 17v10"/><circle cx="16" cy="15.5" r="3.5" fill="#ffbd48"/>';
export const moon =
  '<path fill="#b39aff" d="M20 2Q12 7 14 15t15 7q-4 9-13 9Q2 30 2 16 3 3 20 2Z"/><path fill="#7352df" stroke="none" d="M5 22q10 5 21-.5-4 7.8-10.5 7.7Q8 28 5 22Z"/><path fill="#ffbd48" stroke="none" d="M25 3l1.3 3.2 3.2 1.3-3.2 1.3L25 12l-1.3-3.2-3.2-1.3 3.2-1.3Z"/>';
export const disco =
  '<path fill="none" stroke-width="3" d="M16 1v6"/><circle cx="16" cy="18" r="12.5" fill="#69cbff"/><path fill="#b39aff" stroke="none" d="M17 6.5q9 1 10.5 10H20q0-6-3-10ZM5 19h7q.5 6 3 10.3Q6.5 28 5 19Z"/><path fill="#ff7389" stroke="none" d="M20 19h7.3Q26 27.5 17.5 29.3 20 25 20 19Z"/><path fill="none" stroke-width="1.5" d="M4 18h24M16 6q-8 11 0 24M16 6q8 11 0 24"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M8 13q1-3 4-4.5"/>';
export const champagne =
  '<g transform="rotate(20 16 16)"><path fill="#fff8df" d="M12 1h8v9q4 3 4 8v10q0 3-3 3H11q-3 0-3-3V18q0-5 4-8Z"/><path fill="#46f4da" stroke="none" d="M9.5 18q0-4 4-7h5q4 3 4 7v9.7q0 1.8-1.5 1.8H11q-1.5 0-1.5-1.8Z"/><path fill="#ffbd48" d="M12 1h8v6h-8Z"/><path fill="#ff7389" d="M8 18h16v7H8Z"/></g>';
export const camera =
  '<path fill="#b39aff" d="M11 3h10l3 5h4q3 0 3 3v15q0 3-3 3H4q-3 0-3-3V11q0-3 3-3h4Z"/><path fill="#7352df" stroke="none" d="M2.5 23.5q18 1 27-11V26q0 1.5-1.5 1.5H4q-1.5 0-1.5-1.5Z"/><circle cx="16" cy="17.5" r="7" fill="#fff8df"/><circle cx="16" cy="17.5" r="4.5" fill="#3777ee" stroke="none"/><circle cx="15" cy="16" r="1.8" fill="#69cbff" stroke="none"/><circle cx="25.5" cy="12" r="1.5" fill="#ffbd48" stroke="none"/><path fill="none" stroke="#fff8df" stroke-width="1.65" d="M5 13v-1.5h3"/>';
export const hourglassHigh =
  '<path fill="#69cbff" d="M7 3h18v5q0 4-6 8 6 4 6 8v5H7v-5q0-4 6-8-6-4-6-8Z"/><path fill="#fff8df" stroke="none" d="M9.5 4.5h13V8q0 3-6.5 7-6.5-4-6.5-7ZM9.5 27.5h13V24q0-3-6.5-7-6.5 4-6.5 7Z"/><path fill="#ff693b" stroke="none" d="M9.5 7h13v1q0 3-6.5 7-6.5-4-6.5-7Z"/><path fill="#ffbd48" d="M5 1h22v4H5ZM5 27h22v4H5Z"/>';
export const hourglassMedium =
  '<path fill="#69cbff" d="M7 3h18v5q0 4-6 8 6 4 6 8v5H7v-5q0-4 6-8-6-4-6-8Z"/><path fill="#fff8df" stroke="none" d="M9.5 4.5h13V8q0 3-6.5 7-6.5-4-6.5-7ZM9.5 27.5h13V24q0-3-6.5-7-6.5 4-6.5 7Z"/><path fill="#ff693b" stroke="none" d="M11 10.5h10q-1 2-5 4.5-4-2.5-5-4.5ZM10 27v-1.5q6-4 12 0V27Z"/><path fill="#ffbd48" d="M5 1h22v4H5ZM5 27h22v4H5Z"/>';
export const hourglassLow =
  '<path fill="#69cbff" d="M7 3h18v5q0 4-6 8 6 4 6 8v5H7v-5q0-4 6-8-6-4-6-8Z"/><path fill="#fff8df" stroke="none" d="M9.5 4.5h13V8q0 3-6.5 7-6.5-4-6.5-7ZM9.5 27.5h13V24q0-3-6.5-7-6.5 4-6.5 7Z"/><path fill="#ff693b" stroke="none" d="M9.7 26.8V24q1-3 6.3-6 5.3 3 6.3 6v2.8Z"/><path fill="#ffbd48" d="M5 1h22v4H5ZM5 27h22v4H5Z"/>';
export const medal1 =
  '<path fill="#69cbff" d="M7 1h7l5 11-7 3Z"/><path fill="#ff7389" d="M25 1h-7l-5 11 7 3Z"/><circle cx="16" cy="19.5" r="11" fill="#ffbd48"/><path fill="#ff693b" stroke="none" d="M26 17a10 10 0 0 1-19.5 5q10 3.5 19.5-5Z"/><path fill="none" stroke-width="2.8" d="M13.5 16.5 17 14v11"/>';
export const medal2 =
  '<path fill="#69cbff" d="M7 1h7l5 11-7 3Z"/><path fill="#ff7389" d="M25 1h-7l-5 11 7 3Z"/><circle cx="16" cy="19.5" r="11" fill="#dbe6f5"/><path fill="#8fa3c4" stroke="none" d="M26 17a10 10 0 0 1-19.5 5q10 3.5 19.5-5Z"/><path fill="none" stroke-width="2.8" d="M12.5 17q1-3 4-3 3.5 0 3.5 2.7 0 2-7 7.8h7.5"/>';
export const medal3 =
  '<path fill="#69cbff" d="M7 1h7l5 11-7 3Z"/><path fill="#ff7389" d="M25 1h-7l-5 11 7 3Z"/><circle cx="16" cy="19.5" r="11" fill="#e8a06a"/><path fill="#a85f35" stroke="none" d="M26 17a10 10 0 0 1-19.5 5q10 3.5 19.5-5Z"/><path fill="none" stroke-width="2.8" d="M12.5 14.5h6.5l-3.5 4q4 0 4 3t-3.7 3q-2.5 0-3.5-1.7"/>';

// Illustrated enhancement badges from the PlayBound game page.
export const perkServer =
  "<g stroke=\"#101b32\" stroke-width=\"1.7\"><path d=\"M7 18v-4M24 18v-5\" stroke-width=\"3.6\"/><path d=\"M2 21l4-5h17l4 5v6l-2 2H4l-2-2Z\" fill=\"#2182cc\"/><rect x=\"2\" y=\"20\" width=\"25\" height=\"9\" rx=\"2.3\" fill=\"#46f4da\"/><path d=\"M4 27.8h21v-3l-10 1-6 2Z\" stroke=\"none\" fill=\"#119bae\"/><path d=\"M3 11l4-6h14.5l4 6v5l-2 2H5l-2-2Z\" fill=\"#3287c9\"/><rect x=\"3\" y=\"10\" width=\"22.5\" height=\"8.6\" rx=\"2.2\" fill=\"#69cbff\"/><path d=\"M5.6 9.4 7.8 6h6M5 21.7h7\" stroke=\"#fff8df\" stroke-width=\"1.4\"/><path d=\"M6.7 14.2H12M6.7 24.5H12\" stroke-width=\"2.1\"/><circle cx=\"21.6\" cy=\"24.5\" r=\"1.5\" fill=\"#101b32\" stroke=\"none\"/><circle cx=\"17.3\" cy=\"24.5\" r=\"1.4\" fill=\"#fff8df\" stroke=\"none\"/><path d=\"M18 1.8V16\" stroke-width=\"3.6\"/><path d=\"M18 3v12\" stroke=\"#fff8df\" stroke-width=\"1.6\"/><path d=\"M18 1.5q4-1 8 1.5l5 1-3 3 1 4q-3 1-6.5-1.5L18 9Z\" fill=\"#ff693b\"/><path d=\"M19 3q2-1 7 1.3l-7 2.2Z\" fill=\"#ffbd48\" stroke=\"none\"/></g>";
export const perkPad =
  "<g stroke=\"#101b32\" stroke-width=\"1.7\"><path d=\"M14 11C14 2 25 9 23 2\" stroke-width=\"4\"/><path d=\"M14 10C14 2 25 9 23 2\" stroke=\"#69cbff\" stroke-width=\"1.5\"/><g transform=\"rotate(-10 16 18)\"><path d=\"M2 24 4.6 13Q5.9 7 12 8.6l4 1 4-1q6-1.6 7.5 4.4L30 24q1.2 6.4-5.2 4.2l-5.1-5.7h-7.4l-5.1 5.7Q.8 30.4 2 24Z\" fill=\"#46f4da\"/><path d=\"m3 24.8 8-6h10l7.9 6.3q0 3.2-3.4 2.2l-5.2-5.8h-8.6l-5.2 5.8Q3 28.4 3 24.8\" stroke=\"none\" fill=\"#119bae\"/><path d=\"M6.7 12.4q1.4-3.5 5.1-2M4.1 22l-.4 1.9\" stroke=\"#fff8df\" stroke-width=\"1.5\"/><path d=\"M7 16.4h6.5m-3.2-3.2v6.4\" stroke-width=\"2.6\"/><circle cx=\"20.2\" cy=\"17.1\" r=\"2.2\" fill=\"#ffbd48\" stroke-width=\"1.4\"/><circle cx=\"24\" cy=\"13.1\" r=\"2.2\" fill=\"#ff7389\" stroke-width=\"1.4\"/></g><path d=\"m6 1 .9 3.1L10 5 6.9 6 6 9l-1-3-3-1 3-.9Z\" stroke=\"#ffbd48\" stroke-width=\"1\" fill=\"#ffbd48\"/></g>";
export const perkCloud =
  "<g stroke=\"#101b32\" stroke-width=\"1.7\"><path d=\"M7 23C-.5 22-1 12.3 6.7 10.6 9-1 23-1 25 10c8 0 8 13-1 13Z\" fill=\"#69cbff\"/><path d=\"M2.3 16.8q5 4.4 12 .2l14.9-2q1.1 7.2-7 7.2H8q-5 0-5.7-5.4Z\" fill=\"#2389cf\" stroke=\"none\"/><path d=\"M9.7 10.3q.8-4.5 6-5.3M4.2 15l1.1-1.2\" stroke=\"#fff8df\" stroke-width=\"1.95\"/><g transform=\"rotate(-9 18 21)\"><path d=\"M10 12h12l4 4v12l-1.6 1.6H10L8.5 28V13.5Z\" fill=\"#ffbd48\"/><path d=\"M11.8 12h9.6v6h-9.6Z\" fill=\"#ff693b\" stroke-width=\"1.3\"/><path d=\"M18.7 14v2.2\" stroke=\"#fff8df\" stroke-width=\"1.6\"/><path d=\"M12 29v-8h10.8v8Z\" fill=\"#fff8df\" stroke-width=\"1.5\"/><path d=\"M15 24h5\" stroke=\"#2389cf\" stroke-width=\"1.5\"/></g></g>";
export const perkPulse =
  "<g stroke=\"#101b32\" stroke-width=\"1.7\"><path d=\"M29 16a13 13 0 1 1-26 0 13 13 0 1 1 26 0Z\" fill=\"#ff693b\"/><circle cx=\"16\" cy=\"16\" r=\"10.8\" fill=\"#ffbd48\" stroke=\"none\"/><circle cx=\"16\" cy=\"16\" r=\"8.6\" fill=\"#d24029\" stroke=\"none\"/><path d=\"M6.3 11.8A10.6 10.6 0 0 1 16 5.3\" stroke=\"#fff8df\" stroke-width=\"1.7\"/><path d=\"M1.8 17H9l4.2-9.4L18 24.5l4-11.4 2.5 4h5.8\" stroke-width=\"5.2\"/><path d=\"M1.8 17H9l4.2-9.4L18 24.5l4-11.4 2.5 4h5.8\" stroke=\"#46f4da\" stroke-width=\"2.4\"/><path d=\"M9 17l4.2-9.4L15 14\" stroke=\"#fff8df\" stroke-width=\"1.7\"/></g>";
export const perkMac =
  "<g stroke=\"#101b32\" stroke-width=\"1.7\"><rect x=\"3\" y=\"4.2\" width=\"25\" height=\"19.5\" rx=\"2.6\" fill=\"#d9f4ff\"/><rect x=\"5.6\" y=\"7\" width=\"19.9\" height=\"13\" rx=\"1.4\" fill=\"#2389cf\" stroke-width=\"1.4\"/><path d=\"M6.5 18.9V8.2H22L12 19Z\" fill=\"#69cbff\" stroke=\"none\"/><path d=\"m8.5 13.1 3-3.1\" stroke=\"#fff8df\" stroke-width=\"1.6\"/><path d=\"M1.2 22.8h28.6l-2.6 4H4Z\" fill=\"#9cc2d9\"/><path d=\"M12.7 23.5h4.8\" stroke=\"#fff8df\" stroke-width=\"1.4\"/><circle cx=\"23.3\" cy=\"21.6\" r=\"7.8\" fill=\"#46f4da\"/><path d=\"M23.3 17v8.3m-3.5-3.5 3.5 3.9 3.5-3.9\" stroke-width=\"2.4\"/></g>";
