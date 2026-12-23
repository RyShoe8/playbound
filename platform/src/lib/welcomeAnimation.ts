/*
 * The home page streams in and its greeting starts animating before React has
 * hydrated it. When a session or filter update lands first, React discards that
 * server-rendered copy and builds a new one, which replayed the animation.
 * The script records when the first copy started; the replacement continues
 * from there. Later visits to Home within the same page load still play it.
 */
export type WelcomeStart = { heading: Element | null; time: number };
type WelcomeWindow = { __pbWelcome?: WelcomeStart };

export const WELCOME_START_SCRIPT = `document.addEventListener("animationstart",function s(e){
var h=e.target.parentElement;
if(e.animationName!=="pb-radio-print"||!h||e.target!==h.firstElementChild)return;
document.removeEventListener("animationstart",s);
var a=e.target.getAnimations&&e.target.getAnimations()[0];
window.__pbWelcome={heading:h,time:a&&a.startTime!=null?a.startTime:document.timeline?document.timeline.currentTime:0};
});`;

let mounted = false;

/** Call once when a greeting mounts. Only the first mount can be a replacement. */
export function continueWelcome(heading: HTMLElement) {
  if (mounted) return;
  mounted = true;
  const start = (window as WelcomeWindow).__pbWelcome;
  // Normal hydration keeps the same element, whose animation is already right.
  if (!start || start.heading === heading) return;
  for (const animation of heading.getAnimations?.({ subtree: true }) ?? []) {
    animation.startTime = start.time;
  }
}
