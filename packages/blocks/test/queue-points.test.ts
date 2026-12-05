import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { QueuePoints, queuePoints } from "../src/core/queue-points.tsx";

it("keeps sequence numbers and distinguishes facts from steps", () => {
  const text = "The quote is $8.50. Tax is included.\n1. Review the quote.\n2. Approve the payment.";
  expect(queuePoints(text)).toEqual([
    { ordered: false, start: 1, points: ["The quote is $8.50.", "Tax is included."] },
    { ordered: true, start: 1, points: ["Review the quote.", "Approve the payment."] },
  ]);
  const html = renderToStaticMarkup(createElement(QueuePoints, { text }));
  expect(html).toContain("<ul");
  expect(html).toContain("<ol");
  expect(html.match(/<li>/g)).toHaveLength(4);
});

it("preserves conditions and the exact amount in an older approval", () => {
  const text = "Only send the order if the total is below $20.50.";
  expect(queuePoints(text)[0]?.points).toEqual([text]);
});
