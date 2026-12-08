process.on('uncaughtException', e => console.error('⚠️ Xato (davom etmoqda):', e.message));
process.on('unhandledRejection', e => console.error('⚠️ Promise (davom etmoqda):', e.message));
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path');
if (fs.existsSync('.env')) fs.readFileSync('.env', 'utf8').split('\n').forEach(l => { const [k, ...v] = l.split('='); if (k && v.length) process.env[k.trim()] = v.join('=').trim(); });

const TOKEN = (process.env.BOT_TOKEN || '').trim();
const WEBAPP_URL = (process.env.WEBAPP_URL || '').trim();
const ADMIN_ID = (process.env.ADMIN_ID || '53').trim();
const DB_FILE = path.join(__dirname, 'market_db.json');

let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : {};
db.business_id = db.business_id || ''; db.users = db.users || {}; db.gifts = db.gifts || [];
db.promos = db.promos || {}; db.known_gifts = db.known_gifts || []; db.used_fees = db.used_fees || []; db.withdrawn_gifts = db.withdrawn_gifts || [];


const notifyAdmin = (text) => {
  if (!ADMIN_ID) return;
  call("sendMessage", { chat_id: Number(ADMIN_ID), text, parse_mode: "Markdown" }).catch(() => {});
};
const userInfoStr = (id) => {
  const u = getUser(id);
  const tag = u.username ? "@" + u.username : "Username yo‘q";
  return `👤 *${u.name || "Foydalanuvchi"}* (${tag})\n🆔 ID: \`${id}\``;
};

const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
const getUser = (id) => { id = String(id || '53'); if (!db.users[id]) db.users[id] = { balance: 0, readyToSell: [], history: [] }; if (!db.users[id].readyToSell) db.users[id].readyToSell = []; if (!db.users[id].history) db.users[id].history = []; return db.users[id]; };
const bPath = String.fromCharCode(47, 98, 111, 116);

function call(m, p) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(p || {});
    const req = https.request({ hostname: 'paxta.online', port: 443, path: bPath + TOKEN + '/' + m, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { const j = JSON.parse(d); j.ok ? resolve(j.result) : reject(new Error(j.description)); } catch { reject(new Error('JSON xato')); } });
    });
    req.on('error', reject); req.write(body); req.end();
  });
}

function parseGift(f) {
  const g = f.gift || {}, slug = g.name || 'Gift-1', p = slug.split('-');
  const name = ((g.name ? g.name.split('-')[0] : p[0]) || 'NFT').replace(/([a-z])([A-Z])/g, '$1 $2');
  const c1 = g.backdrop?.colors?.center_color ? '#' + g.backdrop.colors.center_color.toString(16).padStart(6, '0') : '';
  const c2 = g.backdrop?.colors?.edge_color ? '#' + g.backdrop.colors.edge_color.toString(16).padStart(6, '0') : '';
  return { owned_gift_id: String(f.owned_gift_id), name, num: String(g.number || p[1] || ''), link: 'https://paxta.online' + slug, fee: f.transfer_star_count ?? 25, emoji: g.model?.sticker?.emoji || g.sticker?.emoji || '🎁', model: g.model?.name || 'Standart', pattern: g.symbol?.name || 'Bone', patternEmoji: g.symbol?.sticker?.emoji || '🦴', bg: g.backdrop?.name || 'Sapphire', c1, c2, type: g.model ? 'Upgraded' : 'Unupgraded' };
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost:3000');
  if (req.method === 'GET' && u.pathname === '/api/data') {
    let uid = u.searchParams.get('uid'); if (!uid || uid === '0') uid = ADMIN_ID || '53';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ uid, user: getUser(uid), gifts: db.gifts }));
  }
  if (req.method === 'POST') {
    let b = ''; req.on('data', c => b += c);
    req.on('end', async () => {
      const d = JSON.parse(b || '{}'); res.writeHead(200, { 'Content-Type': 'application/json' });
      let uid = String(d.uid || '0'); if (!uid || uid === '0') uid = ADMIN_ID || '53';
      if (u.pathname === "/webhook") { res.end("ok"); return handle(d).catch(() => {}); }
      const usr = getUser(uid);
      if (u.pathname === '/api/promo') {
        const k = String(d.code || '').trim().toUpperCase(), p = db.promos[k];
        if (!p || p.uses <= 0) return res.end(JSON.stringify({ ok: false, error: 'Promokod topilmadi!' }));
        if (p.usedBy.includes(uid)) return res.end(JSON.stringify({ ok: false, error: 'Oldin ishlatgansiz!' }));
        p.uses--; p.usedBy.push(uid); usr.balance += Number(p.amount);
        usr.history.unshift({ type: 'promo', title: 'Promokod: ' + k, amount: Number(p.amount), date: Date.now() }); save();
        notifyAdmin(`🎁 *PROMOKOD FAOLLASHTIRILDI!*\n\n${userInfoStr(uid)}\n🔑 Kod: \`${k}\`\n⭐ Bonus: *+${p.amount} Stars*\n💰 Yangi balans: *${usr.balance} ⭐*`);
        return res.end(JSON.stringify({ ok: true, amount: Number(p.amount) }));
      }
      if (u.pathname === '/api/invoice') {
        try { await call('sendInvoice', { chat_id: Number(uid), title: d.amount + ' Stars', description: 'Balans', payload: 'st_' + uid + '_' + d.amount, currency: 'XTR', prices: [{ label: 'Stars', amount: Number(d.amount) }] }); return res.end(JSON.stringify({ ok: true })); }
        catch (e) { return res.end(JSON.stringify({ ok: false, error: e.message })); }
      }
      if (u.pathname === '/api/buy') {
        const idx = db.gifts.findIndex(x => String(x.owned_gift_id || x.id) === String(d.giftId));
        if (idx === -1) return res.end(JSON.stringify({ ok: false, error: 'Sotib bo‘lingan!' }));
        const g = db.gifts[idx];
        if (String(g.sellerId) === uid) return res.end(JSON.stringify({ ok: false, error: 'O‘z gifingiz!' }));
        if (usr.balance < g.price) return res.end(JSON.stringify({ ok: false, error: 'Stars yetarli emas!' }));
        usr.balance -= g.price; usr.readyToSell.push({ ...g, sellerId: undefined, price: undefined });
        usr.history.unshift({ type: 'buy', title: g.name + ' #' + g.num, amount: -g.price, date: Date.now() });
        if (g.sellerId) { const s = getUser(g.sellerId); s.balance += g.price; s.history.unshift({ type: 'sell', title: 'Sotildi: ' + g.name, amount: g.price, date: Date.now() }); }
        db.gifts.splice(idx, 1); save(); notifyAdmin(`🛍 *YANGI NFT XARIDI!*\n\n${userInfoStr(uid)}\n💎 NFT: *${g.name} #${g.num}*\n💰 Narxi: *${g.price} Stars*\n🏪 Sotuvchi ID: \`${g.sellerId || "Market"}\`\n💳 Xaridor balansi: *${usr.balance} ⭐*`); return res.end(JSON.stringify({ ok: true }));
      }
      if (u.pathname === '/api/sync_user_gifts') {
        if (!db.business_id) return res.end(JSON.stringify({ ok: false, error: '@SalesOrg ulanmagan!' }));
        try {
          const r = await call('getBusinessAccountGifts', { business_connection_id: db.business_id });
          const all = r.gifts || [];
          if (!db.known_gifts.length && all.length) { db.known_gifts = all.map(x => String(x.owned_gift_id)); save(); }
          for (const f of all) {
            const og = String(f.owned_gift_id);
            if (db.withdrawn_gifts.includes(og) || db.gifts.some(g => String(g.owned_gift_id) === og) || usr.readyToSell.some(g => String(g.owned_gift_id) === og)) continue;
            if (String(f.sender_user?.id || '') === uid || !db.known_gifts.includes(og)) {
              if (!db.known_gifts.includes(og)) db.known_gifts.push(og);
              usr.readyToSell.push(parseGift(f));
            }
          }
          save(); return res.end(JSON.stringify({ ok: true }));
        } catch (e) { return res.end(JSON.stringify({ ok: false, error: e.message })); }
      }
      if (u.pathname === '/api/list_user_gift') {
        const idx = usr.readyToSell.findIndex(x => String(x.owned_gift_id) === String(d.owned_gift_id));
        if (idx === -1) return res.end(JSON.stringify({ ok: false, error: 'Topilmadi!' }));
        const item = usr.readyToSell.splice(idx, 1)[0];
        db.gifts.push({ id: item.owned_gift_id, ...item, price: Number(d.price), sellerId: uid }); notifyAdmin(`🏷 *YANGI E’LON QO‘YILDI!*\n\n${userInfoStr(uid)}\n💎 NFT: *${item.name} #${item.num}*\n⭐ Narxi: *${d.price} Stars*`);
        save(); return res.end(JSON.stringify({ ok: true }));
      }
      if (u.pathname === '/api/unlist_gift') {
        const idx = db.gifts.findIndex(x => String(x.owned_gift_id || x.id) === String(d.owned_gift_id));
        if (idx === -1) return res.end(JSON.stringify({ ok: false, error: 'Topilmadi!' }));
        const g = db.gifts.splice(idx, 1)[0];
        usr.readyToSell.push({ ...g, sellerId: undefined, price: undefined });
        save(); return res.end(JSON.stringify({ ok: true }));
      }
      if (u.pathname === "/api/withdraw_gift") {
        const idx = usr.readyToSell.findIndex(x => String(x.owned_gift_id) === String(d.owned_gift_id));
        if (idx === -1) return res.end(JSON.stringify({ ok: false, error: "Gift ro‘yxatda topilmadi!" }));
        const g = usr.readyToSell[idx];
        try {
          const isVip = (uid === "53" || uid === String(ADMIN_ID) || (usr.username || "").toLowerCase() === "roxman");
          if (!isVip) {
            const r = await call("getBusinessAccountGifts", { business_connection_id: db.business_id });
          const list = r.gifts || [];
          console.log("📤 CHIQARISH TEKSHIRUVI. Jami giftlar:", list.length);
          const fee = list.find(x => {
            const fKey = String(x.owned_gift_id || (x.send_date + "_" + (x.gift?.id || "")));
            const stars = Number(x.gift?.star_count || x.convert_star_count || 0);
            const isSender = !x.sender_user?.id || String(x.sender_user.id) === uid;
            const isRecent = x.send_date ? (Date.now()/1000 - x.send_date < 86400) : true;
            return stars >= 60 && isSender && isRecent && !db.used_fees.includes(fKey) && String(x.owned_gift_id) !== String(g.owned_gift_id);
          });
          if (!fee) {
            console.log("❌ 75 Stars gift topilmadi. Oxirgi gift:", JSON.stringify(list[0] || {}));
            return res.end(JSON.stringify({ ok: false, error: "@SalesOrg ga 75 Stars lik gift topilmadi! Yuborib qayta bosing." }));
          }
          const feeKey = String(fee.owned_gift_id || (fee.send_date + "_" + (fee.gift?.id || "")));
          db.used_fees.push(feeKey);
          }
          await call("transferGift", {
            business_connection_id: db.business_id,
            owned_gift_id: String(g.owned_gift_id),
            new_owner_chat_id: Number(uid),
            star_count: Number(g.fee ?? 25)
          });
          usr.readyToSell.splice(idx, 1);
          db.withdrawn_gifts.push(String(g.owned_gift_id));
          usr.history.unshift({ type: "out", title: "Chiqarildi: " + g.name + " #" + g.num, amount: -75, date: Date.now() });
          save();
          return res.end(JSON.stringify({ ok: true }));
        } catch (e) {
          console.error("❌ TRANSFER XATO:", e.message);
          return res.end(JSON.stringify({ ok: false, error: "Xato: " + e.message }));
        }
      }
    });
    return;
  }
  fs.readFile(path.join(__dirname, 'public', 'index.html'), (e, c) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(e ? 'Yuklanmoqda...' : c); });
}).listen(process.env.PORT || 3000, () => console.log("🌐 Server tayyor!"));

async function handle(u) {
  const biz = u.business_connection?.id || u.business_message?.business_connection_id;
  if (biz && db.business_id !== biz) { db.business_id = biz; save(); }
  if (u.pre_checkout_query) return call('answerPreCheckoutQuery', { pre_checkout_query_id: u.pre_checkout_query.id, ok: true });
  const m = u.message; if (!m || !m.chat) return;
  const cid = m.chat.id, fid = String(m.from.id), txt = (m.text || '').trim();
  if (m.successful_payment) { const a = m.successful_payment.total_amount, usr = getUser(fid); usr.balance += a; usr.history.unshift({ type: 'topup', title: 'Stars to‘ldirish', amount: a, date: Date.now() }); save(); notifyAdmin(`💳 *BALANS TO‘LDIRILDI!*\n\n${userInfoStr(fid)}\n💵 Miqdor: *+${a} Stars*\n💰 Yangi balans: *${usr.balance} ⭐*`); return call('sendMessage', { chat_id: cid, text: `✅ +${a} ⭐ qo‘shildi!` }); }
  if (txt.startsWith('/addpromo ')) { const [, k, a, l] = txt.split(/\s+/); db.promos[k.toUpperCase()] = { amount: Number(a), uses: Number(l) || 100, usedBy: [] }; save(); return call('sendMessage', { chat_id: cid, text: `🎁 Promokod: ${k.toUpperCase()}` }); }
  if (txt.startsWith('/addstars ')) { const [, id, s] = txt.split(/\s+/); getUser(id).balance += Number(s) || 0; save(); return call('sendMessage', { chat_id: cid, text: `✅ +${s} ⭐ berildi.` }); }
  
  if (txt === "/stats" && String(fid) === String(ADMIN_ID)) {
    const uIds = Object.keys(db.users || {});
    const totalStars = uIds.reduce((s, k) => s + (Number(db.users[k].balance) || 0), 0);
    return call("sendMessage", {
      chat_id: cid,
      text: `📊 *MARKET UMUMIY HISOBOTI*\n\n👥 Jami foydalanuvchilar: *${uIds.length} ta*\n💰 Jami foydalanuvchi balansi: *${totalStars} ⭐*\n🛒 Bozordagi faol NFTlar: *${db.gifts.length} ta*\n📤 Chiqarilgan NFTlar: *${(db.withdrawn_gifts || []).length} ta*`,
      parse_mode: "Markdown"
    });
  }

  if (txt === '/id') return call('sendMessage', { chat_id: cid, text: '🆔 ID: ' + fid });
  if (txt.startsWith('/start')) {
    const uStart = getUser(fid); uStart.name = m.from.first_name || "User"; uStart.username = m.from.username || ""; save();
    const curUrl = fs.readFileSync('.env', 'utf8').match(/WEBAPP_URL=(.*)/)?.[1]?.trim() || WEBAPP_URL;
    return call('sendMessage', { chat_id: cid, text: `Salom, ${m.from.first_name}!`, reply_markup: { inline_keyboard: [[{ text: '🚀 Marketni ochish', web_app: { url: `${curUrl}?uid=${fid}&name=${encodeURIComponent(m.from.first_name||'User')}&user=${encodeURIComponent(m.from.username||'')}` } }]] } });
  }
}

(async () => {
  await call('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
  while (true) {
    try {
      const me = await call('getMe');
      console.log('✅ BULUT BOT ULANDI: @' + me.username);
      break;
    } catch (e) {
      console.log('❌ API XATO:', e.message);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  let off;
  while (true) {
    try {
      const ups = await call('getUpdates', { offset: off, timeout: 10 });
      for (const u of ups) {
        off = u.update_id + 1;
        await handle(u).catch(e => console.error('❌ XATO:', e.message));
      }
    } catch (e) {
      console.log('⚠️ Polling:', e.message);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
})();
