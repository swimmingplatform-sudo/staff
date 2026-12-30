// تبويب أولياء الأمور: بياناتهم، تغيير الرقم، وكلمة سر جديدة.
window.initGuardians = function () {
    const tab = $('tabGuardians');
    if (!tab || !canPerm('guardian_approve')) return;
    tab.dataset.on = '1';
    tab.classList.remove('hidden');
    tab.onclick = () => showTab('u');
    const orig = window.showTab;
    const paint = on => { tab.className = 'px-5 py-2 rounded-full font-bold transition ' + (on ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'); };
    window.showTab = which => {
        orig(which);
        const on = which === 'u';
        $('guardiansView').classList.toggle('hidden', !on);
        paint(on);
        if (on) loadGuardians();
    };
    paint(false);
};

async function manageGuardian(body) {
    const { data, error } = await db.functions.invoke('manage-guardian', { body });
    if (!error) return data;
    let msg = 'تعذر تنفيذ العملية.';
    try { msg = (await error.context.json()).error || msg; } catch (_) {}
    alert(msg);
    return null;
}

async function loadGuardians() {
    const box = $('guardiansView');
    box.replaceChildren(mk('p', 'text-slate-400', 'جاري التحميل...'));
    const { data, error } = await db.rpc('admin_list_guardian_accounts');
    if (error) { console.error('list guardians error:', error); return box.replaceChildren(mk('p', 'text-red-400', 'تعذر تحميل أولياء الأمور.')); }
    const list = mk('div', '');
    const search = Object.assign(mk('input', 'w-full mb-4 bg-slate-800 border border-slate-700 rounded-xl px-4 py-3'), { placeholder: 'ابحث برقم ولي الأمر أو اسم الطالب...' });
    const btn = (text, onclick) => Object.assign(mk('button', 'px-4 py-2 rounded-xl border border-sky-600 text-sky-300 text-sm hover:bg-sky-900/30', text), { onclick });
    const card = g => {
        const c = mk('div', 'bg-slate-800 border border-slate-700 rounded-2xl p-5 mb-3');
        c.append(Object.assign(mk('p', 'font-bold text-lg', g.phone), { dir: 'ltr' }),
            mk('p', 'text-sm mb-2 ' + (g.account ? 'text-green-400' : 'text-yellow-400'), g.account ? 'مربوط وعنده حساب' : 'مربوط، ولسه ما عملش حساب'));
        g.kids.forEach(k => c.append(mk('p', 'text-sm text-slate-300', `${k.name} • ${k.phone} • عضوية ${k.membership ?? '—'}`)));
        const row = mk('div', 'flex flex-wrap gap-2 mt-3');
        row.append(btn('تغيير الرقم', async () => {
            const v = prompt('رقم ولي الأمر الجديد', g.phone);
            if (v === null) return;
            if (await manageGuardian({ action: 'change_phone', phone: g.phone, newPhone: normPhone(v) })) loadGuardians();
        }));
        if (g.account) row.append(btn('كلمة سر جديدة', async () => {
            if (!confirm(`تعمل كلمة سر جديدة لولي الأمر ${g.phone}؟ القديمة هتتلغي.`)) return;
            const r = await manageGuardian({ action: 'reset', phone: g.phone });
            if (r) showNewPassword('guardian', { name: g.phone, phone: g.phone }, r.password);
        }));
        c.append(row);
        return c;
    };
    const render = () => {
        const q = search.value.trim();
        const found = data.filter(g => !q || g.phone.includes(q) || g.kids.some(k => k.name.includes(q)));
        list.replaceChildren(...(found.length ? found.map(card) : [mk('p', 'text-slate-400', 'مفيش أولياء أمور.')]));
    };
    search.oninput = render;
    box.replaceChildren(search, list);
    render();
}
