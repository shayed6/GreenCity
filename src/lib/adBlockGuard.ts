declare global {
  interface Window {
    __gcAdScriptLoaded?: boolean;
    __gcAdScriptLoadedAt?: number;
  }
}

export type AdBlockReason = 'ok' | 'bait-hidden' | 'script-blocked' | 'timeout' | 'error';

export interface AdGuardResult {
  blocked: boolean;
  reason: AdBlockReason;
  checkedAt: number;
  baitBlocked: boolean;
  scriptBlocked: boolean;
  timedOut: boolean;
  messageBn: string;
}

const DEFAULT_SCRIPT_TIMEOUT_MS = 4000;
const PROBE_SCRIPT_ATTR = 'data-gc-ad-probe';

function waitFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let left = count;
    const step = () => {
      left -= 1;
      if (left <= 0) {
        resolve();
      } else {
        window.requestAnimationFrame(step);
      }
    };
    window.requestAnimationFrame(step);
  });
}

/**
 * Checks whether a cosmetic adblocker hides or removes classic ad-bait DOM elements.
 */
export async function checkBaitElement(): Promise<boolean> {
  if (typeof document === 'undefined' || !document.body) return false;

  const bait = document.createElement('div');
  bait.className = 'adsbox ad-banner pub_300x250 pub_300x250m text-ad textAd text_ad ad-placement ad-unit';
  bait.setAttribute('id', `gc-ad-bait-${Date.now()}`);
  bait.setAttribute('data-ad-slot', 'gc-reward-check');
  bait.setAttribute('aria-hidden', 'true');
  bait.innerHTML = '&nbsp;';
  bait.style.position = 'fixed';
  bait.style.left = '-9999px';
  bait.style.top = '-9999px';
  bait.style.width = '12px';
  bait.style.height = '12px';
  bait.style.pointerEvents = 'none';
  bait.style.opacity = '1';
  bait.style.display = 'block';
  bait.style.visibility = 'visible';

  document.body.appendChild(bait);
  try {
    await waitFrames(2);
    // Allow micro-delay for MutationObserver-based blockers
    await new Promise((r) => window.setTimeout(r, 40));

    if (!document.body.contains(bait)) {
      return true;
    }

    const style = window.getComputedStyle(bait);
    const hiddenByStyle =
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0' ||
      parseFloat(style.height || '0') === 0 ||
      parseFloat(style.width || '0') === 0;

    const collapsed =
      bait.offsetHeight === 0 ||
      bait.offsetWidth === 0 ||
      bait.clientHeight === 0 ||
      bait.clientWidth === 0 ||
      bait.getBoundingClientRect().height === 0;

    return hiddenByStyle || collapsed;
  } catch {
    return true;
  } finally {
    if (bait.parentNode) {
      bait.parentNode.removeChild(bait);
    }
  }
}

/**
 * Loads the same-origin `/ads.js` probe script with timeout and verifies execution flag.
 * Catches network blocking, uBlock surrogate empty stubs, and load timeouts.
 */
export function checkAdScript(timeoutMs = DEFAULT_SCRIPT_TIMEOUT_MS): Promise<{
  blocked: boolean;
  timedOut: boolean;
  errored: boolean;
}> {
  if (typeof document === 'undefined' || !document.head) {
    return Promise.resolve({ blocked: true, timedOut: false, errored: true });
  }

  return new Promise((resolve) => {
    let settled = false;
    const prevNodes = document.querySelectorAll(`script[${PROBE_SCRIPT_ATTR}]`);
    prevNodes.forEach((n) => n.parentNode?.removeChild(n));

    window.__gcAdScriptLoaded = false;
    window.__gcAdScriptLoadedAt = undefined;

    const script = document.createElement('script');
    script.async = true;
    script.setAttribute(PROBE_SCRIPT_ATTR, '1');
    script.src = `/ads.js?gc_probe=${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const cleanup = (timerId: number) => {
      window.clearTimeout(timerId);
      script.onload = null;
      script.onerror = null;
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const finish = (
      timerId: number,
      result: { blocked: boolean; timedOut: boolean; errored: boolean }
    ) => {
      if (settled) return;
      settled = true;
      cleanup(timerId);
      resolve(result);
    };

    const timerId = window.setTimeout(() => {
      finish(timerId, { blocked: true, timedOut: true, errored: false });
    }, timeoutMs);

    script.onload = () => {
      const executed = window.__gcAdScriptLoaded === true;
      finish(timerId, { blocked: !executed, timedOut: false, errored: !executed });
    };

    script.onerror = () => {
      finish(timerId, { blocked: true, timedOut: false, errored: true });
    };

    try {
      document.head.appendChild(script);
    } catch {
      finish(timerId, { blocked: true, timedOut: false, errored: true });
    }
  });
}

/**
 * Runs both bait-element and ad-script checks before any coin-earning action.
 * Never bans the user or deducts existing coins; simply reports whether earning is paused.
 */
export async function checkAdBlocker(options?: { timeoutMs?: number }): Promise<AdGuardResult> {
  const checkedAt = Date.now();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_SCRIPT_TIMEOUT_MS;

  try {
    const [baitBlocked, scriptRes] = await Promise.all([
      checkBaitElement(),
      checkAdScript(timeoutMs),
    ]);

    const blocked = baitBlocked || scriptRes.blocked;
    let reason: AdBlockReason = 'ok';
    let messageBn = '';

    if (scriptRes.timedOut) {
      reason = 'timeout';
      messageBn = 'অ্যাড লোড হতে সময় বেশি লাগছে বা ব্লক হয়েছে। কয়েন পেতে অ্যাডব্লকার বন্ধ করুন।';
    } else if (baitBlocked && scriptRes.blocked) {
      reason = 'script-blocked';
      messageBn = 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন (অ্যাড স্ক্রিপ্ট ও এলিমেন্ট ব্লক পাওয়া গেছে)।';
    } else if (baitBlocked) {
      reason = 'bait-hidden';
      messageBn = 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন (অ্যাড এলিমেন্ট লুকানো পাওয়া গেছে)।';
    } else if (scriptRes.blocked) {
      reason = 'script-blocked';
      messageBn = 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন (অ্যাড স্ক্রিপ্ট লোড হতে পারেনি)।';
    }

    return {
      blocked,
      reason,
      checkedAt,
      baitBlocked,
      scriptBlocked: scriptRes.blocked,
      timedOut: scriptRes.timedOut,
      messageBn,
    };
  } catch {
    return {
      blocked: true,
      reason: 'error',
      checkedAt,
      baitBlocked: false,
      scriptBlocked: true,
      timedOut: false,
      messageBn: 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন এবং আবার চেক করুন।',
    };
  }
}

export interface RewardAdLoadResult {
  ok: boolean;
  status: 'ready' | 'blocked' | 'timeout' | 'failed';
  guard: AdGuardResult;
  messageBn: string;
}

/**
 * Verifies ad availability before a rewarded ad is allowed to play and grant completion signal.
 */
export async function loadAndVerifyRewardedAd(timeoutMs = 5000): Promise<RewardAdLoadResult> {
  const guard = await checkAdBlocker({ timeoutMs });
  if (!guard.blocked) {
    return {
      ok: true,
      status: 'ready',
      guard,
      messageBn: 'বিজ্ঞাপন প্রস্তুত হয়েছে।',
    };
  }

  if (guard.timedOut) {
    return {
      ok: false,
      status: 'timeout',
      guard,
      messageBn: 'বিজ্ঞাপন লোড হতে টাইমআউট হয়েছে। কোনো কয়েন যোগ হয়নি এবং আপনার দিনের স্ক্র্যাচ নষ্ট হয়নি।',
    };
  }

  if (guard.reason === 'error') {
    return {
      ok: false,
      status: 'failed',
      guard,
      messageBn: 'বিজ্ঞাপন লোড ব্যর্থ হয়েছে। কোনো কয়েন যোগ হয়নি এবং আপনার দিনের স্ক্র্যাচ নষ্ট হয়নি।',
    };
  }

  return {
    ok: false,
    status: 'blocked',
    guard,
    messageBn: 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন। আপনার দিনের স্ক্র্যাচ নষ্ট হয়নি।',
  };
}
