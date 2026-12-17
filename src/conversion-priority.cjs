"use strict";
const os = require("node:os");
// "High" is normal system priority, not real-time. Never boost above playback.
const { PRIORITY_NORMAL, PRIORITY_BELOW_NORMAL, PRIORITY_LOW } =
  os.constants.priority;
const levels = {
  high: PRIORITY_NORMAL,
  medium: PRIORITY_BELOW_NORMAL,
  low: PRIORITY_LOW,
};
function apply(level, system = os) {
  const priority = levels[level] ?? levels.medium;
  try {
    system.setPriority(0, priority);
    return { effective: system.getPriority(0) };
  } catch (e) {
    return { warning: e.message };
  }
}
module.exports = { levels, apply };
