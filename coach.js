// واجهة المدرب: مجموعاته وتسجيل الحضور (بيخصم حصة تلقائياً، والإلغاء في نفس اليوم بس).
// المدرب بيشوف الشاشة دي بس، من غير أي تبويبات إدارة. بيتحمّل بعد groups.js.
const COACH_ERR = {
    no_active_subscription: 'مفيش اشتراك ساري للطالب ده، أو حصصه خلصت.',
    not_member: 'الطالب مش عضو في المجموعة دي.',
    forbidden: 'مش مصرّح لك بالعملية دي.', not_found: 'العنصر غير موجود.',
    bad_note: 'الملاحظة من 1 إلى 500 حرف.',
    locked_qr: 'الحضور ده اتسجّل بالـ QR ومينفعش يتلغى. كلّم الإدارة لو فيه غلط.',
};
const coachErr = e => {
    const m = String((e && e.message) || '');
    const k = Object.keys(COACH_ERR).find(x => m.includes(x));
    return k ? COACH_ERR[k] : 'تعذر تنفيذ العملية. حاول مرة تانية.';
};
const todayLabel = () => new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });

window.initCoach = function () {
    $('tabBar').classList.add('hidden');
    ['studentsView', 'codesView', 'staffView', 'hiddenView', 'auditView', 'plansView', 'groupsView']
        .forEach(id => { if ($(id)) $(id).classList.add('hidden'); });
    $('coachView').classList.remove('hidden');
    loadCoachGroups();
};

async function loadCoachGroups() {
    const box = $('coachView');
    box.replaceChildren(mk('p', 'text-slate-400', 'جاري التحميل...'));
    const { data, error } = await db.rpc('coach_my_groups');
    if (error) {
        console.error('coach groups error:', error);
        return box.replaceChildren(mk('p', 'text-red-400', 'تعذر تحميل مجموعاتك. حاول مرة تانية.'));
    }
    const dow = new Date().getDay();
    const isToday = g => (g.slots || []).some(s => s.day === dow);
    const sorted = [...data].sort((a, b) => Number(isToday(b)) - Number(isToday(a)));

    const cards = sorted.map(g => {
        const c = mk('button', 'pop w-full text-right bg-slate-800 border border-slate-700 hover:border-sky-500 rounded-2xl p-5 mb-3 transition');
        const top = mk('div', 'flex items-center justify-between gap-2');
        top.append(mk('p', 'text-lg font-black', g.name));
        if (isToday(g)) top.append(mk('span', 'text-xs font-bold bg-sky-500 text-slate-950 rounded-full px-3 py-1', 'النهاردة'));
        c.append(top, mk('p', 'text-sm text-slate-400 mt-1', slotsText(g.slots)),
            mk('p', 'text-sm mt-2', `حضر النهاردة: ${g.present_today} من ${g.members_count}`));
        c.onclick = () => openRoster(g);
        return c;
    });
    box.replaceChildren(mk('h2', 'text-xl font-black mb-1', 'مجموعاتي'), mk('p', 'text-sm text-slate-400 mb-4', todayLabel()),
        ...(cards.length ? cards : [mk('p', 'text-slate-500 p-6 text-center', 'لا توجد مجموعات مسندة لك بعد. تواصل مع الإدارة.')]));
}

async function openRoster(g) {
    const box = $('coachView');
    const back = mk('button', 'text-sky-400 text-sm mb-4 hover:underline', '← مجموعاتي');
    back.onclick = loadCoachGroups;
    const summary = mk('p', 'text-sm text-slate-300 mb-3 font-bold');
    const filter = Object.assign(mk('input', INPUT + ' mb-3'), { type: 'search', placeholder: 'ابحث بالاسم أو رقم العضوية...' });
    const list = mk('div');
    box.replaceChildren(back, mk('h2', 'text-xl font-black', g.name),
        mk('p', 'text-sm text-slate-400 mb-3', `${slotsText(g.slots)} • ${todayLabel()}`), postponeButton(g), summary, filter, list);
    let rows = [];

    const draw = () => {
        const q = asciiDigits(filter.value.trim()).toLowerCase();
        const shown = rows.filter(r => !q || r.name.toLowerCase().includes(q) || String(r.membership_number).includes(q));
        const p = rows.filter(r => r.present_today).length;
        summary.textContent = `حضر ${p} • لم يحضر ${rows.length - p} • من ${rows.length}`;
        list.replaceChildren(...(shown.length ? shown.map(r => rosterRow(r)) : [mk('p', 'text-slate-500 text-center p-6', rows.length ? 'لا توجد نتائج.' : 'لا يوجد طلاب في المجموعة.')]));
    };

    const reload = async () => {
        const { data, error } = await db.rpc('coach_group_roster', { p_group_id: g.id });
        if (error) { console.error('roster error:', error); return list.replaceChildren(mk('p', 'text-red-400', 'تعذر تحميل الطلاب.')); }
        rows = data; draw();
    };

    const rosterRow = r => {
        const noSub = r.remaining === null || r.remaining === undefined;
        const row = mk('div', 'flex items-center justify-between gap-3 bg-slate-800 border border-slate-700 rounded-2xl p-4 mb-2');
        const info = mk('div');
        info.append(mk('p', 'font-bold', (r.account_locked ? '🔒 ' : '') + r.name),
            mk('p', 'text-xs text-slate-400', `#${r.membership_number} • ${r.age} سنة`));
        const left = noSub ? ['مفيش اشتراك ساري', 'text-red-400']
            : [`باقي ${r.remaining} حصة` + (r.remaining <= 2 ? ' (قربت تخلص)' : ''), r.remaining <= 2 ? 'text-yellow-400' : 'text-slate-300'];
        info.append(mk('p', 'text-xs mt-1 font-semibold ' + left[1], left[0]));

        const present = r.present_today;
        const b = mk('button', 'shrink-0 px-4 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50 disabled:cursor-not-allowed ' +
            (present ? 'bg-green-600 hover:bg-green-500 text-white' : 'border border-sky-500 text-sky-300 hover:bg-sky-900/40'),
            present ? (r.by_qr ? 'حضر ✓ (QR)' : 'حضر ✓') : 'تسجيل حضور');
        if (!present && noSub) { b.disabled = true; b.title = 'مفيش اشتراك ساري'; }
        if (present && r.by_qr) { b.disabled = true; b.title = 'اتسجّل بالـ QR ومينفعش يتلغى'; }
        b.onclick = async () => {
            if (present && !confirm(`إلغاء حضور ${r.name}؟ الحصة هترجع له.`)) return;
            b.disabled = true;
            const { error } = await attendanceRpc('mark_attendance', { p_group_id: g.id, p_student_id: r.student_id, p_present: !present });
            if (error) { console.error('mark attendance error:', error); b.disabled = false; if (!error.dayMsg) alert(coachErr(error)); return reload(); }
            await reload();
        };
        const nb = mk('button', 'shrink-0 px-3 py-2.5 rounded-xl border border-slate-600 text-slate-300 text-sm hover:bg-slate-700', 'ملاحظة');
        nb.onclick = () => openCoachNotes(g, r);
        const acts = mk('div', 'flex items-center gap-2'); acts.append(nb, b);
        if (!present) info.append(mk('p', 'text-xs mt-1 text-slate-500', 'لم يحضر النهاردة'));
        row.append(info, acts);
        return row;
    };

    filter.addEventListener('input', draw);
    await reload();
}

// ---------- ملاحظات المدرب على الطالب (المدرب بيشوف ملاحظاته هو بس) ----------
function openCoachNotes(g, r) {
    const { card } = groupModal('ملاحظات: ' + r.name);
    const ta = Object.assign(mk('textarea', INPUT + ' mb-2'), { rows: 3, maxLength: 500, placeholder: 'اكتب ملاحظة (حتى 500 حرف)...' });
    const save = mk('button', 'btn-coral px-5 py-2 disabled:opacity-60', 'حفظ الملاحظة');
    const err = mk('p', 'text-sm text-red-400 mt-2');
    const list = mk('div', 'mt-4');
    card.append(ta, save, err, list);

    const load = async () => {
        const { data, error } = await db.rpc('coach_list_notes', { p_group_id: g.id, p_student_id: r.student_id });
        if (error) { console.error(error); return list.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر تحميل الملاحظات.')); }
        list.replaceChildren(...(data.length ? data.map(n => {
            const row = mk('div', 'bg-slate-900 rounded-xl p-3 mb-2 text-sm');
            row.append(mk('p', 'whitespace-pre-wrap', n.body), mk('p', 'text-xs text-slate-500 mt-1', fmtDT(n.created_at)));
            if (n.mine) {
                const d = mk('button', 'mt-2 px-2 py-1 rounded-lg border border-red-600 text-red-300 text-xs hover:bg-red-900/30', 'حذف');
                d.onclick = async () => {
                    if (!confirm('حذف الملاحظة دي؟')) return;
                    const { error: e } = await db.rpc('coach_delete_note', { p_note_id: n.id });
                    if (e) { console.error(e); return alert(coachErr(e)); }
                    load();
                };
                row.append(d);
            }
            return row;
        }) : [mk('p', 'text-sm text-slate-500', 'لا توجد ملاحظات.')]));
    };

    save.onclick = async () => {
        err.textContent = '';
        if (!ta.value.trim()) return;
        save.disabled = true;
        const { error } = await db.rpc('coach_add_note', { p_group_id: g.id, p_student_id: r.student_id, p_body: ta.value });
        save.disabled = false;
        if (error) { console.error('add note error:', error); err.textContent = coachErr(error); return; }
        ta.value = '';
        load();
    };
    load();
}

// ---------- تأجيل حصة النهارده (step44) ----------
const POSTPONE_ERR = { no_session: 'مفيش حصة لسه ما بدأتش النهارده للمجموعة دي.', bad_time: 'الميعاد الجديد لازم يبقى بعد الأصلي، و"إلى" بعد "من".', forbidden: 'مش مصرّح لك.' };

function postponeButton(g) {
    const btn = mk('button', 'mb-3 px-4 py-2 rounded-xl border border-yellow-600 text-yellow-300 text-sm hover:bg-yellow-900/30', 'تأجيل حصة النهارده');
    btn.onclick = () => {
        const { card, close } = groupModal('تأجيل: ' + g.name);
        const start = Object.assign(mk('input', INPUT + ' mb-3'), { type: 'time', dir: 'ltr' });
        const end = Object.assign(mk('input', INPUT + ' mb-3'), { type: 'time', dir: 'ltr' });
        const reason = Object.assign(mk('input', INPUT + ' mb-3'), { type: 'text', maxLength: 200 });
        const msg = mk('p', 'text-sm mt-2 text-slate-300');
        const send = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'إرسال');
        send.onclick = async () => {
            send.disabled = true;
            const { data, error } = await db.rpc('request_postpone', { p_group: g.id, p_start: start.value, p_end: end.value, p_reason: reason.value });
            if (error) {
                send.disabled = false; console.error(error);
                const k = Object.keys(POSTPONE_ERR).find(x => error.message.includes(x));
                msg.textContent = k ? POSTPONE_ERR[k] : 'تعذر الإرسال.';
                return;
            }
            msg.textContent = data === 'approved' ? 'اتأجلت، والكل هيتبلّغ.' : 'الطلب اتبعت. الميعاد زي ما هو لحد ما يتوافق عليه.';
            setTimeout(close, 2500);
        };
        card.append(field('من', start), field('إلى', end), field('السبب', reason), send, msg);
    };
    return btn;
}

// طلبات التأجيل المعلّقة في تبويب المجموعات (لمن معاه الصلاحية)
const baseLoadGroups = window.loadGroups;
window.loadGroups = async function () {
    await baseLoadGroups();
    // مفتاح الخصم التلقائي للغياب (المؤسس)
    if (myRole === 'founder') {
        const { data: on, error: se } = await db.rpc('admin_absence_switch');
        if (!se) {
            let sw = $('absenceSwitch');
            if (!sw) { sw = Object.assign(mk('button'), { id: 'absenceSwitch' }); $('groupsForm').before(sw); }
            sw.className = 'mb-3 ml-2 px-4 py-2 rounded-xl border text-sm ' + (on ? 'border-green-600 text-green-300' : 'border-slate-600 text-slate-300');
            sw.textContent = on ? 'خصم الغياب التلقائي: شغال (دوس للإيقاف)' : 'خصم الغياب التلقائي: متوقف (دوس للتشغيل)';
            sw.onclick = async () => {
                if (!confirm(on ? 'إيقاف الخصم التلقائي؟' : 'تشغيل الخصم التلقائي؟ الغايب هيتخصم منه حصة.')) return;
                await db.rpc('admin_absence_switch', { p_on: !on });
                window.loadGroups();
            };
        }
    }
    // المؤسس أو صاحب صلاحية تعديل المجموعات يأجّل من هنا
    if (canPerm('groups_edit') && !$('postponePick')) {
        const { data: groups } = await db.rpc('admin_list_groups');
        if (groups && groups.length && !$('postponePick')) {
            const pick = Object.assign(mk('div', 'flex flex-wrap items-center gap-2 mb-3'), { id: 'postponePick' });
            const sel = mk('select', INPUT);
            sel.append(...groups.map(g => Object.assign(mk('option', '', g.name), { value: g.id })));
            const go = mk('button', 'px-4 py-2 rounded-xl border border-yellow-600 text-yellow-300 text-sm', 'تأجيل حصة النهارده');
            go.onclick = () => postponeButton(groups.find(g => g.id === sel.value)).onclick();
            pick.append(sel, go);
            $('groupsForm').before(pick);
        }
    }
    let box = $('postponeBox');
    if (!box) { box = Object.assign(mk('div'), { id: 'postponeBox' }); $('groupsForm').before(box); }
    const { data, error } = await db.rpc('list_postpones');
    if (error || !data.length) return box.replaceChildren();
    box.replaceChildren(...data.map(p => {
        const row = mk('div', 'flex flex-wrap items-center justify-between gap-2 bg-slate-800 border border-yellow-600 rounded-xl p-4 mb-2 text-sm');
        row.append(mk('p', '', `${p.group_name}: من ${p.orig_time} إلى ${p.new_start} - ${p.new_end} • ${p.requester || ''} ${p.reason ? '• ' + p.reason : ''}`));
        const act = ok => async () => {
            const { data: r, error: e } = await db.rpc('decide_postpone', { p_id: p.id, p_ok: ok });
            if (e) { console.error(e); return alert('مش مصرّح لك، أو الطلب من رتبة مساوية أو أعلى.'); }
            if (r === 'expired') alert('الطلب انتهى.');
            window.loadGroups();
        };
        const yes = mk('button', 'px-3 py-1.5 rounded-lg border border-green-600 text-green-300', 'موافق'); yes.onclick = act(true);
        const no = mk('button', 'px-3 py-1.5 rounded-lg border border-red-600 text-red-300', 'رفض'); no.onclick = act(false);
        const btns = mk('div', 'flex gap-2'); btns.append(yes, no); row.append(btns);
        return row;
    }));
};
