/* Opens and closes the navigation panel on small screens. Used by every page. */
(function () {
  "use strict";
  const nav = document.querySelector(".nav");
  const button = nav.querySelector(".nav-toggle");
  const set = (open) => { nav.classList.toggle("open", open); button.setAttribute("aria-expanded", String(open)); };
  button.addEventListener("click", () => set(!nav.classList.contains("open")));
  nav.querySelector(".nav-links").addEventListener("click", (e) => { if (e.target.closest("a")) set(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
})();
