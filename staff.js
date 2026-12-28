// تبويب الموظفين (مؤسس + نائب) وتبويب المخفيين (مؤسس فقط). بيتحمّل بعد codes.js.
// الحساب اللي اتعمل برقم هاتف إيميله داخلي: نعرض الرقم بس
const staffIdLabel = e => !e ? '-' : e.endsWith('@students.swimacademy-app.com') ? e.split('@')[0] : e;
const randomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const a = new Uint32Array(14); crypto.getRandomValues(a);
    return Array.from(a, n => chars[n % chars.length]).join('');
};
// الماسح (receptionist) ليه تبويب لوحده (تحت)، فمش هنا
const ROLES_FOR = { founder: ['deputy', 'general_supervisor', 'coach'], deputy: ['general_supervisor', 'coach'] };

window.initStaff = function () {
    if (ROLES_FOR[myRole]) {
        $('tabStaff').dataset.on = '1'; $('tabStaff').classList.remove('hidden'); $('tabStaff').onclick = () => showTab('t'); buildStaffForm();
        $('tabScanners').dataset.on = '1'; $('tabScanners').classList.remove('hidden'); $('tabScanners').onclick = () => showTab('m'); buildScannersForm();
    }
    if (myRole === 'founder') { $('tabHidden').dataset.on = '1'; $('tabHidden').classList.remove('hidden'); $('tabHidden').onclick = () => showTab('h'); initBanned(); initInfo(); }
    showTab('s');
};

function buildStaffForm() {
    const email = Object.assign(mk('input', INPUT), { type: 'text', inputMode: 'email', dir: 'ltr', placeholder: '01xxxxxxxxx أو name@gmail.com' });
    const phone = Object.assign(mk('input', INPUT), { type: 'tel', dir: 'ltr', placeholder: '01xxxxxxxxx (إلزامي مع الإيميل)' });
    const name = Object.assign(mk('input', INPUT), { type: 'text', maxLength: 60 });
    const pass = Object.assign(mk('input', INPUT + ' font-mono'), { type: 'text', dir: 'ltr', placeholder: '10 حروف على الأقل' });
    const gen = mk('button', 'px-3 rounded-xl border border-slate-600 text-sm hover:bg-slate-700 whitespace-nowrap', 'توليد');
    gen.type = 'button'; gen.onclick = () => { pass.value = randomPassword(); };
    const passRow = mk('div', 'flex gap-2'); passRow.append(pass, gen);
    const role = mk('select', INPUT);
    ROLES_FOR[myRole].forEach(r => role.append(Object.assign(mk('option', '', ROLE_AR[r]), { value: r })));
    const temp = Object.assign(mk('input'), { type: 'checkbox', checked: true });
    const tempRow = mk('label', 'flex items-center gap-2 text-sm mb-3');
    tempRow.append(temp, mk('span', '', 'كلمة سر مؤقتة: الموظف يغيّرها بنفسه أول ما يدخل'));
    const go = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'إنشاء الحساب');
    const out = mk('div', 'mt-4');
    const grid = mk('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4');
    grid.append(field('الاسم', name), field('رقم الهاتف أو البريد', email), field('الموبايل (لو كتبت بريد)', phone), field('كلمة السر', passRow), field('الدور', role));
    $('staffForm').replaceChildren(grid, tempRow, go, out);

    go.onclick = async () => {
        go.disabled = true;
        const { error } = await db.functions.invoke('create-staff', { body: { phone: phone.value, email: email.value, password: pass.value, name: name.value, role: role.value, temporary: temp.checked } });
        go.disabled = false;
        if (error) {
            console.error('create-staff error:', error);
            let msg = 'تعذر إنشاء الحساب.';
            try { msg = (await error.context.json()).error || msg; } catch (_) {}
            return out.replaceChildren(mk('p', 'text-sm text-red-400', msg));
        }
        const box = mk('div', 'pop bg-slate-900 border border-green-700 rounded-xl p-4 text-sm');
        box.append(mk('p', 'font-bold text-green-400 mb-2', 'تم إنشاء الحساب. ابعت البيانات دي للموظف (مش هتظهر تاني):'),
            ...(temp.checked ? [mk('p', 'text-xs text-yellow-300 mb-2', 'الكلمة دي مؤقتة: هيطلب منه يختار كلمة سر جديدة أول ما يدخل.')] : []),
            Object.assign(mk('p', 'font-mono', `${email.value}\n${pass.value}`), { dir: 'ltr', style: 'white-space:pre-line' }));
        out.replaceChildren(box);
        [email, phone, name, pass].forEach(i => { i.value = ''; });
        loadStaff();
    };
}

async function loadStaff() {
    const { data, error } = await db.from('staff').select('id, name, role, email, is_active, is_hidden, mfa_required').is('deleted_at', null).order('created_at');
    const body = $('staffRows');
    if (error) { console.error(error); return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="5" class="p-6 text-center text-red-400">تعذر التحميل</td>' })); }
    const me = (await db.auth.getUser()).data.user.id;
    body.replaceChildren(...data.filter(s => !s.is_hidden && s.role !== 'receptionist').map(s => staffRow(s, me)));
}

function staffRow(s, me) {
    const tr = mk('tr', 'hover:bg-slate-800/60');
    const act = mk('td', 'p-3 text-left whitespace-nowrap');
    const canToggle = s.id !== me && s.role !== 'founder' && !(s.role === 'deputy' && myRole !== 'founder') && (!s.is_active || canPerm('deactivate_staff'));
    const btn = (t, cls, fn) => { const b = mk('button', `px-2 py-1 rounded-lg border text-xs mr-1 ${cls}`, t); b.onclick = fn; return b; };
    if (s.role !== 'founder' && (myRole === 'founder' || s.id === me)) act.append(btn('الموبايل', 'border-slate-600 hover:bg-slate-700', () => editPhone(s)));
    if (canToggle) act.append(btn(s.is_active ? 'إيقاف' : 'تفعيل', 'border-yellow-600 text-yellow-300 hover:bg-yellow-900/30', async () => {
        if (!confirm(`${s.is_active ? 'إيقاف' : 'تفعيل'} حساب ${s.name}؟`)) return;
        const r = await rpcOrRequest('admin_set_staff_active', { p_id: s.id, p_active: !s.is_active }, 'deactivate_staff', { id: s.id });
        if (r.error) { console.error(r.error); return alert('تعذر التنفيذ (صلاحية؟).'); }
        if (r.requested) return alert(REQ_SENT_MSG);       // إيقاف من غير المؤسس: بيستنى موافقة
        loadStaff();
    }));
    if (s.id !== me && (ROLES_FOR[myRole] || []).includes(s.role))
        act.append(btn('كلمة سر جديدة', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => resetPassword('staff', s)),
            ...mfaButtons(s, btn));
    if (s.id !== me && (ROLES_FOR[myRole] || []).includes(s.role) && canPerm('delete_staff'))
        act.append(btn('حظر / مسح', 'border-red-600 text-red-300 hover:bg-red-900/30', () => deleteStaff(s, loadStaff)));
    if (myRole === 'founder' && s.id !== me && s.role !== 'founder') act.append(btn('تغيير الرتبة', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => changeRole(s, loadStaff)));
    if (myRole === 'founder' && s.id !== me && s.role !== 'founder') act.append(btn('الصلاحيات', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => openPermissions(s)));
    if (myRole === 'founder' && s.id !== me && s.role !== 'founder') act.append(btn('إخفاء', 'border-slate-500 text-slate-300 hover:bg-slate-700', () => hide('staff', s.id, s.name, loadStaff)));
    tr.append(mk('td', 'p-3 font-semibold', s.name + (s.mfa_required || MFA_ROLES_REQUIRED.includes(s.role) ? ' 🔐' : '')), mk('td', 'p-3', ROLE_AR[s.role] || s.role),
        Object.assign(mk('td', 'p-3 text-slate-400', staffIdLabel(s.email)), { dir: 'ltr' }),
        mk('td', 'p-3 font-bold ' + (s.is_active ? 'text-green-400' : 'text-red-400'), s.is_active ? 'نشط' : 'موقوف'), act);
    return tr;
}

async function hide(kind, id, name, after) {
    if (!confirm(`إخفاء "${name}"؟ هيختفي من كل الموظفين ما عداك، ويفضل يدخل حسابه عادي.`)) return;
    const { error } = await db.rpc('admin_set_hidden', { p_kind: kind, p_id: id, p_hidden: true });
    if (error) { console.error(error); return alert('تعذر التنفيذ.'); }
    await after();
}

async function loadHidden() {
    const list = $('hiddenList');
    const { data: hs, error } = await db.from('staff').select('id, name, role, is_active').eq('is_hidden', true).is('deleted_at', null);
    if (error) { console.error(error); return list.replaceChildren(mk('p', 'text-red-400', 'تعذر التحميل')); }
    const items = [...hiddenStudents.map(s => ({ kind: 'student', id: s.id, name: s.name, sub: `طالب • #${s.membership_number}` })),
                   ...hs.map(s => ({ kind: 'staff', id: s.id, name: s.name, role: s.role, active: s.is_active, sub: ROLE_AR[s.role] + (s.is_active ? '' : ' • موقوف') }))];
    if (!items.length) return list.replaceChildren(mk('p', 'text-slate-500 p-6 text-center', 'لا يوجد مخفيون.'));
    list.replaceChildren(...items.map(it => {
        const row = mk('div', 'flex items-center justify-between bg-slate-800 border border-slate-700 rounded-xl p-4 mb-2');
        const info = mk('div'); info.append(mk('p', 'font-bold', it.name), mk('p', 'text-xs text-slate-400', it.sub));
        const b = mk('button', 'px-3 py-1.5 rounded-lg border border-sky-500 text-sky-300 text-sm hover:bg-sky-900/40', 'إظهار');
        b.onclick = async () => {
            const { error: e } = await db.rpc('admin_set_hidden', { p_kind: it.kind, p_id: it.id, p_hidden: false });
            if (e) { console.error(e); return alert('تعذر التنفيذ.'); }
            await load(); loadHidden();
        };
        const btns = mk('div', 'flex gap-2 flex-wrap');
        // إدارة الموظف المخفي (بدون إظهاره): كلمة سر جديدة + إيقاف/تفعيل. إسناده لمجموعة من تبويب المجموعات.
        if (it.kind === 'staff' && myRole === 'founder' && it.role !== 'founder') {
            const rp = mk('button', 'px-3 py-1.5 rounded-lg border border-sky-600 text-sky-300 text-sm hover:bg-sky-900/30', 'كلمة سر جديدة');
            rp.onclick = () => resetPassword('staff', { id: it.id, name: it.name });
            const tg = mk('button', 'px-3 py-1.5 rounded-lg border border-yellow-600 text-yellow-300 text-sm hover:bg-yellow-900/30', it.active ? 'إيقاف' : 'تفعيل');
            tg.onclick = async () => {
                if (!confirm(`${it.active ? 'إيقاف' : 'تفعيل'} حساب ${it.name}؟`)) return;
                const r = await rpcOrRequest('admin_set_staff_active', { p_id: it.id, p_active: !it.active }, 'deactivate_staff', { id: it.id });
                if (r.error) { console.error(r.error); return alert('تعذر التنفيذ.'); }
                if (r.requested) return alert(REQ_SENT_MSG);
                loadHidden();
            };
            const dl = mk('button', 'px-3 py-1.5 rounded-lg border border-red-600 text-red-300 text-sm hover:bg-red-900/30', 'حظر / مسح');
            dl.onclick = () => deleteStaff({ id: it.id, name: it.name }, loadHidden);
            const cr = mk('button', 'px-3 py-1.5 rounded-lg border border-sky-600 text-sky-300 text-sm hover:bg-sky-900/30', 'تغيير الرتبة');
            cr.onclick = () => changeRole({ id: it.id, name: it.name, role: it.role }, loadHidden);
            btns.append(rp, cr, tg, dl);
        }
        btns.append(b);
        row.append(info, btns); return row;
    }));
}


// ---------- تبويب الماسحون (حسابات استقبال: بتدخل موقع المسح بس) ----------
function buildScannersForm() {
    const email = Object.assign(mk('input', INPUT), { type: 'text', inputMode: 'email', dir: 'ltr', placeholder: '01xxxxxxxxx أو name@gmail.com' });
    const phone = Object.assign(mk('input', INPUT), { type: 'tel', dir: 'ltr', placeholder: '01xxxxxxxxx (إلزامي مع الإيميل)' });
    const name = Object.assign(mk('input', INPUT), { type: 'text', maxLength: 60 });
    const pass = Object.assign(mk('input', INPUT + ' font-mono'), { type: 'text', dir: 'ltr', placeholder: '10 حروف على الأقل' });
    const gen = Object.assign(mk('button', 'px-3 rounded-xl border border-slate-600 text-sm hover:bg-slate-700 whitespace-nowrap', 'توليد'), { type: 'button' });
    gen.onclick = () => { pass.value = randomPassword(); };
    const passRow = mk('div', 'flex gap-2'); passRow.append(pass, gen);
    const temp = Object.assign(mk('input'), { type: 'checkbox', checked: true });
    const tempRow = mk('label', 'flex items-center gap-2 text-sm mb-3');
    tempRow.append(temp, mk('span', '', 'كلمة سر مؤقتة: الماسح يغيّرها بنفسه أول ما يدخل (إجباري)'));
    const go = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'إنشاء حساب ماسح');
    const out = mk('div', 'mt-4');
    const grid = mk('div', 'grid grid-cols-1 sm:grid-cols-3 gap-x-4');
    grid.append(field('الاسم', name), field('رقم الهاتف أو البريد', email), field('الموبايل (لو كتبت بريد)', phone), field('كلمة السر', passRow));
    $('scannersForm').replaceChildren(grid, tempRow, go, out);

    go.onclick = async () => {
        go.disabled = true;
        const { error } = await db.functions.invoke('create-staff', { body: { phone: phone.value, email: email.value, password: pass.value, name: name.value, role: 'receptionist', temporary: temp.checked } });
        go.disabled = false;
        if (error) {
            console.error('create-staff error:', error);
            let msg = 'تعذر إنشاء الحساب.';
            try { msg = (await error.context.json()).error || msg; } catch (_) {}
            return out.replaceChildren(mk('p', 'text-sm text-red-400', msg));
        }
        const box = mk('div', 'pop bg-slate-900 border border-green-700 rounded-xl p-4 text-sm');
        box.append(mk('p', 'font-bold text-green-400 mb-2', 'تم إنشاء الحساب. ابعت البيانات دي للماسح (مش هتظهر تاني):'),
            mk('p', 'text-xs text-slate-300 mb-2', 'بيدخل بيها من موقع مسح الـ QR، مش من لوحة الإدارة.'),
            ...(temp.checked ? [mk('p', 'text-xs text-yellow-300 mb-2', 'الكلمة دي مؤقتة: هيطلب منه يختار كلمة سر جديدة أول ما يدخل.')] : []),
            Object.assign(mk('p', 'font-mono', `${email.value}\n${pass.value}`), { dir: 'ltr', style: 'white-space:pre-line' }));
        out.replaceChildren(box);
        [email, phone, name, pass].forEach(i => { i.value = ''; });
        loadScanners();
    };
}

async function loadScanners() {
    const body = $('scannersRows');
    const { data, error } = await db.from('staff').select('id, name, role, email, is_active, is_hidden, mfa_required').eq('role', 'receptionist').is('deleted_at', null).order('created_at');
    if (error) { console.error(error); return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="4" class="p-6 text-center text-red-400">تعذر التحميل</td>' })); }
    const rows = data.filter(s => !s.is_hidden);
    if (!rows.length) return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="4" class="p-6 text-center text-slate-500">لا يوجد ماسحين.</td>' }));
    body.replaceChildren(...rows.map(s => {
        const tr = mk('tr', 'hover:bg-slate-800/60');
        const act = mk('td', 'p-3 text-left whitespace-nowrap');
        const btn = (t, cls, fn) => { const b = mk('button', `px-2 py-1 rounded-lg border text-xs mr-1 ${cls}`, t); b.onclick = fn; return b; };
        if (myRole === 'founder') act.append(btn('الموبايل', 'border-slate-600 hover:bg-slate-700', () => editPhone(s)));
        if (myRole === 'founder') act.append(btn('تغيير الرتبة', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => changeRole(s, loadScanners)));
        if (myRole === 'founder') act.append(btn('الصلاحيات', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => openPermissions(s)));
        if (!s.is_active || canPerm('deactivate_staff')) act.append(
            btn(s.is_active ? 'إيقاف' : 'تفعيل', 'border-yellow-600 text-yellow-300 hover:bg-yellow-900/30', async () => {
                if (!confirm(`${s.is_active ? 'إيقاف' : 'تفعيل'} حساب ${s.name}؟`)) return;
                const r = await rpcOrRequest('admin_set_staff_active', { p_id: s.id, p_active: !s.is_active }, 'deactivate_staff', { id: s.id });
                if (r.error) { console.error(r.error); return alert('تعذر التنفيذ (صلاحية؟).'); }
                if (r.requested) return alert(REQ_SENT_MSG);
                loadScanners();
            }));
        act.append(btn('كلمة سر جديدة', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => resetPassword('staff', s)),
            ...mfaButtons(s, btn));
        if (canPerm('delete_staff')) act.append(btn('حظر / مسح', 'border-red-600 text-red-300 hover:bg-red-900/30', () => deleteStaff(s, loadScanners)));
        if (myRole === 'founder') act.append(btn('إخفاء', 'border-slate-500 text-slate-300 hover:bg-slate-700', () => hide('staff', s.id, s.name, loadScanners)));
        tr.append(mk('td', 'p-3 font-semibold', s.name + (s.mfa_required || MFA_ROLES_REQUIRED.includes(s.role) ? ' 🔐' : '')), Object.assign(mk('td', 'p-3 text-slate-400', staffIdLabel(s.email)), { dir: 'ltr' }),
            mk('td', 'p-3 font-bold ' + (s.is_active ? 'text-green-400' : 'text-red-400'), s.is_active ? 'نشط' : 'موقوف'), act);
        return tr;
    }));
}
window.loadScanners = loadScanners;


// إعادة ضبط التحقق بخطوتين لموظف (لو ضاع تليفونه): بيتمسح التطبيق المربوط وهو يربط واحد جديد أول ما يدخل
async function resetMfa(s) {
    if (!confirm(`إعادة ضبط التحقق بخطوتين لـ "${s.name}"؟\nهيتمسح التطبيق المربوط بحسابه، وهيربط تطبيق جديد أول ما يدخل.`)) return;
    const { data, error } = await db.rpc('admin_reset_mfa', { p_id: s.id });
    if (error) { console.error('reset mfa error:', error); return alert('تعذر التنفيذ (صلاحية؟).'); }
    alert(data > 0 ? 'تم. هيربط التطبيق من جديد عند دخوله.' : 'الموظف ده ماكانش مفعّل التحقق بخطوتين.');
}


// أزرار التحقق بخطوتين لموظف (أي رتبة أقل منك): تفعيل، أو إلغاء كامل (بيمسح التطبيق المربوط)، أو إعادة ضبط (بيمسح التطبيق ويفضل مطلوب)
function mfaButtons(s, btn) {
    const reload = () => { if (s.role === 'receptionist') loadScanners(); else loadStaff(); };
    if (!s.mfa_required) return [btn('تفعيل 2FA', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => setMfaRequired(s, true, reload))];
    return [btn('إلغاء 2FA', 'border-red-600 text-red-300 hover:bg-red-900/30', () => setMfaRequired(s, false, reload)),
            btn('إعادة ضبط 2FA', 'border-slate-500 text-slate-300 hover:bg-slate-700', () => resetMfa(s))];
}

async function setMfaRequired(s, on, reload) {
    const q = on ? `تفعيل التحقق بخطوتين لـ "${s.name}"؟\nهيطلب منه يربط تطبيق مصادقة أول ما يدخل.`
                 : `إلغاء التحقق بخطوتين لـ "${s.name}"؟\nهيتمسح التطبيق المربوط وهيدخل بكلمة السر بس.`;
    if (!confirm(q)) return;
    const { error } = await db.rpc('admin_set_mfa_required', { p_id: s.id, p_required: on });
    if (error) { console.error('set mfa required error:', error); return alert('تعذر التنفيذ (صلاحية؟).'); }
    reload();
}


// ---------- صلاحيات موظف (المؤسس بس) (step25 و step28) ----------
// أقسام الموقع: مسموح / ممنوع. الأفعال الحساسة: ممنوع / بموافقتك / مباشر. من غير تحديد بيرجع للافتراضي حسب الرتبة.
const PERM_AR = {
    view_students: ['عرض الطلاب والإحصائيات', 'قايمة الطلاب وبياناتهم وملاحظات المدربين عليهم.'],
    codes: ['توليد الأكواد وعرضها', 'تبويب الأكواد، وكود لطالب معيّن.'],
    codes_manage: ['إلغاء وحذف الأكواد', ''],
    sub_status: ['تغيير حالة الاشتراك', 'تفعيل / إيقاف / إلغاء اشتراك طالب.'],
    signups: ['الموافقة على تسجيل الطلاب', 'تبويب التسجيل: موافقة ورفض.'],
    groups_view: ['عرض المجموعات وكشف الحضور', ''],
    groups_edit: ['إنشاء وتعديل المجموعات وأعضائها', ''],
    delete_subscription: ['مسح الاشتراك الملغي', 'بيمسحه نهائياً من ملف الطالب ومن صفحته.'],
    telegram_view: ['مشاهدة مين ربط بوت تليفرام', 'علامة في ملف الطالب.'],
    postpone_approve: ['الموافقة على تأجيل الحصص', 'لطلبات الرتب الأقل منه بس.'],
    deduct_sessions: ['خصم حصة وترجيعها', 'خصم يدوي من ملف الطالب.'],
    guardian_approve: ['قبول أولياء الأمور', 'من ملف الطالب، ومعاه التفعيل اليدوي.'],
    attendance_fix: ['تصحيح حضور أيام فاتت', 'بيخصم أو يرجّع حصة من اشتراك الطالب.'],
    plans: ['إدارة الباقات (الاسم والوصف والمميزات)', 'السعر والمدة والحصص من "إنشاء باقة أو تغيير سعرها" تحت.'],
    scan: ['مسح الـ QR وتسجيل الحضور', 'موقع المسح، وتبويب المسح في الإدارة.'],
    grant_subscription: ['إضافة اشتراك مباشرة بدون كود', 'بيضيف اشتراك لطالب من غير ما يستعمل كود.'],
    save_type: ['إنشاء باقة أو تغيير سعرها / مدتها / حصصها', 'تعديل الاسم والوصف والمميزات والترتيب بتتحكم فيه "إدارة الباقات".'],
    deactivate_staff: ['إيقاف حساب موظف', 'للرتب الأدنى بس. تفعيل حساب موقوف مش مشمول (بتتحكم فيه الرتبة).'],
    delete_staff: ['حظر حساب موظف', 'الحساب بيتقفل وبيتنقل للمحظورين وبياناته محفوظة. للرتب الأدنى بس.'],
    clear_audit: ['مسح سجل العمليات', 'السجل نفسه مبيظهرش غير للمؤسسين.'],
};
const PERM_SECTIONS = [
    ['أقسام الموقع', ['view_students', 'codes', 'codes_manage', 'sub_status', 'delete_subscription', 'telegram_view', 'postpone_approve', 'deduct_sessions', 'guardian_approve', 'signups', 'groups_view', 'groups_edit', 'attendance_fix', 'plans', 'scan']],
    ['أفعال حساسة (ممكن تكون بموافقتك)', ['grant_subscription', 'save_type', 'deactivate_staff', 'delete_staff', 'clear_audit']],
];
const PERM_APPLIES = { coach: ['scan'], receptionist: ['scan'] };      // المدرب والاستقبال: المسح بس هو اللي ليه معنى (واجهتهم مختلفة)
const LEVEL_AR = { deny: 'ممنوع', approve: 'بموافقتك', direct: 'مباشر' };
const levelLabel = (lvl, simple) => (simple && lvl === 'direct') ? 'مسموح' : LEVEL_AR[lvl];

async function openPermissions(s) {
    const { card } = groupModal('صلاحيات: ' + s.name);
    card.append(mk('p', 'text-sm text-slate-400 mb-4', `الرتبة: ${ROLE_AR[s.role] || s.role}. اختار لكل بند. "الافتراضي" بيرجّعه لقاعدة الرتبة.`));
    const body = mk('div'); const msg = mk('p', 'text-sm mt-3 hidden');
    card.append(body, msg);
    const { data, error } = await db.rpc('admin_get_permissions', { p_id: s.id });
    if (error) { console.error('get permissions error:', error); return body.replaceChildren(mk('p', 'text-red-400', 'تعذر تحميل الصلاحيات (step28 اتنفذ؟).')); }
    const byKey = Object.fromEntries(data.map(p => [p.perm, p]));
    const only = PERM_APPLIES[s.role];
    const nodes = [];
    PERM_SECTIONS.forEach(([title, keys]) => {
        const rows = keys.filter(k => byKey[k] && (!only || only.includes(k))).map(k => {
            const p = byKey[k];
            const row = mk('div', 'bg-slate-900 border border-slate-700 rounded-2xl p-4 mb-3');
            const [name, hint] = PERM_AR[k] || [k, ''];
            row.append(mk('p', 'font-bold', name));
            if (hint) row.append(mk('p', 'text-xs text-slate-500 mb-2', hint));
            const sel = mk('select', INPUT + (hint ? '' : ' mt-2'));
            const opts = p.simple ? ['deny', 'direct'] : ['deny', 'approve', 'direct'];
            sel.append(Object.assign(mk('option', '', `الافتراضي حسب الرتبة (${levelLabel(p.default_level, p.simple)})`), { value: '' }),
                ...opts.map(v => Object.assign(mk('option', '', levelLabel(v, p.simple)), { value: v })));
            sel.value = p.is_default ? '' : p.level;
            sel.onchange = async () => {
                sel.disabled = true; msg.classList.add('hidden');
                const { error: e } = await db.rpc('admin_set_permission', { p_id: s.id, p_perm: k, p_level: sel.value || null });
                sel.disabled = false; msg.classList.remove('hidden');
                if (e) { console.error('set permission error:', e); msg.className = 'text-sm mt-3 text-red-400'; msg.textContent = 'تعذر الحفظ.'; return; }
                msg.className = 'text-sm mt-3 text-green-400'; msg.textContent = 'اتحفظ.';
            };
            row.append(sel);
            return row;
        });
        if (rows.length) nodes.push(mk('h4', 'font-black mt-4 mb-2 text-sky-300', title), ...rows);
    });
    if (only) nodes.push(mk('p', 'text-xs text-slate-500', 'المدرب والاستقبال واجهتهم مخصصة (مجموعاتي / مسح)، فباقي الأقسام ليها معنى للمشرف والنائب. لو عايزه يشوف أقسام الإدارة ارفع رتبته من "رفع الصلاحيات" لو كان طالب، أو اعمل له حساب بالرتبة المناسبة.'));
    body.replaceChildren(...nodes);
}

// تغيير رتبة موظف (المؤسس بس) (step29). بيرجّع صلاحياته الخاصة لافتراضي الرتبة الجديدة.
function changeRole(s, reload) {
    const { card, close } = groupModal('تغيير رتبة: ' + s.name);
    card.append(mk('p', 'text-sm text-slate-400 mb-4', `الرتبة الحالية: ${ROLE_AR[s.role] || s.role}. أي صلاحيات خاصة بيه هترجع للافتراضي، ولو كان مدرب هيتشال من مجموعاته.`));
    const sel = mk('select', INPUT + ' mb-3');
    PROMOTE_ROLES.filter(([v]) => v !== s.role).forEach(([v, t]) => sel.append(Object.assign(mk('option', '', t), { value: v })));
    const msg = mk('p', 'text-sm text-red-400 mt-2');
    const go = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'حفظ الرتبة');
    go.onclick = async () => {
        if (!confirm(`تغيير رتبة "${s.name}" إلى ${PROMOTE_ROLES.find(r => r[0] === sel.value)[1]}؟`)) return;
        go.disabled = true; msg.textContent = '';
        const { error } = await db.rpc('admin_set_staff_role', { p_id: s.id, p_role: sel.value });
        go.disabled = false;
        if (error) { console.error('set role error:', error); msg.textContent = 'تعذر التنفيذ (step29 اتنفذ؟).'; return; }
        close();
        await reload();
        // الماسح في تبويب لوحده، فبنحدّث القايمتين (المخفيين ليهم قايمتهم)
        if (reload !== loadHidden) { loadStaff(); loadScanners(); }
    };
    const back = mk('button', 'block mt-4 px-4 py-2 rounded-xl border border-yellow-600 text-yellow-300 text-sm hover:bg-yellow-900/30', 'رجّعه طالب');
    back.onclick = async () => {
        if (!confirm(`"${s.name}" هيرجع طالب ويفقد كل صلاحيات الموظف. متأكد؟`)) return;
        const { error } = await db.rpc('admin_staff_to_student', { p_id: s.id });
        if (error) {
            console.error('staff to student error:', error);
            msg.textContent = String(error.message).includes('no_student') ? 'الحساب ده اتعمل كموظف من الأول، ملوش بيانات طالب يرجع لها.' : 'تعذر التنفيذ.';
            return;
        }
        close(); await reload(); if (typeof load === 'function') load();
    };
    card.append(field('الرتبة الجديدة', sel), go, msg, back);
}

// رقم موبايل الموظف (step35): البوت بيتعرف عليه بيه
async function editPhone(s) {
    const phone = prompt(`رقم موبايل "${s.name}":`, '');
    if (phone === null) return;
    const { error } = await db.rpc('admin_set_staff_phone', { p_id: s.id, p_phone: phone.trim() });
    if (error) { console.error('set phone error:', error); return alert('تعذر الحفظ. اتأكد إن الرقم صحيح ومش مسجّل لموظف تاني (وإن step35 اتنفذ).'); }
    alert('اتحفظ.');
}

// حظر أو مسح نهائي. الحظر: البيانات محفوظة ويتفك من تبويب المحظورين. المسح: للمؤسس بس ومفيش رجوع.
function removeAccount(kind, t, reload, canBan = true) {
    const { card, close } = groupModal('حظر أو مسح: ' + t.name);
    const msg = mk('p', 'text-sm text-red-400 mt-2');
    if (canBan) {
        const ban = mk('button', 'w-full py-2.5 rounded-xl border border-yellow-600 text-yellow-300 text-sm hover:bg-yellow-900/30', 'حظر (البيانات محفوظة)');
        ban.onclick = async () => {
            if (!confirm(`حظر "${t.name}"؟ مش هيقدر يدخل لحد ما المؤسس يفك الحظر.`)) return;
            const r = kind === 'staff'
                ? await rpcOrRequest('admin_delete_staff', { p_id: t.id }, 'delete_staff', { id: t.id })
                : await db.rpc('admin_ban_student', { p_id: t.id });
            if (r.error) { console.error('ban error:', r.error); msg.textContent = 'تعذر الحظر.'; return; }
            close();
            if (r.requested) return alert(REQ_SENT_MSG);
            await reload();
        };
        card.append(ban);
    }
    if (myRole === 'founder') {
        const word = Object.assign(mk('input', INPUT), { type: 'text', placeholder: 'اكتب: مسح' });
        const del = mk('button', 'w-full py-2.5 rounded-xl border border-red-600 text-red-300 text-sm hover:bg-red-900/30 disabled:opacity-40', 'مسح نهائي');
        del.disabled = true;
        word.oninput = () => { del.disabled = word.value.trim() !== 'مسح'; };
        del.onclick = async () => {
            del.disabled = true; msg.textContent = '';
            // الصورة الأول: سياسة التخزين بتشترط إن صف الطالب لسه موجود
            const { error: e1 } = await db.storage.from('student-photos').remove([t.id + '/photo.jpg']);
            if (e1) { console.error('photo remove error:', e1); msg.textContent = 'تعذر مسح الصورة، فما اتمسحش حاجة.'; del.disabled = false; return; }
            const { error } = await db.rpc('admin_purge_account', { p_id: t.id });
            if (error) { console.error('purge error:', error); msg.textContent = 'تعذر المسح.'; del.disabled = false; return; }
            close(); await reload();
        };
        card.append(mk('p', 'text-sm text-slate-400 mt-5 mb-2', 'المسح النهائي بيمسح الحساب واشتراكاته وحضوره وصورته، ومفيش رجوع.'), word, del);
    }
    card.append(msg);
}
const deleteStaff = (s, reload) => removeAccount('staff', s, reload);

// ---------- تبويب المحظورين (المؤسس) ----------
function initBanned() {
    if ($('tabBanned')) return;
    const tab = Object.assign(mk('button', '', 'المحظورين'), { id: 'tabBanned' });
    $('tabHidden').after(tab);
    const view = Object.assign(mk('div', 'hidden'), { id: 'bannedView' });
    $('hiddenView').after(view);
    const paint = on => { tab.className = 'px-5 py-2 rounded-full font-bold transition ' + (on ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'); };
    tab.onclick = () => showTab('b');
    const orig = window.showTab;
    window.showTab = which => {
        orig(which);
        view.classList.toggle('hidden', which !== 'b');
        paint(which === 'b');
        if (which === 'b') loadBanned();
    };
    paint(false);
}

async function loadBanned() {
    const box = $('bannedView');
    const { data, error } = await db.rpc('admin_list_banned');
    if (error) { console.error('list banned error:', error); return box.replaceChildren(mk('p', 'text-red-400', 'تعذر التحميل (step30 اتنفذ؟).')); }
    if (!data.length) return box.replaceChildren(mk('p', 'text-slate-500 p-6 text-center', 'لا يوجد محظورين.'));
    box.replaceChildren(...data.map(it => {
        const row = mk('div', 'flex flex-wrap items-center justify-between gap-2 bg-slate-800 border border-slate-700 rounded-xl p-4 mb-2');
        const info = mk('div');
        info.append(mk('p', 'font-bold', it.name), mk('p', 'text-xs text-slate-400', `${it.kind === 'staff' ? (ROLE_AR[it.role] || it.role) : 'طالب'} • ${staffIdLabel(it.login)}`));
        const un = mk('button', 'px-3 py-1.5 rounded-lg border border-green-600 text-green-300 text-sm hover:bg-green-900/30', 'فك الحظر');
        un.onclick = async () => {
            if (!confirm(`فك الحظر عن "${it.name}"؟`)) return;
            const { error: e } = await db.rpc('admin_unban', { p_id: it.id });
            if (e) { console.error('unban error:', e); return alert('تعذر التنفيذ.'); }
            await loadBanned(); if (typeof load === 'function') load();
        };
        const del = mk('button', 'px-3 py-1.5 rounded-lg border border-red-600 text-red-300 text-sm hover:bg-red-900/30', 'مسح نهائي');
        del.onclick = () => removeAccount(it.kind, it, loadBanned, false);
        const btns = mk('div', 'flex gap-2'); btns.append(un, del);
        row.append(info, btns); return row;
    }));
}

// ---------- بيانات الأكاديمية (المؤسس) — step39 ----------
const INFO_FIELDS = [['phone1', 'تليفون 1'], ['phone2', 'تليفون 2'], ['whatsapp', 'واتساب'], ['email', 'الإيميل'],
    ['address', 'العنوان'], ['facebook', 'لينك فيسبوك'], ['instagram', 'لينك إنستجرام'], ['telegram', 'لينك تليجرام']];

const PHONE_KEYS = ['phone1', 'phone2', 'whatsapp'];
const toEnDigits = v => v.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

function initInfo() {
    if ($('tabInfo')) return;
    const tab = Object.assign(mk('button', '', 'بيانات الأكاديمية'), { id: 'tabInfo' });
    $('tabBanned').after(tab);
    const view = Object.assign(mk('div', 'hidden'), { id: 'infoView' });
    $('bannedView').after(view);
    const paint = on => { tab.className = 'px-5 py-2 rounded-full font-bold transition ' + (on ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'); };
    tab.onclick = () => showTab('i');
    const orig = window.showTab;
    window.showTab = which => {
        orig(which);
        view.classList.toggle('hidden', which !== 'i');
        paint(which === 'i');
        if (which === 'i') loadInfo();
    };
    paint(false);
}

async function loadInfo() {
    const box = $('infoView');
    const { data, error } = await db.from('academy_info').select('*').eq('id', 1).single();
    if (error) { console.error('load info error:', error); return box.replaceChildren(mk('p', 'text-red-400', 'تعذر التحميل (step39 اتنفذ؟).')); }
    const inputs = {};
    const grid = mk('div', 'grid grid-cols-1 sm:grid-cols-2 gap-x-4');
    INFO_FIELDS.forEach(([k, label]) => {
        const isPhone = PHONE_KEYS.includes(k);
        const value = k === 'whatsapp' ? data[k].replace(/^2/, '') : data[k];
        const el = inputs[k] = Object.assign(mk('input', INPUT), { type: isPhone ? 'tel' : 'text', dir: k === 'address' ? 'rtl' : 'ltr', value, maxLength: isPhone ? 11 : 300 });
        if (isPhone) {
            el.inputMode = 'numeric'; el.placeholder = '01xxxxxxxxx';
            el.oninput = () => { el.value = toEnDigits(el.value).replace(/\D/g, '').slice(0, 11); };
        }
        grid.append(field(label, el));
    });
    const msg = mk('p', 'text-sm mt-3 text-slate-300');
    const save = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'إرسال للموافقة');
    save.onclick = async () => {
        const wrong = PHONE_KEYS.find(k => inputs[k].value && !/^01[0125]\d{8}$/.test(inputs[k].value));
        if (wrong) { msg.textContent = `"${INFO_FIELDS.find(f => f[0] === wrong)[1]}" لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.`; return; }
        save.disabled = true; msg.textContent = '';
        const p = Object.fromEntries(INFO_FIELDS.map(([k]) => [k, inputs[k].value.trim()]));
        const { error: e } = await db.rpc('admin_request_info_change', { p });
        save.disabled = false;
        if (e) {
            console.error('info change error:', e);
            msg.textContent = String(e.message).includes('not_linked') ? 'لازم تربط تنبيهات المؤسس على البوت الأول.'
                : 'تعذر الإرسال. اتأكد إن الأرقام 11 رقم واللينكات تبدأ بـ https://';
            return;
        }
        msg.textContent = 'اتبعت على تليفرام. وافق خلال 15 دقيقة، وبعدها حدّث الصفحة.';
    };
    const card = mk('div', 'bg-slate-800 border border-slate-700 rounded-xl p-4');
    card.append(grid, save, msg);
    box.replaceChildren(card);
}
