// ADI-09: hover-to-enlarge is presentation only. Each card's illustration and
// response graph is wrapped; nothing is enlarged until the user hovers or clicks.
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import Renderer from "react-test-renderer";
import Stage1HoverEnlarge, { HOVER_DELAY_MS } from "@/components/room/bass/bda/Stage1HoverEnlarge";

test("the hover delay is about 350 ms", () => {
  assert.equal(HOVER_DELAY_MS, 350);
});

test("the wrapped content renders unchanged and no preview exists until triggered", () => {
  let enlargedRenders = 0;
  const view = Renderer.create(
    React.createElement(Stage1HoverEnlarge, { label: "graph", renderEnlarged: () => { enlargedRenders += 1; return null; } },
      React.createElement("span", { id: "original" }, "original")),
  );
  const json = JSON.stringify(view.toJSON());
  assert.ok(json.includes("original"));
  assert.ok(json.includes("data-stage1-enlargeable"));
  assert.ok(!json.includes("data-stage1-enlarged-preview"));
  assert.equal(enlargedRenders, 0, "the enlarged copy is not built until it is shown");
  view.unmount();
});

test("a disabled wrapper (no response yet) adds nothing around the content", () => {
  const view = Renderer.create(
    React.createElement(Stage1HoverEnlarge, { label: "graph", disabled: true, renderEnlarged: () => null },
      React.createElement("span", { id: "original" }, "original")),
  );
  assert.equal(view.toJSON().type, "span");
  view.unmount();
});

test("a touch pointer never starts the hover timer; touch opens the preview by tap only", async () => {
  let measured = 0;
  const view = Renderer.create(
    React.createElement(Stage1HoverEnlarge, { label: "graph", renderEnlarged: () => null },
      React.createElement("span", null, "original")),
    { createNodeMock: () => ({ getBoundingClientRect: () => { measured += 1; return { left: 0, top: 0, width: 200, height: 100 }; } }) },
  );
  const root = view.root.findByProps({ "data-stage1-enlargeable": "graph" });
  root.props.onPointerEnter({ pointerType: "touch" });
  await new Promise((resolve) => setTimeout(resolve, HOVER_DELAY_MS + 80));
  assert.equal(measured, 0, "no hover preview is scheduled for touch");
  assert.ok(!JSON.stringify(view.toJSON()).includes("data-stage1-enlarged-preview"));
  view.unmount();
});

test("clicking the wrapper does not bubble to the card, so opening never selects a layout", () => {
  let bubbled = false;
  const view = Renderer.create(
    React.createElement("div", { onClick: () => { bubbled = true; } },
      React.createElement(Stage1HoverEnlarge, { label: "graph", renderEnlarged: () => null },
        React.createElement("span", null, "original"))),
    { createNodeMock: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }) },
  );
  let stopped = false;
  view.root.findByProps({ "data-stage1-enlargeable": "graph" }).props.onClick({
    target: { closest: () => null }, stopPropagation: () => { stopped = true; },
  });
  assert.ok(stopped);
  assert.equal(bubbled, false);
  view.unmount();
});