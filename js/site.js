/**
 * Kiwi Church public website: "Living" behaviours.
 * Loads after js/main.js. Every part is a no-op when its elements are absent.
 *   - reveal:   .rv gets .on when scrolled to
 *   - markers:  .limb-marker gets .lit when scrolled to
 *   - fronds:   svg.frond[data-unfurl] is drawn here and unfurls with scroll
 *   - nav:      marks the current page link, keeps aria-expanded on the menu button, and looks
 *               after focus in the mobile menu (in on open, Tab stays inside, back to the button on close)
 *   - modals:   Escape closes .modal-overlay.open, focus moves in and back out
 *   - KiwiSite.hasDb(): safe "is Firestore available" check for page scripts
 *   - KiwiSite.esc(str): HTML-escape for anything from Firestore going into innerHTML
 *   - KiwiSite.safeTime(time): KiwiChurch.formatTime that returns '' instead of throwing
 *   - KiwiSite.ready: true once reveals are wired. The head script takes the .js class off
 *     again if this is not set within 4s, so .rv content can never stay hidden.
 */
(function () {
    'use strict';

    var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

    /* ---------- reveal + trunk markers ---------- */
    function initReveal() {
        var els = all('.rv, .limb-marker');
        var show = function (el) { el.classList.add(el.classList.contains('limb-marker') ? 'lit' : 'on'); };
        if (reduced || !('IntersectionObserver' in window)) { els.forEach(show); watchAdded(show); return; }
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) { show(e.target); io.unobserve(e.target); }
            });
        }, { rootMargin: '0px 0px -10% 0px' });
        els.forEach(function (el) { io.observe(el); });
        watchAdded(function (el) { io.observe(el); });
    }

    // Lists rendered later (Firestore) may contain .rv elements: pick those up too.
    function watchAdded(handle) {
        if (!('MutationObserver' in window)) return;
        new MutationObserver(function (records) {
            records.forEach(function (rec) {
                Array.prototype.forEach.call(rec.addedNodes, function (node) {
                    if (node.nodeType !== 1) return;
                    if (node.matches('.rv, .limb-marker')) handle(node);
                    all('.rv, .limb-marker', node).forEach(handle);
                });
            });
        }).observe(document.body, { childList: true, subtree: true });
    }

    /* ---------- frond: a botanical ponga crozier ----------
       u runs 0 (coiled) to 1 (open): curvature along the stalk eases off as it opens. */
    function drawFrond(svg, u) {
        var N = 96, L = 455, th = -Math.PI / 2 - 0.3 * (1 - u * 0.5), x = 120, y = 520, P = [], i, s;
        for (i = 0; i <= N; i++) {
            s = i / N;
            P.push([x, y, th, s]);
            th += 4.3 * (1 - 0.82 * u) * (0.3 + 14 * s * s * s) / N;
            x += Math.cos(th) * L / N;
            y += Math.sin(th) * L / N;
        }
        var a = '', b = '', scales = '', pinnae = '';
        P.forEach(function (p, i) {
            var w = (15 * Math.pow(1 - p[3], 0.7) + 1.6) / 2,
                nx = -Math.sin(p[2]), ny = Math.cos(p[2]), tx = Math.cos(p[2]), ty = Math.sin(p[2]);
            a += (i ? 'L' : 'M') + (p[0] + nx * w).toFixed(1) + ' ' + (p[1] + ny * w).toFixed(1);
            b = 'L' + (p[0] - nx * w).toFixed(1) + ' ' + (p[1] - ny * w).toFixed(1) + b;
            if (i > 3 && i < N * 0.55 && i % 2 === 0) {
                scales += 'M' + (p[0] - nx * w).toFixed(1) + ' ' + (p[1] - ny * w).toFixed(1) +
                    'l' + (-nx * 5 - tx * 3).toFixed(1) + ' ' + (-ny * 5 - ty * 3).toFixed(1);
            }
            if (i > N * 0.2 && i < N - 2 && i % 3 === 0) {
                var g = Math.min(1, (p[3] - 0.2) / 0.12),
                    len = (11 + 42 * u) * Math.pow(1 - p[3], 0.6) * g + 3;
                [[1, 0.55 + 0.45 * u], [-1, 0.35 + 0.65 * u]].forEach(function (d) {
                    var l = len * d[1], sx = nx * d[0], sy = ny * d[0];
                    pinnae += '<path d="M' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) +
                        'q' + (sx * l * 0.55 + tx * l * 0.05).toFixed(1) + ' ' + (sy * l * 0.55 + ty * l * 0.05).toFixed(1) +
                        ' ' + (sx * l + tx * l * 0.38).toFixed(1) + ' ' + (sy * l + ty * l * 0.38).toFixed(1) +
                        '" stroke-width="' + (1.4 + 2.6 * (1 - p[3])).toFixed(1) + '"/>';
                });
            }
        });
        svg.innerHTML =
            '<g fill="none" stroke="#7d9a87" stroke-linecap="round">' + pinnae + '</g>' +
            '<path d="' + scales + '" stroke="#d4a574" stroke-width="1.1" stroke-linecap="round" fill="none"/>' +
            '<path d="' + a + b + 'Z" fill="#2d5a4a"/>';
    }

    function initFronds() {
        var fronds = all('svg.frond[data-unfurl]');
        if (!fronds.length) return;
        var isLead = function (f) { return f.getAttribute('data-unfurl') === 'lead'; };

        if (reduced) {
            fronds.forEach(function (f) { drawFrond(f, isLead(f) ? 0.9 : 1); });
            return;
        }
        var ticking = false;
        function unfurl() {
            ticking = false;
            var vh = window.innerHeight;
            fronds.forEach(function (f) {
                var u;
                if (isLead(f)) {
                    u = Math.min(0.9, 0.3 + window.scrollY / 800);
                } else {
                    var r = (f.parentNode || f).getBoundingClientRect();
                    if (r.top > vh * 1.2 && f.firstChild) return;   // far below the fold: leave it coiled
                    u = Math.max(0, Math.min(1, (vh - r.top - vh * 0.15) / (vh * 0.85)));
                }
                var key = u.toFixed(3);
                if (f.getAttribute('data-u') === key) return;
                f.setAttribute('data-u', key);
                drawFrond(f, u);
            });
        }
        window.addEventListener('scroll', function () {
            if (!ticking) { ticking = true; window.requestAnimationFrame(unfurl); }
        }, { passive: true });
        window.addEventListener('resize', unfurl);
        unfurl();
    }

    /* ---------- nav ---------- */
    function initNav() {
        var file = (window.location.pathname.split('/').pop() || '').toLowerCase();
        if (!file || file === 'index.html') file = 'homepage.html';
        if (file === 'post.html') file = 'kete.html';
        all('.nav-link, .mobile-nav-link').forEach(function (link) {
            var href = (link.getAttribute('href') || '').toLowerCase();
            var current = href === file;
            link.classList.toggle('active', current);
            if (current) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });

        var nav = document.getElementById('mobile-nav');
        var btn = document.getElementById('mobile-menu-btn');
        if (!nav || !btn || !('MutationObserver' in window)) return;
        var header = document.getElementById('header');
        var focusable = 'a[href], button:not([disabled])';
        var wasOpen = nav.classList.contains('open');
        var sync = function () {
            var isOpen = nav.classList.contains('open');
            btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            if (isOpen === wasOpen) return;
            wasOpen = isOpen;
            if (isOpen) {
                // focus moves into the menu: the current page's link, or the first one
                var target = nav.querySelector('[aria-current="page"]') || nav.querySelector(focusable);
                if (target) target.focus();
            } else if (btn.offsetParent !== null) {
                btn.focus();
            }
        };
        btn.setAttribute('aria-expanded', wasOpen ? 'true' : 'false');
        new MutationObserver(sync).observe(nav, { attributes: true, attributeFilter: ['class'] });

        // While the menu is open, Tab cycles through what is on screen: the header (wordmark and
        // the menu button, which sit above the menu) and the menu links. Escape is handled by main.js.
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Tab' || !nav.classList.contains('open')) return;
            var items = (header ? all(focusable, header) : [btn]).concat(all(focusable, nav))
                .filter(function (el) { return el.offsetParent !== null; });
            if (!items.length) return;
            var first = items[0], last = items[items.length - 1], active = document.activeElement;
            var inside = items.indexOf(active) !== -1;
            if (e.shiftKey && (active === first || !inside)) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && (active === last || !inside)) { e.preventDefault(); first.focus(); }
        });
    }

    /* ---------- modals ---------- */
    function initModals() {
        var overlays = all('.modal-overlay');
        if (!overlays.length) return;
        var opener = null;
        var focusable = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

        function openOverlay() { return all('.modal-overlay.open')[0] || null; }

        if ('MutationObserver' in window) {
            overlays.forEach(function (ov) {
                var wasOpen = ov.classList.contains('open');
                new MutationObserver(function () {
                    var isOpen = ov.classList.contains('open');
                    if (isOpen === wasOpen) return;
                    wasOpen = isOpen;
                    if (isOpen) {
                        opener = document.activeElement;
                        var panel = ov.querySelector('.modal') || ov;
                        if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
                        panel.scrollTop = 0;
                        panel.focus();
                    } else if (opener && document.contains(opener) && opener.focus) {
                        opener.focus();
                        opener = null;
                    }
                }).observe(ov, { attributes: true, attributeFilter: ['class'] });
            });
        }

        document.addEventListener('keydown', function (e) {
            var ov = openOverlay();
            if (!ov) return;
            if (e.key === 'Escape' || e.key === 'Esc') {
                var close = ov.querySelector('.modal-close');
                if (close) close.click(); else ov.classList.remove('open');
                return;
            }
            if (e.key !== 'Tab') return;
            var items = all(focusable, ov).filter(function (el) { return el.offsetParent !== null; });
            if (!items.length) return;
            var first = items[0], last = items[items.length - 1], active = document.activeElement;
            if (e.shiftKey && (active === first || !ov.contains(active) || active === ov.querySelector('.modal'))) {
                e.preventDefault(); last.focus();
            } else if (!e.shiftKey && (active === last || !ov.contains(active))) {
                e.preventDefault(); first.focus();
            }
        });
    }


    /* ---------- scattered leaves ----------
       A few loose leaves drift in the empty side margins of plain-ground sections on wide screens.
       Never over a photo: photo bands and heroes are skipped, and any leaf that would touch an
       image, figure or photo slot is dropped. Re-laid on resize because the margins change. */
    function initLeaves() {
        var SKIP = 'img, figure, .slot, .board, [style*="--photo"], .kiwi-row, .frond, .branch, .fern-mark';
        function rnd(seed) { var x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); }
        function lay() {
            all('.leaf-scatter').forEach(function (n) { n.remove(); });
            var vw = document.documentElement.clientWidth;
            if (vw < 1100) return;
            var col = document.querySelector('.limb-body, .limb-hang, .stems');
            var colLeft = col ? col.getBoundingClientRect().left : 0;
            var gutter = Math.min(colLeft, (vw - 1240) / 2 + 60);
            if (gutter < 90) return;
            var blockers = all(SKIP).map(function (el) { return el.getBoundingClientRect(); });
            all('.limb').forEach(function (limb, li) {
                if (limb.matches('.limb--photo, .limb--hero')) return;
                var box = limb.getBoundingClientRect(), sy = window.scrollY;
                var count = Math.min(6, Math.max(2, Math.round(box.height / 240)));
                for (var i = 0; i < count; i++) {
                    var seed = li * 17 + i * 3 + 1, right = i % 2 === 1;
                    var size = 26 + rnd(seed) * 30;
                    var x = gutter * (0.18 + rnd(seed + 1) * 0.55);
                    var left = right ? vw - x - size : x;
                    var top = box.height * ((i + 0.3 + rnd(seed + 2) * 0.5) / count);
                    var abs = { left: left, right: left + size, top: box.top + top, bottom: box.top + top + size };
                    var hit = blockers.some(function (b) { return b.width && abs.left < b.right && abs.right > b.left && abs.top < b.bottom && abs.bottom > b.top; });
                    if (hit) continue;
                    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                    svg.setAttribute('class', 'leaf-scatter');
                    svg.setAttribute('viewBox', '0 0 24 24');
                    svg.setAttribute('aria-hidden', 'true');
                    svg.style.cssText = 'left:' + (left - box.left) + 'px;top:' + top + 'px;width:' + size + 'px;transform:rotate(' + Math.round(rnd(seed + 3) * 140 - 70) + 'deg);opacity:' + (0.3 + rnd(seed + 4) * 0.3).toFixed(2);
                    var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                    use.setAttribute('href', '/Images/site/bush.svg#' + (rnd(seed + 5) > 0.5 ? 'leaf-a' : 'leaf-b'));
                    svg.appendChild(use);
                    limb.appendChild(svg);
                }
            });
        }
        var t;
        window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(lay, 200); });
        window.addEventListener('load', lay);
        lay();
    }

    /* ---------- Firestore guard ----------
       When the Firebase scripts fail to load, js/firebase-config.js throws before `const db` is
       initialised, and even `typeof db` then throws. Pages call KiwiSite.hasDb() instead. */
    var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    window.KiwiSite = {
        hasDb: function () {
            try { return typeof db !== 'undefined' && !!db; } catch (e) { return false; }
        },
        // HTML-escape a value for use in an innerHTML template (text or attribute). null/undefined -> ''.
        esc: function (value) {
            if (value === null || value === undefined) return '';
            return String(value).replace(/[&<>"']/g, function (c) { return ESC[c]; });
        },
        // "18:30" -> "6:30pm". KiwiChurch.formatTime (main.js) throws on a missing or malformed
        // time; this returns '' instead, so one bad event can't stop a whole list rendering.
        safeTime: function (time) {
            if (typeof time !== 'string' || !/^\d{1,2}:\d{2}/.test(time)) return '';
            try { return window.KiwiChurch.formatTime(time); } catch (e) { return ''; }
        },
        ready: false
    };

    // One part failing must not take the others down with it.
    function run(part) {
        try { part(); return true; } catch (e) {
            if (window.console && console.error) console.error('site.js:', e);
            return false;
        }
    }

    function init() {
        run(initNav);
        // If reveals can't be wired, .rv content must not stay hidden: drop the .js class.
        if (run(initReveal)) window.KiwiSite.ready = true;
        else document.documentElement.classList.remove('js');
        run(initFronds);
        run(initModals);
        run(initLeaves);
    }

    // main.js wires itself on DOMContentLoaded; this file loads after it, so init runs after main.js.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
