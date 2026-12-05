// Rupok Cloud sharing for the board's guests: a partner panel
// (`lesson.share`, `lesson.open`, spec/partner-panel.md) and the teacher's
// AI agent (`cloud_upload_lesson`, `cloud_share_lesson`, `cloud_open_lesson`,
// docs/agent-capabilities.md). Put the open lesson in Rupok Cloud, find or
// make its "can view and copy" link, open a cloud lesson by id, read one.
// The Share dialog (components/ShareDialog.tsx) uses the same upload.
//
// No consent here: the callers ask the teacher first (partner/cloud.ts).

import { cloud, cloudLibrary, initCloud, refreshUsage } from "./account";
import { CloudError, type Share } from "./api";
import type { CloudLibrary } from "./library";
import { adoptBoard, controllerRef, current, flush, notice, openLesson } from "../library/session";
import { LESSON_EXT, basename, isSpecial, stem } from "../library/paths";

/** The teacher is not signed in to Rupok Cloud. */
export class CloudSignInRequired extends Error {
  constructor() {
    super("Sign in to Rupok Cloud first (Settings → General → Rupok Cloud).");
    this.name = "CloudSignInRequired";
  }
}

/** A cloud lesson that this teacher can't open (not theirs, trashed, gone). */
export class CloudLessonMissing extends Error {
  constructor(message = "That lesson is not in your Rupok Cloud (it was deleted, is in the trash, or belongs to someone else).") {
    super(message);
    this.name = "CloudLessonMissing";
  }
}

/** The signed-in teacher's cloud library, or CloudSignInRequired. */
export async function signedInCloud(): Promise<CloudLibrary> {
  await initCloud();
  const lib = cloudLibrary();
  if (!lib) throw new CloudSignInRequired();
  return lib;
}

/** The open lesson's Rupok Cloud id, when it lives in the signed-in teacher's cloud. */
export function openCloudId(): string | null {
  const cur = current();
  const lib = cloudLibrary();
  if (!cur || !lib || cur.lib !== lib) return null;
  return cur.sync?.lessonId ?? null;
}

/** The board's lesson title (the file name). */
export const openTitle = () => controllerRef()?.board.title() || "Lesson";

/**
 * Make sure the open lesson is in the teacher's Rupok Cloud: a local lesson
 * is uploaded (same folders) and edited there from now on, as "Upload and
 * share" in the Share dialog does. A cloud lesson is saved first.
 */
export async function uploadOpenLesson(): Promise<{ cloudId: string; title: string; uploaded: boolean }> {
  const lib = await signedInCloud();
  const title = openTitle();
  const cur = current();
  if (cur && cur.lib === lib) {
    await flush();
    const id = current()?.sync?.lessonId ?? (await lib.node(cur.path))?.id;
    if (!id) throw new Error("The lesson is still on its way to Rupok Cloud. Try again in a moment.");
    return { cloudId: id, title, uploaded: false };
  }
  const rel = cur && !isSpecial(cur.path) ? cur.path : `${stem(basename(cur?.path ?? "")) || title}${LESSON_EXT}`;
  const dir = rel.split("/").slice(0, -1).join("/");
  const path = await lib.freeLessonPath(dir, stem(basename(rel)) || title);
  await adoptBoard(path, { lib, id: cur?.id, author: cur?.author, copiedFrom: cur?.copiedFrom });
  const node = await lib.node(path);
  if (!node) {
    // adoptBoard keeps a failed save as the Library's notice (out of space, offline…).
    const n = notice();
    throw new Error(n?.kind === "error" ? n.message : "The upload did not arrive. Check the connection and try again.");
  }
  void refreshUsage();
  return { cloudId: node.id, title, uploaded: true };
}

/**
 * The lesson's "can view and copy" link: students view it, download a PDF
 * and make their own copy; nobody can change the teacher's lesson. An
 * active one is reused.
 */
export async function viewLink(cloudId: string): Promise<Share & { url: string }> {
  const links = await cloud.shares(cloudId);
  const hit = links.find((s) => s.type === "link" && s.active && s.role === "copier" && typeof s.url === "string");
  if (hit) return hit as Share & { url: string };
  const s = await cloud.shareLink(cloudId, "copier");
  if (!s.url) throw new Error("Rupok Cloud did not return the link");
  return s as Share & { url: string };
}

/** The embeddable viewer for a share link (spec/partner-panel.md, "Student viewer embed"). */
export function embedUrlOf(shareUrl: string): string {
  try {
    const u = new URL(shareUrl);
    const token = u.pathname.split("/").filter(Boolean).pop() ?? "";
    return `${u.origin}/embed/?share=${encodeURIComponent(token)}`;
  } catch {
    return "";
  }
}

/** The Library path of a lesson in the teacher's own cloud, from its id. */
export async function cloudPathOf(lib: CloudLibrary, id: string): Promise<string> {
  const names: string[] = [];
  let at: string | null = id;
  for (let depth = 0; at && depth < 32; depth++) {
    let n;
    try {
      n = await lib.api.node(at);
    } catch (e) {
      if (e instanceof CloudError && (e.status === 403 || e.status === 404 || e.status === 410)) throw new CloudLessonMissing();
      throw e;
    }
    if (n.trashed_at) throw new CloudLessonMissing("That lesson is in your Rupok Cloud trash. Restore it first.");
    if (depth === 0 && n.kind !== "lesson") throw new CloudLessonMissing("That id is a folder, not a lesson.");
    names.unshift(n.kind === "lesson" ? n.name + LESSON_EXT : n.name);
    at = n.parent_id;
  }
  const path = names.join("/");
  // A lesson someone shared with the teacher is not in their own tree.
  if ((await lib.node(path))?.id !== id) throw new CloudLessonMissing();
  return path;
}

/** Open a lesson from the teacher's Rupok Cloud. `opened: false` when it was already open. */
export async function openCloudLesson(cloudId: string): Promise<{ cloudId: string; opened: boolean; title: string }> {
  const lib = await signedInCloud();
  if (openCloudId() === cloudId) return { cloudId, opened: false, title: openTitle() };
  const path = await cloudPathOf(lib, cloudId);
  const ok = await openLesson(path, { quiet: true, lib });
  if (!ok) throw new Error("Rupok could not open that lesson. It may be open in another tab or window.");
  return { cloudId, opened: true, title: openTitle() };
}

/** The lesson file (.rpk) of a cloud lesson the teacher can read (own or shared with them). */
export async function downloadCloudLesson(cloudId: string): Promise<Uint8Array> {
  await signedInCloud();
  try {
    return await cloud.download(cloudId);
  } catch (e) {
    if (e instanceof CloudError && (e.status === 403 || e.status === 404 || e.status === 410)) throw new CloudLessonMissing("No lesson with that id in your Rupok Cloud.");
    throw e;
  }
}
