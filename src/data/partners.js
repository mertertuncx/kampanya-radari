/**
 * Kampanyalarda adı geçen DIŞ partner firmalar (banka / platform / vakıf / kulüp
 * / marka) sözlüğü. Sigorta şirketinin KENDİSİ buraya girmez — yalnız kampanyada
 * iş birliği yapılan üçüncü taraf. Bir partner, ancak gerçek bir kampanyanın
 * metninde (name/title/product/reward/action/summary) `match` ile yakalanırsa
 * gösterilir (`partnersOf` taraması) — uydurma yok, her kayıt gerçek bir
 * kampanyaya dayanır. Yeni partner eklemek için bu listeye bir satır eklemen
 * yeterli; kampanya metninde geçmiyorsa UI'da görünmez.
 *
 * `kind` yalnız küçük bir mono etiket (Banka/Marka/…) — dekoratif renk DEĞİL
 * (tasarım sistemi: neon renkler semantiktir, partner türü için kullanılmaz).
 */
export const PARTNERS = [
  // Banka-partner kanalları (scripts/sources.js ile hizalı) — banka adı kampanya
  // metninde geçtiğinde partner olarak listelenir. Kanal provenance'ı ayrıca her
  // kartta `bankChannelOf` çipiyle gösterilir (src/lib/channels.js).
  { slug: 'akbank', name: 'Akbank', kind: 'Banka', match: /akbank/i },
  { slug: 'is-bankasi', name: 'İş Bankası', kind: 'Banka', match: /iş bankası|isbank/i },
  { slug: 'vakifbank', name: 'VakıfBank', kind: 'Banka', match: /vak[ıi]fbank/i },
  { slug: 'teb', name: 'TEB', kind: 'Banka', match: /\bTEB\b/ },
  {
    slug: 'turkiye-finans',
    name: 'Türkiye Finans',
    kind: 'Banka',
    match: /türkiye finans|turkiye finans/i,
  },
  // İzleme kanalı bankaları (şu an kampanyasız; metinde geçerse görünür)
  { slug: 'yapi-kredi', name: 'Yapı Kredi', kind: 'Banka', match: /yapı kredi|yapikredi/i },
  { slug: 'ing', name: 'ING', kind: 'Banka', match: /\bING\b/ },
  { slug: 'kuveyt-turk', name: 'Kuveyt Türk', kind: 'Banka', match: /kuveyt türk|kuveytturk/i },
  { slug: 'fibabanka', name: 'Fibabanka', kind: 'Banka', match: /fibabanka/i },
  { slug: 'halkbank', name: 'Halkbank', kind: 'Banka', match: /halkbank|paraf|dialog/i },
  { slug: 'ziraat', name: 'Ziraat Bankası', kind: 'Banka', match: /ziraat/i },
  {
    slug: 'pegasus',
    name: 'Pegasus BolBol',
    kind: 'Program',
    match: /pegasus|bolbol|bolpuan|bol\s?puan/i,
  },
  { slug: 'galatasaray', name: 'Galatasaray', kind: 'Kulüp', match: /galatasaray/i },
  { slug: 'tev', name: 'Türk Eğitim Vakfı', kind: 'Vakıf', match: /\bTEV\b/ },
  { slug: 'acev', name: 'AÇEV', kind: 'Vakıf', match: /AÇEV/ },
  { slug: 'gap', name: 'GAP', kind: 'Marka', match: /\bGAP\b/ },
  { slug: 'ciceksepeti', name: 'Çiçeksepeti', kind: 'Marka', match: /çiçek\s?sepeti/i },
  { slug: 'dynavit', name: 'Eczacıbaşı Dynavit', kind: 'Marka', match: /dynavit/i },
  { slug: 'bambu-cicek', name: 'Bambu Çiçek', kind: 'Marka', match: /bambu\s?çiçek/i },
  { slug: 'nota-cicek', name: 'Nota Çiçek', kind: 'Marka', match: /nota\s?çiçek/i },
  { slug: 'tahta-app', name: 'Tahta App', kind: 'Marka', match: /tahta\s?app/i },
]
