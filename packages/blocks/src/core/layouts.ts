// One collection, many presentations. Each layout is a component taking the same props.
import type { ComponentType } from "react";
import type { LayoutProps } from "./runtime.ts";

const layouts = new Map<string, ComponentType<LayoutProps>>();
export function registerLayout(name: string, layout: ComponentType<LayoutProps>): void { layouts.set(name, layout); }
export const layoutOf = (name: string) => layouts.get(name);
