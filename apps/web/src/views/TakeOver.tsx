// A cloud run asks the owner to take over its screen: a CAPTCHA, a sign-in (plan/09-cloud-halves.md). Open screen shows
// its computer full window, already in control. Done lets the run go on; Not done skips the step. Both are in the
// window's top bar too, so the owner answers where they are.
import { Icon, type Pressing } from "@egg/blocks";
import { approvalAnswers, TAKE_OVER } from "@egg/schema";
import { useState } from "react";
import { ComputerWindow } from "./Computer.tsx";

type Answer = (decision: "once" | "deny") => void;
/** The words the card in the owner's chat has too. */
const [DONE, NOT_DONE] = approvalAnswers({ action: TAKE_OVER }).map((a) => a.label);

function Answers({ k, answer, opened }: { k: Pressing; answer: Answer; opened: boolean }) {
  return <>
    <button type="button" className="egg-button" {...k.button("deny")} onClick={() => answer("deny")}>{NOT_DONE}</button>
    <button type="button" className="egg-button" data-tone={opened ? "accent" : undefined} {...k.button("once")} onClick={() => answer("once")}><Icon name="check" size={14} />{DONE}</button>
  </>;
}

export function TakeOver({ hatchling, name, k, answer }: { hatchling: string; name: string; k: Pressing; answer: Answer }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const show = () => { setOpen(true); setOpened(true); };
  const done: Answer = (decision) => { setOpen(false); answer(decision); };
  return <>
    <Answers k={k} answer={done} opened={opened} />
    <button type="button" className="egg-button" data-tone={opened ? undefined : "accent"} onClick={show}><Icon name="monitor" size={14} />Open screen</button>
    {open && <ComputerWindow hatchling={hatchling} name={name} taking close={() => setOpen(false)} answer={<Answers k={k} answer={done} opened />} />}
  </>;
}
