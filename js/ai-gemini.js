// Gemini (Google) bağlantısı. Anahtar yalnız bu telefonda (IndexedDB meta) saklanır ve doğrudan
// Google'a gönderilir; araya başka sunucu girmez. Kullanıcı açıkça onay vermeden çağrı yapılmaz.
// Çıktılar ai-assist.js içinde doğrulanır; burada kayıt yazılmaz.
import { parseAiJson, receiptPrompt, validateReceipt } from "./ai-assist.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export async function geminiSettings(db) {
  const [key, model, consent, lim] = await Promise.all([
    db.metaGet("gemini_key"),
    db.metaGet("gemini_model"),
    db.metaGet("gemini_consent"),
    db.metaGet("gemini_daily_limit"),
  ]);
  const limit = lim == null ? DEFAULT_DAILY_LIMIT : Number(lim);
  return { key: key || "", model: model || "", consent: !!consent, limit, ready: !!(key && model && consent && limit > 0) };
}

// Her HTTP isteği sayılır (başarısız, tekrar, model listesi, araçlı soruların ara adımları dahil) — Google'ın ücretsiz
// günlük sınırı da istek başına sayar. Gün: telefonun yerel tarihi.
export function usageAdd(u, today, model, ok) {
  const day = u && u.date === today ? { counts: {}, failed: 0, ...u, counts: { ...(u.counts || {}) } } : { date: today, counts: {}, failed: 0 };
  day.counts[model] = (day.counts[model] || 0) + 1;
  if (!ok) day.failed = (day.failed || 0) + 1;
  return day;
}
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// ---- Yerel günlük istek sınırı (sert) ----
// Her Gemini HTTP isteğinden ÖNCE bütçeden bir istek ayrılır (model listesi, çalışan model araması, yeniden deneme,
// araçlı soruların her turu dahil). Sınır doluysa, izin kaldırıldıysa ya da sayaç yazılamazsa istek GÖNDERİLMEZ.
// İki sekme aynı bütçeyi tek transaction'la paylaşır. Bu, Google'ın ücretlendirmesine karşı bir garanti DEĞİLDİR:
// yalnız bu telefondan çıkan istekleri sınırlar (anahtar başka yerde de kullanılıyorsa onları görmez).
export const DEFAULT_DAILY_LIMIT = 300;
export function usageTotal(u, today) { return u && u.date === today ? Object.values(u.counts || {}).reduce((n, x) => n + x, 0) : 0; }
export function reserveDecision(vals, today, model) {
  if (!vals.gemini_consent) throw Object.assign(new Error("Gemini izni kapalı (Ayarlar → Yapay Zeka). İstek gönderilmedi."), { code: "NO_CONSENT" });
  const lim = vals.gemini_daily_limit == null ? DEFAULT_DAILY_LIMIT : Number(vals.gemini_daily_limit);
  const used = usageTotal(vals.gemini_usage, today);
  if (!(lim > 0) || used >= lim)
    throw Object.assign(new Error(`Bu telefonun günlük Gemini sınırı doldu (${used} / ${lim}). İstek gönderilmedi; yerel kayıtlar çalışmaya devam eder. Sınır Ayarlar → Yapay Zeka'dan değiştirilebilir.`), { code: "LOCAL_LIMIT" });
  return { set: { gemini_usage: usageAdd(vals.gemini_usage, today, model, true) }, result: used + 1 };
}
const modelOf = (url) => decodeURIComponent((String(url).match(/\/models\/([^:?/]+):/) || [])[1] || "model listesi");
// Bütçeli fetch: db.metaTxn (tek transaction) ile ayır → gönder → başarısızsa "failed" artır
export function gatedFetch(db, fetchFn = fetch) {
  const g = async (url, init) => {
    const today = localDay(), model = modelOf(url);
    if (db.metaTxn) await db.metaTxn(["gemini_consent", "gemini_daily_limit", "gemini_usage"], (vals) => reserveDecision(vals, today, model));
    else { // test/yedek yol: oku-karar-yaz
      const vals = { gemini_consent: await db.metaGet("gemini_consent"), gemini_daily_limit: await db.metaGet("gemini_daily_limit"), gemini_usage: await db.metaGet("gemini_usage") };
      await db.metaSet("gemini_usage", reserveDecision(vals, today, model).set.gemini_usage);
    }
    let ok = false;
    try { const r = await fetchFn(url, init); ok = !!r?.ok; return r; }
    finally {
      if (!ok) try {
        const bump = (u) => (u && u.date === today ? { ...u, failed: (u.failed || 0) + 1 } : u);
        if (db.metaUpdate) await db.metaUpdate("gemini_usage", bump); else await db.metaSet("gemini_usage", bump(await db.metaGet("gemini_usage")));
      } catch {}
    }
  };
  g.__gated = true;
  return g;
}
// Varsayılan (gerçek ağ) yol: fetchFn verilmediyse istek mutlaka bütçeden geçer
async function defaultGated() {
  const db = await import("./db.js");
  return gatedFetch(db, fetch);
}
async function call(path, key, body, fetchFn) {
  if (!fetchFn) fetchFn = await defaultGated();
  const model = modelOf(BASE + path);
  // Modern Gemini families use their default sampling; deprecated custom values add no benefit.
  const generation = body?.generationConfig ? {...body.generationConfig} : null;
  const major = Number(model.match(/^gemini-(\d+)(?:[.-]|$)/i)?.[1] || 0);
  if(generation && major >= 3)for(const field of ['temperature','topP','topK'])delete generation[field];
  const request = generation ? {...body,generationConfig:generation} : body;
  let res;
  try { res = await fetchFn(BASE + path, {
    method: request ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: request ? JSON.stringify(request) : undefined,
  }); } catch(error) {
    if(!error.code && error instanceof TypeError)error.code='NETWORK';
    error.model=model;throw error;
  }
  const failure = (message,code) => Object.assign(new Error(message),{code,status:res.status,model});
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    const rawMessage = String(data?.error?.message || "HTTP " + res.status);
    const msg = key?.length >= 8 ? rawMessage.split(key).join("[anahtar gizlendi]") : rawMessage;
    if (res.status === 429) {
      // "limit: 0" = bu model ücretsiz katmanda hiç açık değil (kota dolmadı, hiç yok)
      if (/limit:\s*0\b/.test(msg)) {
        const e = new Error("Bu model ücretsiz kullanımda kapalı (kota 0). Yapay Zeka ekranında \"Çalışan Modeli Bul\" ile başka model seçin.");
        e.code = "NO_FREE";e.status=res.status;e.model=model;
        throw e;
      }
      const wait = msg.match(/retry in\s*([\dhms.]+)/i)?.[1]?.replace(/\.\d+s$/, "s");
      const e = new Error("Gemini kotası doldu" + (wait ? `, yaklaşık ${wait} sonra` : ", biraz sonra") + " tekrar deneyin.");
      e.code = "RATE";e.status=res.status;e.model=model;
      const after=res.headers?.get?.('retry-after'),hint=String(data?.error?.details?.find?.(x=>x.retryDelay)?.retryDelay||'');
      const headerMs=after&&/^\d+(?:\.\d+)?$/.test(after)?Number(after)*1000:Date.parse(after||'')-Date.now();
      const delay=/^(\d+(?:\.\d+)?)s$/.exec(hint)||/retry in\s*(\d+(?:\.\d+)?)s/i.exec(msg);
      const retryMs=Math.max(Number.isFinite(headerMs)?headerMs:0,delay?Number(delay[1])*1000:0);
      if(retryMs>0)e.retryAfterMs=Math.ceil(retryMs);
      throw e;
    }
    // Model kapatılmış / yeni anahtarlara verilmiyor / bu istekte desteklenmiyor → başka modele geçilebilir
    if (res.status === 404 || ((res.status === 400 || res.status === 403) && /not found|no longer (?:available|supported)|not supported|is not available|deprecated|unsupported model/i.test(msg))) {
      const e = new Error("Bu model artık kullanılamıyor: " + msg);
      e.code = "MODEL_GONE";e.status=res.status;e.model=model;
      throw e;
    }
    if (res.status === 500 || res.status === 503 || res.status === 504) {
      const e = new Error("Gemini şu an yoğun, tekrar deneyin (" + res.status + ")");
      e.code = "BUSY";e.model=model;
      e.status = res.status;
      const retryAfter = res.headers?.get?.('retry-after');
      const retryMs = retryAfter && /^\d+(?:\.\d+)?$/.test(retryAfter) ? Number(retryAfter)*1000 : Date.parse(retryAfter || '')-Date.now();
      if (Number.isFinite(retryMs) && retryMs > 0) e.retryAfterMs = Math.ceil(retryMs);
      throw e;
    }
    if(res.status===401)throw failure("Gemini kimlik doğrulaması başarısız: "+msg,'AUTH');
    if (res.status === 400 || res.status === 403) throw failure("Gemini anahtarı veya izin sorunu: " + msg,res.status===403?'PERMISSION':/api.?key|authentication|credential/i.test(msg)?'AUTH':'REQUEST');
    throw failure("Gemini hatası: " + msg,'PROVIDER');
  }
  return data;
}

// Metin + görsel üretebilen modeller; "flash" olanlar öne (hızlı ve ucuz)
export async function listModels(key, fetchFn) {
  const data = await call("/models?pageSize=200", key, null, fetchFn);
  return (data.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent") && /gemini/i.test(m.name) && !/embedding|tts|image-generation|live|audio/i.test(m.name))
    .map((m) => ({ id: m.name.replace(/^models\//, ""), label: m.displayName || m.name }))
    .sort((a, b) => rank(a.id) - rank(b.id) || b.id.localeCompare(a.id));
}
// Kararlı "flash" modeller önce; önizleme/deneysel/omni sona (genelde ücretsiz kotaları yok)
function rank(id) {
  let r = /flash-lite/.test(id) ? 0 : /flash/.test(id) ? 1 : /pro/.test(id) ? 20 : 5;
  if (/preview|exp|omni|thinking|latest|live|tts|image|audio/.test(id)) r += 10;
  return r;
}

// ---- Ücretsiz kullanım: otomatik model değiştirme + günlük sayaç ----
// Seçili model "kota 0 / kapatıldı / yoğun / kota doldu" hatası verirse listedeki sıradaki ücretsiz
// modele kendiliğinden geçer; çalışanı kaydeder. Faturalandırma hiçbir zaman açılmaz.
const SWITCHABLE = new Set(["NO_FREE", "MODEL_GONE", "BUSY", "RATE"]);
function retryWait(ms, signal) {
  return new Promise((resolve, reject) => {
    const cancelled = () => { clearTimeout(timer); signal?.removeEventListener('abort', cancelled); reject(new DOMException('Okuma iptal edildi', 'AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', cancelled); resolve(); }, ms);
    signal?.addEventListener('abort', cancelled, {once:true});
    if (signal?.aborted) cancelled();
  });
}
const recoverySafetyError = e => ['LOCAL_LIMIT','NO_CONSENT','ASSISTANT_ABORT'].includes(e?.code) || e?.name === 'AbortError';
export async function withModelFallback(db, run, { fetchFn, onSwitch, onRetry, signal, check, wait = retryWait } = {}) {
  const guard = () => { check?.(); if(signal?.aborted) throw new DOMException('Okuma iptal edildi','AbortError'); };
  guard();
  const g = await geminiSettings(db);
  if (!g.ready) throw new Error("Gemini ayarları eksik (Ayarlar → Yapay Zeka)");
  const tried = new Set();
  fetchFn = fetchFn?.__gated ? fetchFn : gatedFetch(db, fetchFn || fetch);
  let model = g.model, lastErr = null, pool = null, refreshed = false, sameModelRetry = false, waits = 0, attempts = 0;
  const pause = async error => {
    const delayMs = Math.max(Math.min(8000,1000 * 2 ** waits++) + Math.floor(Math.random()*250), error.retryAfterMs || 0);
    // A long provider wait is left to the user; never evade its minimum or create a long retry loop.
    if (delayMs > 30000) return false;
    guard();onRetry?.({model,delayMs,attempt:attempts});guard();
    try { await wait(delayMs, signal); } catch (e) { guard();throw e; }
    guard();return true;
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    guard();tried.add(model);attempts++;
    try {
      const out = await run({ key: g.key, model, fetchFn });guard();
      if (model !== g.model) {
        await db.metaSet("gemini_model", model);
        onSwitch?.(g.model, model);
      }
      return out;
    } catch (e) {
      guard();lastErr = e;
      if (!SWITCHABLE.has(e.code)) throw e;
      if (attempt === 4) break;
      if (e.code === 'BUSY' && !sameModelRetry) {
        sameModelRetry = true;
        if(await pause(e)) continue;
        break;
      }
      if(e.code==='RATE'&&!(await pause(e)))break;
      if (!pool) {
        const cached = await db.metaGet("gemini_model_list");
        pool = Array.isArray(cached) ? cached.filter(id=>typeof id==='string') : [];
      }
      let next = pool.find(id=>!tried.has(id));
      // A nonempty but exhausted/stale cache is not evidence that no other model is available.
      if (!next && !refreshed) {
        refreshed = true;guard();
        try {
          const fresh = (await listModels(g.key, fetchFn)).map(m=>m.id);guard();
          if(fresh.length){pool=fresh;await db.metaSet("gemini_model_list",fresh);}
        } catch(error) { guard();if(recoverySafetyError(error)) throw error; }
        next = pool.find(id=>!tried.has(id));
      }
      if (!next) break;
      if (e.code === 'BUSY' && !(await pause(e))) break;
      model = next;
    }
  }
  if(lastErr?.code === 'BUSY') {
    lastErr.recovery = {attempts,models:[...tried],modelListRefreshed:refreshed};
    lastErr.message += '. '+attempts+' okuma denemesi tamamlanamadı. Belge ve mesaj korunuyor; hiçbir kayıt yazılmadı.';
  }
  throw lastErr || new Error("Çalışan ücretsiz model bulunamadı");
}
export async function usageToday(db) {
  const u = (await db.metaGet("gemini_usage")) || {};
  return u.date === localDay() ? u.counts || {} : {};
}
export async function usageFailedToday(db) {
  const u = (await db.metaGet("gemini_usage")) || {};
  return u.date === localDay() ? u.failed || 0 : 0;
}
// Document requests share the same consent/budget gate as all other Gemini calls.
// Bound both headers and response body; callers never create a second transport.
export async function geminiDocument(parts,{db,signal,system,schema,fetchImpl=fetch}={}){
 const bounded=async(url,init)=>{
  const controller=new AbortController(),cancel=()=>controller.abort(),timeout=setTimeout(cancel,45000);
  signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  try{
   const response=await fetchImpl(url,{...init,signal:controller.signal});if(!response.body)return response;
   const reader=response.body.getReader(),chunks=[];let size=0;
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024){controller.abort();throw Object.assign(Error('Belge yanıtı çok büyük; dosyayı daha küçük bölümlerle okuyun.'),{code:'RESPONSE_LIMIT'});}chunks.push(value);}
   return new Response(new Blob(chunks),{status:response.status,statusText:response.statusText,headers:response.headers});
  }catch(e){if(e.code==='RESPONSE_LIMIT')throw e;if(controller.signal.aborted)throw Object.assign(Error(signal?.aborted?'Belge okuma iptal edildi. Dosyalar korunuyor.':'Belge okuma 45 saniyede tamamlanamadı. Dosya korunuyor; yeniden deneyebilir veya elle doldurabilirsiniz.'),{name:'AbortError'});throw e;}
  finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel);}
 };
 return withModelFallback(db,async o=>{if(signal?.aborted)throw new DOMException('Okuma iptal edildi','AbortError');return geminiJson(parts,{...o,maxTokens:8192,system,schema});},{fetchFn:bounded,signal});
}
// Anahtarla gerçekten çalışan ilk modeli bulur (her deneme tek, çok kısa istek)
export async function findWorkingModel(key, models, fetchFn) {
  const tried = [];
  for (const m of models.slice(0, 8)) {
    try {
      await call(`/models/${encodeURIComponent(m.id)}:generateContent`, key, {
        contents: [{ role: "user", parts: [{ text: "Reply with {}" }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 8 },
      }, fetchFn);
      tried.push({ id: m.id, ok: true });
      return { id: m.id, tried };
    } catch (e) {
      tried.push({ id: m.id, ok: false, reason: e.code === "NO_FREE" ? "ücretsiz kota yok" : e.code === "RATE" ? "kota dolu" : e.message });
      if (!["NO_FREE", "RATE"].includes(e.code) && /anahtar/i.test(e.message)) break;
    }
  }
  return { id: null, tried };
}

function text(data) {
  return (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
}

// Sohbet biçimindeki mesajları (system/user/assistant) Gemini biçimine çevirir
export async function geminiChat(messages, { key, model, fetchFn } = {}) {
  const sys = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const data = await call(`/models/${encodeURIComponent(model)}:generateContent`, key, {
    systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
    contents,
    generationConfig: { temperature: 0, responseMimeType: "application/json", maxOutputTokens: 4096 },
  }, fetchFn);
  return text(data);
}

export async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

// Büyük fotoğrafı küçültür (hem hız hem kota için); tarayıcı yoksa olduğu gibi döner
async function shrink(blob, max = 1600) {
  try {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") return blob;
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k >= 1 && blob.size < 1.5e6) return blob;
    const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await c.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  } catch {
    return blob;
  }
}

// Ses kaydını Gemini'nin kesin desteklediği WAV'a çevirir (16 kHz, tek kanal). Çözülemezse olduğu gibi döner.
export async function audioToWav(blob, rate = 16000) {
  try {
    const AC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!AC) return blob;
    const tmp = new AC(1, 1, rate);
    const src = await tmp.decodeAudioData(await blob.arrayBuffer());
    const secs = Math.min(src.duration, 180);
    const ctx = new AC(1, Math.max(1, Math.ceil(secs * rate)), rate);
    const node = ctx.createBufferSource();
    node.buffer = src;
    node.connect(ctx.destination);
    node.start();
    const pcm = (await ctx.startRendering()).getChannelData(0);
    const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
    const w = (o, str) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
    return new Blob([buf], { type: "audio/wav" });
  } catch {
    return blob;
  }
}

export async function geminiReadReceipt(blob, { key, model, docType = "Gider Fişi", fetchFn } = {}) {
  const img = await shrink(blob);
  const data = await call(`/models/${encodeURIComponent(model)}:generateContent`, key, {
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: img.type || "image/jpeg", data: await blobToBase64(img) } },
          { text: receiptPrompt(docType) },
        ],
      },
    ],
    generationConfig: { temperature: 0, responseMimeType: "application/json", maxOutputTokens: 8192 },
  }, fetchFn);
  const raw = text(data);
  let obj = null;
  try {
    const s = raw.replace(/```(?:json)?/gi, "");
    obj = JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1));
  } catch {
    obj = null;
  }
  return { raw, ...validateReceipt(obj, docType) };
}

// Serbest parça listesi (metin + görseller) ile JSON yanıt.
// Uzun yanıt (çok fotoğraf, uzun mesaj) yarıda kesilirse: daha geniş sınır + "kısa yaz" uyarısıyla bir kez daha denenir.
export const SHORTER_HINT = "ÖNEMLİ: Önceki yanıt çok uzun olduğu için yarıda kesildi. Bu kez kısa yaz: photo_texts'te her fotoğraf için YALNIZ rakam, tarih, plaka, fiş/belge no ve firma adı geçen satırları yaz (fotoğraf başına en çok 500 karakter). description ve note alanlarını kısa tut.";
function parseJsonText(raw) {
  const t = String(raw || "").replace(/```(?:json)?/gi, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(t.slice(a, b + 1));
  } catch {
    return null;
  }
}
function assertModelFinish(data){
  const reason=data?.candidates?.[0]?.finishReason;
  if(data?.promptFeedback?.blockReason||reason&&reason!=='STOP'&&reason!=='MAX_TOKENS')
    throw Error('Gemini bu içeriği tamamlayamadı (güvenlik filtresi veya geçersiz yanıt: '+(reason||'BLOCKED')+'). Hiçbir işlem kaydedilmedi.');
}

// One deadline/cancellation signal for the entire assistant turn, including retries and body reads.
export function assistantRequestScope({timeoutMs=90000,maxBytes=2*1024*1024,fetchImpl=fetch,metrics=null,privacy=null}={}){
 const controller=new AbortController();let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
 const check=()=>{if(controller.signal.aborted)throw Object.assign(Error(timedOut?'Asistan okuması süresinde tamamlanamadı. Mesaj, dosyalar ve önceki taslak korunuyor.':'Asistan okuması durduruldu. Mesaj, dosyalar ve önceki taslak korunuyor.'),{name:'AbortError',code:'ASSISTANT_ABORT'});};
 const fetchFn=async(url,init,phase='reading')=>{
  check();
  const model=String(url).match(/\/models\/([^/:?]+)/)?.[1]||'models';
  let body=init?.body;
  if(privacy&&typeof body==='string')body=JSON.stringify(privacy.request(JSON.parse(body)));
  const finish=metrics?.start(model,typeof body==='string'?body.length:0,phase);
  try{
   let response=await fetchImpl(url,{...init,body,signal:controller.signal});check();
   finish?.(response.status);
   if(!response.body)return response;
   const reader=response.body.getReader(),chunks=[];let size=0;
   while(true){const {done,value}=await reader.read();check();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel().catch(()=>{});throw Object.assign(Error('Asistan yanıtı çok büyük; mesajı daha küçük gruplara bölün. Dosyalar korunuyor.'),{code:'RESPONSE_LIMIT'});}chunks.push(value);}
   let result=new Blob(chunks);
   if(privacy&&response.ok){const raw=await result.text();result=JSON.stringify(privacy.response(JSON.parse(raw)));}
   return new Response(result,{status:response.status,statusText:response.statusText,headers:response.headers});
  }catch(e){finish?.(0);check();throw e;}
 };
 const scope={fetchFn,check,signal:controller.signal,abort:()=>controller.abort(),dispose:()=>clearTimeout(timer)};
 scope.withPurpose=phase=>({...scope,fetchFn:(url,init)=>fetchFn(url,init,phase)});
 return scope;
}
export async function withAssistantModelFallback(db,run,{scope,...options}={}){
 scope?.check();
 const result=await withModelFallback(db,run,{...options,fetchFn:scope?.fetchFn,signal:scope?.signal,check:scope?.check});
 scope?.check();return result;
}

export async function geminiJson(parts, { key, model, system, fetchFn, maxTokens = 16384, schema = null } = {}) {
  const body = (withSchema, tokens, extra) => ({
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents: [{ role: "user", parts: extra ? [...parts, { text: extra }] : parts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      maxOutputTokens: tokens,
      ...(withSchema && schema ? { responseJsonSchema: schema } : {}),
    },
  });
  const url = `/models/${encodeURIComponent(model)}:generateContent`;
  let useSchema = true, tokens = maxTokens;
  const send = async (extra) => {
    for (let i = 0; i < 3; i++) {
      try {
        return await call(url, key, body(useSchema, tokens, extra), fetchFn);
      } catch (e) {
        // Şablonu desteklemeyen model/sürüm: şablonsuz (doğrulama zaten telefonda)
        // "Request contains an invalid argument": şablon Gemini'nin sınırını aşmış olabilir → bir kez şablonsuz dene
        if (useSchema && schema && /schema|responseJsonSchema|response_json_schema|Invalid JSON payload|invalid argument|too many states|INVALID_ARGUMENT/i.test(e.message)) { useSchema = false; continue; }
        // Eski modellerde çıktı sınırı küçük (8192): sınırı düşür
        if (tokens > 8192 && /max_?output_?tokens|maxOutputTokens|output token/i.test(e.message)) { tokens = 8192; continue; }
        throw e;
      }
    }
    throw new Error("Gemini isteği kabul etmedi");
  };
  const finish = (data) => data?.candidates?.[0]?.finishReason || "";
  let data = await send(null);
  let obj = finish(data)==='MAX_TOKENS'?null:parseJsonText(text(data));
  assertModelFinish(data);
  if (!obj) {
    const why = finish(data);
    if (why === "SAFETY" || why === "RECITATION" || why === "PROHIBITED_CONTENT" || data?.promptFeedback?.blockReason)
      throw new Error("Gemini bu içeriği işlemedi (güvenlik filtresi). Fotoğrafları ayrı ayrı gönderip tekrar deneyin.");
    // Yarıda kesildi ya da bozuk JSON: daha geniş sınırla ve kısa yazma uyarısıyla bir kez daha
    tokens = Math.min(Math.max(tokens * 2, 16384), 65536);
    data = await send(SHORTER_HINT);
    assertModelFinish(data);
    obj = finish(data)==='MAX_TOKENS'?null:parseJsonText(text(data));
    if (!obj)
      throw new Error(finish(data) === "MAX_TOKENS"
        ? "Gemini'nin yanıtı çok uzun olduğu için yarıda kesildi. Mesajı ve fotoğrafları ikiye bölüp (ör. 2'şer fotoğraf) tekrar gönderin."
        : "Gemini geçerli bir yanıt döndürmedi; mesajı kısaltıp ya da fotoğrafları ayrı gönderip tekrar deneyin.");
  }
  return obj;
}

// Düz metin (gün sonu özeti gibi)
export async function geminiText(prompt, { key, model, system, fetchFn, maxTokens = 2048 } = {}) {
  const data = await call(`/models/${encodeURIComponent(model)}:generateContent`, key, {
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens },
  }, fetchFn);
  return text(data).trim();
}

// Unified read / ask / propose loop. The registry supplied by the application contains no business writes.
export async function geminiAgent(parts,{key,model,system,tools,runTool,fetchFn,maxRounds=6,maxCalls=16,onRound,onTool,maxTokens=32768}={}){
  const contents=[{role:'user',parts}],trace=[],allowed=new Set(tools.map(t=>t.name));
  const terminals=new Set(['prepare_plan','revise_draft','ask_user']);let count=0;
  let outputTokens=[8192,16384,32768].includes(maxTokens)?maxTokens:32768;
  for(let round=0;round<Math.min(6,maxRounds);round++){
    onRound?.(round+1);
    const send=()=>call(`/models/${encodeURIComponent(model)}:generateContent`,key,{
      systemInstruction:{parts:[{text:system}]},contents,
      tools:[{functionDeclarations:tools}],toolConfig:{functionCallingConfig:{mode:'AUTO'}},
      generationConfig:{temperature:0,maxOutputTokens:outputTokens},
    },fetchFn);
    let data;
    try{data=await send();}catch(e){
      if(outputTokens>8192&&/max_?output_?tokens|maxOutputTokens|output token/i.test(e.message)){outputTokens=8192;data=await send();}
      else throw e;
    }
    assertModelFinish(data);
    if(data?.candidates?.[0]?.finishReason==='MAX_TOKENS')throw Error('Asistan yanıtı yarıda kesildi. Hiçbir araç uygulanmadı; mesajı daha küçük gruplara bölüp tekrar deneyin.');
    const content=data?.candidates?.[0]?.content,returned=content?.parts||[],calls=returned.filter(p=>p.functionCall);
    if(!calls.length){
      const reply=returned.map(p=>p.text||'').join('').trim();
      if(!reply||data?.candidates?.[0]?.finishReason==='MAX_TOKENS')throw Error('Asistan yanıtı tamamlanamadı. İstek korunuyor; yeniden deneyin.');
      const parsed=parseJsonText(reply);
      const result=await runTool('prepare_plan',{goal:'İstek',plan_json:JSON.stringify(parsed||{answer:reply})});
      return {...result,trace,legacy:true};
    }
    if(calls.length>6||count+calls.length>Math.min(16,maxCalls))throw Error('Asistanın sorgu sınırına ulaşıldı. Hiçbir işlem kaydedilmedi; isteği daraltıp yeniden deneyin.');
    contents.push({role:'model',parts:returned}); // preserve every thoughtSignature and call ID verbatim
    const responses=[];
    for(const part of calls){
      const {name,args,id}=part.functionCall;count++;
      let result;
      try{
        if(!allowed.has(name))throw Error('Bilinmeyen araç; çalıştırılmadı.');
        if(terminals.has(name)&&calls.length!==1)throw Error('Önce okuma sonuçlarını değerlendir; son hazırlama çağrısını ayrı yap.');
        onTool?.(name,count);
        result=await runTool(name,args||{});
        if(terminals.has(name)&&result?.terminal)return {...result,trace,legacy:false};
      }catch(e){result={error:String(e.message||e).slice(0,500)};}
      trace.push({name,args:args||{},result});
      responses.push({functionResponse:{name,...(id?{id}:{}),response:{result}}});
    }
    contents.push({role:'user',parts:responses});
  }
  throw Error('Asistan sorgulamayı bu turda tamamlayamadı. Hiçbir işlem kaydedilmedi; isteği daraltıp tekrar deneyin.');
}

// Fonksiyon çağrısı döngüsü: model araç ister → telefon hesaplar → sonuç modele döner (en çok 3 tur).
// Modelin içerik parçaları (düşünce imzaları dahil) DEĞİŞTİRİLMEDEN geri gönderilir.
export async function geminiAsk(question, { key, model, system, tools, runTool, fetchFn, maxRounds = 3 } = {}) {
  const contents = [{ role: "user", parts: [{ text: question }] }];
  const trace = [];
  const req = (mode) => ({
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents,
    tools: [{ functionDeclarations: tools }],
    toolConfig: { functionCallingConfig: { mode } },
    generationConfig: { temperature: 0, maxOutputTokens: 2048 },
  });
  for (let round = 0; round <= maxRounds; round++) {
    const last = round === maxRounds;
    const data = await call(`/models/${encodeURIComponent(model)}:generateContent`, key, req(last ? "NONE" : "AUTO"), fetchFn);
    assertModelFinish(data);
    if(data?.candidates?.[0]?.finishReason==='MAX_TOKENS')throw Error('Asistanın hesap yanıtı yarıda kesildi; daha dar bir soruyla tekrar deneyin.');
    const content = data?.candidates?.[0]?.content;
    const parts = content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length || last) return { answer: parts.map((p) => p.text || "").join("").trim(), trace };
    contents.push({ role: "model", parts });
    const responses = [];
    for (const p of calls.slice(0, 6)) {
      const { name, args, id } = p.functionCall;
      let result;
      try {
        result = await runTool(name, args || {});
      } catch (e) {
        result = { error: e.message || String(e) };
      }
      trace.push({ name, args: args || {}, result });
      responses.push({ functionResponse: { name, ...(id ? { id } : {}), response: { result } } });
    }
    contents.push({ role: "user", parts: responses });
  }
  return { answer: "", trace };
}

export { parseAiJson, shrink };

// A small transport check, explicitly requested by the user. No business data, tools or file leaves the device.
export async function probeGeminiConnection(db,{scope}={}) {
 const ownScope=!scope;scope ||= assistantRequestScope({timeoutMs:15000,maxBytes:65536});let model='';
 try {
  scope.check();const g=await geminiSettings(db);model=g.model;
  if(!g.key||!g.model)throw Object.assign(Error('Gemini ayarları eksik'),{code:'SETTINGS'});
  if(!g.consent)throw Object.assign(Error('Gemini izni kapalı'),{code:'NO_CONSENT'});
  const data=await call(`/models/${encodeURIComponent(g.model)}:generateContent`,g.key,{contents:[{role:'user',parts:[{text:'Reply only OK.'}]}],generationConfig:{maxOutputTokens:64}},gatedFetch(db,scope.fetchFn));
  scope.check();if(!Array.isArray(data?.candidates)||!data.candidates.length)throw Object.assign(Error('Geçerli bağlantı yanıtı alınamadı'),{code:'INVALID_RESPONSE',status:200});
  return {ok:true,status:200,model,checkedAt:new Date().toISOString(),kind:'connection-only'};
 } catch(error) {scope.check();error.model ||= model;throw error;}
 finally {if(ownScope)scope.dispose();}
}
export function geminiFailureSummary(error={}) {
 const allowed=new Set(['BUSY','RATE','NO_FREE','MODEL_GONE','AUTH','PERMISSION','REQUEST','NETWORK','NO_CONSENT','LOCAL_LIMIT','SETTINGS','ASSISTANT_ABORT','INVALID_RESPONSE']);
 const code=allowed.has(error.code)?error.code:'UNKNOWN';
 const messages={BUSY:['Google hizmeti yanıt veremedi','Google geçici olarak bu isteği tamamlayamadı. Belgeniz veya mesajınız kaydedilmiş sayılmaz.'],RATE:['Google kotası doldu','Bu hata yoğunluktan farklıdır. Kota yenilenene kadar yerel işlemleri kullanın.'],NO_FREE:['Modelin ücretsiz kotası açık değil','Kullanılabilir model listesini ayarlardan güncelleyin. Ücretli kullanım açılmadı.'],MODEL_GONE:['Model bu isteği desteklemiyor','Model listesini güncelleyin ve kullanılabilir bir model seçin.'],AUTH:['Anahtar doğrulanamadı','Ayarlar → Yapay Zeka bölümündeki kayıtlı anahtarı kontrol edin; anahtarı sohbetle paylaşmayın.'],PERMISSION:['Google erişim izni vermedi','Anahtarın proje ve site izinlerini kontrol edin. Bu bir yoğunluk hatası değildir.'],REQUEST:['İstek biçimi kabul edilmedi','Bu hata yoğunluktan farklıdır. Aşağıdaki küçük bağlantı testiyle model erişimini ayırabilirsiniz.'],NETWORK:['Google bağlantısı kurulamadı','İnternet bağlantısını kontrol edin. Mesaj ve ekler korunuyor.'],NO_CONSENT:['Gemini izni kapalı','İzin verilmeden istek gönderilmez.'],LOCAL_LIMIT:['Bu telefonun günlük sınırı doldu','İstek gönderilmedi. Yerel işlemler çalışmaya devam eder.'],SETTINGS:['Gemini bağlantısı ayarlı değil','Ayarlar → Yapay Zeka bölümünde model ve anahtarı kaydedin.'],ASSISTANT_ABORT:['Bağlantı testi durdu','İptal edildi veya süre sınırına ulaşıldı.'],INVALID_RESPONSE:['Google yanıt verdi; yanıt biçimi doğrulanamadı','Bu bağlantı testi belge okunduğu anlamına gelmez.'],UNKNOWN:['İstek tamamlanamadı','Bağlantı nedenini bu hatadan kesin belirleyemedim. Küçük bağlantı testiyle kontrol edin.']};
 const model=/^gemini[-a-z0-9._]{1,100}$/i.test(error.model||'')?error.model:'Kayıtlı model';
 return {code,status:Number.isInteger(error.status)&&error.status>=100&&error.status<=599?error.status:null,model,title:messages[code][0],message:messages[code][1],attempts:Math.min(99,Math.max(0,Number(error.recovery?.attempts)||0))};
}
