// Renderers by block name. A block's schema lives in ../defs; its renderer registers here.
import type { Component } from "@egg/schema";
import type { ComponentType } from "react";

/** Props of the component being rendered, already validated against the block's schema. */
export type BlockProps<P = Record<string, unknown>> = { c: Component & P };
const renderers = new Map<string, ComponentType<BlockProps<any>>>();

export function registerBlock<P>(name: string, renderer: ComponentType<BlockProps<P>>): void { renderers.set(name, renderer); }
export const rendererOf = (name: string) => renderers.get(name);
export const renderedBlocks = () => [...renderers.keys()];
