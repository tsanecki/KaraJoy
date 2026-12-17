const test = require("node:test");
const assert = require("node:assert/strict");
const Markers = require("../src/lyric-markers.js");

test("lyric markers include preview and hold, merge overlaps, and stay in the song", () => {
  const layers = [
    {
      type: "lyrics",
      lookAhead: 1000,
      hold: 200,
      lines: [
        { start: 1000, end: 2000 },
        { start: 1900, end: 3000 },
        { start: 9000, end: 11000 },
      ],
    },
    { type: "text", lines: [{ start: 0, end: 500 }] },
    { type: "lyrics", lines: [{ start: 5000, end: 6000 }] },
  ];
  assert.deepEqual(Markers.intervals(layers, 10000), [
    { start: 0, end: 3200 },
    { start: 4000, end: 6200 },
    { start: 8000, end: 10000 },
  ]);
});

test("invalid and empty timelines produce no markers", () => {
  assert.deepEqual(Markers.intervals(null, 0), []);
  assert.deepEqual(
    Markers.intervals(
      [
        {
          type: "lyrics",
          lookAhead: 0,
          hold: 0,
          lines: [
            { start: "x", end: 4 },
            { start: 5, end: 5 },
          ],
        },
      ],
      100,
    ),
    [],
  );
});
