/** Drag handle on the edge of a side panel: pointer drag or arrow keys change its width, `commit` runs when the gesture ends. */
export function makeResizable(handle, { side, get, set, commit, step = 24 }) {
  const sign = side === "right" ? 1 : -1;
  let drag = null;
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    drag = { x: event.clientX, width: get() };
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("dragging");
    event.preventDefault();
  });
  handle.addEventListener("pointermove", (event) => {
    if (drag) set(drag.width + sign * (event.clientX - drag.x));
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
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    set(get() + (event.key === "ArrowRight" ? 1 : -1) * sign * step);
    commit();
  });
}
