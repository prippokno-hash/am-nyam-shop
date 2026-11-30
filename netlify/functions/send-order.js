exports.handler = async (event, context) => {
  const BOT_TOKEN = process.env.BOT_TOKEN;
  const ADMIN_TG_ID = process.env.ADMIN_TG_ID;

  if (event.httpMethod !== "POST") return { statusCode: 405, body: "Method Not Allowed" };

  try {
    const { user, cart, total, date } = JSON.parse(event.body);
    let message = `🔔 НОВЫЙ ЗАКАЗ!\n\nКлиент: @${user.username}\nДата: ${date}\n\n`;
    cart.forEach(item => message += `• ${item.title} — ${item.qty} шт.\n`);
    message += `\n💰 Итого: ${total} BYN`;

    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: ADMIN_TG_ID, text: message })
    });

    return { statusCode: 200, body: JSON.stringify({ success: true }) };
  } catch (error) {
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};
