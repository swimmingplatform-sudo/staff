// تبويب سجل العمليات (للمؤسس فقط): عرض + بحث + فلتر بالعملية + تصدير CSV. بيتحمّل بعد staff.js.
const ACTION_AR = {
    generate_code: 'توليد كود', generate_codes: 'توليد أكواد', revoke_code: 'إلغاء كود', delete_code: 'حذف كود',
    grant_subscription: 'إضافة اشتراك مباشرة', set_subscription_status: 'تغيير حالة اشتراك',
    create_staff: 'إنشاء موظف', set_staff_active: 'تفعيل/إيقاف موظف', set_hidden: 'إخفاء/إظهار',
    reset_password: 'إعادة تعيين كلمة سر', change_student_phone: 'تغيير رقم هاتف طالب',
    lock_student: 'قفل حساب طالب', unlock_student: 'فتح حساب طالب',
};
const AUDIT_PAGE = 100;
let auditRows = [], auditHasMore = false;
let auditSearch, auditAction;

const actionLabel = a => ACTION_AR[a] || a;
const statusLabel = s => (STATUS[s] && STATUS[s][0]) || s || '-';
const targetOf = r => r.target_name || (r.entity_id ? String(r.entity_id).slice(0, 8) : '');
function detailText(r) {
    const d = r.detail || {};
    switch (r.action) {
        case 'set_subscription_status': return `${statusLabel(d.from)} ← ${statusLabel(d.to)}`;
        case 'set_hidden': return d.hidden ? 'إخفاء' : 'إظهار';
        case 'set_staff_active': return d.active ? 'تفعيل' : 'إيقاف';
        case 'create_staff': return ROLE_AR[d.role] || d.role || '';
        case 'change_student_phone': return `${d.old} ← ${d.new}`;
        default: return Object.keys(d).length ? JSON.stringify(d) : '';
    }
}

window.initAudit = function () {
    if (myRole !== 'founder') return;
    $('tabAudit').dataset.on = '1';
    $('tabAudit').classList.remove('hidden');
    $('tabAudit').onclick = () => showTab('a');

    auditSearch = Object.assign(mk('input', INPUT + ' sm:max-w-xs'), { type: 'search', placeholder: 'بحث بالمنفّذ أو الهدف أو التفاصيل...' });
    auditAction = mk('select', INPUT + ' sm:max-w-xs');
    const exp = mk('button', 'px-4 py-2.5 rounded-xl border border-slate-600 text-sm hover:bg-slate-700', 'تصدير CSV');
    auditSearch.addEventListener('input', renderAudit);
    auditAction.addEventListener('change', renderAudit);
    exp.onclick = exportAudit;
    $('auditToolbar').replaceChildren(auditSearch, auditAction, exp,
        mk('p', 'text-xs text-slate-500 self-center', 'البحث والتصدير على السجلات المحمّلة حالياً فقط.'));
    $('auditMore').onclick = () => fetchAudit(true);
};

async function fetchAudit(append) {
    const btn = $('auditMore');
    btn.disabled = true;
    const before = append && auditRows.length ? auditRows[auditRows.length - 1].id : null;
    const { data, error } = await db.rpc('admin_list_audit', { p_limit: AUDIT_PAGE, p_before: before });
    btn.disabled = false;
    if (error) {
        console.error('audit load error:', error);
        return $('auditRows').replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="5" class="p-6 text-center text-red-400">تعذر تحميل السجل</td>' }));
    }
    auditRows = append ? auditRows.concat(data) : data;
    auditHasMore = data.length === AUDIT_PAGE;

    // فلتر العمليات من اللي اتحمّل فعلاً (مع الحفاظ على الاختيار)
    const keep = auditAction.value;
    const acts = [...new Set(auditRows.map(r => r.action))].sort();
    auditAction.replaceChildren(Object.assign(mk('option', '', 'كل العمليات'), { value: '' }),
        ...acts.map(a => Object.assign(mk('option', '', actionLabel(a)), { value: a })));
    auditAction.value = acts.includes(keep) ? keep : '';
    renderAudit();
}
window.loadAudit = () => fetchAudit(false);

function filteredAudit() {
    const q = auditSearch.value.trim().toLowerCase(), act = auditAction.value;
    return auditRows.filter(r => (!act || r.action === act) &&
        (!q || [r.staff_name, targetOf(r), detailText(r), actionLabel(r.action)].some(v => String(v || '').toLowerCase().includes(q))));
}

function renderAudit() {
    const list = filteredAudit();
    const rows = list.map(r => {
        const tr = mk('tr', 'hover:bg-slate-800/60');
        const who = mk('td', 'p-3');
        who.append(mk('p', 'font-semibold', r.staff_name || 'غير معروف'),
            mk('p', 'text-xs text-slate-400', ROLE_AR[r.staff_role] || ''));
        tr.append(mk('td', 'p-3 text-slate-400 whitespace-nowrap text-xs', fmtDT(r.created_at)), who,
            mk('td', 'p-3 font-bold', actionLabel(r.action)), mk('td', 'p-3', targetOf(r) || '-'),
            Object.assign(mk('td', 'p-3 text-slate-300 text-xs', detailText(r) || '-'), { dir: 'auto' }));
        return tr;
    });
    $('auditRows').replaceChildren(...(rows.length ? rows
        : [Object.assign(mk('tr'), { innerHTML: '<td colspan="5" class="p-6 text-center text-slate-500">لا توجد سجلات</td>' })]));
    $('auditMore').classList.toggle('hidden', !auditHasMore);
}

function exportAudit() {
    const list = filteredAudit();
    // حماية من تنفيذ صيغ Excel لو نص بيبدأ بـ = + - @
    const esc = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const lines = [['الوقت', 'المنفّذ', 'الدور', 'العملية', 'الهدف', 'التفاصيل'].map(esc).join(',')]
        .concat(list.map(r => [fmtDT(r.created_at), r.staff_name || '', ROLE_AR[r.staff_role] || '', actionLabel(r.action), targetOf(r), detailText(r)].map(esc).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `audit-${today()}.csv` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
