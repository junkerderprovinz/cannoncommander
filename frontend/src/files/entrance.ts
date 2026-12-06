// The rows of the first folder after the start come in one after another. Every folder opened later stands at once,
// since rows held back on each visit make a quick folder feel slow.
let seen = false;

export function entranceDue() {
  const due = !seen;
  seen = true;
  return due;
}
