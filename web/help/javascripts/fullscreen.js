(function () {
  function ensureBox() {
    var box = document.querySelector(".shot-lightbox");
    if (box) return box;
    box = document.createElement("div");
    box.className = "shot-lightbox";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Рисунок на весь экран");
    box.innerHTML = "<img alt=\"\">";
    box.addEventListener("click", function () {
      box.classList.remove("open");
    });
    document.body.appendChild(box);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") box.classList.remove("open");
    });
    return box;
  }

  function bind() {
    var box = ensureBox();
    var view = box.querySelector("img");
    document.querySelectorAll(".md-typeset img").forEach(function (img) {
      if (img.dataset.fullBound) return;
      img.dataset.fullBound = "1";
      img.addEventListener("click", function () {
        view.src = img.currentSrc || img.src;
        view.alt = img.alt || "";
        box.classList.add("open");
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }
  if (window.document$ && typeof window.document$.subscribe === "function") {
    window.document$.subscribe(bind);
  }
})();
