(function () {
  var ua = navigator.userAgent || "";
  var touch = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
  var inApp =
    /LinkedInApp|Instagram|FBAN|FBAV|FB_IAB|Twitter|Line\/|MicroMessenger/i.test(
      ua
    );
  var ipadMac = /Macintosh/i.test(ua) && touch && navigator.maxTouchPoints > 1;
  var mobileUa =
    /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);

  if (typeof matchMedia === "function") {
    var finePointer = matchMedia("(pointer: fine)").matches;
    var hover = matchMedia("(hover: hover)").matches;
    if (finePointer && hover && !inApp && !mobileUa && !ipadMac) {
      return;
    }
  }

  var coarse =
    typeof matchMedia === "function" &&
    matchMedia("(pointer: coarse)").matches;
  var noHover =
    typeof matchMedia === "function" && matchMedia("(hover: none)").matches;

  if (
    inApp ||
    ipadMac ||
    mobileUa ||
    (touch && (coarse || noHover))
  ) {
    document.documentElement.classList.add("is-mobile-visitor");
  }
})();