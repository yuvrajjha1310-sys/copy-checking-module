// Links every <label> to its form field, so screen readers announce the label
// and clicking the label focuses the field. Runs once and again when the page changes.
const CONTROL = 'input:not([type=hidden]),select,textarea';
let counter = 0;

function link(root) {
  root.querySelectorAll('label:not([for])').forEach((label) => {
    if (label.querySelector(CONTROL)) return;
    const next = label.nextElementSibling;
    let ctl = next && (next.matches(CONTROL) ? next : next.querySelector(CONTROL));
    if (!ctl && label.parentElement) {
      const all = label.parentElement.querySelectorAll(CONTROL);
      if (all.length === 1) ctl = all[0];
    }
    if (!ctl) return;
    if (!ctl.id) ctl.id = `fld-${++counter}`;
    label.setAttribute('for', ctl.id);
  });
}

export function watchLabels() {
  link(document);
  let raf = 0;
  const mo = new MutationObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => link(document));
  });
  mo.observe(document.body, { childList: true, subtree: true });
  return () => mo.disconnect();
}
