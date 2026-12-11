const menuButton = document.querySelector(".navbar-toggler");
if (menuButton) {
    const menu = document.getElementById(menuButton.getAttribute("aria-controls"));
    menuButton.addEventListener("click", () => {
        menuButton.setAttribute("aria-expanded", String(menu.classList.toggle("show")));
    });
}

const backgrounds = document.querySelectorAll(".lazy[data-src]");
if (backgrounds.length) {
    const images = new IntersectionObserver(entries => {
        for (const {target, isIntersecting} of entries) {
            if (!isIntersecting) continue;
            if (target.tagName === "IMG") target.src = target.dataset.src;
            else {
                target.style.backgroundImage = "url(" + JSON.stringify(target.dataset.src) + ")";
                target.style.backgroundSize = "cover";
                target.style.backgroundPosition = "center";
            }
            images.unobserve(target);
        }
    }, {rootMargin: "200px"});
    backgrounds.forEach(element => images.observe(element));
}

if (window.jQuery?.fn.tooltip) window.jQuery('[data-toggle="tooltip"]').tooltip();
if (window.jQuery?.fn.masonry) {
    const grid = window.jQuery(".grid").masonry({
        percentPosition: true, itemSelector: ".grid-item", columnWidth: ".grid-sizer"
    });
    grid.imagesLoaded().progress(() => grid.masonry("layout"));
    document.addEventListener("load", event => {
        if (event.target.matches?.(".grid img")) grid.masonry("layout");
    }, true);
}
