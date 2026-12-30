// تبويب "التسجيل": طلبات الطلاب الجداد بتستنى موافقة الإدارة (step27.sql). مؤسس / نائب / مشرف عام.
// وفيه نافذة ترقية طالب لموظف (مؤسس بس). بيتحمّل بعد requests.js.
let signupsTab = null, signupsTimer = null;

async function refreshSignupsCount() {
    if (!signupsTab) return;
    const { data, error } = await db.rpc('pending_students_count');
    if (error) return;
    signupsTab.textContent = 'التسجيل' + (data > 0 ? ` (${data})` : '');
}

window.initSignups = function () {
    if (!isManager || !canPerm('signups')) return;
    signupsTab = $('tabSignups');
    if (!signupsTab || !$('signupsView')) return;
    signupsTab.dataset.on = '1';
    signupsTab.classList.remove('hidden');
    signupsTab.onclick = () => showTab('n');
    const orig = window.showTab;                       // نلفّ الدالة الأصلية (زي تبويب الطلبات)
    const paint = on => { signupsTab.className = 'px-5 py-2 rounded-full font-bold transition ' + (on ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'); };
    window.showTab = which => {
        orig(which);
        const on = which === 'n';
        $('signupsView').classList.toggle('hidden', !on);
        paint(on);
        if (on) loadSignups();
    };
    paint(false);
    refreshSignupsCount();
    if (!signupsTimer) signupsTimer = setInterval(() => { if (!document.hidden) refreshSignupsCount(); }, 60000);
};

async function loadSignups() {
    const box = $('signupsView');
    if (!box.childElementCount) box.replaceChildren(mk('p', 'text-slate-400', 'جاري التحميل...'));
    const { data, error } = await db.rpc('admin_list_pending_students');
    if (error) { console.error('list pending students error:', error); return box.replaceChildren(mk('p', 'text-red-400', 'تعذر تحميل طلبات التسجيل (step27 اتنفذ؟).')); }
    const after = async () => { await loadSignups(); refreshSignupsCount(); if (typeof load === 'function') load(); };

    const card = s => {
        const c = mk('div', 'bg-slate-800 border border-slate-700 rounded-2xl p-5 mb-3');
        c.append(mk('p', 'font-bold mb-1', s.name),
            mk('p', 'text-sm text-slate-300', `${s.age} سنة • ${s.gender === 'male' ? 'ذكر' : 'أنثى'} • ${s.phone}`),
            mk('p', 'text-sm text-slate-400', `ولي الأمر: ${s.parent_name} • ${s.parent_phone}`),
            mk('p', 'text-xs text-slate-500 mt-1', 'قدّم: ' + fmtDT(s.created_at)));
        const row = mk('div', 'flex flex-wrap gap-2 mt-3');
        const ok = mk('button', 'btn-coral px-5 py-2 disabled:opacity-60', 'موافقة');
        const no = mk('button', 'px-4 py-2 rounded-xl border border-red-600 text-red-300 text-sm hover:bg-red-900/30 disabled:opacity-60', 'رفض وحذف');
        ok.onclick = async () => {
            ok.disabled = no.disabled = true;
            const { error: e } = await db.rpc('admin_decide_student', { p_id: s.id, p_approve: true });
            if (e) { console.error(e); alert('تعذر التنفيذ (اتقرر فيه قبل كده؟).'); }
            after();
        };
        no.onclick = async () => {
            if (!confirm(`رفض طلب "${s.name}"؟ الحساب هيتمسح وتقدر هو يسجّل تاني برقمه.`)) return;
            ok.disabled = no.disabled = true;
            const { error: e } = await db.rpc('admin_decide_student', { p_id: s.id, p_approve: false });
            if (e) { console.error(e); alert('تعذر التنفيذ (اتقرر فيه قبل كده؟).'); }
            after();
        };
        row.append(ok, no); c.append(row);
        return c;
    };

    const head = [mk('p', 'text-sm text-slate-400 mb-4', 'الطلاب الجداد مبيدخلوش الموقع ولا بيطلّعوا QR لحد ما توافق عليهم. الرفض بيمسح الطلب والحساب.')];
    if (data.length > 1) {
        const all = mk('button', 'px-5 py-2 rounded-xl border border-sky-600 text-sky-300 text-sm hover:bg-sky-900/30 mb-4 disabled:opacity-60', `موافقة على الكل (${data.length})`);
        all.onclick = async () => {
            if (!confirm(`الموافقة على ${data.length} طالب مرة واحدة؟`)) return;
            all.disabled = true;
            const { error: e } = await db.rpc('admin_approve_all_students');
            if (e) { console.error(e); alert('تعذر التنفيذ.'); }
            after();
        };
        head.push(all);
    }
    box.replaceChildren(...head, mk('h2', 'text-xl font-black mb-3', `بانتظار الموافقة (${data.length})`),
        ...(data.length ? data.map(card) : [mk('p', 'text-slate-500 p-4 text-center', 'مفيش طلبات تسجيل جديدة.')]));
}
window.loadSignups = loadSignups;

// ---------- ترقية طالب لموظف (مؤسس بس) ----------
const PROMOTE_ROLES = [['coach', 'مدرب'], ['receptionist', 'استقبال (ماسح)'], ['general_supervisor', 'مشرف عام'], ['deputy', 'نائب']];
function promoteStudent(st) {
    const { card, close } = groupModal('رفع صلاحيات: ' + st.name);
    card.append(mk('p', 'text-sm text-slate-400 mb-4', 'الطالب هيتحوّل لموظف بنفس الحساب (نفس الرقم وكلمة السر)، وهيختفي من قايمة الطلاب. بيانات حضوره واشتراكاته بتتحفظ، وهيتشال من أي مجموعة هو فيها.'));
    const sel = mk('select', INPUT + ' mb-3');
    PROMOTE_ROLES.forEach(([v, t]) => sel.append(Object.assign(mk('option', '', t), { value: v })));
    const msg = mk('p', 'text-sm text-red-400 mt-2');
    const go = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'رفع الصلاحيات');
    go.onclick = async () => {
        if (!confirm(`رفع "${st.name}" لرتبة ${PROMOTE_ROLES.find(r => r[0] === sel.value)[1]}؟`)) return;
        go.disabled = true; msg.textContent = '';
        const { error } = await db.rpc('admin_promote_student', { p_id: st.id, p_role: sel.value });
        go.disabled = false;
        if (error) { console.error('promote error:', error); msg.textContent = 'تعذر التنفيذ.'; return; }
        close();
        alert('تم. الحساب بقى موظف. هيدخل بنفس رقمه وكلمة سره ويلاقي منصاته.');
        if (typeof load === 'function') load();
    };
    card.append(field('الرتبة', sel), go, msg);
}
