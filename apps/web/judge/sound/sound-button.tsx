import { IconVolume, IconVolumeOff } from "@tabler/icons-react";
import { useEffect, useSyncExternalStore } from "react";
import { isSoundOn, listenForPresses, onSoundChange, setSoundOn } from "./sound.ts";

export function SoundButton() {
  const isOn = useSyncExternalStore(onSoundChange, isSoundOn);
  useEffect(listenForPresses, []);
  const Icon = isOn ? IconVolume : IconVolumeOff;
  return (
    <button type="button" className="icon-button" aria-label="Sound" aria-pressed={isOn} onClick={() => setSoundOn(!isOn)}>
      <Icon size={20} stroke={1.75} aria-hidden />
    </button>
  );
}
