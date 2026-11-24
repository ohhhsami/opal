// Behaviour is declared, never coded: an action names a function from the catalogue, and this runs it.
import type { EggRecord } from "@egg/schema";
import type { EggRuntime, SurfaceCtx } from "./runtime.ts";
import { resolve } from "./surface-model.ts";

type Action = { functionCall: { "@call": string; args?: Record<string, unknown> } };

export function runAction(action: Action | undefined, rt: EggRuntime, s: SurfaceCtx, record: EggRecord | null = s.record): void {
  if (!action) return;
  const { "@call": fn, args = {} } = action.functionCall;
  const recordId = resolve<string>(args.record, s.model) ?? record?.id;
  switch (fn) {
    case "open": return rt.open({ page: String(args.page) });
    case "openRecord": return recordId ? rt.open({ record: recordId }) : undefined;
    case "createRecord": return void rt.ops([{ op: "record.create", collection: String(args.collection), data: (args.data as Record<string, unknown>) ?? {} }]);
    case "setField": return recordId ? void rt.ops([{ op: "record.update", id: recordId, set: { [String(args.field)]: resolve(args.value, s.model) } }]) : undefined;
    case "runHatchling": return rt.ask(String(args.task), undefined, String(args.hatchling));
    case "openStage": return rt.open({ stage: true });
  }
}
