# @rupok/partner-sdk

Panel side of the Rupok **board bridge** ([spec/partner-panel.md](../../spec/partner-panel.md), draft 0).
A learning platform's page, docked beside the Rupok whiteboard, uses it to follow the lesson, render
slide images, put notes and student ink on the board, and drive quiz cards on slides.

```js
import { connect, isInsideRupok } from "@rupok/partner-sdk";

if (isInsideRupok()) {
  const board = await connect({ sdk: "my-lms-panel/1" });   // applies Rupok's theme tokens to :root
  board.on("page.changed", ({ page, pageCount }) => console.log(page, "/", pageCount));
  const cards = await board.quizCards();
  const slide = await board.renderPage(board.info.lesson.page, { width: 1280, format: "webp" });
}
```

Live classes with Rupok Cloud (all additive within draft 0):

```js
const { url, embedUrl } = await board.shareLesson();          // the teacher confirms in Rupok
await board.upNext([{ id: "lc_42", title: "ICT · Ch-3 Loops", at: Date.parse("2026-12-05T20:00:00+06:00"), cloudId }]);
board.on("upNext.selected", async ({ id }) => { await board.openLesson(cloudId); /* start the class */ });
await board.pickAnimation(["Rahim", "Karim", "Nadia"], "Nadia");  // you pick; Rupok shows the spinner
```

Students can watch the shared lesson in the embeddable viewer (`embedUrl`, spec "Student viewer embed").

Only platforms in Rupok's partner registry are loaded, and only after the teacher turns them on.
Apache-2.0. No dependencies; copy `partner-sdk.js` + `index.d.ts` into your app if you don't use npm.
