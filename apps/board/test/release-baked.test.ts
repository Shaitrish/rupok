import { test } from "node:test";
import assert from "node:assert/strict";
import { ASSET_SUFFIX, LATEST_VERSION } from "../site/icons.mjs";
import { bakedRelease, parseRelease } from "../src/release.ts";

test("baked release links straight to every installer of LATEST_VERSION", () => {
  const rel = bakedRelease();
  assert.equal(rel.version, LATEST_VERSION);
  for (const kind of Object.keys(ASSET_SUFFIX)) {
    const url = rel.assets[kind as keyof typeof ASSET_SUFFIX]!.url;
    assert.match(url, new RegExp(`^https://github.com/Shaitrish/rupok/releases/download/v${LATEST_VERSION}/Rupok_`));
    // parseRelease finds the same file by suffix, so names match what CI uploads.
    const name = url.split("/").pop()!;
    assert.equal(parseRelease({ tag_name: "v1", assets: [{ name, browser_download_url: url, size: 1 }] }).assets[kind as keyof typeof ASSET_SUFFIX]?.url, url);
  }
});
