/** Drag handle on the edge of a panel: pointer drag or arrow keys change its size, `commit` runs when the gesture ends. `side` is "right"/"left" (width) or "bottom" (height of the block above the handle). */
export function makeResizable(handle, { side, get, set, commit, step = 24 }) {
  const vertical = side === "bottom";
  const sign = side === "left" ? -1 : 1;
  const coord = (event) => (vertical ? event.clientY : event.clientX);
  const keys = vertical ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
  let drag = null;
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    drag = { at: coord(event), size: get() };
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("dragging");
    event.preventDefault();
  });
  handle.addEventListener("pointermove", (event) => {
    if (drag) set(drag.size + sign * (coord(event) - drag.at));
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    handle.classList.remove("dragging");
    commit();
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
  handle.addEventListener("keydown", (event) => {
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    set(get() + (event.key === keys[1] ? 1 : -1) * sign * step);
    commit();
  });
}
