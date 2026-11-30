// The owner's Egg account: where to sign in, register and sign out. One control, used in Settings, in Published and
// in the share sheet. Registering and signing in are the same step here: the page that opens does both.
import { Icon } from "@egg/blocks";
import { useEffect } from "react";
import { refresh, signIn, signOut, stopSignIn, usePublishing } from "./store.ts";

export function SignIn() {
  const signingIn = usePublishing((s) => s.signingIn);
  const at = usePublishing((s) => s.signInAt);
  if (at) return <a className="egg-button" data-tone="accent" href={at} target="_blank" rel="noreferrer">Open sign-in</a>;
  if (signingIn) return <button type="button" className="egg-button" onClick={stopSignIn}>Waiting. Cancel</button>;
  return <button type="button" className="egg-button" data-tone="accent" onClick={() => void signIn()}>Sign in</button>;
}

/** The row in Settings. */
export function AccountRow() {
  const shelf = usePublishing((s) => s.shelf);
  useEffect(() => { void refresh(); }, []);
  const account = shelf?.account;
  return (
    <div className="link">
      <div className="link-row">
        <span className="link-icon"><Icon name="user" size={18} /></span>
        <span className="link-what"><span className="link-name">Account</span><span className="link-state" data-state={account ? "ok" : undefined}>{account ? account.name : shelf && !shelf.network ? "Needs the cloud" : "Signed out"}</span></span>
        {account ? <button type="button" className="egg-button" onClick={() => void signOut()}>Sign out</button> : shelf?.network ? <SignIn /> : null}
      </div>
    </div>
  );
}
