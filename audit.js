// تبويب سجل العمليات (للمؤسس فقط): عرض + بحث + فلتر بالعملية + تصدير CSV. بيتحمّل بعد staff.js.
const ACTION_AR = {
    generate_code: 'توليد كود', generate_codes: 'توليد أكواد', revoke_code: 'إلغاء كود', delete_code: 'حذف كود',
    grant_subscription: 'إضافة اشتراك مباشرة', set_subscription_status: 'تغيير حالة اشتراك',
    create_staff: 'إنشاء موظف', set_staff_active: 'تفعيل/إيقاف موظف', set_hidden: 'إخفاء/إظهار',
    reset_password: 'إعادة تعيين كلمة سر', change_student_phone: 'تغيير رقم هاتف طالب',
    lock_student: 'قفل حساب طالب', unlock_student: 'فتح حساب طالب',
    create_type: 'إنشاء باقة', update_type: 'تعديل باقة', set_type_active: 'تفعيل/إيقاف باقة',
    create_group: 'إنشاء مجموعة', update_group: 'تعديل مجموعة', group_add_member: 'إضافة طالب لمجموعة',
    group_remove_member: 'إزالة طالب من مجموعة', attendance_undo: 'إلغاء حضور', attendance_fix: 'تصحيح حضور', makeup_attendance: 'حصة تعويضية', ban_guardian: 'حظر ولي أمر', unban_guardian: 'رفع حظر ولي أمر', delete_guardian: 'حذف حساب ولي أمر', change_guardian_phone: 'تغيير رقم ولي أمر', reset_guardian_password: 'كلمة سر جديدة لولي أمر', audit_cleared: 'مسح السجل', reset_mfa: 'إعادة ضبط التحقق بخطوتين', set_mfa_required: 'تفعيل/إلغاء التحقق بخطوتين', set_permission: 'تغيير صلاحية', audit_event_deleted: 'مسح أحداث من السجل', delete_staff: 'حظر موظف', report_settings: 'تعديل مواعيد التقرير', guardian_decide: 'قرار على ولي أمر', guardian_code: 'كود ولي أمر يدوي', excuse_session: 'تسجيل عذر', deduct_session: 'خصم حصة', revert_deduction: 'ترجيع خصم', absence_switch: 'تشغيل/إيقاف خصم الغياب', request_postpone: 'طلب تأجيل حصة', decide_postpone: 'الرد على طلب تأجيل', request_info_change: 'طلب تغيير بيانات الأكاديمية', apply_info_change: 'تغيير بيانات الأكاديمية', delete_subscription: 'مسح اشتراك ملغي', ban_account: 'حظر طالب', unban_account: 'فك حظر', purge_account: 'مسح حساب نهائياً', staff_to_student: 'رجوع موظف لطالب', approve_student: 'الموافقة على تسجيل طالب', reject_student: 'رفض تسجيل طالب', promote_student: 'رفع صلاحيات طالب', set_staff_role: 'تغيير رتبة موظف', request_action: 'طلب موافقة', decide_action: 'قرار على طلب',
};
const AUDIT_PAGE = 100;
let auditRows = [], auditHasMore = false;
let auditSearch, auditAction, auditSelected = new Set(), auditDelBtn;

const actionLabel = a => ACTION_AR[a] || a;
const statusLabel = s => (STATUS[s] && STATUS[s][0]) || s || '-';
const targetOf = r => r.target_name || (r.entity === 'subscription_types' && r.detail && r.detail.name) || (r.entity === 'group' && r.detail && (r.detail.group_name || r.detail.name)) || (r.entity_id ? String(r.entity_id).slice(0, 8) : '');
function detailText(r) {
    const d = r.detail || {};
    switch (r.action) {
        case 'set_subscription_status': return `${statusLabel(d.from)} ← ${statusLabel(d.to)}`;
        case 'set_hidden': return d.hidden ? 'إخفاء' : 'إظهار';
        case 'set_staff_active': return d.active ? 'تفعيل' : 'إيقاف';
        case 'create_staff': return (ROLE_AR[d.role] || d.role || '') + (d.temporary ? ' • كلمة مؤقتة' : '');
        case 'change_student_phone': return `${d.old} ← ${d.new}`;
        case 'create_type': return `${d.price} ج.م • ${d.duration_days} يوم • ${d.sessions} حصة`;
        case 'update_type': {
            const b = d.before || {}, parts = [];
            if (Number(b.price) !== Number(d.price)) parts.push(`السعر ${b.price} ← ${d.price}`);
            if (b.duration_days !== d.duration_days) parts.push(`المدة ${b.duration_days} ← ${d.duration_days}`);
            if (b.sessions !== d.sessions) parts.push(`الحصص ${b.sessions} ← ${d.sessions}`);
            if (b.name !== d.name) parts.push(`الاسم ${b.name} ← ${d.name}`);
            return parts.join(' • ') || 'بدون تغيير في السعر أو المدة أو الحصص';
        }
        case 'set_type_active': return d.active ? 'تفعيل' : 'إيقاف';
        case 'create_group': case 'update_group': return d.active === false ? 'موقوفة' : 'نشطة';
        case 'group_add_member': case 'group_remove_member': case 'attendance_undo': return d.student_name || '';
        case 'set_mfa_required': return d.required ? 'تفعيل' : 'إلغاء' + (d.removed ? ' (اتمسح التطبيق)' : '');
        case 'request_action': return d.summary || '';
        case 'decide_action': return `${d.summary || ''} • ${{ approved: 'وافق', rejected: 'رفض', failed: 'وافق وفشل التنفيذ' }[d.decision] || ''}` + (d.requested_by_name ? ` (طلب ${d.requested_by_name})` : '');
        case 'set_permission': return `${(PERM_AR[d.perm] || [d.perm])[0]} ← ${d.level ? LEVEL_AR[d.level] : 'الافتراضي حسب الرتبة'}`;
        case 'approve_student': return d.count ? `${d.count} طالب (الكل)` : (d.name || '');
        case 'reject_student': return d.name || '';
        case 'promote_student': return `${d.name || ''} ← ${ROLE_AR[d.role] || d.role || ''}`;
        case 'set_staff_role': return `${ROLE_AR[d.from] || d.from || ''} ← ${ROLE_AR[d.to] || d.to || ''}`;
        case 'delete_subscription': return d.name || '';
        case 'ban_account': case 'unban_account': return d.name || '';
        case 'purge_account': case 'staff_to_student': return `${d.name || ''} (${ROLE_AR[d.role] || 'طالب'})`;
        case 'delete_staff': return `${d.name || ''} (${ROLE_AR[d.role] || d.role || ''})`;
        case 'audit_event_deleted': return `${d.deleted} حدث`;
        case 'reset_mfa': return d.removed ? 'اتمسح التطبيق المربوط' : 'مكانش مفعّل';
        case 'audit_cleared': return `${d.deleted} سجل` + (d.older_than_days ? ` • أقدم من ${d.older_than_days} يوم` : ' • كل السجل');
        case 'attendance_fix': return `${d.student_name || ''} • ${fmt(d.date)} • ${d.present ? 'تسجيل حضور' : 'إلغاء حضور'}`;
        default: return Object.keys(d).length ? JSON.stringify(d) : '';
    }
}

// مسح السجل (مؤسس ونائب). المسح نفسه بيتسجّل في السجل.
function buildAuditClear() {
    const sel = mk('select', INPUT + ' sm:max-w-xs');
    [['30', 'أقدم من 30 يوم'], ['90', 'أقدم من 90 يوم'], ['365', 'أقدم من سنة'], ['all', 'كل السجل']]
        .forEach(([v, t]) => sel.append(Object.assign(mk('option', '', t), { value: v })));
    const btn = mk('button', 'px-4 py-2.5 rounded-xl border border-red-600 text-red-300 text-sm hover:bg-red-900/30 disabled:opacity-60', 'مسح السجل');
    btn.onclick = async () => {
        const all = sel.value === 'all';
        if (!confirm(all ? 'مسح كل سجل العمليات نهائياً؟ مفيش رجوع.' : `مسح السجلات الأقدم من ${sel.value} يوم نهائياً؟`)) return;
        if (all && !confirm('تأكيد أخير: كل السجل هيتمسح.')) return;
        btn.disabled = true;
        const days = all ? null : Number(sel.value);
        const r = await rpcOrRequest('admin_clear_audit_logs', { p_older_than_days: days }, 'clear_audit', { older_than_days: days });
        btn.disabled = false;
        if (r.error) { console.error('clear audit error:', r.error); return alert('تعذر مسح السجل.'); }
        if (r.requested) return alert(REQ_SENT_MSG);       // النائب: بيستنى موافقة المؤسس
        alert(`تم مسح ${r.data} سجل.`);
        if (myRole === 'founder') fetchAudit(false);
    };
    const box = mk('div', 'flex flex-wrap gap-2 items-center'); box.append(sel, btn);
    return box;
}

window.initAudit = function () {
    if (!['founder', 'deputy'].includes(myRole)) return;
    if (myRole === 'deputy' && !canPerm('clear_audit')) return;      // النائب من غير صلاحية مسح: مفيش تبويب
    $('tabAudit').dataset.on = '1';
    $('tabAudit').classList.remove('hidden');
    $('tabAudit').onclick = () => showTab('a');
    if (myRole === 'deputy') {                       // النائب: المسح بس، قراءة السجل للمؤسس (step9)
        window.loadAudit = () => {};
        $('auditView').replaceChildren(
            mk('p', 'text-sm text-slate-400 mb-4', 'قراءة السجل للمؤسس فقط. تقدر تمسح السجلات القديمة من هنا، والمسح بيتسجّل باسمك.'),
            buildAuditClear());
        return;
    }

    auditSearch = Object.assign(mk('input', INPUT + ' sm:max-w-xs'), { type: 'search', placeholder: 'بحث بالمنفّذ أو الهدف أو التفاصيل...' });
    auditAction = mk('select', INPUT + ' sm:max-w-xs');
    const exp = mk('button', 'px-4 py-2.5 rounded-xl border border-slate-600 text-sm hover:bg-slate-700', 'تصدير CSV');
    auditSearch.addEventListener('input', renderAudit);
    auditAction.addEventListener('change', renderAudit);
    exp.onclick = exportAudit;
    auditDelBtn = mk('button', 'px-4 py-2.5 rounded-xl border border-red-600 text-red-300 text-sm hover:bg-red-900/30 disabled:opacity-60', 'مسح المحدد');
    auditDelBtn.disabled = true;
    auditDelBtn.onclick = deleteSelectedAudit;
    $('auditToolbar').replaceChildren(auditSearch, auditAction, exp, auditDelBtn, buildAuditClear(),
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
        return $('auditRows').replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="6" class="p-6 text-center text-red-400">تعذر تحميل السجل</td>' }));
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
        const ck = Object.assign(mk('input'), { type: 'checkbox', checked: auditSelected.has(r.id) });
        ck.onchange = () => { ck.checked ? auditSelected.add(r.id) : auditSelected.delete(r.id); updateAuditDel(); };
        const ckCell = mk('td', 'p-3'); ckCell.append(ck);
        const who = mk('td', 'p-3');
        who.append(mk('p', 'font-semibold', r.staff_name || 'غير معروف'),
            mk('p', 'text-xs text-slate-400', ROLE_AR[r.staff_role] || ''));
        tr.append(ckCell, mk('td', 'p-3 text-slate-400 whitespace-nowrap text-xs', fmtDT(r.created_at)), who,
            mk('td', 'p-3 font-bold', actionLabel(r.action)), mk('td', 'p-3', targetOf(r) || '-'),
            Object.assign(mk('td', 'p-3 text-slate-300 text-xs', detailText(r) || '-'), { dir: 'auto' }));
        return tr;
    });
    $('auditRows').replaceChildren(...(rows.length ? rows
        : [Object.assign(mk('tr'), { innerHTML: '<td colspan="6" class="p-6 text-center text-slate-500">لا توجد سجلات</td>' })]));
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


function updateAuditDel() {
    if (!auditDelBtn) return;
    auditDelBtn.disabled = auditSelected.size === 0;
    auditDelBtn.textContent = auditSelected.size ? `مسح المحدد (${auditSelected.size})` : 'مسح المحدد';
}

// مسح أحداث معيّنة (مؤسس). بتتنقل لأرشيف مخفي في Supabase بدل ما تضيع.
async function deleteSelectedAudit() {
    const ids = [...auditSelected];
    if (!ids.length || !confirm(`مسح ${ids.length} حدث من السجل؟`)) return;
    auditDelBtn.disabled = true;
    const { data, error } = await db.rpc('admin_delete_audit_events', { p_ids: ids });
    if (error) { console.error('delete audit events error:', error); updateAuditDel(); return alert('تعذر مسح الأحداث (step25 اتنفذ؟).'); }
    auditSelected.clear(); updateAuditDel();
    alert(`تم مسح ${data} حدث.`);
    fetchAudit(false);
}

// ---------- التقرير اليومي (المؤسس) — step47 ----------
const baseInitAudit = window.initAudit;
window.initAudit = function (...args) {
    const result = baseInitAudit.apply(this, args);
    if (myRole !== 'founder' || $('reportBox')) return result;
    const box = Object.assign(mk('div', 'bg-slate-800 border border-slate-700 rounded-xl p-4 mb-4'), { id: 'reportBox' });
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const date = Object.assign(mk('input', INPUT + ' mb-2'), { type: 'date', value: today });
    const out = mk('div', 'text-sm');
    const show = async kind => {
        const { data, error } = await db.rpc('admin_report', { p_from: date.value, p_to: date.value });
        if (error) { console.error(error); return out.replaceChildren(mk('p', 'text-red-400', 'تعذر التحميل (step47 اتنفذ؟).')); }
        const rows = kind === 'att'
            ? data.attendance.map(r => `${r.status === 'حضر' ? '✅' : '❌'} ${r.name} • ${r.grp}${r.time ? ' • ' + r.time : ''}${r.by ? ' • ' + r.by : ''}`)
            : data.subs.map(r => `${r.at} • ${r.what} • ${r.name}${r.detail ? ' • ' + r.detail : ''}${r.by ? ' • بواسطة ' + r.by : ''}`);
        out.replaceChildren(...(rows.length ? rows : ['لا يوجد.']).map(t => mk('p', 'py-1 border-t border-slate-700', t)));
    };
    const tab = (text, kind) => { const b = mk('button', 'px-4 py-2 ml-2 mb-2 rounded-xl border border-sky-600 text-sky-300 text-sm', text); b.onclick = () => show(kind); return b; };
    box.append(mk('p', 'font-bold mb-2', 'تقرير اليوم'), date, tab('الطلاب', 'att'), tab('الاشتراكات', 'subs'), out);
    $('auditView').prepend(box);
    reportSettings(box);
    return result;
};

// مواعيد إرسال التقرير: المؤسس الأساسي بس (step48). غيره الدالة بترفضه فمبيظهرلوش حاجة.
async function reportSettings(box) {
    const { data: c, error } = await db.rpc('admin_report_settings');
    if (error) return;
    const check = on => Object.assign(mk('input'), { type: 'checkbox', checked: on });
    const time = v => Object.assign(mk('input', 'w-28 bg-slate-900 border border-slate-600 rounded-lg px-2 py-1 text-sm'), { type: 'time', value: v.slice(0, 5), dir: 'ltr' });
    const dOn = check(c.daily_on), dAt = time(c.daily_time), wOn = check(c.weekly_on), wAt = time(c.weekly_time);
    const day = mk('select', 'bg-slate-900 border border-slate-600 rounded-lg px-2 py-1 text-sm');
    ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].forEach((t, i) => day.append(Object.assign(mk('option', '', t), { value: i })));
    day.value = c.weekly_day;
    const row = (...els) => { const r = mk('label', 'flex flex-wrap items-center gap-2 mb-2 text-sm'); r.append(...els); return r; };
    const msg = mk('span', 'text-sm text-slate-300');
    const save = mk('button', 'btn-coral px-4 py-2', 'حفظ المواعيد');
    save.onclick = async () => {
        const { error: e } = await db.rpc('admin_report_settings', { p: { daily_on: dOn.checked, daily_time: dAt.value, weekly_on: wOn.checked, weekly_day: +day.value, weekly_time: wAt.value } });
        msg.textContent = e ? ' تعذر الحفظ.' : ' اتحفظ.';
    };
    const wrap = mk('div', 'mt-4 border-t border-slate-700 pt-3');
    wrap.append(mk('p', 'font-bold mb-2', 'الإرسال على تليجرام'), row(dOn, mk('span', '', 'يومي الساعة'), dAt),
        row(wOn, mk('span', '', 'أسبوعي يوم'), day, mk('span', '', 'الساعة'), wAt), save, msg);
    box.append(wrap);
}
