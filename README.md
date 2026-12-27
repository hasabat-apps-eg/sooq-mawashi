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
| `firestore.rules` | قواعد الأمان اللي بتتحط في Firestore |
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

## المراجعة والحماية

- الإعلان الجديد بيدخل بحالة **قيد المراجعة** ومش بيظهر في السوق.
- صاحبه بيشوفه في «إعلاناتي» مكتوب عليه قيد المراجعة.
- الإدارة (حساب `adminUid`) بتشوف كل اللي مستني في «إعلاناتي» وتقدر توافق أو ترفض.
- أي زائر عنده زر «بلّغ عن الإعلان»؛ البلاغ بيتحفظ في مجموعة `reports` والقراءة عليها للأدمن بس.
- الحماية الفعلية في `firestore.rules`: القراءة للكل على المنشور بس، الإنشاء لمستخدم مسجّل بحالة pending وباسمه، والتعديل للأدمن بس، والحذف لصاحب الإعلان أو الأدمن. مفيش أي `allow if true` على الكتابة.

## حدود الاستخدام والخصوصية

- الإعلان بيقف لوحده بعد **٣٠ يوم**، وصاحبه يقدر يحذفه في أي وقت من «إعلاناتي».
- رقم الموبايل بيظهر جوه الإعلان عشان المشتري يكلم البائع، ومش بيتباع لأي حد.
- صفحة الرئيسية بتحمّل **١٥ إعلان** في المرة، والباقي بزر «شوف إعلانات أكتر».
- صورتين بالكتير للإعلان، كل واحدة بتتصغّر لحد ٨٠٠ بكسل (~٥٠–٧٠ كيلو) عشان حصة القراءة المجانية متتحرقش.

## وضع العرض التجريبي

الموقع الحقيقي بيفتح فاضي (مفيش إعلانات وهمية). لو عايز تشوف شكل السوق مليان: افتح الرابط بـ `?demo=1` — بتظهر ١٠ إعلانات تجريبية مكتوب عليها «إعلان تجريبي للعرض»، وبتتخزن على الجهاز بس.

## الاستضافة

دلوقتي على GitHub Pages مؤقتًا. GitHub Pages مش مخصص لصفحات إعلانات تجارية، فالخطوة الجاية تنقله على **Firebase Hosting** (ببلاش، وبيتعمل مع نفس مشروع Firebase) أول ما المشروع يتعمل:

```
firebase init hosting     # public = .
firebase deploy --only hosting,firestore:rules
```

## التكلفة

خطة Firebase المجانية (Spark) كفاية لبداية كبيرة: ١ جيجا تخزين، ٥٠ ألف قراءة و٢٠ ألف كتابة في اليوم، ومن غير كارت. الاستضافة على GitHub Pages مجانية.
