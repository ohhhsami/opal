// A tap operates the microphone. On the whiteboard the same key can be held to pan.
import { getState } from "../state.ts";
import { setMuted, voiceNow } from "./voice.ts";

const controls = 'input, textarea, select, button, a[href], summary, audio[controls], video[controls], [role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="textbox"], [role="menuitem"], [role="slider"], [role="combobox"], [role="dialog"], [role="alertdialog"]';

function workspaceSpace(e: KeyboardEvent) {
  return e.key === " " && !e.defaultPrevented && !e.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
    && !getState().nav.overlay && !document.fullscreenElement
    && e.target instanceof HTMLElement && !e.target.isContentEditable && !e.target.closest(controls);
}

export function listenForMicSpace(setPanning?: (on: boolean) => void) {
  let held = false;
  let tap = false;
  const reset = () => {
    if (held) setPanning?.(false);
    held = false;
    tap = false;
  };
  const cancelTap = () => { tap = false; };
  const down = (e: KeyboardEvent) => {
    if (!workspaceSpace(e)) { cancelTap(); return; }
    const voice = voiceNow();
    const micOn = voice.status !== "off" && voice.status !== "closed";
    if (!setPanning && !micOn) return;
    e.preventDefault();
    if (e.repeat || held) return;
    if (setPanning) {
      held = true;
      tap = micOn;
      setPanning(true);
    } else setMuted(!voice.muted);
  };
  const up = (e: KeyboardEvent) => {
    if (e.code !== "Space" && e.key !== " ") return;
    const toggle = tap && workspaceSpace(e);
    reset();
    const voice = voiceNow();
    if (toggle && voice.status !== "off" && voice.status !== "closed") setMuted(!voice.muted);
  };
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("pointerdown", cancelTap, true);
  window.addEventListener("blur", reset);
  return () => {
    reset();
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("pointerdown", cancelTap, true);
    window.removeEventListener("blur", reset);
  };
}
