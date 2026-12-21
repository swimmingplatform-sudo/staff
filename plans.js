// تبويب الباقات (مؤسس + نائب): إضافة وتعديل وإيقاف/تفعيل. بيتحمّل بعد audit.js.
const PLAN_ERR = {
    bad_name: 'اسم الباقة من 2 إلى 40 حرف.', bad_description: 'الوصف أطول من 120 حرف.',
    bad_price: 'السعر غير صحيح (من 0 إلى 1,000,000).', bad_days: 'المدة بالأيام من 1 إلى 3650.',
    bad_sessions: 'عدد الحصص من 1 إلى 1000.', bad_sort: 'الترتيب من 0 إلى 1000.',
    bad_features: 'المميزات: حتى 8 سطور، وكل سطر حتى 60 حرف.',
    forbidden: 'مش مصرّح لك بالعملية دي.', not_found: 'الباقة غير موجودة.',
};
const planErr = e => {
    const m = String((e && e.message) || '');
    const k = Object.keys(PLAN_ERR).find(x => m.includes(x));
    return k ? PLAN_ERR[k] : 'تعذر تنفيذ العملية.';
};
let planEditId = null;
const pf = {};

window.initPlans = function () {
    if (!['founder', 'deputy'].includes(myRole)) return;
    $('tabPlans').dataset.on = '1';
    $('tabPlans').classList.remove('hidden');
    $('tabPlans').onclick = () => showTab('p');
    buildPlanForm();
};

const numInput = (min, max, step) => Object.assign(mk('input', INPUT), { type: 'number', min, max, step, dir: 'ltr' });

function buildPlanForm() {
    pf.name = Object.assign(mk('input', INPUT), { type: 'text', maxLength: 40 });
    pf.desc = Object.assign(mk('input', INPUT), { type: 'text', maxLength: 120 });
    pf.price = numInput(0, 1000000, '0.01');
    pf.days = numInput(1, 3650, 1);
    pf.sessions = numInput(1, 1000, 1);
    pf.sort = numInput(0, 1000, 1);
    pf.features = Object.assign(mk('textarea', INPUT), { rows: 4, placeholder: 'ميزة في كل سطر (حتى 8 مميزات)' });
    pf.featured = Object.assign(mk('input'), { type: 'checkbox' });
    const feat = mk('label', 'flex items-center gap-2 text-sm mb-3');
    feat.append(pf.featured, mk('span', '', 'باقة مميزة'));
    pf.save = mk('button', 'btn-coral px-6 py-2.5 disabled:opacity-60', 'حفظ الباقة');
    pf.cancel = mk('button', 'hidden px-6 py-2.5 rounded-xl border border-slate-600 hover:bg-slate-700 mr-2', 'إلغاء التعديل');
    pf.out = mk('div', 'mt-3');
    const grid = mk('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4');
    grid.append(field('اسم الباقة', pf.name), field('السعر (ج.م)', pf.price), field('المدة (أيام)', pf.days),
        field('عدد الحصص', pf.sessions), field('الترتيب (الأصغر أولاً)', pf.sort), field('وصف قصير (اختياري)', pf.desc));
    $('plansForm').replaceChildren(grid, field('المميزات (سطر لكل ميزة)', pf.features), feat,
        mk('p', 'text-xs text-slate-500 mb-3', 'التعديل بيأثر على الاشتراكات الجديدة بس. الاشتراكات الحالية بتحتفظ بحصصها وتاريخ نهايتها.'),
        pf.save, pf.cancel, pf.out);
    pf.save.onclick = savePlan;
    pf.cancel.onclick = resetPlanForm;
    resetPlanForm();
}

function resetPlanForm() {
    planEditId = null;
    [pf.name, pf.desc, pf.price, pf.days, pf.sessions, pf.features].forEach(i => { i.value = ''; });
    pf.sort.value = 0;
    pf.featured.checked = false;
    pf.cancel.classList.add('hidden');
    pf.out.replaceChildren();
    $('plansFormTitle').textContent = 'إضافة باقة';
}

function editPlan(p) {
    planEditId = p.id;
    pf.name.value = p.name;
    pf.desc.value = p.description || '';
    pf.price.value = p.price;
    pf.days.value = p.duration_days;
    pf.sessions.value = p.sessions;
    pf.sort.value = p.sort_order;
    pf.features.value = (Array.isArray(p.features) ? p.features : []).join('\n');
    pf.featured.checked = !!p.is_featured;
    pf.cancel.classList.remove('hidden');
    pf.out.replaceChildren();
    $('plansFormTitle').textContent = 'تعديل باقة: ' + p.name;
    $('plansForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function savePlan() {
    pf.out.replaceChildren();
    const features = pf.features.value.split('\n').map(s => s.trim()).filter(Boolean);
    pf.save.disabled = true;
    const v = { id: planEditId, name: pf.name.value, description: pf.desc.value, price: parseFloat(pf.price.value),
                duration_days: parseInt(pf.days.value, 10), sessions: parseInt(pf.sessions.value, 10), features,
                is_featured: pf.featured.checked, sort_order: parseInt(pf.sort.value, 10) };
    const r = await rpcOrRequest('admin_save_type', {
        p_id: v.id, p_name: v.name, p_description: v.description, p_price: v.price, p_duration_days: v.duration_days,
        p_sessions: v.sessions, p_features: v.features, p_is_featured: v.is_featured, p_sort_order: v.sort_order,
    }, 'save_type', v);
    pf.save.disabled = false;
    if (r.error) {
        console.error('save type error:', r.error);
        return pf.out.replaceChildren(mk('p', 'text-sm text-red-400', planErr(r.error)));
    }
    if (r.requested) return pf.out.replaceChildren(mk('p', 'text-sm text-yellow-300', REQ_SENT_MSG));   // محتاج موافقة المؤسس
    resetPlanForm();
    pf.out.replaceChildren(mk('p', 'text-sm text-green-400', 'تم حفظ الباقة.'));
    await load();          // يحدّث قايمة الباقات في نوافذ الطلاب والأكواد
    loadPlans();
}

window.loadPlans = async function () {
    const body = $('planRows');
    const { data, error } = await db.rpc('admin_list_types');
    if (error) {
        console.error('list types error:', error);
        return body.replaceChildren(Object.assign(mk('tr'), { innerHTML: '<td colspan="7" class="p-6 text-center text-red-400">تعذر تحميل الباقات</td>' }));
    }
    const rows = data.map(p => {
        const tr = mk('tr', 'hover:bg-slate-800/60' + (p.is_active ? '' : ' opacity-60'));
        const act = mk('td', 'p-3 text-left whitespace-nowrap');
        const btn = (t, cls, fn) => { const b = mk('button', `px-2 py-1 rounded-lg border text-xs mr-1 ${cls}`, t); b.onclick = fn; return b; };
        act.append(
            btn('تعديل', 'border-sky-600 text-sky-300 hover:bg-sky-900/30', () => editPlan(p)),
            btn(p.is_active ? 'إيقاف' : 'تفعيل', 'border-yellow-600 text-yellow-300 hover:bg-yellow-900/30', async () => {
                const q = p.is_active
                    ? `إيقاف باقة "${p.name}"؟ هتختفي من صفحة الاشتراكات ومن توليد الأكواد. الاشتراكات الحالية مش بتتأثر.`
                    : `تفعيل باقة "${p.name}"؟`;
                if (!confirm(q)) return;
                const { error: e } = await db.rpc('admin_set_type_active', { p_id: p.id, p_active: !p.is_active });
                if (e) { console.error(e); return alert(planErr(e)); }
                await load(); loadPlans();
            }));
        tr.append(mk('td', 'p-3 text-slate-400', String(p.sort_order)),
            mk('td', 'p-3 font-semibold', (p.is_featured ? '⭐ ' : '') + p.name),
            mk('td', 'p-3', Number(p.price).toLocaleString('en-US') + ' ج.م'),
            mk('td', 'p-3', p.duration_days + ' يوم'), mk('td', 'p-3', String(p.sessions)),
            mk('td', 'p-3 font-bold ' + (p.is_active ? 'text-green-400' : 'text-red-400'), p.is_active ? 'نشطة' : 'موقوفة'), act);
        return tr;
    });
    body.replaceChildren(...(rows.length ? rows
        : [Object.assign(mk('tr'), { innerHTML: '<td colspan="7" class="p-6 text-center text-slate-500">لا توجد باقات</td>' })]));
};
