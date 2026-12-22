/**
 * The skip link must move focus to the main content without changing the hash.
 * The hash router would treat "#main" as a route and fall back to the home page.
 */
export function initSkipLink() {
  const link = document.querySelector(".skip-link");
  const main = document.getElementById("main");
  if (!link || !main) {
    return;
  }

  main.setAttribute("tabindex", "-1");
  link.addEventListener("click", (event) => {
    event.preventDefault();
    main.focus();
  });
}
