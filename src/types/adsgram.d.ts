// AdsGram SDK types, from https://docs.adsgram.ai/publisher/typescript
export interface ShowPromiseResult {
  done: boolean;
  description: string;
  state: "load" | "render" | "playing" | "destroy";
  error: boolean;
}

type BannerType = "RewardedVideo" | "FullscreenMedia";

interface AdsgramInitParams {
  blockId: string;
  debug?: boolean;
  debugConsole?: boolean;
  debugBannerType?: BannerType;
}

type EventType =
  | "onReward"
  | "onComplete"
  | "onStart"
  | "onSkip"
  | "onBannerNotFound"
  | "onNonStopShow"
  | "onTooLongSession"
  | "onError";

export interface AdController {
  show(): Promise<ShowPromiseResult>;
  addEventListener(event: EventType, handler: () => void): void;
  removeEventListener(event: EventType, handler: () => void): void;
  destroy(): void;
}

declare global {
  interface Window {
    Adsgram?: { init(params: AdsgramInitParams): AdController };
  }
}
