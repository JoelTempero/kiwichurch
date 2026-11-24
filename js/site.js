/**
 * Kiwi Church public website: "Living" behaviours.
 * Loads after js/main.js. Every part is a no-op when its elements are absent.
 *   - reveal:   .rv gets .on when scrolled to
 *   - markers:  .limb-marker gets .lit when scrolled to
 *   - fronds:   svg.frond[data-unfurl] is drawn here and unfurls with scroll
 *   - nav:      marks the current page link, keeps aria-expanded on the menu button
 *   - modals:   Escape closes .modal-overlay.open, focus moves in and back out
 *   - KiwiSite.hasDb(): safe "is Firestore available" check for page scripts
 *   - KiwiSite.esc(str): HTML-escape for anything from Firestore going into innerHTML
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
        var sync = function () { btn.setAttribute('aria-expanded', nav.classList.contains('open') ? 'true' : 'false'); };
        sync();
        new MutationObserver(sync).observe(nav, { attributes: true, attributeFilter: ['class'] });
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
        }
    };

    function init() {
        initNav();
        initReveal();
        initFronds();
        initModals();
    }

    // main.js wires itself on DOMContentLoaded; this file loads after it, so init runs after main.js.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
