// ==========================================================
// بوابة الإدارة — موقع منفصل. كل الصلاحيات بتتفرض من قاعدة البيانات (RLS + دوال admin_*).
// ==========================================================
const SUPABASE_URL = 'https://rtoxvtyixqmgsyjqwiqf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LJeF9wcjvYQMMGVIOIJjSQ_2nDjZ5zX'; // مفتاح عام فقط. لا تحط service_role هنا أبداً
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: 'swim-auth' } });   // نفس المفتاح في المواقع التلاتة: دخول واحد يفتح كل حاجة
// رقم الهاتف أو الإيميل: الموظف بيدخل بأي واحد فيهم. الرقم بيتحوّل لإيميل داخلي (زي حسابات الطلاب).
const PHONE_EMAIL_DOMAIN = 'students.swimacademy-app.com';
const toLoginEmail = v => {
    const t = String(v || '').trim();
    if (t.includes('@')) return t.toLowerCase();
    const d = t.replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/\D/g, '');
    return d + '@' + PHONE_EMAIL_DOMAIN;
};
// رابط صفحة "منصاتي" (موقع الطلاب). المواقع التلاتة على نفس الدومين، فالرابط نسبي.
const PORTAL_URL = '../captain.m.abdelkader/portal.html?stay=1';
function addPortalLink() {
    const lo = $('logoutBtn');
    if (!lo || $('portalLink')) return;
    const a = Object.assign(document.createElement('a'), { id: 'portalLink', href: PORTAL_URL, textContent: 'المنصات' });
    a.className = 'text-slate-300 border border-slate-600 px-4 py-1.5 rounded-full text-sm font-bold hover:bg-slate-700';
    const wrap = document.createElement('div'); wrap.className = 'flex items-center gap-2';
    lo.parentNode.insertBefore(wrap, lo);
    wrap.append(a, lo);
}


// ---------- الحماية من البوتات (Cloudflare Turnstile) ----------
// حط هنا الـ Site Key من Cloudflare (مفتاح عام، مش سر). فاضي = الحماية مقفولة في الصفحة دي.
// الـ Secret Key مكانه Supabase بس: Authentication > Attack Protection. متحطوش هنا ولا تبعتوه لحد.
const TURNSTILE_SITE_KEY = '0x4AAAAAAGzxig4APOxq5cPK';
const CAPTCHA_ON = !!TURNSTILE_SITE_KEY;
let captchaWidget = null;

function initCaptcha(id) {
    const box = document.getElementById(id);
    if (!box || !CAPTCHA_ON) return;
    const render = () => {
        if (!window.turnstile || captchaWidget !== null) return;
        captchaWidget = window.turnstile.render(box, {
            sitekey: TURNSTILE_SITE_KEY, theme: 'dark', language: 'ar', size: 'flexible',
            callback: () => {},
            'expired-callback': () => {},
            'error-callback': () => {},
        });
    };
    if (window.turnstile) { render(); return; }
    window.addEventListener('load', render);
    const t = setInterval(() => { if (window.turnstile) { clearInterval(t); render(); } }, 300);
    setTimeout(() => clearInterval(t), 20000);
}

const captchaToken = () => (CAPTCHA_ON && captchaWidget !== null && window.turnstile)
    ? (window.turnstile.getResponse(captchaWidget) || null) : null;

async function waitForCaptchaToken(ms = 15000) {
    if (!CAPTCHA_ON) return null;
    for (let w = 0; w <= ms; w += 200) {
        const t = captchaToken();
        if (t) return t;
        await new Promise(r => setTimeout(r, 200));
    }
    return null;
}

const resetCaptcha = () => {
    if (captchaWidget !== null && window.turnstile) window.turnstile.reset(captchaWidget);
};
const isCaptchaError = e => /captcha/i.test((e && (e.message || e.code)) || '');
const CAPTCHA_MSG = 'فشل التحقق الأمني. حدّث الصفحة وحاول تاني.';

const $ = id => document.getElementById(id);
const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const today = () => new Date().toLocaleDateString('en-CA');
const fmt = d => d ? new Date(d).toLocaleDateString('en-GB') : '-';
const STATUS = { active: ['نشط', 'text-green-400'], suspended: ['موقوف', 'text-yellow-400'], cancelled: ['ملغي', 'text-red-400'],
                 expired: ['منتهي', 'text-red-400'], deleted: ['محذوف', 'text-red-400'], new: ['طلب', 'text-sky-400'], review: ['مراجعة', 'text-sky-400'], awaiting_payment: ['انتظار دفع', 'text-yellow-400'] };

let students = [], types = [];
let isManager = false, myRole = '', hiddenStudents = [], myPerms = {};
const canPerm = k => myPerms[k] !== 'deny';      // لو step25 ما اتنفذش، myPerms فاضي والكل مسموح زي الأول   // مؤسس أو نائب
const eff = s => (s.status === 'active' && s.end_date < today()) ? 'expired' : s.status;

// ---------- الدخول ----------
$('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const captchaToken = await waitForCaptchaToken();
    if (CAPTCHA_ON && !captchaToken) return loginError('التحقق الأمني لسه بيحمّل. استنى ثانيتين وجرب تاني.');
    const btn = e.target.querySelector('button:not([type="button"])'); btn.disabled = true;
    const { error } = await db.auth.signInWithPassword({ email: toLoginEmail($('email').value), password: $('password').value, options: { captchaToken } });
    btn.disabled = false;
    if (error) {
        resetCaptcha();
        return loginError(error.status === 429 ? 'محاولات كتير. استنى شوية.' : isCaptchaError(error) ? CAPTCHA_MSG : 'البريد أو كلمة السر غير صحيحة.');
    }
    try { await db.auth.signOut({ scope: 'others' }); } catch (_) { /* مش مهم */ }   // أي جلسة تانية للحساب بتتقفل
    boot();
});
function loginError(msg) { $('loginErr').textContent = msg; $('loginErr').classList.remove('hidden'); }
$('logoutBtn').onclick = async () => { window.__loggingOut = true; await db.auth.signOut(); location.reload(); };
// ---------- حساب واحد = جهاز واحد: لو الحساب اتفتح من مكان تاني، هنا بيتسجّل خروج لوحده ----------
// عند الدخول بنقفل كل الجلسات التانية (signOut scope=others)، وهنا بنسأل السيرفر كل 20 ثانية لو جلستنا لسه شغّالة.
let sessionWatchTimer = null;
function startSessionWatch(viewId) {
    if (sessionWatchTimer) return;
    const visible = () => !$(viewId).classList.contains('hidden');
    const kicked = async () => {
        if (!visible() || window.__loggingOut) return;
        clearInterval(sessionWatchTimer);
        try { sessionStorage.setItem('kickedMsg', '1'); } catch (_) {}
        try { await db.auth.signOut({ scope: 'local' }); } catch (_) {}
        location.reload();
    };
    const check = async () => {
        if (!visible() || window.__loggingOut) return;
        const { data, error } = await db.rpc('my_session_alive');
        if (!error) { if (data === false) kicked(); return; }
        // الدالة مش موجودة (step20 ما اتنفذش) أو مشكلة شبكة: نتأكد من الجلسة نفسها
        const { error: uErr } = await db.auth.getUser();
        if (uErr && uErr.name !== 'AuthRetryableFetchError' && [400, 401, 403].includes(uErr.status)) kicked();
    };
    sessionWatchTimer = setInterval(check, 20000);
    setTimeout(check, 3000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    window.addEventListener('focus', check);
    db.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') kicked(); });
}
if (sessionStorage.getItem('kickedMsg')) {
    sessionStorage.removeItem('kickedMsg');
    loginError('اتسجّل خروجك لأن حسابك اتفتح من جهاز تاني.');
}


async function boot() {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return;
    const { data: staff, error: stErr } = await db.from('staff').select('name, role, mfa_required').eq('id', session.user.id).maybeSingle();
    if (stErr || !staff) {
        const uid = session.user.id, mail = session.user.email || '';
        await db.auth.signOut();
        if (stErr) {
            console.error(stErr);
            return loginError('تعذر التحقق من صلاحيتك الآن. حاول مرة تانية بعد شوية.');
        }
        if (mail.endsWith('@students.swimacademy-app.com'))
            return loginError('ده حساب طالب (مسجّل دخول من موقع الطلاب على نفس العنوان). تم تسجيل خروجه، ادخل الآن بإيميل الموظف.');
        console.warn('Not a staff account:', mail, uid);
        return loginError('هذا الحساب غير مسجّل كموظف.');
    }
    if (staff.role === 'receptionist') {               // الاستقبال بيدخل موقع المسح بس
        await db.auth.signOut();
        return loginError('حساب الاستقبال بيدخل من موقع مسح الـ QR، مش من الإدارة.');
    }
    // كلمة سر مؤقتة: لازم يغيّرها قبل أي حاجة تانية (الشاشة دي بتظهر بس للحسابات المؤقتة)
    // التحقق بخطوتين (TOTP): إجباري للإدارة (مؤسس / نائب / مشرف عام)، واختياري للمدرب لحد ما يفعّله
    if (!(await mfaGate({ required: MFA_ROLES_REQUIRED.includes(staff.role) || staff.mfa_required === true }))) {
        await db.auth.signOut();
        return loginError('تعذر إكمال التحقق بخطوتين. حاول تدخل تاني.');
    }
    const { data: mustChange, error: mcErr } = await db.rpc('my_must_change_password');
    if (mcErr) console.error('my_must_change_password error (step14 اتنفذ؟):', mcErr);
    if (mustChange === true) { await forcePasswordChange(); }
    $('loginView').classList.add('hidden');
    $('dashView').classList.remove('hidden');
    startSessionWatch('dashView');
    myRole = staff.role;
    { const { data: pm, error: pe } = await db.rpc('my_permissions'); if (pe) console.error('my_permissions error (step25 اتنفذ؟):', pe); else myPerms = pm || {}; }
    $('who').textContent = `${staff.name} (${ROLE_AR[staff.role] || staff.role})`;
    if (['founder', 'deputy', 'general_supervisor'].includes(staff.role)) addPortalLink();     // عنده أكتر من منصة
    if (staff.role === 'coach') {                      // المدرب: واجهة الحضور بس (من غير تبويبات الإدارة)
        isManager = false;
        if (window.initCoach) initCoach();
        return;
    }
    isManager = true;                                  // مؤسس / نائب / مشرف عام
    await load();
    if (window.initCodes) initCodes();
    if (window.initAudit) initAudit();
    if (window.initPlans) initPlans();
    if (window.initGroups) initGroups();
    if (window.initScan) initScan();          // لازم قبل initStaff (هي اللي بتفتح أول تبويب)
    if (window.initStaff) initStaff();
    if (window.initRequests) initRequests();      // بعد initStaff (بتلفّ showTab)
    if (window.initSignups) initSignups();
    if (window.initGuardians) initGuardians();
    if (window.initRefresh) initRefresh();
    applyBasicTabPerms();
    openFirstAllowedTab();
}

// تبويبا "الطلاب" و"الأكواد" ثابتين في الصفحة، فبنخبّيهم لو الصلاحية ممنوعة، وبنفتح أول تبويب مسموح
function applyBasicTabPerms() {
    [['tabStudents', 'view_students'], ['tabCodes', 'codes']].forEach(([id, perm]) => {
        const el = $(id);
        if (!el || canPerm(perm)) return;
        el.dataset.gated = '1'; delete el.dataset.on; el.classList.add('hidden');
    });
}
function openFirstAllowedTab() {
    const order = [['s', 'tabStudents'], ['n', 'tabSignups'], ['c', 'tabCodes'], ['g', 'tabGroups'], ['q', 'tabScan'], ['p', 'tabPlans'],
                   ['t', 'tabStaff'], ['r', 'tabRequests'], ['a', 'tabAudit'], ['m', 'tabScanners'], ['h', 'tabHidden']];
    const first = order.find(([, id]) => $(id) && !$(id).classList.contains('hidden'));
    showTab(first ? first[0] : 's');
}

// ---------- عين إظهار/إخفاء كلمة السر ----------
const EYE_ON = '<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M2.04 12.32a1 1 0 0 1 0-.64C3.42 7.51 7.36 4.5 12 4.5c4.64 0 8.57 3.01 9.96 7.18.07.21.07.43 0 .64C20.58 16.49 16.64 19.5 12 19.5c-4.64 0-8.57-3.01-9.96-7.18Z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/></svg>';
const EYE_OFF = '<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.22A10.48 10.48 0 0 0 1.93 12c1.39 4.18 5.33 7.19 9.97 7.19 1.99 0 3.84-.55 5.42-1.51M6.23 6.23A10.45 10.45 0 0 1 12 4.5c4.64 0 8.58 3.01 9.97 7.18a10.5 10.5 0 0 1-4.29 5.45M6.23 6.23 3 3m3.23 3.23 3.65 3.65m7.89 7.89L21 21m-3.23-3.23-3.65-3.65m0 0a3 3 0 1 0-4.24-4.24m4.24 4.24L9.88 9.88"/></svg>';
function eyeWrap(input, margin) {
    const wrap = mk('div', 'relative ' + (margin || ''));
    if (input.parentNode) input.parentNode.insertBefore(wrap, input);
    wrap.append(input);
    input.classList.add('pl-12');
    const b = Object.assign(mk('button', 'absolute inset-y-0 left-0 px-4 text-slate-400 hover:text-sky-400 transition'), { type: 'button' });
    b.setAttribute('aria-label', 'إظهار كلمة السر');
    b.innerHTML = EYE_ON;
    b.onclick = () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        b.innerHTML = show ? EYE_OFF : EYE_ON;
        b.setAttribute('aria-label', show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر');
    };
    wrap.append(b);
    return wrap;
}

initCaptcha('captchaBox');                // عين كلمة السر في شاشة الدخول

// ---------- تغيير كلمة السر الإجباري (أول دخول بكلمة مؤقتة) ----------
function forcePasswordChange() {
    return new Promise(resolve => {
        const wrap = mk('div', 'fixed inset-0 z-[70] bg-slate-900 flex items-center justify-center p-4');
        const card = mk('form', 'pop w-full max-w-sm bg-slate-800 border border-slate-700 rounded-3xl p-6 shadow-2xl');
        const p1 = Object.assign(mk('input', INPUT), { type: 'password', dir: 'ltr', required: true, minLength: 10, autocomplete: 'new-password' });
        const p2 = Object.assign(mk('input', INPUT), { type: 'password', dir: 'ltr', required: true, minLength: 10, autocomplete: 'new-password' });
        const err = mk('p', 'hidden text-sm text-red-400 mb-3');
        const go = mk('button', 'btn-coral w-full py-2.5 disabled:opacity-60', 'حفظ كلمة السر والدخول');
        const out = mk('button', 'w-full mt-3 text-sm text-slate-400 hover:text-white', 'خروج');
        out.type = 'button';
        out.onclick = async () => { await db.auth.signOut(); location.reload(); };
        card.append(mk('h1', 'text-xl font-black mb-1', 'اختار كلمة سر جديدة'),
            mk('p', 'text-slate-400 text-sm mb-4', 'الكلمة اللي دخلت بيها مؤقتة. اختار كلمة سر خاصة بيك (10 حروف على الأقل) علشان تكمّل.'),
            mk('label', 'block text-sm text-slate-300 mb-1', 'كلمة السر الجديدة'), eyeWrap(p1, 'mb-3'),
            mk('label', 'block text-sm text-slate-300 mb-1', 'أعد كتابتها'), eyeWrap(p2, 'mb-3'), err, go, out);
        card.addEventListener('submit', async e => {
            e.preventDefault();
            err.classList.add('hidden');
            if (p1.value.length < 10) { err.textContent = 'كلمة السر لازم تكون 10 حروف على الأقل.'; return err.classList.remove('hidden'); }
        if (!/[a-z]/.test(p1.value) || !/[A-Z]/.test(p1.value) || !/[0-9]/.test(p1.value) || !/[^A-Za-z0-9]/.test(p1.value)) { err.textContent = 'كلمة السر لازم يكون فيها حرف كبير وحرف صغير ورقم ورمز.'; return err.classList.remove('hidden'); }
            if (p1.value !== p2.value) { err.textContent = 'الكلمتين مش متطابقتين.'; return err.classList.remove('hidden'); }
            go.disabled = true;
            const { error } = await db.auth.updateUser({ password: p1.value });
            if (error) {
                console.error('update password error:', error);
                go.disabled = false;
                err.textContent = 'تعذر تغيير كلمة السر (ممكن تكون ضعيفة أو نفس القديمة). جرّب كلمة تانية.';
                return err.classList.remove('hidden');
            }
            const { error: e2 } = await db.rpc('clear_must_change_password');
            if (e2) { console.error('clear flag error:', e2); go.disabled = false; err.textContent = 'اتغيّرت كلمة السر لكن تعذر إكمال الدخول. حاول تدخل بالكلمة الجديدة.'; return err.classList.remove('hidden'); }
            wrap.remove();
            resolve();
        });
        wrap.append(card); document.body.append(wrap);
        p1.focus();
    });
}

// ---------- تحميل وعرض (صفحات وبحث وإحصائيات من السيرفر) ----------
const PAGE_SIZE = 50;
const STUDENT_COLS = 'id, membership_number, name, phone, parent_name, parent_phone, age, is_hidden, account_locked';
let studentPage = 0, studentsTotal = 0, studentsReq = 0, stats = { students: 0, active: 0, soon: 0 };
const asciiDigits = v => String(v || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

// تحديث شامل: الباقات + المخفيين + الإحصائيات + الصفحة الحالية
async function load() {
    const [t, h] = await Promise.all([
        db.from('subscription_types').select('id, name, price').eq('is_active', true).order('sort_order'),
        myRole === 'founder' ? db.from('students').select('id, membership_number, name').eq('is_hidden', true) : Promise.resolve({ data: [] })
    ]);
    if (t.error) { console.error(t.error); return alert('تعذر تحميل البيانات.'); }
    types = t.data;
    hiddenStudents = h.error ? [] : h.data;
    if (canPerm('view_students')) await Promise.all([loadStats(), loadStudents()]);     // من غير صلاحية العرض مفيش تحميل للطلاب
}

async function loadStats() {
    const { data, error } = await db.rpc('admin_stats');
    if (error) { console.error('stats error:', error); return; }
    const r = (data && data[0]) || {};
    const before = JSON.stringify(stats);
    stats = { students: Number(r.students_count || 0), active: Number(r.active_subs || 0), soon: Number(r.expiring_soon || 0) };
    if (JSON.stringify(stats) !== before || !$('stats').childElementCount) renderStats();
}

function renderStats() {
    $('stats').replaceChildren(...[['الطلاب', stats.students], ['اشتراكات نشطة', stats.active], ['تنتهي خلال 7 أيام', stats.soon]].map(([l, n]) => {
        const c = mk('div', 'pop bg-slate-800 border border-slate-700 rounded-2xl p-5');
        c.append(mk('p', 'text-slate-400 text-sm', l), mk('p', 'text-3xl font-black mt-1', String(n)));
        return c;
    }));
}

let lastStudents = '';
async function loadStudents() {
    const my = ++studentsReq;                                   // نتجاهل أي رد قديم لو المستخدم كمّل كتابة
    const { data, error } = await db.rpc('admin_students_page',
        { p_search: asciiDigits($('search').value.trim()), p_limit: PAGE_SIZE, p_offset: studentPage * PAGE_SIZE });
    if (my !== studentsReq) return;
    if (error) {
        console.error('students page error:', error);
        lastStudents = '';
        $('pager').replaceChildren();
        return $('rows').replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="5" class="p-6 text-center text-red-400">تعذر تحميل الطلاب</td>' }));
    }
    if (!data.length && studentPage > 0) { studentPage = 0; return loadStudents(); }   // الصفحة اتشالت (بعد حذف مثلاً)
    const snap = JSON.stringify([studentPage, data]);
    if (snap === lastStudents && $('rows').childElementCount) return;      // مفيش تغيير: منعيدش الرسم
    lastStudents = snap;
    students = data;
    studentsTotal = data.length ? Number(data[0].total_count) : 0;
    render();
}

async function reopenStudent(id) {
    await load();
    const { data } = await db.from('students').select(STUDENT_COLS).eq('id', id).maybeSingle();
    if (data) openStudent(data);
}

function render() {
    renderStats();
    $('rows').replaceChildren(...students.map(st => {
        const tr = mk('tr', 'hover:bg-slate-800/60');
        const sub = st.sub_status ? { status: st.sub_status, end_date: st.sub_end_date } : null;
        const [label, cls] = sub ? (STATUS[eff(sub)] || [eff(sub), '']) : ['بدون اشتراك', 'text-slate-500'];
        const subCell = mk('td', 'p-3');
        subCell.append(mk('span', 'font-bold ' + cls, label));
        if (sub && eff(sub) === 'active') subCell.append(mk('span', 'text-slate-400 text-xs mr-2', 'حتى ' + fmt(sub.end_date)));
        const act = mk('td', 'p-3 text-left');
        const b = mk('button', 'px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold', 'إدارة');
        b.onclick = () => openStudent(st);
        act.append(b);
        if (myRole === 'founder') {                                    // ترقية الطالب لموظف (مؤسس بس)
            const pb = mk('button', 'px-3 py-1.5 rounded-lg border border-sky-600 text-sky-300 hover:bg-sky-900/30 text-xs font-bold mr-2', 'رفع الصلاحيات');
            pb.onclick = () => promoteStudent(st);
            act.append(pb);
        }
        tr.append(mk('td', 'p-3 text-slate-400', '#' + st.membership_number), mk('td', 'p-3 font-semibold', (st.account_locked ? '🔒 ' : '') + st.name), mk('td', 'p-3', st.phone), subCell, act);
        return tr;
    }));
    if (!students.length) $('rows').append(Object.assign(mk('tr'), { innerHTML: '<td colspan="5" class="p-6 text-center text-slate-500">لا توجد نتائج</td>' }));
    renderPager();
}

function renderPager() {
    const pages = Math.max(1, Math.ceil(studentsTotal / PAGE_SIZE));
    const mkB = (t, disabled, fn) => {
        const b = mk('button', 'px-4 py-2 rounded-xl border border-slate-600 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed', t);
        b.disabled = disabled; b.onclick = fn; return b;
    };
    const nav = mk('div', 'flex gap-2');
    nav.append(mkB('السابق', studentPage === 0, () => { studentPage--; loadStudents(); }),
               mkB('التالي', studentPage + 1 >= pages, () => { studentPage++; loadStudents(); }));
    $('pager').replaceChildren(mk('span', 'text-slate-400', studentsTotal ? `${studentsTotal} طالب • صفحة ${studentPage + 1} من ${pages}` : ''), nav);
}

let searchTimer;
$('search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { studentPage = 0; loadStudents(); }, 300);
});

// ---------- نافذة الطالب ----------
function openStudent(st) {
    const wrap = mk('div', 'fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4');
    const card = mk('div', 'pop w-full max-w-lg max-h-[90vh] overflow-y-auto bg-slate-800 border border-slate-700 rounded-3xl p-6 relative');
    const close = () => { wrap.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
    const x = mk('button', 'absolute top-4 left-4 text-slate-400 hover:text-white text-xl', '✕'); x.onclick = close;

    card.append(x, mk('h3', 'text-xl font-black', st.name),
        mk('p', 'text-sm text-slate-400 mb-4', `عضوية #${st.membership_number} • ${st.age} سنة • ${st.phone}`),
        mk('p', 'text-sm text-slate-400 mb-4', `ولي الأمر: ${st.parent_name} • ${st.parent_phone}`));

    if (st.account_locked) card.append(mk('p', 'text-sm text-red-400 font-bold mb-3', '🔒 الحساب مقفول: الطالب مش بيقدر يدخل الموقع.'));
    card.append(studentPhotoSection(st));

    // الاشتراكات (بتتحمّل لهذا الطالب بس)
    card.append(mk('h4', 'font-bold mt-2 mb-2', 'الاشتراكات'));
    const subsBox = mk('div', 'mb-2');
    subsBox.append(mk('p', 'text-sm text-slate-500', 'جاري التحميل...'));
    card.append(subsBox);
    db.from('subscriptions')
        .select('id, student_id, status, start_date, end_date, total_sessions, used_sessions, subscription_types(name)')
        .eq('student_id', st.id).order('created_at', { ascending: false })
        .then(({ data: mine, error: subErr }) => {
            if (subErr) { console.error(subErr); return subsBox.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر تحميل الاشتراكات.')); }
            if (!mine.length) return subsBox.replaceChildren(mk('p', 'text-sm text-slate-500', 'لا توجد اشتراكات.'));
            subsBox.replaceChildren(...mine.map(s => {
                const [label, cls] = STATUS[eff(s)] || [eff(s), ''];
                const row = mk('div', 'flex items-center justify-between gap-2 bg-slate-900 rounded-xl p-3 mb-2 text-sm');
                const info = mk('div');
                info.append(mk('p', 'font-semibold', (s.subscription_types && s.subscription_types.name) || ''),
                    mk('p', 'text-xs text-slate-400', `${fmt(s.start_date)} ← ${fmt(s.end_date)} • ${s.total_sessions - s.used_sessions}/${s.total_sessions} حصة`));
                const side = mk('div', 'flex items-center gap-2');
                side.append(mk('span', 'font-bold ' + cls, label));
                [['active', 'تفعيل', s.status === 'suspended'], ['suspended', 'إيقاف', s.status === 'active'], ['cancelled', 'إلغاء', ['active', 'suspended'].includes(s.status)]]
                    .filter(a => a[2] && isManager && canPerm('sub_status')).forEach(([to, t]) => {
                        const b = mk('button', 'px-2 py-1 rounded-lg border border-slate-600 hover:bg-slate-700 text-xs', t);
                        b.onclick = async () => {
                            if (!confirm(`${t} هذا الاشتراك؟`)) return;
                            const { error } = await db.rpc('admin_set_subscription_status', { p_id: s.id, p_status: to });
                            if (error) { console.error(error); return alert('تعذر التنفيذ (صلاحية؟).'); }
                            close(); await load(); openStudent(st);
                        };
                        side.append(b);
                    });
                if (s.status === 'cancelled' && canPerm('delete_subscription')) {
                    const x = mk('button', 'px-2 py-1 rounded-lg border border-red-600 text-red-300 hover:bg-red-900/30 text-xs', 'مسح');
                    x.onclick = async () => {
                        if (!confirm('مسح الاشتراك الملغي نهائياً؟')) return;
                        const { error } = await db.rpc('admin_delete_subscription', { p_id: s.id });
                        if (error) { console.error(error); return alert('تعذر المسح (step33 اتنفذ؟).'); }
                        close(); await load(); openStudent(st);
                    };
                    side.append(x);
                }
                row.append(info, side);
                return row;
            }));
        });

    if (canPerm('deduct_sessions')) deductionsBox(card, st);
    if (canPerm('guardian_approve')) guardiansBox(card, st);

    if (canPerm('telegram_view')) {
        const tgLine = mk('p', 'text-sm text-green-400 mt-3');
        card.append(tgLine);
        db.rpc('admin_telegram_linked', { p_student: st.id }).then(({ data }) => { if (data) tgLine.textContent = `مربوط بتليفرام ✅ ${data}`; });
    }

    // إضافة مباشرة بدون كود (مؤسس / نائب فقط)
    if (isManager && canPerm('grant_subscription')) {
        card.append(mk('h4', 'font-bold mt-5 mb-2', 'إضافة اشتراك مباشرة (بدون كود)'));
        const gsel = typeSelect();
        const gbtn = mk('button', 'w-full py-2.5 rounded-xl font-bold border border-sky-500 text-sky-300 hover:bg-sky-900/40', 'إضافة الاشتراك الآن');
        gbtn.onclick = async () => {
            if (!confirm('إضافة هذا الاشتراك للطالب مباشرة؟')) return;
            const r = await rpcOrRequest('admin_grant_subscription', { p_student_id: st.id, p_type_id: gsel.value }, 'grant_subscription', { student_id: st.id, type_id: gsel.value });
            if (r.error) { console.error(r.error); return alert('تعذر التنفيذ (صلاحية؟).'); }
            if (r.requested) return alert(REQ_SENT_MSG);       // غير المؤسس: اتبعت طلب موافقة
            close(); await load(); openStudent(st);
        };
        card.append(gsel, gbtn);
    }

    // كود تفعيل لهذا الطالب فقط (كود واحد)
    if (canPerm('codes')) card.append(mk('h4', 'font-bold mt-5 mb-2', 'كود تفعيل لهذا الطالب (كود واحد)'));
    const sel = typeSelect();
    const dur = durationField();
    const go = mk('button', 'btn-coral w-full py-2.5 disabled:opacity-60', 'توليد الكود');
    const out = mk('div', 'mt-3');
    go.onclick = async () => {
        go.disabled = true;
        const { data, error } = await db.rpc('admin_generate_codes',
            { p_type_id: sel.value, p_membership: st.membership_number, p_minutes: dur.minutes(), p_count: 1, p_note: st.name });
        go.disabled = false;
        if (error) { console.error(error); return out.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر التوليد (صلاحية؟).')); }
        const code = data[0];
        const tName = sel.options[sel.selectedIndex].text.split(' — ')[0];
        const msg = `أهلاً ${st.name}، كود تفعيل اشتراك ${tName}:\n${code}\nاكتبه في صفحة الاشتراكات على الموقع. الكود لمرة واحدة.`;
        const box = mk('div', 'pop bg-slate-900 border border-green-700 rounded-xl p-4 text-center');
        const copy = mk('button', 'px-4 py-2 rounded-lg border border-slate-600 text-sm hover:bg-slate-700', 'نسخ');
        copy.onclick = () => navigator.clipboard.writeText(code).then(() => { copy.textContent = 'تم النسخ'; });
        const wa = Object.assign(mk('a', 'px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-sm font-bold', 'إرسال على واتساب'),
            { href: `https://wa.me/20${st.phone.slice(1)}?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener' });
        const clr = mk('button', 'px-4 py-2 rounded-lg border border-red-600 text-red-300 text-sm hover:bg-red-900/30', 'مسح');
        clr.onclick = () => out.replaceChildren();
        const row = mk('div', 'flex gap-2 justify-center'); row.append(copy, wa, clr);
        box.append(Object.assign(mk('p', 'text-2xl font-black tracking-widest mb-3', code), { dir: 'ltr' }),
            mk('p', 'text-xs text-slate-400 mb-3', 'ده الكود الوحيد اللي هيظهر، ومربوط بالطالب ده بس.'), row);
        out.replaceChildren(box);
    };
    if (canPerm('codes')) card.append(field('الباقة', sel), field('صلاحية الكود', dur.node), go, out);
    const rb = mk('button', 'flex-1 py-2 rounded-xl border border-yellow-600 text-yellow-300 text-sm hover:bg-yellow-900/30', 'إعادة تعيين كلمة السر');
    rb.onclick = () => resetPassword('student', st);
    const pb = mk('button', 'flex-1 py-2 rounded-xl border border-sky-600 text-sky-300 text-sm hover:bg-sky-900/30', 'تغيير رقم الهاتف');
    pb.onclick = () => changePhone(st, () => { close(); reopenStudent(st.id); });
    const accRow = mk('div', 'flex gap-2 mt-5'); accRow.append(rb, pb);
    card.append(accRow);

    const ppb = mk('button', 'w-full mt-2 py-2 rounded-xl border border-sky-600 text-sky-300 text-sm hover:bg-sky-900/30', 'تغيير رقم ولي الأمر');
    ppb.onclick = async () => {
        const v = prompt(`رقم ولي الأمر الجديد لـ ${st.name}`, st.parent_phone);
        if (v === null) return;
        const { error } = await db.rpc('admin_set_parent_phone', { p_id: st.id, p_phone: normPhone(v) });
        if (error) {
            console.error('admin_set_parent_phone error:', error);
            const m = error.message || '';
            return alert(m.includes('bad_phone') ? 'رقم الهاتف غير صحيح.' : m.includes('same_as_student') ? 'رقم ولي الأمر لازم يختلف عن رقم الطالب.' : 'تعذر تغيير الرقم.');
        }
        close(); reopenStudent(st.id);
    };
    card.append(ppb);
    const lk = mk('button', 'w-full mt-2 py-2 rounded-xl border text-sm ' + (st.account_locked
        ? 'border-green-600 text-green-300 hover:bg-green-900/30' : 'border-red-600 text-red-300 hover:bg-red-900/30'),
        st.account_locked ? 'فتح حساب الطالب' : 'قفل حساب الطالب (منع الدخول)');
    lk.onclick = () => setStudentLock(st, !st.account_locked, () => { close(); reopenStudent(st.id); });
    card.append(lk);
    if (myRole === 'founder') {
        const hb = mk('button', 'w-full mt-5 py-2 rounded-xl border border-slate-600 text-slate-300 text-sm hover:bg-slate-700', 'إخفاء هذا الطالب (يظهر لك أنت بس)');
        hb.onclick = () => hide('student', st.id, st.name, async () => { close(); await load(); });
        card.append(hb);
        const rm = mk('button', 'w-full mt-2 py-2 rounded-xl border border-red-600 text-red-300 text-sm hover:bg-red-900/30', 'حظر أو مسح نهائي');
        rm.onclick = () => removeAccount('student', st, async () => { close(); await load(); });
        card.append(rm);
    }
    wrap.append(card); document.body.append(wrap);
}

// ---------- إعادة تعيين كلمة السر (طالب / موظف) ----------
async function resetPassword(kind, target) {
    const who = kind === 'student' ? 'الطالب' : 'الموظف';
    if (!confirm(`إعادة تعيين كلمة سر ${who} "${target.name}"؟\nكلمة السر الحالية هتتبطل فوراً، وهتظهر لك كلمة جديدة مرة واحدة بس.`)) return;
    const { data, error } = await db.functions.invoke('reset-password', { body: { kind, id: target.id } });
    if (error || !data || !data.password) {
        console.error('reset-password error:', error);
        let msg = 'تعذر إعادة تعيين كلمة السر.';
        try { msg = (await error.context.json()).error || msg; } catch (_) {}
        return alert(msg);
    }
    showNewPassword(kind, target, data.password, data.temporary);
}

function showNewPassword(kind, target, password, temporary) {
    const wrap = mk('div', 'fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4');
    const card = mk('div', 'pop w-full max-w-md bg-slate-800 border border-green-700 rounded-3xl p-6 text-center');
    const pw = Object.assign(mk('p', 'text-2xl font-black tracking-wider my-4 select-all', password), { dir: 'ltr' });
    const copy = mk('button', 'px-4 py-2 rounded-lg border border-slate-600 text-sm hover:bg-slate-700', 'نسخ');
    copy.onclick = () => navigator.clipboard.writeText(password).then(() => { copy.textContent = 'تم النسخ'; });
    const row = mk('div', 'flex gap-2 justify-center mb-4'); row.append(copy);
    if (kind !== 'staff' && target.phone) {
        const msg = `أهلاً ${target.name}، تم تعيين كلمة سر جديدة لحسابك على موقع الأكاديمية:\n${password}\nادخل برقم هاتفك وكلمة السر دي${kind === 'student' ? '، وهتختار كلمة سر جديدة خاصة بيك أول ما تدخل' : ' من صفحة ولي الأمر'}.`;
        row.append(Object.assign(mk('a', 'px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-sm font-bold', 'إرسال على واتساب'),
            { href: `https://wa.me/20${target.phone.slice(1)}?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener' }));
    }
    const done = mk('button', 'btn-coral w-full py-2.5', 'تم');
    done.onclick = () => wrap.remove();
    card.append(mk('h3', 'text-lg font-black text-green-400', 'تم تعيين كلمة سر جديدة'),
        mk('p', 'text-sm text-slate-400', target.name), pw, row,
        ...([temporary === true
            ? mk('p', 'text-xs text-green-300 mb-2', 'الكلمة دي مؤقتة: هيطلب منه يختار كلمة سر جديدة أول ما يدخل.')
            : mk('p', 'text-xs text-red-300 mb-2', 'تنبيه: الإجبار على تغيير الكلمة مش متفعّل. شغّل step14.sql و step21.sql وانشر نسخة reset-password الجديدة على Supabase.')]),
        mk('p', 'text-xs text-yellow-300 mb-4', 'الكلمة دي مش هتظهر تاني. سلّمها للشخص دلوقتي.'), done);
    wrap.append(card); document.body.append(wrap);
}

// ---------- تغيير رقم هاتف الطالب ----------
const normPhone = v => String(v || '')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/\D/g, '');

function changePhone(st, onDone) {
    const wrap = mk('div', 'fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4');
    const card = mk('div', 'pop w-full max-w-md bg-slate-800 border border-slate-700 rounded-3xl p-6');
    const input = Object.assign(mk('input', 'w-full bg-slate-900 border border-slate-600 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sky-500'),
        { type: 'text', dir: 'ltr', inputMode: 'numeric', maxLength: 11, placeholder: '01xxxxxxxxx' });
    input.addEventListener('input', () => { input.value = normPhone(input.value).slice(0, 11); });
    const err = mk('p', 'hidden text-sm text-red-400 mt-2');
    const go = mk('button', 'btn-coral flex-1 py-2.5 disabled:opacity-60', 'تغيير الرقم');
    const cancel = mk('button', 'flex-1 py-2.5 rounded-xl border border-slate-600 hover:bg-slate-700', 'إلغاء');
    cancel.onclick = () => wrap.remove();
    const row = mk('div', 'flex gap-2 mt-4'); row.append(go, cancel);
    card.append(mk('h3', 'text-lg font-black mb-1', 'تغيير رقم هاتف الطالب'),
        mk('p', 'text-sm text-slate-400 mb-4', `${st.name} • الرقم الحالي: ${st.phone}`), input, err, row);

    go.onclick = async () => {
        const phone = input.value;
        err.classList.add('hidden');
        if (!/^(010|011|012|015)\d{8}$/.test(phone)) { err.textContent = 'رقم الهاتف غير صحيح.'; return err.classList.remove('hidden'); }
        if (!confirm(`تغيير رقم ${st.name} إلى ${phone}؟\nالطالب هيدخل بالرقم الجديد وبنفس كلمة سره.`)) return;
        go.disabled = true;
        const { error } = await db.functions.invoke('change-student-phone', { body: { id: st.id, phone } });
        go.disabled = false;
        if (error) {
            console.error('change-student-phone error:', error);
            let msg = 'تعذر تغيير الرقم.';
            try { msg = (await error.context.json()).error || msg; } catch (_) {}
            err.textContent = msg; return err.classList.remove('hidden');
        }
        const done = mk('button', 'btn-coral w-full py-2.5', 'تم');
        done.onclick = () => { wrap.remove(); onDone(); };
        card.replaceChildren(mk('h3', 'text-lg font-black text-green-400 mb-2', 'تم تغيير الرقم'),
            mk('p', 'text-sm text-slate-300 mb-4', `الطالب هيدخل من دلوقتي برقم ${phone} وبنفس كلمة سره القديمة. بلّغه بالرقم الجديد.`), done);
    };
    wrap.append(card); document.body.append(wrap); input.focus();
}

// ---------- صورة الطالب (تخزين خاص + روابط مؤقتة) ----------
const PHOTO_BUCKET = 'student-photos';
const photoPath = id => `${id}/photo.jpg`;

async function toSquareJpeg(file, size = 400) {
    if (!file || !/^image\//.test(file.type)) throw new Error('not_image');
    if (file.size > 15 * 1024 * 1024) throw new Error('too_big');
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((res, rej) => {
            const i = new Image();
            i.onload = () => res(i);
            i.onerror = () => rej(new Error('bad_image'));
            i.src = url;
        });
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        if (!side) throw new Error('bad_image');
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
        return await new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('encode_failed')), 'image/jpeg', 0.85));
    } finally { URL.revokeObjectURL(url); }
}
function photoErrorText(err) {
    const m = String((err && err.message) || '');
    if (m === 'not_image') return 'اختار ملف صورة (JPG أو PNG).';
    if (m === 'too_big') return 'الصورة كبيرة قوي. اختار صورة أصغر.';
    if (m === 'bad_image') return 'الصورة دي مش مدعومة. جرّب صورة JPG أو PNG.';
    return 'تعذر رفع الصورة. حاول مرة تانية.';
}

function studentPhotoSection(st) {
    const box = mk('div', 'flex items-center gap-4 mb-4');
    const img = Object.assign(mk('img', 'hidden w-20 h-20 rounded-full object-cover border border-slate-600'), { alt: '' });
    const ph = mk('div', 'w-20 h-20 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-3xl', '👤');
    const input = Object.assign(mk('input', 'hidden'), { type: 'file', accept: 'image/*' });
    const up = mk('button', 'px-3 py-1.5 rounded-lg border border-sky-600 text-sky-300 text-xs hover:bg-sky-900/30 disabled:opacity-60', 'رفع / تغيير الصورة');
    const rm = mk('button', 'hidden px-3 py-1.5 rounded-lg border border-red-600 text-red-300 text-xs hover:bg-red-900/30', 'حذف الصورة');
    const msg = mk('p', 'text-xs mt-2 hidden');
    const side = mk('div'), btns = mk('div', 'flex gap-2'); btns.append(up, rm);
    side.append(btns, msg, mk('p', 'text-xs text-slate-500 mt-2', 'ارفع الصورة بعد التأكد من موافقة ولي الأمر.'));
    box.append(img, ph, side, input);
    const say = (text, ok) => { msg.textContent = text; msg.className = 'text-xs mt-2 ' + (ok ? 'text-green-400' : 'text-red-400'); };

    async function show() {
        const { data, error } = await db.storage.from(PHOTO_BUCKET).createSignedUrl(photoPath(st.id), 300);
        const has = !error && !!(data && data.signedUrl);
        img.classList.toggle('hidden', !has); ph.classList.toggle('hidden', has); rm.classList.toggle('hidden', !has);
        if (has) img.src = data.signedUrl;
    }
    up.onclick = () => input.click();
    input.onchange = async () => {
        const file = input.files[0]; input.value = '';
        if (!file) return;
        up.disabled = true; say('جاري رفع الصورة...', true);
        try {
            const blob = await toSquareJpeg(file);
            const { error } = await db.storage.from(PHOTO_BUCKET).upload(photoPath(st.id), blob, { contentType: 'image/jpeg', upsert: true });
            if (error) throw error;
            say('تم حفظ الصورة.', true); await show();
        } catch (err) {
            console.error('photo upload error:', err);
            say(photoErrorText(err), false);
        } finally { up.disabled = false; }
    };
    rm.onclick = async () => {
        if (!confirm('حذف صورة الطالب؟')) return;
        const { error } = await db.storage.from(PHOTO_BUCKET).remove([photoPath(st.id)]);
        if (error) { console.error('photo remove error:', error); return say('تعذر حذف الصورة.', false); }
        say('تم حذف الصورة.', true); show();
    };
    show();
    return box;
}

// ---------- قفل / فتح حساب الطالب ----------
async function setStudentLock(st, locked, onDone) {
    const q = locked
        ? `قفل حساب "${st.name}"؟\nمش هيقدر يدخل الموقع لحد ما تفتحه. (لو كان داخل دلوقتي ممكن يفضل شغال لحد ساعة تقريباً.)`
        : `فتح حساب "${st.name}"؟`;
    if (!confirm(q)) return;
    const { error } = await db.functions.invoke('set-student-lock', { body: { id: st.id, locked } });
    if (error) {
        console.error('set-student-lock error:', error);
        let msg = 'تعذر تنفيذ العملية.';
        try { msg = (await error.context.json()).error || msg; } catch (_) {}
        return alert(msg);
    }
    onDone();
}

// ---------- عين إظهار/إخفاء كلمة السر ----------
document.querySelectorAll('input[type="password"]').forEach(input => {
    const wrap = mk('div', 'relative');
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    if (input.classList.contains('mb-4')) { input.classList.remove('mb-4'); wrap.classList.add('mb-4'); }
    input.classList.add('pl-12');
    const EYE = '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    const btn = mk('button', 'absolute inset-y-0 left-0 px-4 text-slate-400 hover:text-sky-400 transition');
    btn.innerHTML = EYE;
    btn.type = 'button';
    btn.setAttribute('aria-label', 'إظهار أو إخفاء كلمة السر');
    btn.onclick = () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.innerHTML = show ? EYE_OFF : EYE;
    };
    wrap.appendChild(btn);
});

boot();

// ---------- خصم حصة يدوي وسجل الخصم (step45) ----------
function deductionsBox(card, st) {
    const box = mk('div', 'mt-4');
    card.append(box);
    const load = async () => {
        const { data, error } = await db.rpc('admin_list_deductions', { p_student: st.id });
        if (error) return console.error(error);
        const add = mk('button', 'px-3 py-1.5 rounded-lg border border-yellow-600 text-yellow-300 text-sm mb-2', 'خصم حصة');
        add.onclick = async () => {
            const reason = prompt('سبب الخصم:');
            if (!reason) return;
            let date = null;
            if (myRole === 'founder') {
                const v = prompt('تاريخ الحصة (سيبه فاضي للنهارده) بالشكل 2026-12-25:', '');
                if (v === null) return;
                date = asciiDigits(v.trim()) || null;
            }
            const { error: e } = await db.rpc('admin_deduct_session', { p_student: st.id, p_reason: reason, p_date: date });
            if (e) { console.error(e); return alert(e.message.includes('no_active') ? 'مفيش اشتراك ساري.' : 'تعذر الخصم.'); }
            load();
        };
        const rows = data.map(d => {
            const row = mk('div', 'flex items-center justify-between gap-2 text-xs border-t border-slate-800 py-1');
            row.append(mk('span', '', `${fmt(d.session_date)} • ${d.kind === 'absence' ? 'غياب (تلقائي)' : 'يدوي: ' + d.reason + ' • ' + (d.by_name || '')}`
                + (d.reverted_at ? ` • رجعت ${d.reverted_name ? 'بواسطة ' + d.reverted_name : ''}` : '')));
            if (!d.reverted_at) {
                const undo = mk('button', 'px-2 py-1 rounded-lg border border-sky-600 text-sky-300', 'رجّعها');
                undo.onclick = async () => {
                    const { error: e } = await db.rpc('admin_revert_deduction', { p_id: d.id });
                    if (e) { console.error(e); return alert('تعذر التنفيذ.'); }
                    load();
                };
                row.append(undo);
            }
            return row;
        });
        const excuse = mk('button', 'px-3 py-1.5 mr-2 rounded-lg border border-sky-600 text-sky-300 text-sm mb-2', 'عذر عن النهارده');
        excuse.onclick = async () => {
            const why = prompt('سبب العذر (اختياري). العذر لحصة النهارده بس:', '');
            if (why === null) return;
            const { error: e } = await db.rpc('admin_excuse_today', { p_student: st.id, p_reason: why });
            alert(e ? 'تعذر التنفيذ.' : 'اتسجّل.');
            if (!e) load();
        };
        const history = mk('div', 'mt-3');
        box.replaceChildren(add, excuse, ...rows, history);
        const { data: h, error: he } = await db.rpc('student_session_history', { p_student: st.id });
        if (he) return console.error(he);
        history.append(mk('p', 'font-bold mb-1', 'سجل الحصص'), ...h.map(x => mk('p', 'text-xs border-t border-slate-800 py-1',
            `${fmt(x.date)} • ${x.type}${x.at ? ' • ' + fmtDT(x.at) : ''}${x.reason ? ' • السبب: ' + x.reason : ''}`)));
    };
    load();
}

// ---------- أولياء الأمور في ملف الطالب (step49) ----------
function guardiansBox(card, st) {
    const box = mk('div', 'mt-4');
    card.append(box);
    const load = async () => {
        const { data, error } = await db.rpc('admin_list_guardians', { p_student: st.id });
        if (error) return console.error(error);
        const run = async (chat, ok) => {
            if (!confirm(ok ? 'الموافقة على ولي الأمر؟ اتأكد منه بمكالمة.' : 'إلغاء ربط ولي الأمر؟')) return;
            const { error: e } = await db.rpc('admin_decide_guardian', { p_student: st.id, p_chat: chat, p_ok: ok });
            if (e) return alert('تعذر التنفيذ.');
            load();
        };
        const rows = data.map(g => {
            const row = mk('div', 'flex items-center justify-between gap-2 text-sm border-t border-slate-800 py-1');
            const state = g.banned ? 'محظور' : g.status === 'pending' ? 'مستني موافقتك' : g.has_account ? 'مربوط وعنده حساب'
                : g.via_telegram ? 'مربوط بتليجرام' : 'مربوط، لسه ما عملش حساب';
            row.append(mk('span', '', `${g.name || 'ولي أمر'} • ${g.phone} • ${state}`));
            const btns = mk('div', 'flex gap-2');
            if (g.status === 'pending') { const y = mk('button', 'px-2 py-1 rounded-lg border border-green-600 text-green-300 text-xs', 'موافق'); y.onclick = () => run(g.chat_id, true); btns.append(y); }
            const n = mk('button', 'px-2 py-1 rounded-lg border border-red-600 text-red-300 text-xs', 'فك الربط'); n.onclick = () => run(g.chat_id, false); btns.append(n);
            row.append(btns); return row;
        });
        const giveCode = async () => {
            if (!confirm('اتأكدت إن اللي قدامك ولي أمر الطالب؟')) return;
            const { data: code, error: e } = await db.rpc('admin_guardian_code', { p_student: st.id });
            if (e) return alert(e.message.includes('guardian_banned') ? 'ولي الأمر ده محظور.' : 'تعذر التنفيذ (الطالب لازم يكون متوافق عليه).');
            alert(`الكود: ${code}\nصالح 24 ساعة. يكتبه في صفحة "ولي الأمر" برقمه ورقم ابنه.`);
            load();
        };
        const extra = [];
        const needsCode = data.some(g => g.status === 'approved' && !g.has_account && !g.banned);
        if (!data.length || needsCode) {
            const b = mk('button', 'mt-2 px-3 py-1.5 rounded-lg border border-slate-600 text-sm', data.length ? 'طلّع كود تسجيل' : 'ولي أمر من غير تليجرام: طلّع كود');
            b.onclick = giveCode;
            extra.push(b);
        }
        box.replaceChildren(mk('p', 'font-bold mb-1', 'أولياء الأمور'), ...rows, ...extra);
    };
    load();
}

// عين إظهار كلمة السر لأي خانة بتظهر بعد تحميل الصفحة كمان
(() => {
    const add = () => document.querySelectorAll('input[type="password"]').forEach(input => {
        if (input.dataset.eye || input.parentElement.querySelector(':scope > button[aria-label*="كلمة السر"]')) return;
        input.dataset.eye = '1';
        const wrap = document.createElement('div');
        wrap.style.position = 'relative';
        input.before(wrap);
        wrap.append(input);
        if (input.classList.contains('mb-4')) { input.classList.remove('mb-4'); wrap.style.marginBottom = '1rem'; }
        input.style.paddingLeft = '3rem';
        const b = Object.assign(document.createElement('button'), { type: 'button', textContent: '👁' });
        b.setAttribute('aria-label', 'إظهار أو إخفاء كلمة السر');
        b.style.cssText = 'position:absolute;left:0;top:0;bottom:0;padding:0 .9rem;';
        b.onclick = () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; b.textContent = show ? '🙈' : '👁'; };
        wrap.append(b);
    });
    const start = () => { add(); new MutationObserver(add).observe(document.body, { childList: true, subtree: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start)); else start();
})();

// قايمة شروط كلمة السر الجديدة، بتتعلّم وإنت بتكتب
(() => {
    const RULES = [['حرف كبير (A-Z)', /[A-Z]/], ['حرف صغير (a-z)', /[a-z]/], ['رقم', /[0-9]/], ['رمز زي @ # !', /[^A-Za-z0-9]/]];
    const add = () => document.querySelectorAll('input[autocomplete="new-password"], #sPass').forEach(input => {
        const scope = input.closest('form') || document.body;
        if (input.id === 'confirmPassword' || scope.querySelector('[data-pwlist]')) return;
        const min = input.minLength > 0 ? input.minLength : 8;
        const list = document.createElement('ul');
        list.dataset.pwlist = '1';
        list.style.cssText = 'font-size:.8rem;margin:.4rem 0 .8rem;line-height:1.7';
        const items = [[`${min} حروف على الأقل`, { test: v => v.length >= min }], ...RULES];
        const paint = () => list.replaceChildren(...items.map(([t, r]) => {
            const li = document.createElement('li'), ok = r.test(input.value);
            li.textContent = (ok ? '✅ ' : '▫️ ') + t;
            li.style.color = ok ? '#4ade80' : '#94a3b8';
            return li;
        }));
        input.addEventListener('input', paint);
        paint();
        (input.parentElement.querySelector(':scope > button') ? input.parentElement : input).after(list);
    });
    const start = () => { add(); new MutationObserver(add).observe(document.body, { childList: true, subtree: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 50)); else setTimeout(start, 50);
})();

// لو النهارده مش يوم المجموعة: رسالة واضحة، والمؤسس بس يقدر يسجلها حصة تعويضية.
async function attendanceRpc(fn, args) {
    let res = await db.rpc(fn, args);
    const m = String((res.error && res.error.message) || '').match(/wrong_day:(.*)/);
    if (!m) return res;
    const msg = `مجموعة الطالب يوم ${m[1]} — النهاردة مش يوم حصته`;
    const { data: role } = await db.rpc('my_staff_role');
    if (role === 'founder' && confirm(msg + '.\nتسجلها حصة تعويضية؟')) return db.rpc(fn, { ...args, p_makeup: true });
    if (role !== 'founder') alert(msg);
    res.error.dayMsg = msg;
    return res;
}
