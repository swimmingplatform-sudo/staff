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
            return loginError('تعذر التحقق من صلاحيتك الآن. حاول مرة تانية بعد شوية.');
        }
        if (mail.endsWith('@students.swimacademy-app.com'))
            return loginError('ده حساب طالب (مسجّل دخول من موقع الطلاب على نفس العنوان). تم تسجيل خروجه، ادخل الآن بإيميل الموظف.');
        console.warn('Not a staff account:', mail, uid);
        return loginError('هذا الحساب غير مسجّل كموظف.');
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
    if (window.initAudit) initAudit();      // لازم قبل initStaff (هي اللي بتفتح أول تبويب)
    if (window.initStaff) initStaff();
}

// ---------- تحميل وعرض ----------
async function load() {
    const [s, u, t] = await Promise.all([
        db.from('students').select('id, membership_number, name, phone, parent_name, parent_phone, age, is_hidden, account_locked').order('membership_number'),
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
        tr.append(mk('td', 'p-3 text-slate-400', '#' + st.membership_number), mk('td', 'p-3 font-semibold', (st.account_locked ? '🔒 ' : '') + st.name), mk('td', 'p-3', st.phone), subCell, act);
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

    if (st.account_locked) card.append(mk('p', 'text-sm text-red-400 font-bold mb-3', '🔒 الحساب مقفول: الطالب مش بيقدر يدخل الموقع.'));
    card.append(studentPhotoSection(st));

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
    const rb = mk('button', 'flex-1 py-2 rounded-xl border border-yellow-600 text-yellow-300 text-sm hover:bg-yellow-900/30', 'إعادة تعيين كلمة السر');
    rb.onclick = () => resetPassword('student', st);
    const pb = mk('button', 'flex-1 py-2 rounded-xl border border-sky-600 text-sky-300 text-sm hover:bg-sky-900/30', 'تغيير رقم الهاتف');
    pb.onclick = () => changePhone(st, () => { close(); load().then(() => { const f = students.find(x => x.id === st.id); if (f) openStudent(f); }); });
    const accRow = mk('div', 'flex gap-2 mt-5'); accRow.append(rb, pb);
    card.append(accRow);
    const lk = mk('button', 'w-full mt-2 py-2 rounded-xl border text-sm ' + (st.account_locked
        ? 'border-green-600 text-green-300 hover:bg-green-900/30' : 'border-red-600 text-red-300 hover:bg-red-900/30'),
        st.account_locked ? 'فتح حساب الطالب' : 'قفل حساب الطالب (منع الدخول)');
    lk.onclick = () => setStudentLock(st, !st.account_locked, () => { close(); load().then(() => { const f = students.find(x => x.id === st.id); if (f) openStudent(f); }); });
    card.append(lk);
    if (myRole === 'founder') {
        const hb = mk('button', 'w-full mt-5 py-2 rounded-xl border border-slate-600 text-slate-300 text-sm hover:bg-slate-700', 'إخفاء هذا الطالب (يظهر لك أنت بس)');
        hb.onclick = () => hide('student', st.id, st.name, async () => { close(); await load(); });
        card.append(hb);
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
    showNewPassword(kind, target, data.password);
}

function showNewPassword(kind, target, password) {
    const wrap = mk('div', 'fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4');
    const card = mk('div', 'pop w-full max-w-md bg-slate-800 border border-green-700 rounded-3xl p-6 text-center');
    const pw = Object.assign(mk('p', 'text-2xl font-black tracking-wider my-4 select-all', password), { dir: 'ltr' });
    const copy = mk('button', 'px-4 py-2 rounded-lg border border-slate-600 text-sm hover:bg-slate-700', 'نسخ');
    copy.onclick = () => navigator.clipboard.writeText(password).then(() => { copy.textContent = 'تم النسخ'; });
    const row = mk('div', 'flex gap-2 justify-center mb-4'); row.append(copy);
    if (kind === 'student' && target.phone) {
        const msg = `أهلاً ${target.name}، تم تعيين كلمة سر جديدة لحسابك على موقع الأكاديمية:\n${password}\nادخل برقم هاتفك وكلمة السر دي.`;
        row.append(Object.assign(mk('a', 'px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-sm font-bold', 'إرسال على واتساب'),
            { href: `https://wa.me/20${target.phone.slice(1)}?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener' }));
    }
    const done = mk('button', 'btn-coral w-full py-2.5', 'تم');
    done.onclick = () => wrap.remove();
    card.append(mk('h3', 'text-lg font-black text-green-400', 'تم تعيين كلمة سر جديدة'),
        mk('p', 'text-sm text-slate-400', target.name), pw, row,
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
