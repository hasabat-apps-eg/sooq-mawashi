# سوق المواشي

تطبيق ويب لبيع وشراء المواشي في مصر: إعلان بصور الحيوان ونوعه وسعره ومنطقته، والمشتري يكلم البائع على طول.

الموقع: https://hasabat-apps-eg.github.io/sooq-mawashi/

## الملفات

| الملف | وظيفته |
|---|---|
| `index.html` | الصفحة |
| `styles.css` | التصميم |
| `app.js` | التطبيق كله: السوق، الإعلان، النشر، المراجعة |
| `config.js` | **الملف الوحيد اللي بيتعدل** عند التشغيل على قاعدة بيانات مشتركة |
| `*.jpg` | صور إعلانات الأمثلة |

## وضعين

- **بدون إعدادات** (زي دلوقتي): الإعلانات بتتحفظ على جهاز اللي بيفتح الصفحة. مناسب للتجربة بس، وكل جهاز بيشوف إعلاناته لوحده.
- **بإعدادات Firebase**: الإعلانات في قاعدة بيانات مشتركة، وكل الناس بتشوف نفس السوق. الصور بتتحفظ مضغوطة جوه الإعلان نفسه (مفيش تخزين ملفات مدفوع).

## تشغيل قاعدة البيانات المشتركة

1. افتح <https://console.firebase.google.com> وسجّل دخول بحساب جوجل.
2. **Create a project** → اسم المشروع `sooq-mawashi` → كمّل (مش محتاج Analytics).
3. **Build → Firestore Database → Create database** → اختار **Production mode** → المكان الأقرب (مثلاً `eur3`) → Enable.
4. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable → Save.**
5. **⚙️ Project settings → Your apps → أيقونة الويب `</>`** → اسم التطبيق `sooq` → Register → انسخ كود `firebaseConfig` وابعته.
6. الصق الكود في `config.js`:

```js
window.SOOQ_CONFIG = {
  firebase: {
    apiKey: "…",
    authDomain: "…",
    projectId: "…",
    storageBucket: "…",
    messagingSenderId: "…",
    appId: "…"
  },
  adminUid: "…"
};
```

7. في **Firestore → Rules** الصق القواعد دي (بدّل `ADMIN_UID` بمعرّف حسابك، اللي بيظهر في التطبيق على `?admin=1`):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /ads/{adId} {
      allow read: if resource.data.status == 'approved'
                  || resource.data.ownerUid == request.auth.uid
                  || request.auth.uid == 'ADMIN_UID';
      allow create: if request.auth != null
                    && request.resource.data.ownerUid == request.auth.uid
                    && request.resource.data.status == 'pending';
      allow update: if request.auth.uid == 'ADMIN_UID'
                    || (request.auth.uid == resource.data.ownerUid
                        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['reports']));
      allow delete: if request.auth.uid == 'ADMIN_UID'
                    || request.auth.uid == resource.data.ownerUid;
    }
  }
}
```

القواعد دي هي اللي بتمنع النصب: أي حد يقدر ينشر إعلان بحالة `pending` بس، ومحدش غيرك يقدر يوافق أو يثبت أو يحذف إعلان حد تاني.

## المراجعة

- الإعلان الجديد بيدخل بحالة **قيد المراجعة** ومش بيظهر في السوق.
- صاحبه بيشوفه في «إعلاناتي» مكتوب عليه قيد المراجعة.
- الإدارة (حساب `adminUid`) بتشوف كل اللي مستني في «إعلاناتي» وتقدر توافق أو ترفض.
- أي زائر عنده زر «بلّغ عن الإعلان»، والبلاغ بيزوّد عدّاد `reports` على الإعلان.

## التكلفة

خطة Firebase المجانية (Spark) كفاية لبداية كبيرة: ١ جيجا تخزين، ٥٠ ألف قراءة و٢٠ ألف كتابة في اليوم، ومن غير كارت. الاستضافة على GitHub Pages مجانية.
