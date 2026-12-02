// Simulated OTP: a 6-digit code shown in the presenter panel. No SMS is sent.

export function createOtp({ maxResends = 4, random = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0] } = {}) {
  let code = null;
  let sends = 0;
  const generate = () => String(random() % 1000000).padStart(6, '0');
  return {
    get code() { return code; },
    get sends() { return sends; },
    get remaining() { return Math.max(0, maxResends - sends); },
    /** First send and resends share the limit (the real form allows up to 4 codes). */
    send() {
      if (sends >= maxResends) return null;
      sends += 1;
      code = generate();
      return code;
    },
    verify(input) { return code !== null && String(input ?? '').replace(/\D/g, '') === code; },
  };
}
