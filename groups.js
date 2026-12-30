// تبويب المجموعات (مؤسس + نائب): مجموعات ثابتة بمواعيد أسبوعية، مدرب لكل مجموعة، أعضاء، وسجل الحضور.
// بيتحمّل بعد plans.js.
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];            // الأسبوع بيبدأ سبت
const GROUP_ERR = {
    bad_name: 'اسم المجموعة من 2 إلى 60 حرف.', bad_coach: 'المدرب غير صالح (لازم يكون مدرب نشط).',
    bad_slots: 'المواعيد غير صحيحة (اكتب وقت لكل يوم مختار).', forbidden: 'مش مصرّح لك بالعملية دي.',
    not_found: 'العنصر غير موجود.', bad_date: 'التاريخ غير مسموح (لازم يوم فات، وخلال آخر 120 يوم).',
    no_active_subscription: 'مفيش اشتراك كان ساري للطالب في اليوم ده، أو حصصه كانت خلصت.',
    not_member: 'الطالب مش عضو في المجموعة.', bad_note: 'الملاحظة من 1 إلى 500 حرف.',
};
const groupErr = e => {
    const m = String((e && e.message) || '');
    const k = Object.keys(GROUP_ERR).find(x => m.includes(x));
    return k ? GROUP_ERR[k] : 'تعذر تنفيذ العملية.';
};
const slotsText = slots => (slots || []).map(s => `${DAY_AR[s.day]} ${s.end ? `من ${s.time} إلى ${s.end}` : s.time}`).join(' • ') || 'بدون مواعيد';

let groupEditId = null;
const gf = { days: {} };
const canEditGroups = () => canPerm('groups_edit');               // إنشاء وتعديل المجموعات وأعضائها
const canFixAttendance = () => canPerm('attendance_fix');          // تصحيح حضور أيام فاتت
const canDeleteNotes = () => ['founder', 'deputy'].includes(myRole);   // حذف ملاحظات المدربين (بالرتبة)

window.initGroups = function () {
    if (!isManager || !canPerm('groups_view')) return;
    $('tabGroups').dataset.on = '1';
    $('tabGroups').classList.remove('hidden');
    $('tabGroups').onclick = () => showTab('g');
    if (canEditGroups()) buildGroupForm();
    else $('groupsForm').parentElement.classList.add('hidden');       // المشرف: من غير نموذج إضافة/تعديل
};

function buildGroupForm() {
    gf.name = Object.assign(mk('input', INPUT), { type: 'text', maxLength: 60, placeholder: 'مثال: مبتدئين - سبت وثلاثاء' });
    gf.coach = mk('select', INPUT);
    gf.active = Object.assign(mk('input'), { type: 'checkbox', checked: true });
    const act = mk('label', 'flex items-center gap-2 text-sm mb-3');
    act.append(gf.active, mk('span', '', 'المجموعة نشطة'));

    const dayBox = mk('div', 'grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3');
    DAY_ORDER.forEach(d => {
        const cb = Object.assign(mk('input'), { type: 'checkbox' });
        const timeInput = value => Object.assign(mk('input', 'w-28 bg-slate-900 border border-slate-600 rounded-lg px-2 py-1 text-sm'), { type: 'time', value, dir: 'ltr' });
        const time = timeInput('17:00'), end = timeInput('18:00');
        const row = mk('div', 'flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm');
        const pick = mk('label', 'flex items-center gap-2 flex-1');
        pick.append(cb, mk('span', '', DAY_AR[d]));
        row.append(pick, mk('span', 'text-xs text-slate-400', 'من'), time, mk('span', 'text-xs text-slate-400', 'إلى'), end);
        gf.days[d] = { cb, time, end };
        dayBox.append(row);
    });

    gf.save = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'حفظ المجموعة');
    gf.cancel = mk('button', 'hidden px-6 py-2.5 rounded-xl border border-slate-600 hover:bg-slate-700 mr-2', 'إلغاء التعديل');
    gf.out = mk('div', 'mt-3');
    const grid = mk('div', 'grid grid-cols-1 sm:grid-cols-2 gap-x-4');
    grid.append(field('اسم المجموعة', gf.name), field('المدرب', gf.coach));
    $('groupsForm').replaceChildren(grid, mk('p', 'text-sm text-slate-300 mb-2', 'المواعيد الأسبوعية (اختار اليوم واكتب الوقت)'), dayBox, act, gf.save, gf.cancel, gf.out);
    gf.save.onclick = saveGroup;
    gf.cancel.onclick = resetGroupForm;
    resetGroupForm();
}

async function loadCoachOptions(selected) {
    const { data, error } = await db.from('staff').select('id, name').eq('role', 'coach').eq('is_active', true).order('name');
    if (error) console.error('coaches load error:', error);
    gf.coach.replaceChildren(Object.assign(mk('option', '', 'بدون مدرب'), { value: '' }),
        ...(data || []).map(c => Object.assign(mk('option', '', c.name), { value: c.id })));
    gf.coach.value = selected || '';
}

function resetGroupForm() {
    groupEditId = null;
    gf.name.value = '';
    gf.active.checked = true;
    DAY_ORDER.forEach(d => { gf.days[d].cb.checked = false; gf.days[d].time.value = '17:00'; gf.days[d].end.value = '18:00'; });
    gf.cancel.classList.add('hidden');
    gf.out.replaceChildren();
    gf.coach.value = '';
    $('groupsFormTitle').textContent = 'إضافة مجموعة';
}

function editGroup(g) {
    groupEditId = g.id;
    gf.name.value = g.name;
    gf.active.checked = g.is_active;
    gf.coach.value = g.coach_id || '';
    DAY_ORDER.forEach(d => { gf.days[d].cb.checked = false; });
    (g.slots || []).forEach(s => { gf.days[s.day].cb.checked = true; gf.days[s.day].time.value = s.time; gf.days[s.day].end.value = s.end || ''; });
    gf.cancel.classList.remove('hidden');
    gf.out.replaceChildren();
    $('groupsFormTitle').textContent = 'تعديل مجموعة: ' + g.name;
    $('groupsForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function saveGroup() {
    gf.out.replaceChildren();
    const slots = DAY_ORDER.filter(d => gf.days[d].cb.checked).map(d => ({ day: d, time: gf.days[d].time.value, end: gf.days[d].end.value }));
    const badDay = slots.find(s => !s.time || !s.end || s.end <= s.time);
    if (badDay) return alert(`${DAY_AR[badDay.day]}: اكتب "من" و"إلى"، ولازم "إلى" بعد "من".`);
    gf.save.disabled = true;
    const { error } = await db.rpc('admin_save_group', {
        p_id: groupEditId, p_name: gf.name.value, p_coach_id: gf.coach.value || null, p_slots: slots, p_is_active: gf.active.checked,
    });
    gf.save.disabled = false;
    if (error) {
        console.error('save group error:', error);
        return gf.out.replaceChildren(mk('p', 'text-sm text-red-400', groupErr(error)));
    }
    resetGroupForm();
    gf.out.replaceChildren(mk('p', 'text-sm text-green-400', 'تم حفظ المجموعة.'));
    loadGroups();
}

window.loadGroups = async function () {
    const body = $('groupRows');
    const [{ data, error }] = await Promise.all([db.rpc('admin_list_groups'), canEditGroups() ? loadCoachOptions(groupEditId ? gf.coach.value : '') : null]);
    if (error) {
        console.error('list groups error:', error);
        return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="6" class="p-6 text-center text-red-400">تعذر تحميل المجموعات</td>' }));
    }
    const rows = data.map(g => {
        const tr = mk('tr', 'hover:bg-slate-800/60' + (g.is_active ? '' : ' opacity-60'));
        const act = mk('td', 'p-3 text-left whitespace-nowrap');
        const btn = (t, cls, fn) => { const b = mk('button', `px-2 py-1 rounded-lg border text-xs mr-1 ${cls}`, t); b.onclick = fn; return b; };
        if (canEditGroups()) act.append(btn('تعديل', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => editGroup(g)));
        act.append(btn('الأعضاء', 'border-slate-500 text-slate-200 hover:bg-slate-700', () => openMembers(g)),
            btn('الحضور', 'border-green-600 text-green-300 hover:bg-green-900/30', () => openGroupAttendance(g)));
        tr.append(mk('td', 'p-3 font-semibold', g.name), mk('td', 'p-3', g.coach_name || '-'),
            mk('td', 'p-3 text-slate-300 text-xs', slotsText(g.slots)), mk('td', 'p-3', String(g.members_count)),
            mk('td', 'p-3 font-bold ' + (g.is_active ? 'text-green-400' : 'text-red-400'), g.is_active ? 'نشطة' : 'موقوفة'), act);
        return tr;
    });
    body.replaceChildren(...(rows.length ? rows
        : [Object.assign(mk('tr'), { innerHTML: '<td colspan="6" class="p-6 text-center text-slate-500">لا توجد مجموعات</td>' })]));
};

// ---------- نافذة عامة ----------
function groupModal(title) {
    const wrap = mk('div', 'fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4');
    const card = mk('div', 'pop w-full max-w-lg max-h-[90vh] overflow-y-auto bg-slate-800 border border-slate-700 rounded-3xl p-6 relative');
    const close = () => { wrap.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
    const x = mk('button', 'absolute top-4 left-4 text-slate-400 hover:text-white text-xl', '✕'); x.onclick = close;
    card.append(x, mk('h3', 'text-xl font-black mb-4', title));
    wrap.append(card); document.body.append(wrap);
    return { card, close };
}

// ---------- أعضاء المجموعة ----------
function openMembers(g) {
    const { card } = groupModal('أعضاء: ' + g.name);
    const list = mk('div', 'mb-5');
    const search = Object.assign(mk('input', INPUT), { type: 'search', placeholder: 'ابحث عن طالب لإضافته (اسم أو هاتف أو رقم عضوية)...' });
    const results = mk('div', 'mt-2');
    card.append(mk('h4', 'font-bold mb-2', 'الأعضاء الحاليين'), list);
    if (canEditGroups()) card.append(mk('h4', 'font-bold mb-2', 'إضافة طالب'), search, results);
    let members = [];

    const refresh = async () => {
        const { data, error } = await db.rpc('admin_group_members', { p_group_id: g.id });
        if (error) { console.error(error); return list.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر التحميل')); }
        members = data;
        list.replaceChildren(...(data.length ? data.map(m => {
            const row = mk('div', 'flex items-center justify-between bg-slate-900 rounded-xl p-3 mb-2 text-sm');
            const info = mk('div'); info.append(mk('p', 'font-semibold', m.name), mk('p', 'text-xs text-slate-400', `#${m.membership_number} • ${m.age} سنة`));
            const nb = mk('button', 'px-2 py-1 rounded-lg border border-slate-500 text-slate-200 text-xs hover:bg-slate-700 ml-1', 'ملاحظات');
            nb.onclick = () => openStudentNotes(m.student_id, m.name);
            const rm = mk('button', 'px-2 py-1 rounded-lg border border-red-600 text-red-300 text-xs hover:bg-red-900/30', 'إزالة');
            rm.onclick = async () => {
                if (!confirm(`إزالة ${m.name} من المجموعة؟`)) return;
                const { error: e } = await db.rpc('admin_remove_group_member', { p_group_id: g.id, p_student_id: m.student_id });
                if (e) { console.error(e); return alert(groupErr(e)); }
                await refresh(); runSearch();
            };
            const bx = mk('div', 'flex'); bx.append(nb); if (canEditGroups()) bx.append(rm);
            row.append(info, bx); return row;
        }) : [mk('p', 'text-sm text-slate-500', 'لا يوجد أعضاء.')]));
        loadGroups();                                      // يحدّث العدد في الجدول
    };

    const runSearch = async () => {
        const q = asciiDigits(search.value.trim());
        if (!q) return results.replaceChildren();
        const { data, error } = await db.rpc('admin_students_page', { p_search: q, p_limit: 8, p_offset: 0 });
        if (error) { console.error(error); return results.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر البحث')); }
        const inGroup = new Set(members.map(m => m.student_id));
        const found = data.filter(s => !inGroup.has(s.id));
        results.replaceChildren(...(found.length ? found.map(s => {
            const row = mk('div', 'flex items-center justify-between bg-slate-900 rounded-xl p-3 mb-2 text-sm');
            const info = mk('div'); info.append(mk('p', 'font-semibold', s.name), mk('p', 'text-xs text-slate-400', `#${s.membership_number} • ${s.age} سنة`));
            const add = mk('button', 'px-2 py-1 rounded-lg border border-sky-600 text-sky-300 text-xs hover:bg-sky-900/30', 'إضافة');
            add.onclick = async () => {
                add.disabled = true;
                const { error: e } = await db.rpc('admin_add_group_member', { p_group_id: g.id, p_student_id: s.id });
                if (e) { console.error(e); add.disabled = false; return alert(groupErr(e)); }
                await refresh(); runSearch();
            };
            row.append(info, add); return row;
        }) : [mk('p', 'text-sm text-slate-500', 'لا توجد نتائج (أو كلهم أعضاء بالفعل).')]));
    };
    let timer;
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 300); });
    refresh();
}

// ---------- ملاحظات طالب (للإدارة: عرض، والحذف لمؤسس/نائب) ----------
async function openStudentNotes(studentId, name) {
    const { card } = groupModal('ملاحظات: ' + name);
    const box = mk('div'); box.append(mk('p', 'text-sm text-slate-500', 'جاري التحميل...'));
    card.append(box);
    const load = async () => {
        const { data, error } = await db.rpc('admin_student_notes', { p_student_id: studentId });
        if (error) { console.error(error); return box.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر التحميل')); }
        if (!data.length) return box.replaceChildren(mk('p', 'text-sm text-slate-500', 'لا توجد ملاحظات.'));
        box.replaceChildren(...data.map(n => {
            const row = mk('div', 'bg-slate-900 rounded-xl p-3 mb-2 text-sm');
            row.append(mk('p', 'whitespace-pre-wrap', n.body),
                mk('p', 'text-xs text-slate-500 mt-1', `${n.author_name || '-'}${n.group_name ? ' • ' + n.group_name : ''} • ${fmtDT(n.created_at)}`));
            if (canDeleteNotes()) {
                const d = mk('button', 'mt-2 px-2 py-1 rounded-lg border border-red-600 text-red-300 text-xs hover:bg-red-900/30', 'حذف');
                d.onclick = async () => {
                    if (!confirm('حذف الملاحظة دي؟')) return;
                    const { error: e } = await db.rpc('coach_delete_note', { p_note_id: n.id });
                    if (e) { console.error(e); return alert(groupErr(e)); }
                    load();
                };
                row.append(d);
            }
            return row;
        }));
    };
    load();
}

// ---------- كشف الحضور والغياب (الكل يشوف، والتصحيح لمؤسس/نائب) ----------
async function openGroupAttendance(g) {
    const { card } = groupModal('حضور وغياب: ' + g.name);
    const d30 = new Date(); d30.setDate(d30.getDate() - 29);
    const from = Object.assign(mk('input', INPUT), { type: 'date', dir: 'ltr', value: d30.toLocaleDateString('en-CA') });
    const to = Object.assign(mk('input', INPUT), { type: 'date', dir: 'ltr', value: today() });
    const refreshBtn = mk('button', 'btn-coral px-4 py-2 disabled:opacity-60', 'عرض');
    const bar = mk('div', 'grid grid-cols-[1fr_1fr_auto] gap-2 items-end mb-3');
    bar.append(field('من', from), field('إلى', to), refreshBtn);
    const box = mk('div');
    card.append(bar, mk('p', 'text-xs text-slate-500 mb-3',
        'الغياب = عضو في المجموعة ومحضرش في يوم من مواعيدها. اليوم اللي مفيهوش حضور مسجّل بيظهر "لم يُسجَّل حضور". أقصى فترة 120 يوم.'), box);

    const load = async () => {
        refreshBtn.disabled = true;
        box.replaceChildren(mk('p', 'text-sm text-slate-500', 'جاري التحميل...'));
        const { data, error } = await db.rpc('admin_group_attendance_sheet', { p_group_id: g.id, p_from: from.value || null, p_to: to.value || null });
        refreshBtn.disabled = false;
        if (error) { console.error(error); return box.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر التحميل')); }
        if (!data.length) return box.replaceChildren(mk('p', 'text-sm text-slate-500', 'لا توجد أيام (مواعيد) في الفترة دي.'));
        // وقت التسجيل بالثانية (من ساعة السيرفر)
        const { data: log } = await db.rpc('admin_group_attendance', { p_group_id: g.id, p_from: from.value || null, p_to: to.value || null });
        const times = new Map((log || []).map(x => [x.session_date + x.student_id, x]));
        const byDate = new Map();
        data.forEach(r => { if (!byDate.has(r.session_date)) byDate.set(r.session_date, []); byDate.get(r.session_date).push(r); });
        box.replaceChildren(...[...byDate.entries()].map(([d, rows]) => {
            const presentN = rows.filter(r => r.present).length;
            const taken = presentN > 0;
            const sec = mk('div', 'bg-slate-900 rounded-xl p-3 mb-3 text-sm');
            const day = DAY_AR[new Date(d + 'T00:00:00Z').getUTCDay()];
            sec.append(mk('p', 'font-bold mb-2', `${day} ${fmt(d)} • ` + (taken ? `حضر ${presentN} • غاب ${rows.length - presentN}` : 'لم يُسجَّل حضور')));
            rows.forEach(r => {
                const line = mk('div', 'flex items-center justify-between gap-2 py-1 border-t border-slate-800');
                const info = mk('div');
                info.append(mk('span', 'font-semibold', r.student_name), mk('span', 'text-xs text-slate-500 mr-2', '#' + r.membership_number));
                const st = r.present ? ['حضر', 'text-green-400'] : (taken ? ['غاب', 'text-red-400'] : ['-', 'text-slate-500']);
                const right = mk('div', 'flex items-center gap-2 shrink-0');
                right.append(mk('span', 'font-bold ' + st[1], st[0]));
                const t = times.get(r.session_date + r.student_id);
                if (r.present && t) right.append(mk('span', 'text-xs text-slate-400',
                    new Date(t.created_at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo' }) + (t.marked_by_name ? ' • ' + t.marked_by_name : '')));
                if (canFixAttendance()) {
                    const fix = mk('button', 'px-2 py-1 rounded-lg border text-xs ' + (r.present
                        ? 'border-red-600 text-red-300 hover:bg-red-900/30' : 'border-sky-600 text-sky-300 hover:bg-sky-900/30'),
                        r.present ? 'إلغاء' : 'تسجيل حضور');
                    fix.onclick = async () => {
                        if (!confirm(r.present ? `إلغاء حضور ${r.student_name} يوم ${fmt(d)}؟ الحصة هترجع له.` : `تسجيل حضور ${r.student_name} يوم ${fmt(d)}؟ هتتخصم حصة من اشتراكه.`)) return;
                        fix.disabled = true;
                        const { error: e } = await attendanceRpc('admin_set_attendance', { p_group_id: g.id, p_student_id: r.student_id, p_date: d, p_present: !r.present });
                        if (e) { console.error(e); fix.disabled = false; return e.dayMsg ? undefined : alert(groupErr(e)); }
                        load();
                    };
                    right.append(fix);
                }
                line.append(info, right); sec.append(line);
            });
            return sec;
        }));
    };
    refreshBtn.onclick = load;
    load();
}
