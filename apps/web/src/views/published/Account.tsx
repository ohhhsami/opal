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

/** Where publishing waits on an account: what signing in gives, and the button. Large in Published, compact in the share sheet. */
export function SignInInvite({ compact }: { compact?: boolean }) {
  return (
    <div className="sign-in-invite" data-compact={compact || undefined}>
      <div className="sign-in-art" aria-hidden>
        <span className="sign-in-page" />
        <span className="sign-in-page" />
        <span className="sign-in-page"><span className="sign-in-badge"><Icon name="globe" size={compact ? 13 : 16} /></span></span>
      </div>
      <h3 className="sign-in-title">Sign in to publish</h3>
      <p className="sign-in-line">{compact ? "Get a link to this page, private or public." : "Put pages online with a link, and show them in Everyone."}</p>
      <SignIn />
      <span className="sign-in-hint"><Icon name="key" size={13} />Passkey, new or returning</span>
    </div>
  );
}

/** The row in Settings. */
export function AccountRow() {
  const shelf = usePublishing((s) => s.shelf);
  useEffect(() => { void refresh(); }, []);
  const account = shelf?.account;
  return (
    <div id="setup-account" className="link">
      <div className="link-row">
        <span className="link-icon"><Icon name="user" size={18} /></span>
        <span className="link-what"><span className="link-name">Account</span><span className="link-state" data-state={account ? "ok" : undefined}>{account ? account.name : shelf && !shelf.network ? "Needs the cloud" : "Signed out"}</span></span>
        {account ? <button type="button" className="egg-button" onClick={() => void signOut()}>Sign out</button> : shelf?.network ? <SignIn /> : null}
      </div>
    </div>
  );
}
