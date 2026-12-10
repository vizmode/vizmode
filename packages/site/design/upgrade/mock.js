// The mockups' one script: it reads the state and theme from the
// address (?state=out&theme=dark), sets them on the page, shows only
// the parts that belong to that state (data-when="out sheet"), and
// hands them on to a framed player. Nothing here is the product's: it
// only lets one page show every state for review.

const query = new URLSearchParams(location.search);
const root = document.documentElement;
const state = query.get("state") ?? root.dataset.state ?? "healthy";
root.dataset.theme = query.get("theme") ?? root.dataset.theme ?? "light";
root.dataset.state = state;

for (const el of document.querySelectorAll("[data-when]")) {
  const when = el.getAttribute("data-when").split(/\s+/);
  el.hidden = !when.includes(state);
}

// A framed player takes the page's state and theme, and, where the page
// opens the sheet itself (a phone), is told not to open its own.
for (const frame of document.querySelectorAll("iframe[data-player]")) {
  const q = new URLSearchParams({
    state,
    theme: root.dataset.theme,
    ...(frame.dataset.player === "" ? {} : { popover: frame.dataset.player }),
  });
  frame.src = `player.html?${q}`;
}
