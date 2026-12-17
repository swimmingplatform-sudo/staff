// بيشيل سكربت Tailwind CDN من كل صفحات HTML في المجلد ويحط ملف tailwind.css مكانه.
// تشغيل (من داخل مجلد الموقع):   node swap-cdn.js
// قبل أي تعديل: بيحفظ نسخة من كل صفحة في مجلد _backup_before_tailwind، وبيوقف لو لقى حاجة مش آمنة.
const fs = require('fs'), path = require('path');

const dir = process.cwd();
const ls = fs.readdirSync(dir);
const htmls = ls.filter(f => f.endsWith('.html'));
const jss = ls.filter(f => f.endsWith('.js') && !['swap-cdn.js', 'tailwind.config.js'].includes(f));
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');

// 1) فحص أمان: أي كود بيستخدم كائن tailwind العام (إعدادات مخصصة) هيتكسر بعد شيل الـ CDN
const risky = [...htmls, ...jss].filter(f => /\btailwind\s*\.\s*config\b|\btailwind\s*=/.test(read(f)));
if (risky.length) {
    console.error('وقفت بدون أي تعديل: لقيت إعدادات Tailwind مخصصة في الملفات دي:\n  ' + risky.join('\n  ') +
        '\nابعتهم لـ Claude عشان تتنقل لملف tailwind.config.js الأول.');
    process.exit(1);
}

// 2) نسخة احتياطية
const bak = path.join(dir, '_backup_before_tailwind');
fs.mkdirSync(bak, { recursive: true });

const CDN = /[ \t]*<script[^>]*src=["']https:\/\/cdn\.tailwindcss\.com[^"']*["'][^>]*>\s*<\/script>[ \t]*\r?\n?/i;
const SITE_CSS = /<link[^>]*href=["']site\.css["'][^>]*>/i;
const LINK = '<link rel="stylesheet" href="tailwind.css">';

let changed = 0;
for (const f of htmls) {
    const src = read(f);
    if (!CDN.test(src)) { console.log('تخطّيت (مفيش CDN): ' + f); continue; }
    fs.copyFileSync(path.join(dir, f), path.join(bak, f));
    let out = src.replace(CDN, '');
    // الـ CDN كان بيحقن أنماطه في آخر الـ head (بعد site.css)، فنحط الملف بعد site.css عشان الترتيب يفضل زي ما هو
    if (SITE_CSS.test(out)) out = out.replace(SITE_CSS, m => m + '\n    ' + LINK);
    else out = src.replace(CDN, '    ' + LINK + '\n');
    fs.writeFileSync(path.join(dir, f), out);
    console.log('اتعدّلت: ' + f);
    changed++;
}

// 3) تنبيه: لو في كلاسات dark: بدون إعداد، الـ CDN كان شغّال على الوضع الافتراضي (حسب إعداد نظام الجهاز)
const darkUse = [...htmls, ...jss].filter(f => /\bdark:/.test(read(f)));
if (darkUse.length) console.log('\nملحوظة: لقيت كلاسات dark: في ' + darkUse.join(', ') + ' (البناء بيطابق سلوك الـ CDN الافتراضي، فمفيش تغيير).');
console.log(`\nخلصت: ${changed} صفحة. شغّل بعدها:  npm run build`);
