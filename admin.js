// ==========================================================
// بوابة الإدارة — موقع منفصل. كل الصلاحيات بتتفرض من قاعدة البيانات (RLS + دوال admin_*).
// ==========================================================
const SUPABASE_URL = 'https://rtoxvtyixqmgsyjqwiqf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LJeF9wcjvYQMMGVIOIJjSQ_2nDjZ5zX'; // مفتاح عام فقط. لا تحط service_role هنا أبداً
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = id => document.getElementById(id);
const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const today = () => new Date().toLocaleDateString('en-CA');
const fmt = d => d ? new Date(d).toLocaleDateString('en-GB') : '-';
const STATUS = { active: ['نشط', 'text-green-400'], suspended: ['موقوف', 'text-yellow-400'], cancelled: ['ملغي', 'text-red-400'],
                 expired: ['منتهي', 'text-red-400'], deleted: ['محذوف', 'text-red-400'], new: ['طلب', 'text-sky-400'], review: ['مراجعة', 'text-sky-400'], awaiting_payment: ['انتظار دفع', 'text-yellow-400'] };

let students = [], subs = [], types = [];
let isManager = false, myRole = '', hiddenStudents = [];   // مؤسس أو نائب
const eff = s => (s.status === 'active' && s.end_date < today()) ? 'expired' : s.status;

// ---------- الدخول ----------
$('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button:not([type="button"])'); btn.disabled = true;
    const { error } = await db.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
    btn.disabled = false;
    if (error) return loginError(error.status === 429 ? 'محاولات كتير. استنى شوية.' : 'البريد أو كلمة السر غير صحيحة.');
    boot();
});
function loginError(msg) { $('loginErr').textContent = msg; $('loginErr').classList.remove('hidden'); }
$('logoutBtn').onclick = async () => { await db.auth.signOut(); location.reload(); };

async function boot() {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return;
    const { data: staff, error: stErr } = await db.from('staff').select('name, role').eq('id', session.user.id).maybeSingle();
    if (stErr || !staff) {
        const uid = session.user.id, mail = session.user.email || '';
        await db.auth.signOut();
        if (stErr) {
            console.error(stErr);
            return loginError(`تعذر التحقق من صلاحيتك: ${[stErr.code, stErr.message].filter(Boolean).join(' | ')}`);
        }
        if (mail.endsWith('@students.swimacademy-app.com'))
            return loginError('ده حساب طالب (مسجّل دخول من موقع الطلاب على نفس العنوان). تم تسجيل خروجه، ادخل الآن بإيميل الموظف.');
        return loginError(`الحساب ${mail} غير مسجّل كموظف. المعرّف: ${uid}`);
    }
    $('loginView').classList.add('hidden');
    $('dashView').classList.remove('hidden');
    if (staff.role === 'coach') {                      // منصة المدربين لسه مش جاهزة
        await db.auth.signOut();
        return loginError('منصة المدربين لسه قيد التجهيز. هتتفعل قريباً.');
    }
    myRole = staff.role;
    isManager = true;                                  // مؤسس / نائب / مشرف عام
    $('who').textContent = `${staff.name} (${ROLE_AR[staff.role] || staff.role})`;
    await load();
    if (window.initCodes) initCodes();
    if (window.initStaff) initStaff();
}

// ---------- تحميل وعرض ----------
async function load() {
    const [s, u, t] = await Promise.all([
        db.from('students').select('id, membership_number, name, phone, parent_name, parent_phone, age, is_hidden').order('membership_number'),
        db.from('subscriptions').select('id, student_id, status, start_date, end_date, total_sessions, used_sessions, subscription_types(name)').order('created_at', { ascending: false }),
        db.from('subscription_types').select('id, name, price').eq('is_active', true).order('sort_order')
    ]);
    if (s.error || u.error || t.error) { console.error(s.error || u.error || t.error); return alert('تعذر تحميل البيانات.'); }
    students = s.data.filter(x => !x.is_hidden); hiddenStudents = s.data.filter(x => x.is_hidden);
    const vis = new Set(students.map(x => x.id));
    subs = u.data.filter(x => vis.has(x.student_id)); types = t.data;
    render();
}

const liveSubs = id => subs.filter(x => x.student_id === id && x.status === 'active' && x.end_date >= today());
const mainSub = id => liveSubs(id)[0] || subs.find(x => x.student_id === id);

function render() {
    const live = subs.filter(x => x.status === 'active' && x.end_date >= today() && x.start_date <= today());
    const soon = live.filter(x => (new Date(x.end_date) - new Date(today())) / 864e5 <= 7);
    $('stats').replaceChildren(...[['الطلاب', students.length], ['اشتراكات نشطة', live.length], ['تنتهي خلال 7 أيام', soon.length]].map(([l, n]) => {
        const c = mk('div', 'pop bg-slate-800 border border-slate-700 rounded-2xl p-5');
        c.append(mk('p', 'text-slate-400 text-sm', l), mk('p', 'text-3xl font-black mt-1', String(n)));
        return c;
    }));

    const q = $('search').value.trim().toLowerCase();
    const list = students.filter(x => !q || [x.name, x.phone, x.parent_phone, String(x.membership_number)].some(v => v.toLowerCase().includes(q)));
    $('rows').replaceChildren(...list.map(st => {
        const tr = mk('tr', 'hover:bg-slate-800/60');
        const sub = mainSub(st.id), [label, cls] = sub ? (STATUS[eff(sub)] || [eff(sub), '']) : ['بدون اشتراك', 'text-slate-500'];
        const subCell = mk('td', 'p-3');
        subCell.append(mk('span', 'font-bold ' + cls, label));
        if (sub && eff(sub) === 'active') subCell.append(mk('span', 'text-slate-400 text-xs mr-2', 'حتى ' + fmt(sub.end_date)));
        const act = mk('td', 'p-3 text-left');
        const b = mk('button', 'px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold', 'إدارة');
        b.onclick = () => openStudent(st);
        act.append(b);
        tr.append(mk('td', 'p-3 text-slate-400', '#' + st.membership_number), mk('td', 'p-3 font-semibold', st.name), mk('td', 'p-3', st.phone), subCell, act);
        return tr;
    }));
    if (!list.length) $('rows').append(Object.assign(mk('tr'), { innerHTML: '<td colspan="5" class="p-6 text-center text-slate-500">لا توجد نتائج</td>' }));
}
$('search').addEventListener('input', render);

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

    // الاشتراكات
    card.append(mk('h4', 'font-bold mt-2 mb-2', 'الاشتراكات'));
    const mine = subs.filter(x => x.student_id === st.id);
    if (!mine.length) card.append(mk('p', 'text-sm text-slate-500 mb-4', 'لا توجد اشتراكات.'));
    mine.forEach(s => {
        const [label, cls] = STATUS[eff(s)] || [eff(s), ''];
        const row = mk('div', 'flex items-center justify-between gap-2 bg-slate-900 rounded-xl p-3 mb-2 text-sm');
        const info = mk('div');
        info.append(mk('p', 'font-semibold', (s.subscription_types && s.subscription_types.name) || ''),
            mk('p', 'text-xs text-slate-400', `${fmt(s.start_date)} ← ${fmt(s.end_date)} • ${s.total_sessions - s.used_sessions}/${s.total_sessions} حصة`));
        const side = mk('div', 'flex items-center gap-2');
        side.append(mk('span', 'font-bold ' + cls, label));
        [['active', 'تفعيل', s.status === 'suspended'], ['suspended', 'إيقاف', s.status === 'active'], ['cancelled', 'إلغاء', ['active', 'suspended'].includes(s.status)]]
            .filter(a => a[2] && isManager).forEach(([to, t]) => {
                const b = mk('button', 'px-2 py-1 rounded-lg border border-slate-600 hover:bg-slate-700 text-xs', t);
                b.onclick = async () => {
                    if (!confirm(`${t} هذا الاشتراك؟`)) return;
                    const { error } = await db.rpc('admin_set_subscription_status', { p_id: s.id, p_status: to });
                    if (error) { console.error(error); return alert('تعذر التنفيذ (صلاحية؟).'); }
                    close(); await load(); openStudent(st);
                };
                side.append(b);
            });
        row.append(info, side); card.append(row);
    });

    // إضافة مباشرة بدون كود (مؤسس / نائب فقط)
    if (isManager) {
        card.append(mk('h4', 'font-bold mt-5 mb-2', 'إضافة اشتراك مباشرة (بدون كود)'));
        const gsel = typeSelect();
        const gbtn = mk('button', 'w-full py-2.5 rounded-xl font-bold border border-sky-500 text-sky-300 hover:bg-sky-900/40', 'إضافة الاشتراك الآن');
        gbtn.onclick = async () => {
            if (!confirm('إضافة هذا الاشتراك للطالب مباشرة؟')) return;
            const { error } = await db.rpc('admin_grant_subscription', { p_student_id: st.id, p_type_id: gsel.value });
            if (error) { console.error(error); return alert('تعذر التنفيذ (صلاحية؟).'); }
            close(); await load(); openStudent(st);
        };
        card.append(gsel, gbtn);
    }

    // كود تفعيل لهذا الطالب فقط (كود واحد)
    card.append(mk('h4', 'font-bold mt-5 mb-2', 'كود تفعيل لهذا الطالب (كود واحد)'));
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
    card.append(field('الباقة', sel), field('صلاحية الكود', dur.node), go, out);
    if (myRole === 'founder') {
        const hb = mk('button', 'w-full mt-5 py-2 rounded-xl border border-slate-600 text-slate-300 text-sm hover:bg-slate-700', 'إخفاء هذا الطالب (يظهر لك أنت بس)');
        hb.onclick = () => hide('student', st.id, st.name, async () => { close(); await load(); });
        card.append(hb);
    }
    wrap.append(card); document.body.append(wrap);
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
