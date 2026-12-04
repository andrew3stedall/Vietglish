// Inlined in <head> by app/layout.tsx, so it runs before React loads: Chrome may offer the install
// (`beforeinstallprompt`) before hydration. It keeps the event on window.__installPrompt and tells
// useInstall() in app/install.ts through an "installprompt" event. Kept apart from install.ts because
// the layout is a server component and can't import a module that uses hooks.
export const CAPTURE_SCRIPT = `
addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  window.__installPrompt = e;
  dispatchEvent(new Event("installprompt"));
});
addEventListener("appinstalled", function () {
  window.__installPrompt = null;
  dispatchEvent(new Event("installprompt"));
});`;
