// تحديث تلقائي كل 30 ثانية وعند الرجوع للصفحة، من غير ما يقاطع الكتابة أو أي نافذة مفتوحة.
window.initRefresh = function () {
    let tab = 's', busy = false, last = 0;
    const orig = window.showTab;
    window.showTab = which => { tab = which; orig(which); };
    const tabs = {
        s: ['studentsView', () => load()], n: ['signupsView', () => window.loadSignups && loadSignups()],
        r: ['requestsView', () => loadRequests()], u: ['guardiansView', () => loadGuardians()],
    };
    const current = () => { const on = document.querySelector('#tabBar .bg-sky-500'); return on && on.id; };
    const ids = { tabStudents: 's', tabSignups: 'n', tabRequests: 'r', tabGuardians: 'u' };
    const typing = () => {
        const a = document.activeElement;
        return (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.id !== 'search') || document.querySelector('.fixed.inset-0:not(.hidden)');
    };
    async function refresh(force) {
        if (busy || document.hidden || $('dashView').classList.contains('hidden')) return;
        if (!force && (typing() || Date.now() - last < 5000)) return;
        const t = tabs[ids[current()] || tab];
        if (window.refreshRequestsCount) refreshRequestsCount();
        if (!t || !$(t[0])) return;
        busy = true; last = Date.now();
        const view = $(t[0]), y = window.scrollY;
        view.style.minHeight = view.offsetHeight + 'px';
        try { await t[1](); } catch (e) { console.error('refresh error:', e); }
        view.style.minHeight = '';
        window.scrollTo(0, y);
        busy = false;
    }
    const btn = mk('button', 'text-sky-300 border border-sky-600 px-4 py-1.5 rounded-full text-sm font-bold hover:bg-sky-900/30 ml-2', 'تحديث');
    btn.onclick = async () => { btn.disabled = true; await refresh(true); btn.disabled = false; };
    const out = $('logoutBtn'), wrap = mk('div', 'flex items-center gap-2');
    out.before(wrap); wrap.append(btn, out);
    setInterval(() => refresh(false), 30000);
    document.addEventListener('visibilitychange', () => refresh(false));
    window.addEventListener('focus', () => refresh(false));
};
