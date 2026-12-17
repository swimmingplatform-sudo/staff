// تبويب الموظفين (مؤسس + نائب) وتبويب المخفيين (مؤسس فقط). بيتحمّل بعد codes.js.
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
    if (myRole === 'founder') { $('tabHidden').dataset.on = '1'; $('tabHidden').classList.remove('hidden'); $('tabHidden').onclick = () => showTab('h'); }
    showTab('s');
};

function buildStaffForm() {
    const email = Object.assign(mk('input', INPUT), { type: 'email', dir: 'ltr', placeholder: 'name@example.com' });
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
    grid.append(field('الاسم', name), field('البريد الإلكتروني', email), field('كلمة السر', passRow), field('الدور', role));
    $('staffForm').replaceChildren(grid, tempRow, go, out);

    go.onclick = async () => {
        go.disabled = true;
        const { error } = await db.functions.invoke('create-staff', { body: { email: email.value, password: pass.value, name: name.value, role: role.value, temporary: temp.checked } });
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
        [email, name, pass].forEach(i => { i.value = ''; });
        loadStaff();
    };
}

async function loadStaff() {
    const { data, error } = await db.from('staff').select('id, name, role, email, is_active, is_hidden').order('created_at');
    const body = $('staffRows');
    if (error) { console.error(error); return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="5" class="p-6 text-center text-red-400">تعذر التحميل</td>' })); }
    const me = (await db.auth.getUser()).data.user.id;
    body.replaceChildren(...data.filter(s => !s.is_hidden && s.role !== 'receptionist').map(s => staffRow(s, me)));
}

function staffRow(s, me) {
    const tr = mk('tr', 'hover:bg-slate-800/60');
    const act = mk('td', 'p-3 text-left whitespace-nowrap');
    const canToggle = s.id !== me && s.role !== 'founder' && !(s.role === 'deputy' && myRole !== 'founder');
    const btn = (t, cls, fn) => { const b = mk('button', `px-2 py-1 rounded-lg border text-xs mr-1 ${cls}`, t); b.onclick = fn; return b; };
    if (canToggle) act.append(btn(s.is_active ? 'إيقاف' : 'تفعيل', 'border-yellow-600 text-yellow-300 hover:bg-yellow-900/30', async () => {
        if (!confirm(`${s.is_active ? 'إيقاف' : 'تفعيل'} حساب ${s.name}؟`)) return;
        const { error } = await db.rpc('admin_set_staff_active', { p_id: s.id, p_active: !s.is_active });
        if (error) { console.error(error); return alert('تعذر التنفيذ (صلاحية؟).'); }
        loadStaff();
    }));
    if (s.id !== me && (ROLES_FOR[myRole] || []).includes(s.role))
        act.append(btn('كلمة سر جديدة', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => resetPassword('staff', s)),
            btn('إعادة ضبط 2FA', 'border-slate-500 text-slate-300 hover:bg-slate-700', () => resetMfa(s)));
    if (myRole === 'founder' && s.id !== me) act.append(btn('إخفاء', 'border-slate-500 text-slate-300 hover:bg-slate-700', () => hide('staff', s.id, s.name, loadStaff)));
    tr.append(mk('td', 'p-3 font-semibold', s.name), mk('td', 'p-3', ROLE_AR[s.role] || s.role),
        Object.assign(mk('td', 'p-3 text-slate-400', s.email || '-'), { dir: 'ltr' }),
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
    const { data: hs, error } = await db.from('staff').select('id, name, role, is_active').eq('is_hidden', true);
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
                const { error: e } = await db.rpc('admin_set_staff_active', { p_id: it.id, p_active: !it.active });
                if (e) { console.error(e); return alert('تعذر التنفيذ.'); }
                loadHidden();
            };
            btns.append(rp, tg);
        }
        btns.append(b);
        row.append(info, btns); return row;
    }));
}


// ---------- تبويب الماسحون (حسابات استقبال: بتدخل موقع المسح بس) ----------
function buildScannersForm() {
    const email = Object.assign(mk('input', INPUT), { type: 'email', dir: 'ltr', placeholder: 'name@example.com' });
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
    grid.append(field('الاسم', name), field('البريد الإلكتروني', email), field('كلمة السر', passRow));
    $('scannersForm').replaceChildren(grid, tempRow, go, out);

    go.onclick = async () => {
        go.disabled = true;
        const { error } = await db.functions.invoke('create-staff', { body: { email: email.value, password: pass.value, name: name.value, role: 'receptionist', temporary: temp.checked } });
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
        [email, name, pass].forEach(i => { i.value = ''; });
        loadScanners();
    };
}

async function loadScanners() {
    const body = $('scannersRows');
    const { data, error } = await db.from('staff').select('id, name, email, is_active, is_hidden').eq('role', 'receptionist').order('created_at');
    if (error) { console.error(error); return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="4" class="p-6 text-center text-red-400">تعذر التحميل</td>' })); }
    const rows = data.filter(s => !s.is_hidden);
    if (!rows.length) return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="4" class="p-6 text-center text-slate-500">لا يوجد ماسحين.</td>' }));
    body.replaceChildren(...rows.map(s => {
        const tr = mk('tr', 'hover:bg-slate-800/60');
        const act = mk('td', 'p-3 text-left whitespace-nowrap');
        const btn = (t, cls, fn) => { const b = mk('button', `px-2 py-1 rounded-lg border text-xs mr-1 ${cls}`, t); b.onclick = fn; return b; };
        act.append(
            btn(s.is_active ? 'إيقاف' : 'تفعيل', 'border-yellow-600 text-yellow-300 hover:bg-yellow-900/30', async () => {
                if (!confirm(`${s.is_active ? 'إيقاف' : 'تفعيل'} حساب ${s.name}؟`)) return;
                const { error: e } = await db.rpc('admin_set_staff_active', { p_id: s.id, p_active: !s.is_active });
                if (e) { console.error(e); return alert('تعذر التنفيذ (صلاحية؟).'); }
                loadScanners();
            }),
            btn('كلمة سر جديدة', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => resetPassword('staff', s)));
        if (myRole === 'founder') act.append(btn('إخفاء', 'border-slate-500 text-slate-300 hover:bg-slate-700', () => hide('staff', s.id, s.name, loadScanners)));
        tr.append(mk('td', 'p-3 font-semibold', s.name), Object.assign(mk('td', 'p-3 text-slate-400', s.email || '-'), { dir: 'ltr' }),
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
