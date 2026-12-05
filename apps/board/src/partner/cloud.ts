// Rupok Cloud for guests of the board (spec/partner-panel.md `lesson.share`,
// `lesson.open`; agent ops `cloud_share_lesson`, `cloud_open_lesson`): the
// teacher is asked in Rupok's own dialogs (consent.tsx), then cloud/share.ts
// does the work.
//
// What the teacher agreed to is kept on this device and is teacher only (an
// agent can't change it): which lessons were shared with which requester
// ("course37", "agent"), and the link, so `lesson.get` can report it.

import { createSignal } from "solid-js";
import { CloudError, explain } from "../cloud/api";
import {
  CloudLessonMissing, CloudSignInRequired, embedUrlOf, openCloudId, openCloudLesson, openTitle, signedInCloud, uploadOpenLesson, viewLink,
} from "../cloud/share";
import { revision, savedRevision, showToast } from "../state";
import { AskBusy, askOpen, askShare, promptSignIn } from "./consent";
import { choiceOf, setShareNoAsk } from "./prefs";
import { BridgeError, needsShareConsent } from "./protocol";

/** Who asks: a partner (by registry id and name) or the teacher's AI agent. */
export type Requester = { kind: "partner"; id: string; name: string } | { kind: "agent"; name: string };

const reqKey = (r: Requester) => (r.kind === "partner" ? r.id : "agent");

interface Shared { url: string; at: number }
type Approvals = Record<string, Record<string, Shared>>;
const KEY = "rupok.partners.shares.v1";

function load(): Approvals {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

const [approvals, setApprovals] = createSignal<Approvals>(typeof localStorage === "undefined" ? {} : load());

/** The link a requester got for a lesson (shared through lesson.share), or null. */
export function sharedWith(requester: string, cloudId: string | null): Shared | null {
  if (!cloudId) return null;
  return approvals()[requester]?.[cloudId] ?? null;
}

function remember(requester: string, cloudId: string, url: string) {
  const all = { ...approvals() };
  all[requester] = { ...(all[requester] ?? {}), [cloudId]: { url, at: Date.now() } };
  // Keep it small: the 200 most recent lessons per requester.
  const entries = Object.entries(all[requester]).sort((a, b) => b[1].at - a[1].at).slice(0, 200);
  all[requester] = Object.fromEntries(entries);
  setApprovals(all);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* storage unavailable: lasts for this page */ }
}

/** A Rupok Cloud failure as a bridge error the panel can read. */
export function cloudFailure(e: unknown): BridgeError {
  if (e instanceof BridgeError) return e;
  if (e instanceof CloudSignInRequired) return new BridgeError("cloud_signin_required", e.message);
  if (e instanceof CloudLessonMissing) return new BridgeError("not_found", e.message);
  if (e instanceof AskBusy) return new BridgeError("rate_limited", e.message);
  if (e instanceof CloudError) {
    if (e.isAuth) return new BridgeError("cloud_signin_required", explain(e));
    if (e.status === 404 || e.status === 410) return new BridgeError("not_found", explain(e));
    return new BridgeError("internal", explain(e));
  }
  return new BridgeError("internal", String((e as Error)?.message ?? e).slice(0, 300));
}

const whoOf = (r: Requester) => r.name;

/**
 * Share the open lesson: sign-in check, the teacher's consent (unless this
 * requester already has this lesson, or the teacher chose "Don't ask again"
 * for this partner), the upload if needed, then the view-and-copy link.
 */
export async function shareOpenLesson(r: Requester): Promise<{ cloudId: string; url: string; embedUrl: string }> {
  try {
    try {
      await signedInCloud();
    } catch (e) {
      if (e instanceof CloudSignInRequired) promptSignIn(whoOf(r));
      throw e;
    }
    const key = reqKey(r);
    const known = openCloudId();
    const approved = !!sharedWith(key, known);
    const noAsk = r.kind === "partner" && choiceOf(r.id).shareNoAsk === true;
    if (needsShareConsent({ noAsk, approved })) {
      const a = await askShare({
        title: openTitle(),
        who: whoOf(r),
        students: r.kind === "partner",
        noAskLabel: r.kind === "partner" ? `Don't ask again for ${r.name}` : null,
      });
      if (!a.ok) throw new BridgeError("declined", "The teacher did not share the lesson.");
      if (a.noAsk && r.kind === "partner") setShareNoAsk(r.id, true);
    }
    const { cloudId, uploaded } = await uploadOpenLesson();
    const link = await viewLink(cloudId);
    remember(key, cloudId, link.url);
    if (uploaded) showToast("The lesson is in your Rupok Cloud now: your edits keep the link up to date", 4000);
    showToast(`Shared “${openTitle()}” with ${whoOf(r)} (view only)`, 3600);
    return { cloudId, url: link.url, embedUrl: embedUrlOf(link.url) };
  } catch (e) {
    throw cloudFailure(e);
  }
}

/** Put the open lesson in the teacher's Rupok Cloud (agents: `cloud_upload_lesson`). */
export async function uploadForAgent(agent: string): Promise<{ cloudId: string; uploaded: boolean; title: string }> {
  try {
    const r = await uploadOpenLesson();
    if (r.uploaded) showToast(`${agent} put “${r.title}” in your Rupok Cloud`, 3600);
    return r;
  } catch (e) {
    if (e instanceof CloudSignInRequired) promptSignIn(agent);
    throw cloudFailure(e);
  }
}

/**
 * Open a cloud lesson for a requester. With unsaved changes on the board the
 * teacher is asked first (they are saved before the other lesson opens).
 */
export async function openForGuest(r: Requester, cloudId: string): Promise<{ cloudId: string; opened: boolean; title: string }> {
  try {
    if (openCloudId() === cloudId) return { cloudId, opened: false, title: openTitle() };
    const lib = await signedInCloud();
    if (revision() !== savedRevision()) {
      const n = await lib.api.node(cloudId).catch(() => null);
      const ok = await askOpen({ title: n?.lesson?.title || n?.name || "the lesson", current: openTitle(), who: whoOf(r) });
      if (!ok) throw new BridgeError("declined", "The teacher stayed on the open lesson.");
    }
    return await openCloudLesson(cloudId);
  } catch (e) {
    if (e instanceof CloudSignInRequired) promptSignIn(whoOf(r));
    throw cloudFailure(e);
  }
}
