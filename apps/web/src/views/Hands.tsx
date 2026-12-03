// Setting hands up: you see what the camera sees, with your hand drawn on it, before anything follows it.
// The things a hand can say light up as you make them, so the sheet teaches by being tried.
import { Icon } from "@egg/blocks";
import type { Gesture, Handedness, LandmarkFrame } from "@egg/hands";
import { useEffect, useRef, useState } from "react";
import { calibrateHands, handsPointHand, handsVideo, onHandsFrame, parkHandsVideo, skipHandsSetup, startHandsNow, stopHands, swapHandJobs } from "../hands.ts";
import { go, useStore } from "../state.ts";
import { Sheet } from "./overlays.tsx";

/** One hand does it all: open it points, closed it acts. The other only points. Which is which is the owner's to swap. */
const moves = (points: Handedness): { gesture: Gesture; icon: string; label: string; does: string }[] => {
  const acts = points === "Right" ? "Left" : "Right";
  return [
    { gesture: "hover", icon: "hand", label: `${acts} hand, open`, does: "Move the highlight" },
    { gesture: "grab", icon: "grab", label: `${acts} fist`, does: "Move the card, or hold to press" },
    { gesture: "fist", icon: "pointer", label: `${points} fist`, does: "Move the highlight" },
    { gesture: "two-fists", icon: "zoom-in", label: "Both fists", does: "Zoom the canvas" },
  ];
};
const STEP = { "raise-right": ["1", "Raise your right hand"], "move-right": ["2", "Move it to your right"] } as const;
// Which of the 21 points of a hand are joined: the palm, then each finger.
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]] as const;

/** Draws the hands of a frame over the picture, matching how the picture is cropped to fill its box. */
function draw(canvas: HTMLCanvasElement, video: HTMLVideoElement, frame: LandmarkFrame, colour: string): void {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const vw = video.videoWidth || 16, vh = video.videoHeight || 10;
  const scale = Math.max(w / vw, h / vh);
  const ox = (w - vw * scale) / 2, oy = (h - vh * scale) / 2;
  for (const hand of frame.hands) {
    const at = (i: number) => [ox + hand.landmarks[i]!.x * vw * scale, oy + hand.landmarks[i]!.y * vh * scale] as const;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.strokeStyle = colour;
    ctx.beginPath();
    for (const [a, b] of BONES) { if (!hand.landmarks[a] || !hand.landmarks[b]) continue; ctx.moveTo(...at(a)); ctx.lineTo(...at(b)); }
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < hand.landmarks.length; i++) { ctx.beginPath(); ctx.arc(...at(i), i % 4 === 0 && i ? 4.5 : 3, 0, Math.PI * 2); ctx.fill(); }
  }
}

export function Hands() {
  const live = useStore((s) => s.handsLive);
  const on = useStore((s) => s.hands);
  const view = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [points, setPoints] = useState(handsPointHand);
  const seeing = live.status === "on" || live.status === "lost";

  // The camera's picture lives in this sheet while it is open, and goes back out of sight when it closes.
  useEffect(() => {
    const video = handsVideo();
    video.style.cssText = "";
    view.current?.prepend(video);
    return parkHandsVideo;
  }, []);
  // If the camera was allowed before, there is nothing to ask: show the picture at once.
  useEffect(() => {
    if (on) return;
    void navigator.permissions?.query({ name: "camera" as PermissionName }).then((p) => { if (p.state === "granted") startHandsNow(); }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!seeing) return;
    void navigator.mediaDevices?.enumerateDevices().then((all) => setCameras(all.filter((d) => d.kind === "videoinput" && d.deviceId))).catch(() => undefined);
  }, [seeing, live.camera]);
  useEffect(() => onHandsFrame((frame) => {
    if (canvas.current) draw(canvas.current, handsVideo(), frame, getComputedStyle(canvas.current).getPropertyValue("--egg-accent").trim() || "#4466dd");
  }), []);

  const blocked = /denied|notallowed|permission/i.test(live.detail ?? "");
  const step = live.step && live.step !== "done" ? STEP[live.step] : null;
  return (
    <Sheet title="Hands" wide>
      <div className="hands">
        <div className="hands-view" ref={view} data-live={seeing || undefined} data-mirror={live.mirror || undefined}>
          <canvas ref={canvas} />
          {seeing && <span className="hands-state" data-state={live.seen ? "on" : "lost"}>{live.seen ? "Hand seen" : "Show a hand"}</span>}
          {live.status === "starting" && <span className="hands-state" data-state="starting">Starting</span>}
          {live.status === "off" && (
            <div className="hands-empty">
              <span><Icon name="camera" size={26} /></span>
              <b>Move a highlight with your hand, and talk</b>
              <small>The picture stays on this computer</small>
              <button type="button" className="egg-button" data-tone="accent" onClick={() => startHandsNow()}>Turn on camera</button>
            </div>
          )}
          {live.status === "error" && (
            <div className="hands-empty">
              <span><Icon name="camera-off" size={26} /></span>
              <b>{blocked ? "The camera is blocked" : "No camera"}</b>
              <small>{blocked ? "Allow it from the address bar, then try again" : live.detail}</small>
              <button type="button" className="egg-button" data-tone="accent" onClick={() => startHandsNow()}>Try again</button>
            </div>
          )}
          {seeing && step && <div className="hands-step"><i>{step[0]}</i><span>{step[1]}</span><button type="button" className="egg-button" onClick={skipHandsSetup}>Skip</button></div>}
        </div>

        <div className="hands-moves">
          {moves(points).map((m) => <div key={m.gesture} className="hands-move" data-on={(seeing && live.gesture === m.gesture) || undefined}><Icon name={m.icon} size={20} /><b>{m.label}</b><span>{m.does}</span></div>)}
        </div>

        <div className="hands-foot">
          {cameras.length > 1 && <select aria-label="Camera" value={cameras.find((c) => c.label === live.camera)?.deviceId ?? ""} onChange={(e) => startHandsNow(e.target.value)}>{cameras.map((c) => <option key={c.deviceId} value={c.deviceId}>{c.label || "Camera"}</option>)}</select>}
          <button type="button" className="egg-button" onClick={() => setPoints(swapHandJobs())}><Icon name="arrow-up-down" size={14} />Swap hands</button>
          <span>
            {seeing && !step && <button type="button" className="egg-button" onClick={calibrateHands}>Set up again</button>}
            {on && <button type="button" className="egg-button" onClick={() => { stopHands(); go({ overlay: null }); }}>Turn off</button>}
            <button type="button" className="egg-button" data-tone="accent" onClick={() => go({ overlay: null })}>Done</button>
          </span>
        </div>
      </div>
    </Sheet>
  );
}
