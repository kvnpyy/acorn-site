(function () {
  var SITE_URL = "https://useacorn.app/";
  var SHARE_TITLE = "Acorn — Local meeting notes";
  var SHARE_TEXT =
    "Acorn runs on Mac and Windows. Install it from this link.";

  var shareToast;
  var shareToastTimer;

  function ensureShareToast() {
    if (shareToast) return shareToast;
    shareToast = document.createElement("p");
    shareToast.className = "acorn-share-toast";
    shareToast.setAttribute("role", "status");
    shareToast.setAttribute("aria-live", "polite");
    document.body.appendChild(shareToast);
    return shareToast;
  }

  function showShareToast(message) {
    var toast = ensureShareToast();
    toast.textContent = message;
    toast.classList.add("is-on");
    clearTimeout(shareToastTimer);
    shareToastTimer = setTimeout(function () {
      toast.classList.remove("is-on");
    }, 3200);
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (err) {}
    document.body.removeChild(area);
    return ok;
  }

  function shareUrl() {
    if (/^\/r(\/|$)/.test(location.pathname)) {
      return location.origin + location.pathname;
    }
    return SITE_URL;
  }

  function copySiteLink() {
    var url = shareUrl();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(url).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(url);
        }
      );
    }
    return Promise.resolve(fallbackCopy(url));
  }

  function openShare() {
    if (navigator.share) {
      return navigator
        .share({
          title: SHARE_TITLE,
          text: SHARE_TEXT,
          url: shareUrl(),
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          return copySiteLink().then(function (ok) {
            if (ok) showShareToast("Link copied");
          });
        });
    }
    return copySiteLink().then(function (ok) {
      if (ok) showShareToast("Link copied");
    });
  }

  function isMobileVisitor() {
    return document.documentElement.classList.contains("is-mobile-visitor");
  }

  var shareButtons = document.querySelectorAll("[data-acorn-share]");
  for (var s = 0; s < shareButtons.length; s += 1) {
    shareButtons[s].addEventListener("click", function () {
      openShare();
    });
  }

  if (isMobileVisitor()) {
    var dlLinks = document.querySelectorAll('a[href*="/downloads/acorn-"]');
    for (var d = 0; d < dlLinks.length; d += 1) {
      (function (link) {
        if (link.closest(".acorn-dl-cta") || link.closest(".acorn-dl-actions")) {
          return;
        }
        link.addEventListener("click", function (e) {
          e.preventDefault();
          openShare();
        });
      })(dlLinks[d]);
    }
  }

  var header = document.querySelector(".site-header");
  if (header) {
    var onScroll = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 12);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  var eggTrigger = document.querySelector("[data-acorn-egg]");
  var eggSquirrel = document.querySelector("[data-squirrel-egg]");
  if (eggTrigger && eggSquirrel) {
    var eggClicks = 0;
    var eggTimer = null;
    var EGG_NEEDS = 5;
    var EGG_WINDOW_MS = 2800;

    function revealSquirrelEgg() {
      eggClicks = 0;
      clearTimeout(eggTimer);
      eggTrigger.classList.add("is-swapped");
      eggSquirrel.hidden = false;
      eggSquirrel.classList.add("is-on");
      eggSquirrel.removeAttribute("aria-hidden");
    }

    eggSquirrel.setAttribute("aria-hidden", "true");

    eggTrigger.addEventListener("click", function () {
      eggClicks += 1;
      clearTimeout(eggTimer);
      if (eggClicks >= EGG_NEEDS) {
        revealSquirrelEgg();
        return;
      }
      eggTimer = setTimeout(function () {
        eggClicks = 0;
      }, EGG_WINDOW_MS);
    });
  }

  var layoutMq = window.matchMedia("(min-width: 700px)");
  var motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  var heroFrame = document.querySelector("[data-hero-frame]");
  var heroVideo = document.querySelector("[data-hero-call]");
  var heroScene = document.querySelector(".hero-scene");

  function heroCanPlay() {
    return !motionMq.matches;
  }

  function heroCanPin() {
    return layoutMq.matches && !motionMq.matches;
  }

  function updateHeroScroll() {
    if (!heroFrame || !heroScene) return;
    if (!heroCanPin()) {
      heroFrame.style.setProperty("--hero-p", "0");
      return;
    }
    var rect = heroScene.getBoundingClientRect();
    var range = Math.max(1, heroScene.offsetHeight - window.innerHeight);
    var progress = Math.min(1, Math.max(0, -rect.top / range));
    heroFrame.style.setProperty("--hero-p", progress.toFixed(4));
  }

  function bindLoop(frame, video, src) {
    if (!frame || !video) return;
    var source = video.querySelector("source");
    var button = frame.querySelector("[data-call-play]");
    var playLabel = button ? button.getAttribute("aria-label") : "";
    var pauseLabel = playLabel.replace(/^Play/, "Pause");
    var manual = false;
    var wantPlay = false;

    function armVideo() {
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", "");
    }

    function tryPlay() {
      if (!heroCanPlay()) return;
      armVideo();
      var play = video.play();
      if (play && play.then) {
        play.then(function () {
          if (heroCanPlay()) frame.classList.add("is-live");
        }).catch(function () {});
      }
    }

    function setManualButton(playing) {
      if (!button) return;
      button.classList.toggle("is-playing", playing);
      button.setAttribute("aria-label", playing ? pauseLabel : playLabel);
    }

    function holdManual() {
      wantPlay = false;
      video.autoplay = false;
      video.removeAttribute("autoplay");
      video.pause();
      if (video.classList.contains("ask-call") && !video.getAttribute("poster")) {
        video.setAttribute("poster", "/images/meeting-2-poster.jpg");
      }
      frame.classList.remove("is-live");
      video.setAttribute("aria-hidden", "true");
      setManualButton(false);
    }

    function startManual() {
      wantPlay = true;
      armVideo();
      video.autoplay = false;
      video.removeAttribute("autoplay");
      var blocked = source && source.hasAttribute("media");
      if (source) source.removeAttribute("media");
      video.preload = "auto";
      function go() {
        if (!wantPlay || heroCanPlay()) return;
        var play = video.play();
        if (play && play.catch) {
          play.catch(function () {
            if (!wantPlay || !heroCanPlay()) setManualButton(false);
          });
        }
      }
      if (blocked && video.readyState < 2) {
        video.addEventListener("canplay", function onReady() {
          video.removeEventListener("canplay", onReady);
          go();
        });
        video.load();
        return;
      }
      go();
    }

    function sync() {
      if (heroCanPlay()) {
        var fromManual = manual;
        manual = false;
        video.removeAttribute("aria-hidden");
        if (button) button.classList.remove("is-playing");
        armVideo();
        video.preload = video.getAttribute("preload") || "auto";
        if (source && source.getAttribute("src") !== src) {
          source.setAttribute("src", src);
          video.load();
        } else if (fromManual && !video.currentSrc) {
          video.load();
        }
        if (video.readyState >= 2) frame.classList.add("is-live");
        tryPlay();
        return;
      }
      manual = true;
      holdManual();
    }

    video.addEventListener("loadeddata", function () {
      if (heroCanPlay()) frame.classList.add("is-live");
      tryPlay();
    });
    video.addEventListener("canplay", tryPlay);
    video.addEventListener("playing", function () {
      if (heroCanPlay()) frame.classList.add("is-live");
      else setManualButton(true);
    });
    video.addEventListener("pause", function () {
      if (!heroCanPlay()) {
        frame.classList.remove("is-live");
        setManualButton(false);
      }
    });

    if (button) {
      button.addEventListener("click", function () {
        if (heroCanPlay()) return;
        if (video.paused || video.ended) startManual();
        else {
          wantPlay = false;
          video.pause();
        }
      });
    }

    document.addEventListener("touchstart", tryPlay, { once: true, passive: true });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) tryPlay();
    });

    if (typeof IntersectionObserver === "function") {
      var observer = new IntersectionObserver(
        function (entries) {
          if (entries[0] && entries[0].isIntersecting) tryPlay();
        },
        { threshold: 0.2 }
      );
      observer.observe(video);
    }

    sync();
    if (layoutMq.addEventListener) {
      layoutMq.addEventListener("change", sync);
      motionMq.addEventListener("change", sync);
    } else {
      layoutMq.addListener(sync);
      motionMq.addListener(sync);
    }
  }

  bindLoop(heroFrame, heroVideo, "/images/acorn-hero.mp4?v=2");
  bindLoop(
    document.querySelector("[data-ask-frame]"),
    document.querySelector("[data-ask-call]"),
    "/images/meeting-2.mp4"
  );

  if (heroScene && heroFrame) {
    updateHeroScroll();
    window.addEventListener("scroll", updateHeroScroll, { passive: true });
    window.addEventListener("resize", updateHeroScroll);
    if (layoutMq.addEventListener) {
      layoutMq.addEventListener("change", updateHeroScroll);
    } else {
      layoutMq.addListener(updateHeroScroll);
    }
  }

  var stage = document.querySelector("[data-ask]");
  if (!stage) return;

  var qEl = stage.querySelector("[data-q]");
  var aEl = stage.querySelector("[data-a]");
  if (!qEl || !aEl) return;

  var prefersReduced = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  var items = [
    {
      q: "What did we commit to before Friday?",
      a: "Ship the API change. Ben owns it. Review is Monday, not this week.",
    },
    {
      q: "Who owns the security questionnaire?",
      a: "Maya. She’ll send it Friday, before the Atlas follow-up.",
    },
    {
      q: "What’s still open from last week?",
      a: "EU data residency. No update since the procurement intro.",
    },
  ];

  var i = 1;

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  async function typeText(el, text) {
    el.textContent = "";
    if (prefersReduced) {
      el.textContent = text;
      return;
    }
    for (var n = 0; n < text.length; n += 1) {
      el.textContent = text.slice(0, n + 1);
      await sleep(18);
    }
  }

  async function cycle() {
    await sleep(3800);
    var item = items[i % items.length];
    aEl.classList.remove("is-in");
    aEl.textContent = "";
    await sleep(360);
    await typeText(qEl, item.q);
    await sleep(280);
    aEl.classList.add("is-in");
    await typeText(aEl, item.a);
    i += 1;
    cycle();
  }

  cycle();
})();
