// Rupok's own dialogs for what a class platform or the teacher's AI asks of
// the teacher's Rupok Cloud (partner/cloud.ts): "Share this lesson?", "Open
// that lesson? (you have unsaved changes)", and "Sign in to Rupok Cloud".
// They are Rupok's, drawn by the board, never by the panel; on desktop the
// panel's webview hides while one is open (a modal; PartnerPanel.tsx).

import { Show, createSignal } from "solid-js";
import { LibDialog } from "../components/LibraryDialogs";
import { signIn } from "../cloud/account";
import { showToast } from "../state";

type Ask =
  | { kind: "share"; title: string; who: string; students: boolean; noAskLabel: string | null; done: (a: { ok: boolean; noAsk: boolean }) => void }
  | { kind: "open"; title: string; current: string; who: string; done: (ok: boolean) => void }
  | { kind: "signin"; who: string; done: () => void };

const [ask, setAsk] = createSignal<Ask | null>(null);

/** Another question is on screen: the caller answers "busy". */
export class AskBusy extends Error {
  constructor() {
    super("Rupok is already asking the teacher something; try again in a moment.");
  }
}

function open<T>(make: (done: (v: T) => void) => Ask): Promise<T> {
  if (ask()) return Promise.reject(new AskBusy());
  return new Promise<T>((resolve) => {
    setAsk(make((v) => {
      setAsk(null);
      resolve(v);
    }));
  });
}

/**
 * "Share '<title>' with <who> students (view only)?". `noAskLabel` adds the
 * "Don't ask again for <Partner>" choice (partners only). Resolves with the
 * teacher's answer.
 */
export function askShare(o: { title: string; who: string; students: boolean; noAskLabel: string | null }): Promise<{ ok: boolean; noAsk: boolean }> {
  return open((done) => ({ kind: "share", ...o, done }));
}

/** "Open '<title>'? Your changes to '<current>' are saved first." */
export function askOpen(o: { title: string; current: string; who: string }): Promise<boolean> {
  return open((done) => ({ kind: "open", ...o, done }));
}

/** "Sign in to Rupok Cloud" for <who>. Does not wait for the sign-in. */
export function promptSignIn(who: string) {
  if (ask()) return;
  void open<void>((done) => ({ kind: "signin", who, done }));
}

export function ConsentHost() {
  return (
    <Show when={ask()} keyed>
      {(a) => {
        if (a.kind === "share") return <ShareAsk a={a} />;
        if (a.kind === "open") return <OpenAsk a={a} />;
        return <SignInAsk a={a} />;
      }}
    </Show>
  );
}

function ShareAsk(props: { a: Extract<Ask, { kind: "share" }> }) {
  const a = props.a;
  const [noAsk, setNoAsk] = createSignal(false);
  const title = a.students ? `Share “${a.title}” with ${a.who} students (view only)?` : `Share “${a.title}” as a view-only link?`;
  return (
    <LibDialog icon="cloud" title={title} sub={a.students ? `${a.who} asked to show this lesson to your students.` : `${a.who} asked for a link to this lesson.`} width={560} onClose={() => a.done({ ok: false, noAsk: false })}>
      <div class="consent-body">
        <ul class="consent-list">
          <li>Students can view it, download a PDF and make their own copy. They can't change your lesson.</li>
          <li>The lesson goes to your Rupok Cloud if it is not there yet, and your edits keep it up to date.</li>
          <li>You can turn the link off any time in Share lesson.</li>
        </ul>
        <Show when={a.noAskLabel}>
          <label class="consent-check">
            <input type="checkbox" checked={noAsk()} onChange={(e) => setNoAsk(e.currentTarget.checked)} />
            <span>{a.noAskLabel}</span>
          </label>
        </Show>
      </div>
      <div class="actions">
        <div class="grow" />
        <button class="btn" onClick={() => a.done({ ok: false, noAsk: false })}>Not now</button>
        <button class="btn solid" data-autofocus onClick={() => a.done({ ok: true, noAsk: noAsk() })}>Share</button>
      </div>
    </LibDialog>
  );
}

function OpenAsk(props: { a: Extract<Ask, { kind: "open" }> }) {
  const a = props.a;
  return (
    <LibDialog icon="cloud" title={`Open “${a.title}”?`} sub={`${a.who} asked to open this lesson for the class.`} width={520} onClose={() => a.done(false)}>
      <div class="consent-body">
        <p class="consent-text">Your changes to “{a.current}” are saved first.</p>
      </div>
      <div class="actions">
        <div class="grow" />
        <button class="btn" onClick={() => a.done(false)}>Stay here</button>
        <button class="btn solid" data-autofocus onClick={() => a.done(true)}>Save and open</button>
      </div>
    </LibDialog>
  );
}

function SignInAsk(props: { a: Extract<Ask, { kind: "signin" }> }) {
  const a = props.a;
  const go = async () => {
    a.done();
    try {
      await signIn();
    } catch (e) {
      showToast(String((e as Error)?.message ?? e), 5000);
    }
  };
  return (
    <LibDialog icon="cloud" title="Sign in to Rupok Cloud" sub={`${a.who} needs your lesson in Rupok Cloud to share it with your students.`} width={500} onClose={() => a.done()}>
      <div class="consent-body">
        <p class="consent-text">Your lessons stay yours: students only get a view-only link you agree to.</p>
      </div>
      <div class="actions">
        <div class="grow" />
        <button class="btn" onClick={() => a.done()}>Not now</button>
        <button class="btn solid" data-autofocus onClick={() => void go()}>Sign in with Google</button>
      </div>
    </LibDialog>
  );
}
