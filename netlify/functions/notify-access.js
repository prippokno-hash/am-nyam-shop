exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "Method Not Allowed" };

  const BOT_TOKEN = process.env.BOT_TOKEN;
  const ADMIN_TG_ID = process.env.ADMIN_TG_ID;

  try {
    const { name, username, id } = JSON.parse(event.body);
    
    // ЗАЩИТА: Если ID нет, он меньше 100000 или это строка (а не число) — блокируем
    if (!id || isNaN(id) || id < 100000) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Invalid ID' }) };
    }

    let msg = `⚠️ **Новая заявка на доступ!**\n\n`;
    msg += `👤 Имя: ${name || 'Без имени'}\n`;
    msg += `🔗 Ник: @${username || 'нет'}\n`;
    msg += `🆔 ID: ${id}\n\n`;
    msg += `Зайди в приложение -> Админка, чтобы одобрить.`;

    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: ADMIN_TG_ID, text: msg, parse_mode: 'Markdown' })
    });

    return { statusCode: 200, body: 'ok' };
  } catch (error) {
    console.error(error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};
