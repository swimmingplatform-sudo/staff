// طلبات الموافقة: أفعال حساسة بيطلبها النائب / المشرف العام وبتستنى موافقة المؤسس (step24.sql).
// المؤسس بينفّذ مباشرة زي الأول. بيتحمّل بعد coach.js، وباقي الملفات بتنادي rpcOrRequest وقت الضغط على الزر بس.
const REQ_STATUS = {
    pending: ['معلّق', 'text-yellow-400'], approved: ['اتوافق عليه ونُفّذ', 'text-green-400'],
    rejected: ['مرفوض', 'text-red-400'], cancelled: ['ملغي', 'text-slate-400'], failed: ['اتوافق عليه لكن فشل التنفيذ', 'text-red-400'],
};
const REQ_ERR = {
    too_many_requests: 'عندك 20 طلب معلّق. استنى لحد ما المؤسس يقرر فيهم.', use_direct: 'المؤسس بينفّذ مباشرة من غير طلب.',
    forbidden: 'مش مصرّح لك بالعملية دي.', not_found: 'العنصر غير موجود.', already_decided: 'الطلب ده اتقرر فيه قبل كده.',
    bad_request: 'الطلب غير صالح (ممكن مفيش تغيير يستاهل موافقة).',
};
const REQ_SENT_MSG = 'العملية دي محتاجة موافقة المؤسس. اتبعتله طلب، وهتلاقي حالته في تبويب "الطلبات".';
const reqErr = e => { const m = String((e && e.message) || ''); const k = Object.keys(REQ_ERR).find(x => m.includes(x)); return k ? REQ_ERR[k] : 'تعذر تنفيذ العملية.'; };

// بيحاول ينفّذ مباشرة. لو السيرفر قال needs_approval (مش مؤسس) بيبعت طلب موافقة بدل كده.
// بيرجّع { data } لو اتنفّذ، أو { requested: true } لو اتبعت طلب، أو { error }.
async function rpcOrRequest(fn, params, kind, payload) {
    const { data, error } = await db.rpc(fn, params);
    if (!error) return { data };
    if (!String(error.message || '').includes('needs_approval')) return { error };
    const { error: e2 } = await db.rpc('request_action', { p_kind: kind, p_payload: payload });
    if (e2) { console.error('request_action error:', e2); return { error: e2 }; }
    refreshRequestsCount();
    return { requested: true };
}

let requestsTab = null, requestsTimer = null;
async function refreshRequestsCount() {
    if (!requestsTab) return;
    const { data, error } = await db.rpc('my_pending_count');
    if (error) return;
    requestsTab.textContent = 'الطلبات' + (data > 0 ? ` (${data})` : '');
}

window.initRequests = function () {
    requestsTab = $('tabRequests');
    if (!requestsTab || !$('requestsView')) return;
    requestsTab.dataset.on = '1';
    requestsTab.classList.remove('hidden');
    requestsTab.onclick = () => showTab('r');
    const orig = window.showTab;                       // نلفّ الدالة الأصلية بدل ما نعدّل codes.js
    const paint = on => { requestsTab.className = 'px-5 py-2 rounded-full font-bold transition ' + (on ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'); };
    window.showTab = which => {
        orig(which);
        const on = which === 'r';
        $('requestsView').classList.toggle('hidden', !on);
        paint(on);
        if (on) loadRequests();
    };
    paint(false);
    refreshRequestsCount();
    if (!requestsTimer) requestsTimer = setInterval(() => { if (!document.hidden) refreshRequestsCount(); }, 60000);
};

async function loadRequests() {
    const box = $('requestsView');
    if (!box.childElementCount) box.replaceChildren(mk('p', 'text-slate-400', 'جاري التحميل...'));
    const { data, error } = await db.rpc('admin_list_requests', { p_limit: 100 });
    if (error) { console.error('list requests error:', error); return box.replaceChildren(mk('p', 'text-red-400', 'تعذر تحميل الطلبات.')); }
    const founder = myRole === 'founder';
    const pending = data.filter(r => r.status === 'pending'), done = data.filter(r => r.status !== 'pending');
    const after = async () => { await loadRequests(); refreshRequestsCount(); };

    const card = r => {
        const c = mk('div', 'bg-slate-800 border border-slate-700 rounded-2xl p-5 mb-3');
        c.append(mk('p', 'font-bold mb-1', r.summary),
            mk('p', 'text-xs text-slate-400', `${r.requester_name || 'غير معروف'} (${ROLE_AR[r.requester_role] || ''}) • ${fmtDT(r.requested_at)}`));
        if (r.status === 'pending') {
            const row = mk('div', 'flex flex-wrap gap-2 mt-3');
            if (founder) {
                const ok = mk('button', 'btn-coral px-5 py-2 disabled:opacity-60', 'موافقة وتنفيذ');
                const no = mk('button', 'px-4 py-2 rounded-xl border border-red-600 text-red-300 text-sm hover:bg-red-900/30 disabled:opacity-60', 'رفض');
                ok.onclick = async () => {
                    if (!confirm(`الموافقة هتنفّذ العملية فوراً:\n${r.summary}\nمتأكد؟`)) return;
                    ok.disabled = no.disabled = true;
                    const { data: res, error: e } = await db.rpc('founder_decide_request', { p_id: r.id, p_approve: true, p_note: null });
                    if (e) { console.error(e); alert(reqErr(e)); }
                    else if (res === 'failed') alert('الطلب اتوافق عليه لكن التنفيذ فشل (ممكن البيانات اتغيّرت). شوف السبب في سجل الطلبات.');
                    else if (res === 'expired') alert('الطلب قديم (أكتر من 7 أيام) أو صاحبه اتوقف، فاتلغى من غير تنفيذ.');
                    else if (typeof load === 'function') { await load(); if (window.loadPlans) loadPlans(); }
                    after();
                };
                no.onclick = async () => {
                    const note = prompt('سبب الرفض (اختياري):');
                    if (note === null) return;
                    ok.disabled = no.disabled = true;
                    const { error: e } = await db.rpc('founder_decide_request', { p_id: r.id, p_approve: false, p_note: note });
                    if (e) { console.error(e); alert(reqErr(e)); }
                    after();
                };
                row.append(ok, no);
            } else {
                const cn = mk('button', 'px-4 py-2 rounded-xl border border-slate-600 text-sm hover:bg-slate-700', 'إلغاء الطلب');
                cn.onclick = async () => {
                    if (!confirm('إلغاء الطلب ده؟')) return;
                    const { error: e } = await db.rpc('cancel_request', { p_id: r.id });
                    if (e) { console.error(e); alert(reqErr(e)); }
                    after();
                };
                row.append(cn);
            }
            c.append(row);
        } else {
            const st = REQ_STATUS[r.status] || [r.status, 'text-slate-400'];
            c.append(mk('p', 'text-sm font-bold mt-2 ' + st[1], st[0]));
            const who = r.decided_by_name ? `${r.decided_by_name} • ${r.decided_at ? fmtDT(r.decided_at) : ''}` : (r.decided_at ? fmtDT(r.decided_at) : '');
            if (who) c.append(mk('p', 'text-xs text-slate-400', who));
            if (r.decision_note) c.append(mk('p', 'text-xs text-slate-300 mt-1', 'السبب: ' + r.decision_note));
            if (r.status === 'failed' && r.error) c.append(mk('p', 'text-xs text-red-400 mt-1', 'سبب الفشل: ' + r.error));
        }
        return c;
    };

    box.replaceChildren(
        mk('p', 'text-sm text-slate-400 mb-4', founder
            ? 'عمليات حساسة طلبها النائب أو المشرف العام. الموافقة بتنفّذها فوراً باسمك، وكل قرار بيتسجّل في السجل. الطلب بيبطل بعد 7 أيام.'
            : 'العمليات الحساسة (مسح السجل، اشتراك مباشر، سعر أو مدة باقة، إيقاف موظف) بتستنى موافقة المؤسس. هنا طلباتك وحالتها.'),
        mk('h2', 'text-xl font-black mb-3', founder ? `بانتظار قرارك (${pending.length})` : `طلباتي المعلّقة (${pending.length})`),
        ...(pending.length ? pending.map(card) : [mk('p', 'text-slate-500 p-4 text-center', 'مفيش طلبات معلّقة.')]),
        mk('h2', 'text-xl font-black mt-8 mb-3', 'السجل'),
        ...(done.length ? done.map(card) : [mk('p', 'text-slate-500 p-4 text-center', 'لا يوجد.')]));
}
window.loadRequests = loadRequests;
