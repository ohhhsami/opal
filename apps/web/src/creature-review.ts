// The daemon supplies one clamped draft to this private browser session.
import { referenceOf } from "@egg/shell";

async function draw() {
  const response = await fetch("./creature-review.json");
  const ref = await referenceOf(await response.json());
  for (const view of ["front", "turned", "side"] as const) {
    const image = new Image(320, 320);
    image.alt = view;
    image.src = ref.views[view];
    await image.decode();
    document.body.append(image);
  }
}

draw().then(() => { document.body.dataset.review = "ready"; })
  .catch(() => { document.body.dataset.review = "failed"; });
