import { withLink } from './shareLink'
// Native share sheet (text message etc.) when available, else copy to the
// clipboard, else a hidden-textarea copy for old browsers. Resolves to
// 'shared' when the share sheet handled it, 'copied' otherwise, so callers
// only show a "Copied" state when something was actually copied.
export async function shareOrCopy(text) {
  if (navigator.share) {
    try { await navigator.share({ text: withLink(text) }); return 'shared'; } catch {}
  }
  try { await navigator.clipboard.writeText(withLink(text)); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = withLink(text);
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  return 'copied';
}
