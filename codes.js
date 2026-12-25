// تبويب الأكواد + أدوات مشتركة مع نافذة الطالب. بيتحمّل بعد admin.js.
const ROLE_AR = { founder: 'مؤسس', deputy: 'نائب', general_supervisor: 'مشرف عام', coach: 'مدرب', receptionist: 'استقبال' };
const INPUT = 'w-full bg-slate-900 border border-slate-600 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-sky-500';
const fmtDT = d => new Date(d).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'medium', hour12: false });
const durationField = () => {
    const n = Object.assign(mk('input', INPUT), { type: 'number', value: 30, min: 1 });
    const u = mk('select', INPUT);
    [['يوم', 1440], ['ساعة', 60], ['دقيقة', 1]].forEach(([t, m]) => u.append(Object.assign(mk('option', '', t), { value: m })));
    const row = mk('div', 'grid grid-cols-2 gap-2'); row.append(n, u);
    const preview = mk('p', 'text-xs text-slate-400 mt-1');
    const node = mk('div'); node.append(row, preview);
    const minutes = () => Math.max(1, Math.min(525600, Math.round((parseFloat(n.value) || 0) * Number(u.value))));
    const upd = () => { preview.textContent = 'لو ولّدته دلوقتي ينتهي: ' + fmtDT(Date.now() + minutes() * 60000); };
    n.oninput = u.onchange = upd; upd();
    return { node, minutes };
};
setInterval(() => document.querySelectorAll('[data-exp]').forEach(el => {
    const s = Math.floor((new Date(el.dataset.exp) - Date.now()) / 1000);
    if (s <= 0) { el.textContent = 'انتهى'; el.className = 'text-yellow-400 font-bold'; return; }
    const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    el.textContent = 'باقي ' + (d ? d + ' يوم ' : '') + (d || h ? h + ' ساعة ' : '') + m + ' دقيقة ' + (s % 60) + ' ثانية';
}), 1000);
const field = (label, el) => { const w = mk('label', 'block mb-3'); w.append(mk('span', 'block text-sm text-slate-300 mb-1', label), el); return w; };
const typeSelect = () => {
    const sel = mk('select', INPUT + ' mb-2');
    types.forEach(t => sel.append(Object.assign(mk('option', '', `${t.name} — ${Number(t.price).toLocaleString('en-US')} ج.م`), { value: t.id })));
    return sel;
};

window.initCodes = function () {
    $('tabStudents').onclick = () => showTab('s');
    $('tabCodes').onclick = () => showTab('c');
    window.showTab = which => {
        [['s', 'tabStudents', 'studentsView'], ['c', 'tabCodes', 'codesView'], ['t', 'tabStaff', 'staffView'], ['h', 'tabHidden', 'hiddenView'], ['a', 'tabAudit', 'auditView'], ['p', 'tabPlans', 'plansView'], ['g', 'tabGroups', 'groupsView'], ['q', 'tabScan', 'scanView'], ['m', 'tabScanners', 'scannersView']].forEach(([k, bt, vw]) => {
            if (!$(bt) || !$(vw)) return;
            $(vw).classList.toggle('hidden', which !== k);
            $(bt).className = 'px-5 py-2 rounded-full font-bold transition ' + (which === k ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800') + ($(bt).dataset.gated && !$(bt).dataset.on ? ' hidden' : '');
        });
        if (which !== 'q' && window.stopScan) stopScan();
        if (which === 'q' && window.startScan) startScan();
        if (which !== 'c' && window.clearCodesOut) clearCodesOut();
        if (which === 'c') loadCodes();
        if (which === 't' && window.loadStaff) loadStaff();
        if (which === 'h' && window.loadHidden) loadHidden();
        if (which === 'm' && window.loadScanners) loadScanners();
        if (which === 'a' && window.loadAudit) loadAudit();
        if (which === 'p' && window.loadPlans) loadPlans();
        if (which === 'g' && window.loadGroups) loadGroups();
    };

    // ---- نموذج توليد أكواد ----
    const sel = typeSelect();
    const dur = durationField();
    const count = Object.assign(mk('input', INPUT), { type: 'number', value: 1, min: 1, max: 100 });
    const note = Object.assign(mk('input', INPUT), { type: 'text', maxLength: 60, placeholder: 'مثال: دفعة يناير / اسم الشخص' });
    const go = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'توليد الأكواد');
    const out = mk('div', 'mt-4');
    const grid = mk('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4');
    grid.append(field('الباقة', sel), field('صلاحية الكود', dur.node), field('عدد الأكواد (1 إلى 100)', count), field('ملاحظة (اختياري)', note));
    $('codesForm').replaceChildren(grid, mk('p', 'text-xs text-slate-500 mb-3', 'الأكواد دي مش مربوطة بطالب معيّن. لكود لطالب بعينه افتحه من تبويب الطلاب.'), go, out);

    go.onclick = async () => {
        go.disabled = true;
        const { data, error } = await db.rpc('admin_generate_codes', { p_type_id: sel.value, p_membership: null,
            p_minutes: dur.minutes(), p_count: parseInt(count.value, 10) || 1, p_note: note.value });
        go.disabled = false;
        if (error) { console.error(error); return out.replaceChildren(mk('p', 'text-sm text-red-400', 'تعذر التوليد (راجع الأرقام أو الصلاحية).')); }
        const box = mk('div', 'pop bg-slate-900 border border-green-700 rounded-xl p-4');
        const pre = Object.assign(mk('pre', 'text-lg font-bold tracking-widest text-sky-300 whitespace-pre-wrap', data.join('\n')), { dir: 'ltr' });
        const copy = mk('button', 'mt-3 px-4 py-2 rounded-lg border border-slate-600 text-sm hover:bg-slate-700', 'نسخ الكل');
        copy.onclick = () => navigator.clipboard.writeText(data.join('\n')).then(() => { copy.textContent = 'تم النسخ'; });
        const clr = mk('button', 'mt-3 mr-2 px-4 py-2 rounded-lg border border-red-600 text-red-300 text-sm hover:bg-red-900/30', 'مسح');
        clr.onclick = () => out.replaceChildren();
        window.clearCodesOut = () => out.replaceChildren();
        box.append(mk('p', 'text-xs text-slate-400 mb-2', 'الأكواد دي بتظهر مرة واحدة بس. انسخها دلوقتي.'), pre, copy, clr);
        out.replaceChildren(box);
        loadCodes();
    };
};

async function loadCodes() {
    const { data, error } = await db.rpc('admin_list_codes');
    const body = $('codeRows');
    if (error) { console.error(error); return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="6" class="p-6 text-center text-red-400">تعذر تحميل الأكواد</td>' })); }
    const fmtD = d => d ? new Date(d).toLocaleDateString('en-GB') : '-';
    const rows = data.map(c => {
        const expired = !c.used_at && new Date(c.expires_at) < new Date();
        let st, cls;
        if (c.revoked) [st, cls] = ['ملغي', 'text-red-400'];
        else if (c.used_at) [st, cls] = [`مستخدم بواسطة ${c.used_by_name}` + ({ suspended: ' (موقوف)', cancelled: ' (ملغي)' }[c.sub_status] || ''), 'text-green-400'];
        else if (expired) [st, cls] = ['منتهي', 'text-yellow-400'];
        else [st, cls] = ['متاح', 'text-sky-300'];
        const tcell = mk('td', 'p-3 text-slate-400 text-xs');
        tcell.append(mk('p', '', 'أُنشئ: ' + fmtDT(c.created_at)), mk('p', '', 'ينتهي: ' + fmtDT(c.expires_at)));
        if (!c.used_at && !c.revoked && !expired) { const cd = mk('p', 'text-sky-300 font-bold'); cd.dataset.exp = c.expires_at; tcell.append(cd); }
        const tr = mk('tr', 'hover:bg-slate-800/60');
        const act = mk('td', 'p-3 text-left whitespace-nowrap');
        if (canPerm('codes_manage')) {
            const mkBtn = (t, fn, c2) => { const b = mk('button', `px-2 py-1 rounded-lg border text-xs mr-1 ${c2}`, t); b.onclick = fn; return b; };
            const run = (rpc, msg) => async () => {
                if (!confirm(msg)) return;
                const { error: e } = await db.rpc(rpc, { p_id: c.id });
                if (e) { console.error(e); return alert('تعذر التنفيذ (صلاحية؟).'); }
                loadCodes(); load();
            };
            if (!c.revoked && !expired) act.append(mkBtn(c.used_at ? 'إلغاء الاشتراك' : 'إلغاء', run('admin_revoke_code', c.used_at ? 'هيتلغي اشتراك الطالب اللي استخدم الكود. متأكد؟' : 'إلغاء الكود؟ مش هيتقبل بعد كده.'), 'border-yellow-600 text-yellow-300 hover:bg-yellow-900/30'));
            act.append(mkBtn('حذف', run('admin_delete_code', c.used_at ? 'هيتحذف الكود واشتراك الطالب، وهيظهر له "تم حذف اشتراكك". متأكد؟' : 'حذف الكود نهائياً؟'), 'border-red-600 text-red-300 hover:bg-red-900/30'));
        }
        tr.append(Object.assign(mk('td', 'p-3 font-mono text-slate-300', '••••' + (c.hint || '')), { dir: 'ltr' }), mk('td', 'p-3', c.note || '-'),
            mk('td', 'p-3', c.type_name + (c.student_name ? ` • لـ ${c.student_name}` : '')), mk('td', 'p-3 font-bold ' + cls, st),
            tcell, act);
        return tr;
    });
    body.replaceChildren(...(rows.length ? rows : [Object.assign(mk('tr'), { innerHTML: '<td colspan="6" class="p-6 text-center text-slate-500">لا توجد أكواد</td>' })]));
}
