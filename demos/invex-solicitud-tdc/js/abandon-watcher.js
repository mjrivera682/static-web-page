// Client-side abandonment detection (the journey cannot detect it on its own).
//
// Two triggers, at most one abandonment per pending step:
//   - inactivity: no interaction for `inactivityMs` while the application is open (steps 1-3 done, 4 pending)
//   - page exit:  the page is closed, reloaded or left with "back" (pagehide). Best effort: the browser may
//                 cut the request while the page unloads.
// Interacting again resets the inactivity timer; completing the next step re-arms detection for that step.

/**
 * @param {object} p
 * @param {number} p.inactivityMs
 * @param {boolean} p.onPageExit
 * @param {() => number|null} p.eligibleStep  last completed step when an abandonment may be sent, else null
 * @param {(reason: 'inactividad'|'salida') => Promise<unknown>} p.onAbandon
 * @param {() => number} [p.now]
 */
export function createAbandonWatcher({ inactivityMs, onPageExit, eligibleStep, onAbandon, now = () => Date.now() }) {
  let lastActivity = now();
  let sentForStep = null;
  let inFlight = false;

  function canSend() {
    const step = eligibleStep();
    if (step === null || step === undefined) return null;
    if (sentForStep === step || inFlight) return null;
    return step;
  }

  async function fire(reason) {
    const step = canSend();
    if (step === null) return false;
    inFlight = true;
    try {
      await onAbandon(reason);
      sentForStep = step;
      return true;
    } catch {
      return false; // not sent: a later trigger may try again
    } finally {
      inFlight = false;
    }
  }

  return {
    /** Any user interaction. */
    activity() { lastActivity = now(); },
    /** Call periodically (e.g. every second). Fires when the inactivity window has elapsed. */
    tick() {
      if (now() - lastActivity >= inactivityMs) return fire('inactividad');
      return Promise.resolve(false);
    },
    /** pagehide. */
    pageExit() { return onPageExit ? fire('salida') : Promise.resolve(false); },
    /** Presenter button or another path already sent the abandonment for this step. */
    markSent(step) { sentForStep = step; },
    /** Milliseconds left before the inactivity abandonment, or null when it cannot fire. */
    remainingMs() {
      if (canSend() === null) return null;
      return Math.max(0, inactivityMs - (now() - lastActivity));
    },
  };
}
