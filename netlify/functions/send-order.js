const crypto = require('crypto');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://axhjebgikbtzgezyhahy.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4aGplYmdpa2J0emdlenloYWh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMDQ4NDMsImV4cCI6MjEwODY4MDg0M30.X5RPz24EfA8j_1O1vgCwsOVBwnEBVx0_6_1-66RgUtw';

function verifyInitData(initData, botToken) {
  if (typeof initData !== 'string' || !initData) throw new Error('Missing initData');

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) throw new Error('No hash in initData');
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if (calculatedHash !== hash) throw new Error('Bad signature');

  const authDate = Number(params.get('auth_date') || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || Math.abs(now - authDate) > 86400) throw new Error('initData expired');

  const userRaw = params.get('user');
  if (!userRaw) throw new Error('No user in initData');
  const user = JSON.parse(userRaw);
  if (!user || !user.id) throw new Error('Invalid user in initData');

  return user;
}

exports.handler = async (event) => {
  console.log('>>> Запуск функции send-order');

  const BOT_TOKEN = process.env.BOT_TOKEN;
  const ADMIN_TG_ID = process.env.ADMIN_TG_ID;

  if (!BOT_TOKEN || !ADMIN_TG_ID) {
    console.error('ОШИБКА: Не заданы BOT_TOKEN или ADMIN_TG_ID в настройках Netlify!');
    return { statusCode: 500, body: JSON.stringify({ error: 'Missing Env Vars' }) };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  try {
    const { initData, items } = payload;

    // 1. Проверяем подпись Telegram — без неё заказ не отправить
    const tgUser = verifyInitData(initData, BOT_TOKEN);

    // 2. Проверяем список товаров
    if (!Array.isArray(items) || items.length === 0) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Empty items' }) };
    }
    if (items.length > 15) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Too many items' }) };
    }

    const normalized = [];
    const seen = new Set();

    for (const it of items) {
      const id = Number(it?.id);
      const qty = Number(it?.qty);
      if (!Number.isInteger(id) || id <= 0) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Bad product id' }) };
      }
      if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Bad qty' }) };
      }
      if (seen.has(id)) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Duplicate product' }) };
      }
      seen.add(id);
      normalized.push({ id, qty });
    }

    // 3. Берём актуальные товары и цены из Supabase (RLS разрешает только SELECT)
    const ids = normalized.map(i => i.id);
    const url = `${SUPABASE_URL}/rest/v1/products?id=in.(${ids.join(',')})&select=id,title,price,weight`;
    const prodRes = await fetch(url, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`
      }
    });

    if (!prodRes.ok) {
      throw new Error('Supabase products fetch failed: ' + prodRes.status);
    }

    const products = await prodRes.json();
    const byId = new Map(products.map(p => [String(p.id), p]));

    let total = 0;
    const orderLines = [];

    for (const item of normalized) {
      const p = byId.get(String(item.id));
      if (!p) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Product not found: ' + item.id }) };
      }
      const price = Number(p.price);
      if (!Number.isFinite(price) || price < 0) {
        throw new Error('Bad price in DB');
      }
      total += price * item.qty;
      const weightStr = p.weight ? ` (${p.weight})` : '';
      orderLines.push(`• ${p.title}${weightStr} — ${item.qty} шт. (${price.toFixed(2)} BYN)`);
    }

    // 4. Формируем сообщение только из проверенных данных
    const clientLabel = tgUser.username
      ? `@${tgUser.username}`
      : ([tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || `ID ${tgUser.id}`);

    const nowStr = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Minsk' });

    let message = `🔔 НОВЫЙ ЗАКАЗ!\n\n`;
    message += `Клиент: ${clientLabel} (ID: ${tgUser.id})\n`;
    message += `Дата: ${nowStr}\n\n`;
    message += orderLines.join('\n');
    message += `\n\n💰 Итого: ${total.toFixed(2)} BYN`;

    console.log('Отправляем в ТГ...');
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: ADMIN_TG_ID, text: message })
    });

    const data = await response.json();
    console.log('Ответ от Telegram:', data);

    if (!response.ok) {
      throw new Error('Telegram API error: ' + JSON.stringify(data));
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ success: true, total: Number(total.toFixed(2)) })
    };
  } catch (error) {
    console.error('ОШИБКА В ФУНКЦИИ:', error);
    const status = /signature|initData|Missing/i.test(error.message) ? 401 : 400;
    return { statusCode: status, body: JSON.stringify({ error: error.message }) };
  }
};
