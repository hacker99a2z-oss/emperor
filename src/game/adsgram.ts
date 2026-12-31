// AdsGram rewarded ads: https://docs.adsgram.ai/publisher/reward-interstitial-integration
const SDK_URL = "https://sad.adsgram.ai/js/sad.min.js";
const LOAD_TIMEOUT_MS = 12_000;

/** PLACEHOLDER: replace with the Reward block's own ID (digits only) from partner.adsgram.ai. */
export const ADSGRAM_REWARD_BLOCK_ID = "10482937";

let loading: Promise<void> | null = null;

/** Loads the SDK once; after a failure the next call tries again. */
export function loadAdsgram(): Promise<void> {
  if (window.Adsgram) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      loading = null;
      reject(new Error("AdsGram did not load"));
    };
    const timer = setTimeout(fail, LOAD_TIMEOUT_MS);
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

/** Shows a rewarded ad. True only when it was watched to the end; skipped, missing and failed ads are false. */
export async function showRewardAd(): Promise<boolean> {
  try {
    await loadAdsgram();
    // init returns the same controller for the same block, so calling it per ad is safe.
    const ads = window.Adsgram?.init({ blockId: ADSGRAM_REWARD_BLOCK_ID });
    if (!ads) return false;
    return (await ads.show()).done;
  } catch (reason) {
    console.warn("AdsGram ad was not completed", reason);
    return false;
  }
}
