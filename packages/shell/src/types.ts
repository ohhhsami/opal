export type ShellPath = "canvas" | "css3d" | "flat";

export type Stage = "egg" | "hatched" | "fledgling" | "flying" | "soaring";

export type RoomObject = {
  id: string;
  kind: "egg" | "module" | "hatchling";
  icon?: string;
  label: string;
  stage?: Stage;
  dot?: boolean;
  busy?: boolean;
};

export type Level = "room" | "module" | "page" | "record";

/** `beside` sits square to the camera at the right of the focus panel, which moves over to make room. */
export type Slot = "focus" | "left" | "right" | "peek" | "stage" | "beside" | "hidden";

export type TravelTarget = { level: Level; key: string };

export type Moment = { kind: "arrival" | "growth" | "first-launch"; object: string; key: string };

export const LEVELS: Level[] = ["room", "module", "page", "record"];

export const STAGES: Stage[] = ["egg", "hatched", "fledgling", "flying", "soaring"];
