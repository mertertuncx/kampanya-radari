/**
 * EGM Emakin BPM RPC paylaşılan istemci (fetch-official + fetch-funds kullanır).
 * iframe'in çağırdığı public JSON API; apiKey + processVersionId iframe'de gömülü.
 * Token süresiz görünüyor (tek token tüm çağrılarda çalışır).
 */
export const EGM_RPC = 'https://emakinpublic.egm.org.tr/rpc'
// GİZLİ DEĞİL: EGM'nin kendi kamuya açık iframe'inde gömülü İSTEMCİ anahtarıdır
// (herkese servis edilir); kullanıcıya/hesaba ait bir sır taşımaz.
const EGM_API_KEY = 'b5db1af9-f0c2-426a-86b2-9b78d0d733cd'
const EGM_PROCESS_VERSION = '7936746e-e96d-4ac0-afb5-79c1e18b01d3'
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0 Safari/537.36 KampanyaRadari/0.1'

async function rpc(path, body, headers = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30_000)
  try {
    const res = await fetch(`${EGM_RPC}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': UA, ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

/** apiKey ile bearer token. Yoksa null. */
export async function getEgmToken() {
  const tk = await rpc('/login/getTokenFromApiKey', { apiKey: EGM_API_KEY })
  return tk?.token || null
}

/** Bir raporun verisini getirir ({Columns, XmlData, AltData}). */
export async function getEgmReport(token, id) {
  return rpc(
    '/modules/invoke',
    {
      module: 'EGMFunctions',
      function: 'getReportData',
      arguments: [{ id }],
      callContext: { processVersionId: EGM_PROCESS_VERSION },
    },
    { authorization: `Bearer ${token}`, 'ak-culture': 'tr-TR' },
  )
}
