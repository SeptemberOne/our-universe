import type { AmbientAssetStatus, AmbientMusicVisualState } from './ambientMusicLogic';

export interface AmbientMusicContextValue {
  isEnabled: boolean;
  isPlaying: boolean;
  preferredEnabled: boolean;
  isHydrated: boolean;
  assetStatus: AmbientAssetStatus;
  visualState: AmbientMusicVisualState;
  toggleMusic: () => Promise<AmbientAssetStatus>;
}
