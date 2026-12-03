let timer = 0;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.style.opacity = 1;
  clearTimeout(timer);
  timer = setTimeout(() => { el.style.opacity = 0; }, 2800);
}
