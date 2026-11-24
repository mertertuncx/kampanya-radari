/**
 * Kampanyalarda adı geçen DIŞ partner firmalar (banka / platform / vakıf / kulüp
 * / marka) sözlüğü. Sigorta şirketinin KENDİSİ buraya girmez — yalnız kampanyada
 * iş birliği yapılan üçüncü taraf. Bir partner, ancak gerçek bir kampanyanın
 * metninde (name/title/product/reward/action/summary) yakalanırsa gösterilir
 * (`partnersOf` taraması) — uydurma yok, her kayıt gerçek bir kampanyaya dayanır.
 * Yeni partner eklemek için bu listeye bir satır eklemen yeterli; kampanya
 * metninde geçmiyorsa UI'da görünmez.
 *
 * Eşleme iki türlüdür:
 * - `match`: KATLANMIŞ metne uygulanır (`foldForSearch`: Türkçe küçük harf +
 *   aksan/ı katlaması). Desen de katlanmış yazılır ("is bankasi", "cicek").
 *   JS'in `/i` bayrağı 'İ'yi 'i'ye katlamadığından "İş Bankası", "YAPI KREDİ",
 *   "ÇİÇEKSEPETİ" eskiden kaçıyordu.
 * - `acronym`: HAM metne, büyük/küçük harf duyarlı uygulanır — kısa kısaltmalar
 *   (TEB, ING, GAP, TEV) küçük harfle sıradan sözcüklerle çakışmasın.
 *
 * `kind` yalnız küçük bir mono etiket (Banka/Marka/…) — dekoratif renk DEĞİL
 * (tasarım sistemi: neon renkler semantiktir, partner türü için kullanılmaz).
 */
export const PARTNERS = [
  // Banka-partner kanalları (scripts/sources.js ile hizalı) — banka adı kampanya
  // metninde geçtiğinde partner olarak listelenir. Kanal provenance'ı ayrıca her
  // kartta `bankChannelOf` çipiyle gösterilir (src/lib/channels.js).
  { slug: 'akbank', name: 'Akbank', kind: 'Banka', match: /akbank/ },
  { slug: 'is-bankasi', name: 'İş Bankası', kind: 'Banka', match: /\bis ?bankasi|isbank/ },
  { slug: 'vakifbank', name: 'VakıfBank', kind: 'Banka', match: /vakifbank/ },
  { slug: 'teb', name: 'TEB', kind: 'Banka', acronym: /\bTEB\b/ },
  // Banka adı ≠ "Türkiye finans sektörü/piyasaları": ad sözcük sonunda bitmeli
  // ("finansal"/"finansman" değil) ve ardından genel bir finans terimi gelmemeli.
  {
    slug: 'turkiye-finans',
    name: 'Türkiye Finans',
    kind: 'Banka',
    match: /turkiye ?finans(?![a-z])(?! (?:sektor|piyasa|sistem|dunya|alan|kurum))/,
  },
  // İzleme kanalı bankaları (şu an kampanyasız; metinde geçerse görünür)
  { slug: 'yapi-kredi', name: 'Yapı Kredi', kind: 'Banka', match: /yapi ?kredi/ },
  { slug: 'ing', name: 'ING', kind: 'Banka', acronym: /\bING\b/ },
  { slug: 'kuveyt-turk', name: 'Kuveyt Türk', kind: 'Banka', match: /kuveyt ?turk/ },
  { slug: 'fibabanka', name: 'Fibabanka', kind: 'Banka', match: /fibabanka/ },
  // "dialog" tek başına sıradan bir sözcük (ör. "müşteri diyaloğu" kampanyası) —
  // yalnız banka adı ya da Paraf kart markası Halkbank'ı işaret eder.
  { slug: 'halkbank', name: 'Halkbank', kind: 'Banka', match: /halkbank|\bparaf/ },
  { slug: 'ziraat', name: 'Ziraat Bankası', kind: 'Banka', match: /ziraat/ },
  {
    slug: 'pegasus',
    name: 'Pegasus BolBol',
    kind: 'Program',
    // Yalnız marka biçimi: "BolPuan" tek sözcük. "bol puan kazanın" sıradan bir
    // pazarlama ifadesidir — Pegasus iş birliği sayılmaz.
    match: /pegasus|bolbol|bolpuan/,
  },
  { slug: 'galatasaray', name: 'Galatasaray', kind: 'Kulüp', match: /galatasaray/ },
  { slug: 'tev', name: 'Türk Eğitim Vakfı', kind: 'Vakıf', acronym: /\bTEV\b/ },
  { slug: 'acev', name: 'AÇEV', kind: 'Vakıf', match: /\bacev\b/ },
  // GAP markası ≠ "GAP bölgesi / GAP illeri" (Güneydoğu Anadolu Projesi).
  {
    slug: 'gap',
    name: 'GAP',
    kind: 'Marka',
    acronym:
      /\bGAP\b(?!\s+(?:[Bb]ölge|BÖLGE|[İi]ller|İLLER|[İi]dare|İDARE|[Ee]ylem|EYLEM|[Kk]alkınma|KALKINMA))/,
  },
  { slug: 'ciceksepeti', name: 'Çiçeksepeti', kind: 'Marka', match: /cicek ?sepeti/ },
  { slug: 'dynavit', name: 'Eczacıbaşı Dynavit', kind: 'Marka', match: /dynavit/ },
  { slug: 'bambu-cicek', name: 'Bambu Çiçek', kind: 'Marka', match: /bambu ?cicek/ },
  { slug: 'nota-cicek', name: 'Nota Çiçek', kind: 'Marka', match: /nota ?cicek/ },
  { slug: 'tahta-app', name: 'Tahta App', kind: 'Marka', match: /tahta ?app/ },
]
