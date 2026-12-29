/* إعدادات سوق المواشي — الملف الوحيد اللي بيتعدل لما نشغّله على قاعدة بيانات مشتركة.
   الإعلانات بتتحفظ في Supabase (schema: sooq)، والصور في bucket اسمه listing-photos.
   المفتاح اللي تحت هو المفتاح العام (publishable) — آمن إنه يبان في الصفحة،
   والحماية الحقيقية في سياسات RLS جوه قاعدة البيانات. */
window.SOOQ_CONFIG = {
  supabaseUrl: 'https://qdckpxjpfcfmneafyads.supabase.co',
  supabaseKey: 'sb_publishable_oy-y3u_dxKHb31uoiaescg_PHZuG6rQ',
  version: '3.0'
};
