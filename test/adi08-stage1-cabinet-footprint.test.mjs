// ADI-08: Stage 1 placement illustrations draw a representative cabinet
// footprint instead of a circle. Rendering only: coordinates are read, never altered.
import test from "node:test";
import assert from "node:assert/strict";
import { stage1CabinetFootprint } from "@/components/room/bass/bda/stage1CabinetFootprint";
import { getCabinetWidthM, getCabinetDepthM } from "@/components/utils/subwooferInstanceMigration";

const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const W = getCabinetWidthM("sub3-12", "vertical");
const D = getCabinetDepthM("sub3-12");
const inside = (f) => f.x >= 0 && f.y >= 0 && f.x + f.width <= room.widthM && f.y + f.height <= room.lengthM;
const near = (a, b) => Math.abs(a - b) < 1e-9;

test("front wall: width along the wall, depth into the room, flush and inside", () => {
  const f = stage1CabinetFootprint({ x: 2.25, y: 0 }, room);
  assert.ok(near(f.width, W) && near(f.height, D));
  assert.equal(f.wall, "front");
  assert.ok(f.y > 0 && f.y < 0.05 && inside(f));
  assert.ok(near(f.x + f.width / 2, 2.25), "centred on the calculated x");
});

test("rear wall mirrors the front wall", () => {
  const f = stage1CabinetFootprint({ x: 1, y: room.lengthM }, room);
  assert.equal(f.wall, "rear");
  assert.ok(near(f.width, W) && near(f.height, D) && inside(f));
  assert.ok(room.lengthM - (f.y + f.height) < 0.05);
});

test("side wall turns the cabinet 90 degrees so its long edge runs along the wall", () => {
  const left = stage1CabinetFootprint({ x: 0, y: 3 }, room);
  assert.equal(left.wall, "left");
  assert.ok(near(left.width, D) && near(left.height, W) && inside(left) && left.x < 0.05);
  const right = stage1CabinetFootprint({ x: room.widthM, y: 3 }, room);
  assert.ok(near(right.width, D) && inside(right) && room.widthM - (right.x + right.width) < 0.05);
});

test("corners and near-corner coordinates stay entirely inside the room", () => {
  for (const c of [{ x: 0, y: 0 }, { x: room.widthM, y: 0 }, { x: 0, y: room.lengthM }, { x: room.widthM, y: room.lengthM }, { x: 0.05, y: 0.02 }, { x: 4.49, y: 5.99 }]) {
    const f = stage1CabinetFootprint(c, room);
    assert.ok(f && inside(f), `inside for ${JSON.stringify(c)}`);
  }
});

test("the input coordinate is not mutated and invalid input draws nothing", () => {
  const coord = Object.freeze({ x: 2.25, y: 0, placement: "front" });
  stage1CabinetFootprint(coord, room);
  assert.deepEqual({ ...coord }, { x: 2.25, y: 0, placement: "front" });
  assert.equal(stage1CabinetFootprint({ x: NaN, y: 0 }, room), null);
  assert.equal(stage1CabinetFootprint({ x: 1, y: 0 }, { widthM: 0.3, lengthM: 6 }), null);
});