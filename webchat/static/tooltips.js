let pressTimer = null;
let activeTooltip = null;
let targetEl = null;
let startX = 0;
let startY = 0;

const LONG_PRESS_MS = 600;
const MOVE_THRESHOLD = 10;

function findTitleEl(el) {
    while (el && el !== document.body) {
        if (el.title) return el;
        el = el.parentElement;
    }
    return null;
}

function showTooltip(el) {
    hideTooltip();
    targetEl = el;
    el.classList.add("tooltip-element");

    const balloon = document.createElement("div");
    balloon.className = "tooltip-balloon";
    balloon.textContent = el.title;
    balloon.style.visibility = "hidden";
    balloon.addEventListener("click", hideTooltip);
    document.body.appendChild(balloon);
    activeTooltip = balloon;

    const rect = el.getBoundingClientRect();
    const bW = balloon.offsetWidth;
    const bH = balloon.offsetHeight;
    const spaceAbove = rect.top - bH - 8;
    const top = (spaceAbove >= 0 ? spaceAbove : rect.bottom + 8) + window.scrollY;
    const left = Math.max(8, Math.min(
        rect.left + rect.width / 2 - bW / 2 + window.scrollX,
        window.innerWidth - bW - 8
    ));

    balloon.style.top = `${top}px`;
    balloon.style.left = `${left}px`;
    balloon.style.visibility = "";
}

function hideTooltip() {
    activeTooltip?.remove();
    activeTooltip = null;
    targetEl?.classList.remove("tooltip-element");
    targetEl = null;
}

function cancelPress() {
    clearTimeout(pressTimer);
    pressTimer = null;
}

function onPointerDown(e) {
    const el = findTitleEl(e.target);
    if (!el) return;
    startX = e.clientX;
    startY = e.clientY;
    pressTimer = setTimeout(() => showTooltip(el), LONG_PRESS_MS);
}

function onPointerMove(e) {
    if (!pressTimer) return;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_THRESHOLD) cancelPress();
}

function onContextMenu(e) {
    if (findTitleEl(e.target)) e.preventDefault();  // only suppress for titled elements
}

export function init() {
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", cancelPress);
    document.addEventListener("pointercancel", cancelPress);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("click", hideTooltip);
}
